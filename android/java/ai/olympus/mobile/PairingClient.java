package ai.olympus.mobile;

import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.regex.Pattern;

/**
 * Redeems a one-use pairing link (http(s)://host/m#pair=CODE) against
 * POST /api/olympus/mobile/session. HTTPS is optional (direct LAN/VPS over
 * HTTP is supported); the code travels in the URL fragment and the POST body,
 * never in a query string, and the desktop session token is never handled.
 */
final class PairingClient {
    static final class Result {
        final boolean ok;
        final String origin;
        final String credential;
        final String error;

        Result(boolean ok, String origin, String credential, String error) {
            this.ok = ok;
            this.origin = origin;
            this.credential = credential;
            this.error = error;
        }
    }

    private static final Pattern CODE = Pattern.compile("^[A-Za-z0-9_-]{43}$");
    private static final Pattern CREDENTIAL = Pattern.compile("^oly_device_[A-Za-z0-9_-]{43}$");

    private static Result fail(String error) {
        return new Result(false, null, null, error);
    }

    static Result redeem(String pairingUrl, String deviceName) {
        HttpURLConnection connection = null;
        try {
            if (pairingUrl == null || pairingUrl.trim().isEmpty()) {
                return fail("Paste the pairing link from OLYMPUS desktop.");
            }
            URL parsed = new URL(pairingUrl.trim());
            String scheme = parsed.getProtocol() == null ? "" : parsed.getProtocol().toLowerCase();
            if (!"https".equals(scheme) && !"http".equals(scheme)) {
                return fail("Pairing needs an http:// or https:// link from OLYMPUS.");
            }
            if (parsed.getUserInfo() != null) return fail("Invalid pairing link.");
            String host = parsed.getHost();
            if (host == null || host.isEmpty()) return fail("Invalid pairing link.");
            int port = parsed.getPort();
            String origin = scheme + "://" + host.toLowerCase() + (port > 0 ? ":" + port : "");

            String fragment = parsed.getRef();
            String code = null;
            if (fragment != null) {
                for (String part : fragment.split("&")) {
                    int eq = part.indexOf('=');
                    if (eq > 0 && "pair".equals(part.substring(0, eq))) {
                        code = part.substring(eq + 1);
                        break;
                    }
                }
            }
            if (code == null || !CODE.matcher(code).matches()) {
                return fail("The link is missing a valid one-use pairing code (#pair=…).");
            }

            URL endpoint = new URL(origin + "/api/olympus/mobile/session");
            connection = (HttpURLConnection) endpoint.openConnection();
            if ("https".equals(scheme) && !(connection instanceof javax.net.ssl.HttpsURLConnection)) {
                return fail("HTTPS pairing requires a TLS connection.");
            }
            connection.setRequestMethod("POST");
            connection.setConnectTimeout(12000);
            connection.setReadTimeout(12000);
            connection.setInstanceFollowRedirects(false);
            connection.setDoOutput(true);
            connection.setRequestProperty("Content-Type", "application/json; charset=utf-8");
            connection.setRequestProperty("Accept", "application/json");
            connection.setRequestProperty("Origin", origin);
            connection.setRequestProperty("Cache-Control", "no-store");

            JSONObject payload = new JSONObject();
            payload.put("code", code);
            String name = deviceName == null ? "" : deviceName.trim();
            payload.put("deviceName", name.isEmpty() ? "Android device" : name);
            byte[] body = payload.toString().getBytes(StandardCharsets.UTF_8);
            OutputStream out = connection.getOutputStream();
            try {
                out.write(body);
            } finally {
                out.close();
            }

            int status = connection.getResponseCode();
            InputStream stream = status >= 200 && status < 300 ? connection.getInputStream() : connection.getErrorStream();
            StringBuilder text = new StringBuilder();
            if (stream != null) {
                BufferedReader reader = new BufferedReader(new InputStreamReader(stream, StandardCharsets.UTF_8));
                try {
                    String line;
                    while ((line = reader.readLine()) != null) text.append(line);
                } finally {
                    reader.close();
                }
            }
            if (status != 200) {
                if (status == 403) return fail("The server rejected this pairing origin. Generate a fresh QR code from OLYMPUS desktop.");
                if (status == 429) return fail("Too many pairing attempts. Try again shortly.");
                return fail("Pairing failed (HTTP " + status + "). Generate a fresh QR code and try again.");
            }
            JSONObject json = new JSONObject(text.toString());
            if (!json.optBoolean("ok", false)) {
                return fail("Pairing code is invalid, expired, or already used.");
            }
            String credential = json.optString("credential", "");
            if (!CREDENTIAL.matcher(credential).matches()) {
                return fail("The server returned an invalid credential.");
            }
            return new Result(true, origin, credential, null);
        } catch (Exception e) {
            String message = e.getMessage() == null ? e.getClass().getSimpleName() : e.getMessage();
            return fail("Could not reach OLYMPUS: " + message);
        } finally {
            if (connection != null) connection.disconnect();
        }
    }

    /**
     * v0.2.4 — revoke this device's server-side credential before clearing
     * the local Keystore vault. Best effort: the local credential is always
     * discarded by the caller even when the host is unreachable.
     */
    static boolean revoke(String origin, String credential) {
        HttpURLConnection connection = null;
        try {
            if (origin == null || credential == null || !CREDENTIAL.matcher(credential).matches()) return false;
            URL parsed = new URL(origin.trim());
            String scheme = parsed.getProtocol() == null ? "" : parsed.getProtocol().toLowerCase();
            if (!"https".equals(scheme) && !"http".equals(scheme)) return false;
            if (parsed.getUserInfo() != null) return false;
            int port = parsed.getPort();
            String normalized = scheme + "://" + parsed.getHost().toLowerCase() + (port > 0 ? ":" + port : "");
            if (!normalized.equals(origin.trim())) return false;
            URL endpoint = new URL(normalized + "/api/olympus/mobile/session");
            connection = (HttpURLConnection) endpoint.openConnection();
            if ("https".equals(scheme) && !(connection instanceof javax.net.ssl.HttpsURLConnection)) return false;
            connection.setRequestMethod("POST");
            connection.setConnectTimeout(8000);
            connection.setReadTimeout(8000);
            connection.setInstanceFollowRedirects(false);
            connection.setDoOutput(true);
            connection.setRequestProperty("Content-Type", "application/json; charset=utf-8");
            connection.setRequestProperty("Accept", "application/json");
            connection.setRequestProperty("Origin", normalized);
            connection.setRequestProperty("Authorization", "Bearer " + credential);
            connection.setRequestProperty("Cache-Control", "no-store");
            byte[] body = "{\"action\":\"disconnect\"}".getBytes(StandardCharsets.UTF_8);
            OutputStream out = connection.getOutputStream();
            try {
                out.write(body);
            } finally {
                out.close();
            }
            return connection.getResponseCode() == 200;
        } catch (Exception e) {
            return false;
        } finally {
            if (connection != null) connection.disconnect();
        }
    }
}
