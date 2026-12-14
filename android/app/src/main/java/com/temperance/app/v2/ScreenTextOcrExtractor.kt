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

    /**
     * Capture the current display via AccessibilityService (Android 11+) and
     * extract visible text with on-device ML Kit OCR. Returns null on API < 30,
     * if accessibility isn't connected, or if capture is rate-limited/empty.
     */
    suspend fun captureAndExtractText(): String? = withContext(Dispatchers.Default) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) return@withContext null
        val service = TemperanceAccessibilityService.current ?: return@withContext null

        val bitmap = takeAccessibilityBitmap(service) ?: return@withContext null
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
            cleaned.ifBlank { null }
        } catch (e: Exception) {
            Log.d(TAG, "ML Kit OCR failed: ${e.message}")
            null
        } finally {
            if (!bitmap.isRecycled) {
                bitmap.recycle()
            }
        }
    }

    private suspend fun takeAccessibilityBitmap(
        service: AccessibilityService,
    ): Bitmap? {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) return null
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
                                if (cont.isActive) cont.resume(swBitmap)
                            } catch (e: Exception) {
                                Log.d(TAG, "Bitmap wrap failed: ${e.message}")
                                if (cont.isActive) cont.resume(null)
                            }
                        }

                        override fun onFailure(errorCode: Int) {
                            Log.d(TAG, "takeScreenshot failed with code $errorCode")
                            if (cont.isActive) cont.resume(null)
                        }
                    },
                )
            } catch (e: Exception) {
                Log.d(TAG, "takeScreenshot threw: ${e.message}")
                if (cont.isActive) cont.resume(null)
            }
        }
    }
}
