package ai.olympus.mobile;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;

import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.util.regex.Pattern;

import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/**
 * Stores the scoped mobile device credential encrypted with an AES-256-GCM
 * key that never leaves Android Keystore. Only the ciphertext, IV and the
 * paired origin (http or https) are persisted (private SharedPreferences); the
 * plaintext credential exists in memory for the WebView bootstrap only.
 */
final class CredentialVault {
    private static final String ANDROID_KEYSTORE = "AndroidKeyStore";
    private static final String KEY_ALIAS = "olympus_mobile_credential_v1";
    private static final String PREFS = "olympus_mobile";
    private static final String KEY_CIPHERTEXT = "credential_ciphertext";
    private static final String KEY_ORIGIN = "paired_origin";
    private static final String KEY_BACKED = "keystore_backed";
    private static final Pattern CREDENTIAL = Pattern.compile("^oly_device_[A-Za-z0-9_-]{43}$");
    private static final Pattern ORIGIN = Pattern.compile("^https?://[A-Za-z0-9.-]+(:\\d{1,5})?$");

    private final SharedPreferences prefs;

    CredentialVault(Context context) {
        this.prefs = context.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    private SecretKey getOrCreateKey() throws Exception {
        KeyStore keyStore = KeyStore.getInstance(ANDROID_KEYSTORE);
        keyStore.load(null);
        if (keyStore.containsAlias(KEY_ALIAS)) {
            java.security.Key key = keyStore.getKey(KEY_ALIAS, null);
            if (key instanceof SecretKey) return (SecretKey) key;
        }
        KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, ANDROID_KEYSTORE);
        KeyGenParameterSpec spec = new KeyGenParameterSpec.Builder(
                KEY_ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .setUserAuthenticationRequired(false)
                .build();
        generator.init(spec);
        return generator.generateKey();
    }

    synchronized boolean store(String origin, String credential) {
        if (origin == null || credential == null || !ORIGIN.matcher(origin).matches() || !CREDENTIAL.matcher(credential).matches()) {
            return false;
        }
        try {
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.ENCRYPT_MODE, getOrCreateKey());
            byte[] iv = cipher.getIV();
            byte[] ciphertext = cipher.doFinal(credential.getBytes(StandardCharsets.UTF_8));
            String payload = Base64.encodeToString(iv, Base64.NO_WRAP) + "."
                    + Base64.encodeToString(ciphertext, Base64.NO_WRAP);
            return prefs.edit()
                    .putString(KEY_CIPHERTEXT, payload)
                    .putString(KEY_ORIGIN, origin)
                    .putBoolean(KEY_BACKED, true)
                    .commit();
        } catch (Exception e) {
            clear();
            return false;
        }
    }

    synchronized String loadOrigin() {
        String origin = prefs.getString(KEY_ORIGIN, null);
        return origin != null && ORIGIN.matcher(origin).matches() ? origin : null;
    }

    synchronized String loadCredential() {
        String payload = prefs.getString(KEY_CIPHERTEXT, null);
        if (payload == null || !prefs.getBoolean(KEY_BACKED, false)) return null;
        try {
            String[] parts = payload.split("\\.", -1);
            if (parts.length != 2) throw new IllegalArgumentException("malformed vault entry");
            byte[] iv = Base64.decode(parts[0], Base64.NO_WRAP);
            byte[] ciphertext = Base64.decode(parts[1], Base64.NO_WRAP);
            if (iv.length < 12 || iv.length > 16) throw new IllegalArgumentException("bad iv");
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE, getOrCreateKey(), new GCMParameterSpec(128, iv));
            String credential = new String(cipher.doFinal(ciphertext), StandardCharsets.UTF_8);
            if (!CREDENTIAL.matcher(credential).matches()) throw new IllegalArgumentException("bad credential");
            return credential;
        } catch (Exception e) {
            clear();
            return null;
        }
    }

    synchronized void clear() {
        prefs.edit().remove(KEY_CIPHERTEXT).remove(KEY_ORIGIN).remove(KEY_BACKED).commit();
    }
}
