package com.temperance.app.v2

import android.accessibilityservice.AccessibilityService
import android.graphics.Bitmap
import android.os.Build
import android.util.Log
import android.view.Display
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import com.temperance.app.service.TemperanceAccessibilityService
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.tasks.await
import kotlinx.coroutines.withContext
import java.util.concurrent.Executors
import kotlin.coroutines.resume

/**
 * Temperance v2 — On-Device Screen Text Extractor (ML Kit OCR).
 *
 * Instead of fragile local NSFW image classifiers, Temperance v2 uses Android 11+'s
 * built-in `AccessibilityService.takeScreenshot()` + fast offline ML Kit OCR to
 * extract visible text (site names, titles, handles, captions) on views where the
 * Accessibility tree is sparse (WebViews, custom video/image feeds, canvas apps).
 *
 * Privacy guarantee: Screenshots are NEVER written to disk and NEVER uploaded.
 * The Bitmap is recycled immediately after text extraction.
 */
object ScreenTextOcrExtractor {

    private const val TAG = "TemperanceOcr"
    private const val MAX_OCR_CHARS = 700

    private val executor = Executors.newSingleThreadExecutor()
    private val recognizer by lazy {
        TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)
    }

    data class OcrCaptureResult(
        val text: String? = null,
        val secureWindowBlocked: Boolean = false,
    )

    private data class ScreenshotOutcome(
        val bitmap: Bitmap? = null,
        val secureWindowBlocked: Boolean = false,
    )

    /**
     * Capture the current display via AccessibilityService (Android 11+) and
     * extract visible text with on-device ML Kit OCR. Also reports when the
     * active window blocked screenshot capture via FLAG_SECURE (e.g., Incognito).
     */
    suspend fun captureAndExtractResult(): OcrCaptureResult = withContext(Dispatchers.Default) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) return@withContext OcrCaptureResult()
        val service = TemperanceAccessibilityService.current ?: return@withContext OcrCaptureResult()

        val outcome = takeAccessibilityBitmap(service)
        if (outcome.secureWindowBlocked) {
            return@withContext OcrCaptureResult(text = null, secureWindowBlocked = true)
        }
        val bitmap = outcome.bitmap ?: return@withContext OcrCaptureResult()
        try {
            val image = InputImage.fromBitmap(bitmap, 0)
            val result = recognizer.process(image).await()
            val cleaned = result.text
                .lines()
                .map { it.trim() }
                .filter { it.length >= 2 }
                .distinct()
                .joinToString(" · ")
                .take(MAX_OCR_CHARS)
            OcrCaptureResult(text = cleaned.ifBlank { null }, secureWindowBlocked = false)
        } catch (e: Exception) {
            Log.d(TAG, "ML Kit OCR failed: ${e.message}")
            OcrCaptureResult()
        } finally {
            if (!bitmap.isRecycled) {
                bitmap.recycle()
            }
        }
    }

    /** Convenience wrapper returning just extracted text (or null). */
    suspend fun captureAndExtractText(): String? = captureAndExtractResult().text

    private suspend fun takeAccessibilityBitmap(
        service: AccessibilityService,
    ): ScreenshotOutcome {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) return ScreenshotOutcome()
        return suspendCancellableCoroutine { cont ->
            try {
                service.takeScreenshot(
                    Display.DEFAULT_DISPLAY,
                    executor,
                    object : AccessibilityService.TakeScreenshotCallback {
                        override fun onSuccess(screenshot: AccessibilityService.ScreenshotResult) {
                            try {
                                val hwBitmap = Bitmap.wrapHardwareBuffer(
                                    screenshot.hardwareBuffer,
                                    screenshot.colorSpace,
                                )
                                val swBitmap = hwBitmap?.copy(Bitmap.Config.ARGB_8888, false)
                                hwBitmap?.recycle()
                                screenshot.hardwareBuffer.close()
                                if (cont.isActive) cont.resume(ScreenshotOutcome(bitmap = swBitmap))
                            } catch (e: Exception) {
                                Log.d(TAG, "Bitmap wrap failed: ${e.message}")
                                if (cont.isActive) cont.resume(ScreenshotOutcome())
                            }
                        }

                        override fun onFailure(errorCode: Int) {
                            Log.d(TAG, "takeScreenshot failed with code $errorCode")
                            // AccessibilityService.ERROR_TAKE_SCREENSHOT_SECURE_WINDOW == 4 (API 33+)
                            val isSecure = errorCode == 4
                            if (cont.isActive) cont.resume(ScreenshotOutcome(secureWindowBlocked = isSecure))
                        }
                    },
                )
            } catch (e: Exception) {
                Log.d(TAG, "takeScreenshot threw: ${e.message}")
                if (cont.isActive) cont.resume(ScreenshotOutcome())
            }
        }
    }
}
