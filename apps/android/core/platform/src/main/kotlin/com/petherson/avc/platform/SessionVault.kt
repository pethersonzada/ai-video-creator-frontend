package com.petherson.avc.platform
import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec
class SessionVault(context: Context) {
    private val prefs = context.getSharedPreferences("avc_native_session_v1", Context.MODE_PRIVATE)
    private val legacy = context.getSharedPreferences("avc_vault", Context.MODE_PRIVATE)
    private val migrated = "legacy_session_resolved"
    private val alias = "avc.native.session.v1"
    private val aad = "avc-native-session-v1".toByteArray(Charsets.UTF_8)
    @Synchronized private fun key(create: Boolean): SecretKey? {
        val ks = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        (ks.getKey(alias, null) as? SecretKey)?.let { return it }
        if (!create) return null
        return KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore").apply {
            init(KeyGenParameterSpec.Builder(alias, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build())
        }.generateKey()
    }
    @Synchronized fun save(token: String) {
        require(token.matches(Regex("[A-Za-z0-9_-]{32,128}"))) { "Sessão inválida" }
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, requireNotNull(key(true)))
        cipher.updateAAD(aad)
        val value = Base64.encodeToString(cipher.iv + cipher.doFinal(token.toByteArray(Charsets.UTF_8)), Base64.NO_WRAP)
        check(prefs.edit().putString("sealed", value).putBoolean(migrated, true).commit()) { "Não foi possível persistir a sessão" }
    }
    @Synchronized fun read(): String? {
        val value = prefs.getString("sealed", null) ?: return if (prefs.getBoolean(migrated, false)) null else readLegacy()
        val bytes = Base64.decode(value, Base64.NO_WRAP)
        require(bytes.size in 29..4096)
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.DECRYPT_MODE, requireNotNull(key(false)), GCMParameterSpec(128, bytes.copyOfRange(0,12)))
        cipher.updateAAD(aad)
        return String(cipher.doFinal(bytes.copyOfRange(12, bytes.size)), Charsets.UTF_8)
    }
    // Exact wire format from APK 31 AvcNative.java; do not generate a replacement
    // legacy key on missing key, and never delete ciphertext on a read error.
    private fun readLegacy(): String? {
        val raw = legacy.getString("session", null) ?: return null
        require(raw.length in 1..4096)
        val parts = raw.split(':', limit = 2)
        require(parts.size == 2)
        val iv = Base64.decode(parts[0], Base64.NO_WRAP)
        val ciphertext = Base64.decode(parts[1], Base64.NO_WRAP)
        require(iv.size == 12 && ciphertext.size in 48..144)
        val ks = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        val old = ks.getKey("avc.session.v1", null) as? SecretKey ?: error("Cofre legado indisponível")
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.DECRYPT_MODE, old, GCMParameterSpec(128, iv))
        cipher.updateAAD("session".toByteArray(Charsets.UTF_8))
        return String(cipher.doFinal(ciphertext), Charsets.UTF_8).also {
            require(it.matches(Regex("[A-Za-z0-9_-]{32,128}"))) { "Sessão inválida" }
        }
    }
    // Call only after server validation. Atomic native write + marker precedes
    // removal of old session; failed migration never discards the source.
    @Synchronized fun promoteValidated(token: String) {
        if (prefs.getString("sealed", null) == null && !prefs.getBoolean(migrated, false)) {
            save(token)
            check(read() == token)
            // Keep the key and all unrelated preferences. Old OAuth transactions
            // cannot be resumed by this native implementation.
            check(legacy.edit().remove("session").remove("oauth").commit())
        }
    }
    @Synchronized fun clear() {
        check(prefs.edit().remove("sealed").putBoolean(migrated, true).commit())
        check(legacy.edit().remove("session").remove("oauth").commit())
    }
}
