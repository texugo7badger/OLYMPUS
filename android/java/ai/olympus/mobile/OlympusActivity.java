package ai.olympus.mobile;

import android.Manifest;
import android.app.Activity;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.ViewGroup;
import android.webkit.ConsoleMessage;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;

import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.regex.Pattern;

import javax.net.ssl.HttpsURLConnection;

/**
 * OLYMPUS Android companion (v0.1.57).
 *
 * A minimal, isolated WebView around the user's own OLYMPUS host (/m):
 *   - pairing is HTTPS optional: a one-use link (http(s)://host/m#pair=CODE)
 *     is redeemed natively for a scoped, revocable device credential, never
 *     the desktop session token (code lives in the fragment + POST body);
 *   - the credential is stored encrypted with an Android Keystore AES-GCM key;
 *   - the WebView uses its own data directory suffix, no file/content access,
 *     no mixed content; cleartext is allowed only for the paired origin;
 *   - the credential is injected into the page's sessionStorage + localStorage
 *     before the app scripts run, via the main-document response (persistent
 *     PWA/webview — no reconnect each open).
 */
public class OlympusActivity extends Activity {
    private static final String ASSET_SETUP = "file:///android_asset/setup.html";
    private static final String CREDENTIAL_STORAGE_KEY = "olympus:mobile-device-credential";
    private static final Pattern CREDENTIAL = Pattern.compile("^oly_device_[A-Za-z0-9_-]{43}$");
    private static final int MAX_DOCUMENT_BYTES = 4 * 1024 * 1024;
    private static final int CAMERA_PERMISSION_REQUEST = 7101;
    private PermissionRequest pendingCameraRequest = null;

