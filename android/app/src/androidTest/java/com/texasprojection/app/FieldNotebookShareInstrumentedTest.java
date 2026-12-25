package com.texasprojection.app;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertTrue;

import android.app.Activity;
import android.app.Instrumentation;
import android.content.ClipData;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.SystemClock;
import android.webkit.WebView;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.filters.SdkSuppress;
import androidx.test.platform.app.InstrumentationRegistry;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Locale;
import org.json.JSONArray;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.Test;
import org.junit.runner.RunWith;

@RunWith(AndroidJUnit4.class)
@SdkSuppress(minSdkVersion = Build.VERSION_CODES.O)
public class FieldNotebookShareInstrumentedTest {

    private static final long APP_READY_TIMEOUT_MS = 45_000;
    private static final long CHOOSER_TIMEOUT_MS = 30_000;
    private static final String APP_PACKAGE = "com.texasprojection.app";
    private static final String WORKSHEET_FILENAME = "field-notebook-worksheet.html";
    private static final String WORKSHEET_MARKER = "Native smoke worksheet body";
    private static final String SMOKE_PAGE =
        "<!doctype html><html data-worksheet-share-smoke=\"ready\"><head><meta charset=\"UTF-8\">" +
        "<script src=\"learning-worksheet-share.js\"></script></head><body>" +
        "<div id=\"actions\"></div><div id=\"status\"></div>" +
        "<article id=\"preview\" class=\"worksheet-page\">" +
        "<h1>Native Smoke Learner</h1><p>" + WORKSHEET_MARKER + "</p>" +
        "</article></body></html>";

