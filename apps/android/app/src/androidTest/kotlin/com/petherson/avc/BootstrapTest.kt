package com.petherson.avc
import android.content.Context
import android.view.WindowManager
import androidx.test.ext.junit.rules.ActivityScenarioRule
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import com.petherson.avc.platform.SessionVault
import org.junit.Assert.*
import kotlinx.coroutines.flow.first
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
@RunWith(AndroidJUnit4::class)
class BootstrapTest {
    @get:Rule val activity = ActivityScenarioRule(MainActivity::class.java)
    @Test fun defaultProtectionAndIsolatedPreview() {
        activity.scenario.onActivity {
            assertTrue((it.window.attributes.flags and WindowManager.LayoutParams.FLAG_SECURE) != 0)
            assertEquals("com.petherson.avc.nativepreview", it.packageName)
        }
    }
    @Test fun capturePolicyFailsClosed() {
        activity.scenario.onActivity {
            val policy = com.petherson.avc.platform.CaptureWindow(it.window)
            fun secure() = (it.window.attributes.flags and WindowManager.LayoutParams.FLAG_SECURE) != 0
            policy.setForeground(true)
            policy.setSensitive(false)
            assertTrue(secure())
            policy.setPreference(true)
            assertFalse(secure())
            policy.setSensitive(true)
            assertTrue(secure())
            policy.setSensitive(false)
            assertFalse(secure())
            policy.setForeground(false)
            assertTrue(secure())
        }
    }
    @Test fun actualAndroidKeystoreRoundTrip() {
        val context = InstrumentationRegistry.getInstrumentation().targetContext
        val vault = SessionVault(context)
        try {
            vault.save("fixture-session-abcdefghijklmnopqrstuvwxyz")
            assertEquals("fixture-session-abcdefghijklmnopqrstuvwxyz", vault.read())
            assertFalse(context.getSharedPreferences("avc_native_session_v1", Context.MODE_PRIVATE)
                .getString("sealed", "").orEmpty().contains("fixture-session-abcdefghijklmnopqrstuvwxyz"))
        } finally { vault.clear() }
        assertNull(vault.read())
    }
    @Test fun legacySessionPromotionAndLogoutNeverResurrect() {
        val context = InstrumentationRegistry.getInstrumentation().targetContext
        val legacy = context.getSharedPreferences("avc_vault", Context.MODE_PRIVATE)
        val native = context.getSharedPreferences("avc_native_session_v1", Context.MODE_PRIVATE)
        val ks = java.security.KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        val alias = "avc.session.v1"
        // This instrumentation runs only in the isolated preview package.
        assertEquals("com.petherson.avc.nativepreview", context.packageName)
        val generator = javax.crypto.KeyGenerator.getInstance("AES", "AndroidKeyStore")
        generator.init(android.security.keystore.KeyGenParameterSpec.Builder(alias,
            android.security.keystore.KeyProperties.PURPOSE_ENCRYPT or android.security.keystore.KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes("GCM").setEncryptionPaddings("NoPadding").setKeySize(256).build())
        val key = generator.generateKey()
        val token = "legacy-fixture-abcdefghijklmnopqrstuvwxyz"
        val cipher = javax.crypto.Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(javax.crypto.Cipher.ENCRYPT_MODE, key)
        cipher.updateAAD("session".toByteArray(Charsets.UTF_8))
        val encoded = android.util.Base64.encodeToString(cipher.iv, android.util.Base64.NO_WRAP) + ":" +
            android.util.Base64.encodeToString(cipher.doFinal(token.toByteArray(Charsets.UTF_8)), android.util.Base64.NO_WRAP)
        try {
            native.edit().clear().commit()
            legacy.edit().putString("session", encoded).putString("unrelated", "preserve").commit()
            val vault = SessionVault(context)
            assertEquals(token, vault.read())
            assertEquals(encoded, legacy.getString("session", null))
            // Fixture stands in for server-confirmed session, not a live auth request.
            vault.promoteValidated(token)
            assertEquals(token, vault.read())
            assertNull(legacy.getString("session", null))
            assertEquals("preserve", legacy.getString("unrelated", null))
            vault.clear()
            legacy.edit().putString("session", encoded).commit()
            assertNull(vault.read())
        } finally {
            native.edit().clear().commit()
            legacy.edit().clear().commit()
            ks.deleteEntry(alias)
        }
    }
    @Test fun legacyCapturePreferenceAndNativeOverride() = kotlinx.coroutines.runBlocking {
        val context = InstrumentationRegistry.getInstrumentation().targetContext
        val legacy = context.getSharedPreferences("avc_screen_privacy", Context.MODE_PRIVATE)
        legacy.edit().putBoolean("allow_screen_capture", true).commit()
        val preferences = com.petherson.avc.platform.LocalPreferences(context)
        try {
            assertTrue(preferences.allowCapture.first())
            preferences.setAllowCapture(false)
            assertFalse(preferences.allowCapture.first())
            assertTrue(legacy.getBoolean("allow_screen_capture", false))
        } finally { legacy.edit().remove("allow_screen_capture").commit() }
    }
}