    private WebView webView;
    private CredentialVault vault;
    private ExecutorService executor;
    private String pendingSetupMessage = null;
    private String appVersion = "0.2.4";

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        WebView.setWebContentsDebuggingEnabled(false);
        // v0.1.59 — the data-directory suffix is set in OlympusApp.onCreate
        // before any WebView exists; calling it here can throw on API 34+
        // ("WebView already initialized") and crashed the setup screen.
        try {
            String name = getPackageManager().getPackageInfo(getPackageName(), 0).versionName;
            if (name != null && !name.isEmpty()) appVersion = name;
        } catch (Exception ignored) { /* keep fallback */ }
        vault = new CredentialVault(this);
        executor = Executors.newSingleThreadExecutor();

        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Color.rgb(8, 11, 18));
        webView = new WebView(this);
        webView.setBackgroundColor(Color.rgb(8, 11, 18));
        root.addView(webView, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        setContentView(root);

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(false);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setAllowFileAccessFromFileURLs(false);
        settings.setAllowUniversalAccessFromFileURLs(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setSafeBrowsingEnabled(true);
        settings.setSupportMultipleWindows(false);
        settings.setJavaScriptCanOpenWindowsAutomatically(false);
        settings.setGeolocationEnabled(false);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);
        settings.setUserAgentString(settings.getUserAgentString() + " OlympusAndroid/" + appVersion);

        CookieManager cookies = CookieManager.getInstance();
        cookies.setAcceptThirdPartyCookies(webView, false);

        webView.addJavascriptInterface(new Bridge(), "OlympusApp");
        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onConsoleMessage(ConsoleMessage consoleMessage) {
                return true;
            }

            @Override
            public void onPermissionRequest(final PermissionRequest request) {
                if (request == null) return;
                String permission = mediaPermission(request);
                if (permission == null || pendingCameraRequest != null) { request.deny(); return; }
                if (Build.VERSION.SDK_INT >= 23
                        && checkSelfPermission(permission) != PackageManager.PERMISSION_GRANTED) {
                    pendingCameraRequest = request;
                    requestPermissions(new String[]{permission}, CAMERA_PERMISSION_REQUEST);
                    return;
                }
                request.grant(request.getResources());
            }

            @Override
            public void onPermissionRequestCanceled(PermissionRequest request) {
                if (pendingCameraRequest == request) pendingCameraRequest = null;
            }
        });
        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return !isPairedOriginUrl(request.getUrl().toString());
            }

            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                try {
                    if (request == null || !request.isForMainFrame()) return null;
                    if (!"GET".equalsIgnoreCase(request.getMethod())) return null;
                    Uri uri = request.getUrl();
                    if (uri == null) return null;
                    String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase(Locale.ROOT);
                    if (!"https".equals(scheme) && !"http".equals(scheme)) return null;
                    String origin = vault.loadOrigin();
                    String credential = vault.loadCredential();
                    if (origin == null || credential == null) return null;
                    String url = uri.toString();
                    boolean companionDocument = url.equals(origin + "/m")
                            || url.startsWith(origin + "/m?")
                            || url.startsWith(origin + "/m/");
                    if (!companionDocument) return null;
                    return fetchAndInject(uri.toString(), credential);
                } catch (Exception e) {
                    return null;
                }
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                if (ASSET_SETUP.equals(url) && pendingSetupMessage != null) {
                    String message = pendingSetupMessage;
                    pendingSetupMessage = null;
                    try {
                        view.evaluateJavascript("window.__olympusSetupMessage && window.__olympusSetupMessage("
                                + JSONObject.quote(message) + ");", null);
                    } catch (Exception ignored) { /* page may have navigated */ }
                }
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request != null && request.isForMainFrame()) {
                    String url = request.getUrl() == null ? "" : request.getUrl().toString();
                    if ((url.startsWith("https://") || url.startsWith("http://")) && vault.loadCredential() != null) {
                        showSetup("Could not reach the OLYMPUS host. Check the address (LAN or tunnel) and try again.");
                    }
                }
            }

            @Override
            public void onReceivedHttpError(WebView view, WebResourceRequest request, WebResourceResponse errorResponse) {
                if (request == null || !request.isForMainFrame() || errorResponse == null) return;
                int status = errorResponse.getStatusCode();
                if (status == 401 || status == 403) {
                    vault.clear();
                    showSetup("This device is no longer paired (or its credential was revoked). Paste a fresh pairing link from OLYMPUS desktop.");
                }
            }
        });

        if (vault.loadCredential() != null && vault.loadOrigin() != null) {
            loadCompanion();
        } else {
            showSetup("");
        }
    }

    private String mediaPermission(PermissionRequest request) {
        if (request.getResources().length != 1 || request.getOrigin() == null) return null;
        String page = webView.getUrl();
        String resource = request.getResources()[0];
        if (ASSET_SETUP.equals(page) && "file".equals(request.getOrigin().getScheme())
                && PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(resource)) return Manifest.permission.CAMERA;
        String origin = vault.loadOrigin();
        if (origin == null || !origin.startsWith("https://") || vault.loadCredential() == null
                || page == null || !page.startsWith(origin + "/m")
                || !origin.equals(request.getOrigin().toString().replaceFirst("/$", ""))) return null;
        if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(resource)) return Manifest.permission.RECORD_AUDIO;
        if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(resource)) return Manifest.permission.CAMERA;
        return null;
    }

    private boolean isPairedOriginUrl(String target) {
        String origin = vault.loadOrigin();
        if (origin == null || target == null) return false;
        return target.equals(origin) || target.startsWith(origin + "/") || target.equals(ASSET_SETUP);
    }

    private void loadCompanion() {
        String origin = vault.loadOrigin();
        String credential = vault.loadCredential();
        if (origin == null || credential == null) {
            showSetup("");
            return;
        }
        webView.loadUrl(origin + "/m");
    }

    private void showSetup(String message) {
        pendingSetupMessage = message == null ? "" : message;
        webView.loadUrl(ASSET_SETUP);
    }

    private void deliverPairResult(boolean ok, String error) {
        try {
            JSONObject result = new JSONObject();
            result.put("ok", ok);
            result.put("error", error == null ? JSONObject.NULL : error);
            webView.evaluateJavascript("window.__olympusPairResult && window.__olympusPairResult("
                    + JSONObject.quote(result.toString()) + ");", null);
        } catch (Exception ignored) { /* page may have navigated */ }
    }

    /**
     * Fetch the main /m document with the paired origin and inject the scoped
     * credential into sessionStorage before any application script runs.
     */
    private WebResourceResponse fetchAndInject(String url, String credential) {
        HttpURLConnection connection = null;
        try {
            URL target = new URL(url);
            connection = (HttpURLConnection) target.openConnection();
            String proto = target.getProtocol() == null ? "" : target.getProtocol().toLowerCase(Locale.ROOT);
            if (!"https".equals(proto) && !"http".equals(proto)) return null;
            if ("https".equals(proto) && !(connection instanceof HttpsURLConnection)) return null;
            connection.setRequestMethod("GET");
            connection.setConnectTimeout(12000);
            connection.setReadTimeout(12000);
            connection.setInstanceFollowRedirects(false);
            connection.setRequestProperty("Accept", "text/html,application/xhtml+xml");
            connection.setRequestProperty("Accept-Encoding", "identity");
            connection.setRequestProperty("Cache-Control", "no-store");
            int status = connection.getResponseCode();
            if (status != 200) return null;
            String contentType = connection.getContentType();
            if (contentType != null && !contentType.toLowerCase(Locale.ROOT).contains("text/html")) return null;
            InputStream input = connection.getInputStream();
            ByteArrayOutputStream buffer = new ByteArrayOutputStream();
            byte[] chunk = new byte[8192];
            int total = 0;
            int read;
            try {
                while ((read = input.read(chunk)) != -1) {
                    total += read;
                    if (total > MAX_DOCUMENT_BYTES) return null;
                    buffer.write(chunk, 0, read);
                }
            } finally {
                input.close();
            }
            String html = new String(buffer.toByteArray(), StandardCharsets.UTF_8);
            String script = "<script>try{sessionStorage.setItem(" + JSONObject.quote(CREDENTIAL_STORAGE_KEY)
                    + "," + JSONObject.quote(credential) + ");localStorage.setItem(" + JSONObject.quote(CREDENTIAL_STORAGE_KEY)
                    + "," + JSONObject.quote(credential) + ");}catch(e){}</script>";
            int head = indexOfIgnoreCase(html, "<head");
            if (head >= 0) {
                int end = html.indexOf('>', head);
                if (end >= 0) {
                    html = html.substring(0, end + 1) + script + html.substring(end + 1);
                } else {
                    html = script + html;
                }
            } else {
                html = script + html;
            }
            Map<String, String> headers = new HashMap<>();
            headers.put("Cache-Control", "no-store");
            return new WebResourceResponse("text/html", "utf-8", 200, "OK", headers,
                    new ByteArrayInputStream(html.getBytes(StandardCharsets.UTF_8)));
        } catch (Exception e) {
            return null;
        } finally {
            if (connection != null) connection.disconnect();
        }
    }

    private static int indexOfIgnoreCase(String text, String needle) {
        int limit = text.length() - needle.length();
        for (int i = 0; i <= limit; i++) {
            if (text.regionMatches(true, i, needle, 0, needle.length())) return i;
        }
        return -1;
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode != CAMERA_PERMISSION_REQUEST) return;
        PermissionRequest request = pendingCameraRequest;
        pendingCameraRequest = null;
        if (request == null) return;
        boolean granted = grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED;
        if (granted && permissions.length == 1 && permissions[0].equals(mediaPermission(request))) request.grant(request.getResources());
        else request.deny();
    }

    private final class Bridge {
        @JavascriptInterface
        public void redeem(final String link) {
            executor.execute(new Runnable() {
                @Override
                public void run() {
                    final PairingClient.Result result = PairingClient.redeem(link, "Android " + Build.MODEL);
                    runOnUiThread(new Runnable() {
                        @Override
                        public void run() {
                            if (!result.ok) {
                                deliverPairResult(false, result.error);
                                return;
                            }
                            if (!vault.store(result.origin, result.credential)) {
                                deliverPairResult(false, "Android Keystore is unavailable; the device credential could not be stored.");
                                return;
                            }
                            deliverPairResult(true, null);
                            loadCompanion();
                        }
                    });
                }
            });
        }

        @JavascriptInterface
        public String version() {
            return appVersion;
        }

        @JavascriptInterface
        public void disconnect() {
            final String origin = vault.loadOrigin();
            final String credential = vault.loadCredential();
            executor.execute(new Runnable() {
                @Override
                public void run() {
                    // v0.2.4 — revoke server-side first (best effort), then
                    // clear the local Keystore vault.
                    if (origin != null && credential != null) PairingClient.revoke(origin, credential);
                    runOnUiThread(new Runnable() {
                        @Override
                        public void run() {
                            vault.clear();
                            showSetup("This device was disconnected. Pair again with a fresh HTTP(S) pairing link from OLYMPUS desktop.");
                        }
                    });
                }
            });
        }

        @JavascriptInterface
        public void retry() {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    loadCompanion();
                }
            });
        }
    }

    @Override
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
        } else {
            super.onBackPressed();
        }
    }

    @Override
    protected void onPause() {
        if (webView != null) webView.onPause();
        super.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (webView != null) webView.onResume();
    }

    @Override
    protected void onDestroy() {
        if (webView != null) {
            webView.removeJavascriptInterface("OlympusApp");
            webView.destroy();
            webView = null;
        }
        if (executor != null) executor.shutdownNow();
        super.onDestroy();
    }
}