    @Test
    public void exportsWorksheetThroughAndroidShareChooser() throws Exception {
        Instrumentation instrumentation = InstrumentationRegistry.getInstrumentation();
        Context targetContext = instrumentation.getTargetContext();
        File worksheet = new File(targetContext.getCacheDir(), WORKSHEET_FILENAME);
        assertEquals("Instrumentation is targeting the wrong application", APP_PACKAGE, targetContext.getPackageName());
        assertTrue("Could not clear a stale smoke-test worksheet", !worksheet.exists() || worksheet.delete());

        ShareChooserMonitor chooserMonitor = new ShareChooserMonitor();
        MainActivity activity = null;
        boolean monitorRegistered = false;
        try {
            Intent launchIntent = new Intent(targetContext, MainActivity.class)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TASK);
            activity = (MainActivity) instrumentation.startActivitySync(launchIntent);
            assertNotNull("MainActivity did not launch", activity);
            loadSmokePage(activity);
            awaitJavascript(
                activity,
                "document.readyState === 'complete' && " +
                "document.documentElement?.dataset?.worksheetShareSmoke === 'ready' && " +
                "!!window.TexasLearningWorksheetShare && " +
                "window.Capacitor?.getPlatform?.() === 'android' && " +
                "typeof window.Capacitor?.Plugins?.Filesystem?.writeFile === 'function' && " +
                "typeof window.Capacitor?.Plugins?.Share?.share === 'function'"
            );

            String learnerBefore = learnerFingerprint(activity);
            String expectedLearner = InstrumentationRegistry.getArguments().getString("expectedLearnerSha256");
            if (expectedLearner != null) assertEquals("Learner records differ from the supplied baseline", expectedLearner, learnerBefore);
            instrumentation.addMonitor(chooserMonitor);
            monitorRegistered = true;
            assertEquals(
                "The worksheet share control could not be clicked",
                "true",
                evaluateJavascript(
                activity,
                "(() => { window.TexasLearningWorksheetShare.mount({" +
                "actions:document.getElementById('actions')," +
                "status:document.getElementById('status')," +
                "preview:document.getElementById('preview')," +
                "render:()=>{}" +
                "}).click(); return true; })()"
                )
            );

            Intent chooserIntent = chooserMonitor.awaitIntent(CHOOSER_TIMEOUT_MS);
            assertNotNull("The worksheet export did not reach Android's share chooser", chooserIntent);
            Uri streamUri = assertChooserIntent(chooserIntent, targetContext);
            assertWorksheetContents(worksheet, streamUri, targetContext);
            assertEquals("Sharing changed learner records", learnerBefore, learnerFingerprint(activity));
            Bundle proof = new Bundle();
            proof.putString("learnerSha256", learnerBefore);
            instrumentation.sendStatus(0, proof);
        } finally {
            if (monitorRegistered) instrumentation.removeMonitor(chooserMonitor);
            if (activity != null) {
                MainActivity launchedActivity = activity;
                instrumentation.runOnMainSync(launchedActivity::finish);
            }
            assertTrue("Could not remove the generated smoke-test worksheet", !worksheet.exists() || worksheet.delete());
        }
    }

    private static String learnerFingerprint(MainActivity activity) throws Exception {
        String value = evaluateJavascript(activity,
            "(() => { const raw=localStorage.getItem('txproj.learning.v1');" +
            "if(raw===null)return 'missing';const value=JSON.parse(raw);" +
            "for(const profile of Object.values(value.profiles||{}))delete profile.lastOpenedAt;" +
            "return JSON.stringify(value); })()"
        );
        String normalized = new JSONArray("[" + value + "]").getString(0);
        byte[] bytes = MessageDigest.getInstance("SHA-256").digest(normalized.getBytes(StandardCharsets.UTF_8));
        StringBuilder result = new StringBuilder();
        for (byte item : bytes) result.append(String.format(Locale.ROOT, "%02x", item & 0xff));
        return result.toString();
    }

    private static void loadSmokePage(MainActivity activity) {
        InstrumentationRegistry.getInstrumentation().runOnMainSync(() -> {
            WebView webView = activity.getBridge().getWebView();
            webView.stopLoading();
            webView.loadDataWithBaseURL("https://localhost/", SMOKE_PAGE, "text/html", "UTF-8", "https://localhost/");
        });
    }

    private static void awaitJavascript(MainActivity activity, String expression) throws Exception {
        long deadline = SystemClock.elapsedRealtime() + APP_READY_TIMEOUT_MS;
        while (SystemClock.elapsedRealtime() < deadline) {
            if ("true".equals(evaluateJavascript(activity, expression))) return;
            SystemClock.sleep(100);
        }
        throw new AssertionError("Timed out waiting for WebView condition: " + expression);
    }

    private static String evaluateJavascript(MainActivity activity, String expression) throws Exception {
        CountDownLatch resultReady = new CountDownLatch(1);
        AtomicReference<String> resultRef = new AtomicReference<>();
        InstrumentationRegistry.getInstrumentation().runOnMainSync(() -> {
            WebView webView = activity.getBridge().getWebView();
            webView.evaluateJavascript(expression, result -> {
                resultRef.set(result);
                resultReady.countDown();
            });
        });
        assertTrue("WebView did not return a JavaScript result", resultReady.await(5, TimeUnit.SECONDS));
        return resultRef.get();
    }

    private static Uri assertChooserIntent(Intent chooserIntent, Context targetContext) {
        assertEquals(Intent.ACTION_CHOOSER, chooserIntent.getAction());
        assertEquals(
            "Share Field Notebook Worksheet",
            String.valueOf(chooserIntent.getCharSequenceExtra(Intent.EXTRA_TITLE))
        );
        Intent shareIntent = getIntentExtra(chooserIntent, Intent.EXTRA_INTENT);
        assertNotNull("Android chooser did not contain a share intent", shareIntent);
        assertEquals(Intent.ACTION_SEND, shareIntent.getAction());
        assertEquals("text/html", shareIntent.getType());
        assertEquals("Field Notebook Worksheet", shareIntent.getStringExtra(Intent.EXTRA_SUBJECT));
        assertEquals(
            "Open this offline worksheet in a browser to print or save it as PDF.",
            shareIntent.getStringExtra(Intent.EXTRA_TEXT)
        );
        assertTrue(
            "Shared files must be readable by the selected recipient",
            (shareIntent.getFlags() & Intent.FLAG_GRANT_READ_URI_PERMISSION) != 0
        );

        Uri streamUri = getUriExtra(shareIntent, Intent.EXTRA_STREAM);
        assertNotNull("Share intent did not attach the worksheet", streamUri);
        assertEquals("content", streamUri.getScheme());
        assertEquals(targetContext.getPackageName() + ".fileprovider", streamUri.getAuthority());
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            ClipData clipData = shareIntent.getClipData();
            assertNotNull("Share intent did not grant the worksheet through ClipData", clipData);
            assertEquals(1, clipData.getItemCount());
            assertEquals(streamUri, clipData.getItemAt(0).getUri());
        }
        return streamUri;
    }

    private static void assertWorksheetContents(File worksheet, Uri streamUri, Context targetContext) throws IOException {
        assertTrue("Capacitor Filesystem did not create the cache worksheet", worksheet.isFile());
        try (FileInputStream input = new FileInputStream(worksheet)) {
            assertWorksheetHtml(readUtf8(input));
        }
        try (InputStream input = targetContext.getContentResolver().openInputStream(streamUri)) {
            assertNotNull("The attached worksheet URI could not be opened", input);
            assertWorksheetHtml(readUtf8(input));
        }
    }

    private static void assertWorksheetHtml(String html) {
        assertTrue(html.contains("<!doctype html>"));
        assertTrue(html.contains("Native Smoke Learner"));
        assertTrue(html.contains(WORKSHEET_MARKER));
    }

    private static String readUtf8(InputStream input) throws IOException {
        ByteArrayOutputStream output = new ByteArrayOutputStream();
        byte[] buffer = new byte[4_096];
        int count;
        while ((count = input.read(buffer)) >= 0) {
            output.write(buffer, 0, count);
        }
        return new String(output.toByteArray(), StandardCharsets.UTF_8);
    }

    @SuppressWarnings("deprecation")
    private static Intent getIntentExtra(Intent source, String name) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            return source.getParcelableExtra(name, Intent.class);
        }
        return source.getParcelableExtra(name);
    }

    @SuppressWarnings("deprecation")
    private static Uri getUriExtra(Intent source, String name) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            return source.getParcelableExtra(name, Uri.class);
        }
        return source.getParcelableExtra(name);
    }

    private static final class ShareChooserMonitor extends Instrumentation.ActivityMonitor {

        private final CountDownLatch captured = new CountDownLatch(1);
        private final AtomicReference<Intent> chooserIntent = new AtomicReference<>();

        @Override
        public Instrumentation.ActivityResult onStartActivity(Intent intent) {
            if (Intent.ACTION_CHOOSER.equals(intent.getAction()) && chooserIntent.compareAndSet(null, new Intent(intent))) {
                captured.countDown();
                return new Instrumentation.ActivityResult(Activity.RESULT_CANCELED, null);
            }
            return null;
        }

        private Intent awaitIntent(long timeoutMs) throws InterruptedException {
            return captured.await(timeoutMs, TimeUnit.MILLISECONDS) ? chooserIntent.get() : null;
        }
    }
}
