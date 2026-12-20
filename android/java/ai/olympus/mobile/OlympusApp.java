package ai.olympus.mobile;

import android.app.Application;
import android.os.Build;
import android.webkit.WebView;

/**
 * OLYMPUS Android companion application.
 *
 * Sets the WebView data-directory suffix once, before any WebView is created.
 * On recent Android releases the framework can initialize WebView before the
 * activity runs; calling setDataDirectorySuffix there throws
 * IllegalStateException ("WebView already initialized"). Doing it in
 * Application.onCreate is the earliest app hook; if the platform has already
 * initialized WebView, we keep the default directory instead of crashing —
 * the remaining isolation controls (origin binding, credential vault, file
 * access off, no cleartext) still apply.
 */
public class OlympusApp extends Application {
    @Override
    public void onCreate() {
        super.onCreate();
        if (Build.VERSION.SDK_INT >= 28) {
            try {
                WebView.setDataDirectorySuffix("olympus-mobile");
            } catch (IllegalStateException ignored) {
                // WebView was already initialized by the platform in this process.
            }
        }
    }
}
