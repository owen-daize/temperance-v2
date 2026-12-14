import { NextRequest, NextResponse } from "next/server";
import { queryOne } from "@/lib/db";
import nodemailer from "nodemailer";

/**
 * Health check: test SMTP connectivity without actually sending an email.
 * Used by the daemon's health verification system.
 */
export async function POST(req: NextRequest) {
  try {
    const { apiKey } = await req.json();
    if (!apiKey) {
      return NextResponse.json({ error: "API key required" }, { status: 401 });
    }

    const device = await queryOne(
      "SELECT d.id FROM devices d WHERE d.api_key = ?",
      [apiKey]
    );
    if (!device) {
      return NextResponse.json({ error: "Invalid API key" }, { status: 401 });
    }

    if (!process.env.SMTP_EMAIL || !process.env.SMTP_PASSWORD) {
      return NextResponse.json({ ok: true, emailWorks: false, reason: "SMTP not configured" });
    }

    const transporter = nodemailer.createTransport({
      host: "smtp.gmail.com",
      port: 587,
      secure: false,
      auth: {
        user: process.env.SMTP_EMAIL,
        pass: process.env.SMTP_PASSWORD,
      },
    });

    // Verify SMTP connection without sending
    await transporter.verify();

    return NextResponse.json({ ok: true, emailWorks: true });
  } catch (err: any) {
    console.error("Email health check failed:", err);
    return NextResponse.json({ ok: true, emailWorks: false, reason: err.message || "SMTP error" });
  }
}
