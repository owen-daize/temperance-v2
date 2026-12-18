"""
Temperance v2 — CRX3 Extension Packer (pure Python via `cryptography` with OpenSSL CLI fallback).

Generates a local RSA-2048 signing key on first run, normalizes the packed
manifest.json so its update_url points at the local Temperance daemon
(`http://127.0.0.1:8080/v2/chrome-update.xml`) with no conflicting static key,
and writes a signed CRX3 archive that Chromium browsers (Chrome, Brave, Edge,
Chromium, Vivaldi, Opera) accept for force-installation via Managed Policy.

Using `cryptography` works out-of-the-box on stock Windows 10/11 and Linux
without requiring an external `openssl.exe` binary.
"""

from __future__ import annotations

import hashlib
import json
import os
import shutil
import struct
import subprocess
import sys
import tempfile
import zipfile
from pathlib import Path

IS_WINDOWS = sys.platform == "win32"
_NOWIN = subprocess.CREATE_NO_WINDOW if IS_WINDOWS else 0


def _varint(value: int) -> bytes:
    buf = []
    while value > 0x7F:
        buf.append((value & 0x7F) | 0x80)
        value >>= 7
    buf.append(value & 0x7F)
    return bytes(buf)


def _pb_bytes(field_number: int, data: bytes) -> bytes:
    tag = _varint((field_number << 3) | 2)
    return tag + _varint(len(data)) + data


def _find_openssl() -> str | None:
    exe = shutil.which("openssl")
    if exe:
        return exe
    if IS_WINDOWS:
        for cand in (
            r"C:\Program Files\Git\usr\bin\openssl.exe",
            r"C:\Program Files\OpenSSL-Win64\bin\openssl.exe",
        ):
            if os.path.exists(cand):
                return cand
    return None


def _has_python_crypto() -> bool:
    try:
        import cryptography  # noqa: F401
        return True
    except Exception:
        return False


def ensure_signing_key(pem_path: Path) -> Path:
    """Create a local 2048-bit RSA key for CRX3 signing if one does not exist."""
    pem_path.parent.mkdir(parents=True, exist_ok=True)
    if pem_path.exists() and pem_path.stat().st_size > 200:
        return pem_path

    if _has_python_crypto():
        from cryptography.hazmat.primitives import serialization
        from cryptography.hazmat.primitives.asymmetric import rsa

        key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
        pem_bytes = key.private_bytes(
            encoding=serialization.Encoding.PEM,
            format=serialization.PrivateFormat.PKCS8,
            encryption_algorithm=serialization.NoEncryption(),
        )
        pem_path.write_bytes(pem_bytes)
        try:
            os.chmod(pem_path, 0o600)
        except Exception:
            pass
        return pem_path

    openssl = _find_openssl()
    if not openssl:
        raise RuntimeError(
            "Neither Python 'cryptography' nor 'openssl' CLI is installed (needed to sign CRX3). "
            "Run: pip install cryptography"
        )

    res = subprocess.run(
        [openssl, "genrsa", "-out", str(pem_path), "2048"],
        capture_output=True,
        creationflags=_NOWIN,
    )
    if res.returncode != 0:
        raise RuntimeError(f"openssl genrsa failed: {res.stderr.decode(errors='ignore')}")
    try:
        os.chmod(pem_path, 0o600)
    except Exception:
        pass
    return pem_path


def _get_der_public_key(pem_path: Path) -> bytes:
    if _has_python_crypto():
        from cryptography.hazmat.primitives import serialization

        key = serialization.load_pem_private_key(pem_path.read_bytes(), password=None)
        return key.public_key().public_bytes(
            encoding=serialization.Encoding.DER,
            format=serialization.PublicFormat.SubjectPublicKeyInfo,
        )

    openssl = _find_openssl()
    if not openssl:
        raise RuntimeError("Neither Python 'cryptography' nor 'openssl' CLI is available")
    res = subprocess.run(
        [openssl, "rsa", "-in", str(pem_path), "-pubout", "-outform", "DER"],
        capture_output=True,
        creationflags=_NOWIN,
    )
    if res.returncode != 0:
        raise RuntimeError(f"openssl rsa failed: {res.stderr.decode(errors='ignore')}")
    return res.stdout


def _sign_data(pem_path: Path, data: bytes) -> bytes:
    if _has_python_crypto():
        from cryptography.hazmat.primitives import hashes, serialization
        from cryptography.hazmat.primitives.asymmetric import padding

        key = serialization.load_pem_private_key(pem_path.read_bytes(), password=None)
        return key.sign(data, padding.PKCS1v15(), hashes.SHA256())

    openssl = _find_openssl()
    if not openssl:
        raise RuntimeError("Neither Python 'cryptography' nor 'openssl' CLI is available")
    res = subprocess.run(
        [openssl, "dgst", "-sha256", "-sign", str(pem_path)],
        input=data,
        capture_output=True,
        creationflags=_NOWIN,
    )
    if res.returncode != 0:
        raise RuntimeError(f"openssl dgst sign failed: {res.stderr.decode(errors='ignore')}")
    return res.stdout


def compute_extension_id(der_public_key: bytes) -> str:
    digest = hashlib.sha256(der_public_key).digest()[:16]
    return "".join(
        chr(ord("a") + (b >> 4)) + chr(ord("a") + (b & 0xF)) for b in digest
    )


def _create_normalized_zip(
    extension_dir: Path,
    local_update_url: str = "http://127.0.0.1:8080/v2/chrome-update.xml",
) -> tuple[bytes, str]:
    version = "2.1.0"
    with tempfile.NamedTemporaryFile(suffix=".zip", delete=False) as tmp:
        tmp_path = tmp.name

    try:
        with zipfile.ZipFile(tmp_path, "w", zipfile.ZIP_DEFLATED) as zf:
            for root, dirs, files in os.walk(extension_dir):
                dirs[:] = [d for d in dirs if not d.startswith(".")]
                for fname in sorted(files):
                    if fname.startswith("."):
                        continue
                    full_path = os.path.join(root, fname)
                    arc_name = os.path.relpath(full_path, extension_dir)
                    if arc_name == "manifest.json":
                        with open(full_path, "r", encoding="utf-8") as mf:
                            manifest = json.load(mf)
                        version = str(manifest.get("version", "2.1.0"))
                        manifest.pop("key", None)
                        manifest["update_url"] = local_update_url
                        zf.writestr("manifest.json", json.dumps(manifest, indent=2))
                    else:
                        zf.write(full_path, arc_name)

        with open(tmp_path, "rb") as f:
            return f.read(), version
    finally:
        if os.path.exists(tmp_path):
            os.unlink(tmp_path)


def pack_crx3(
    extension_dir: Path,
    pem_path: Path,
    output_path: Path,
    local_update_url: str = "http://127.0.0.1:8080/v2/chrome-update.xml",
) -> tuple[str, str]:
    """Pack [extension_dir] into a signed CRX3 at [output_path]. Returns (ext_id, version)."""
    ensure_signing_key(pem_path)
    zip_data, version = _create_normalized_zip(extension_dir, local_update_url=local_update_url)
    der_pubkey = _get_der_public_key(pem_path)
    crx_id = hashlib.sha256(der_pubkey).digest()[:16]

    signed_header_data = _pb_bytes(1, crx_id)
    sign_payload = (
        b"CRX3 SignedData\x00"
        + struct.pack("<I", len(signed_header_data))
        + signed_header_data
        + zip_data
    )
    signature = _sign_data(pem_path, sign_payload)
    key_proof = _pb_bytes(1, der_pubkey) + _pb_bytes(2, signature)
    header = _pb_bytes(2, key_proof) + _pb_bytes(10000, signed_header_data)

    output_path.parent.mkdir(parents=True, exist_ok=True)
    with open(output_path, "wb") as f:
        f.write(b"Cr24")
        f.write(struct.pack("<I", 3))
        f.write(struct.pack("<I", len(header)))
        f.write(header)
        f.write(zip_data)

    ext_id = compute_extension_id(der_pubkey)
    return ext_id, version
