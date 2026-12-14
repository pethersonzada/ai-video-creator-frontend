package com.petherson.avc
import android.content.Context
import android.view.WindowManager
import androidx.test.ext.junit.rules.ActivityScenarioRule
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import com.petherson.avc.platform.SessionVault
import org.junit.Assert.*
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
            vault.save("fixture-session-not-real")
            assertEquals("fixture-session-not-real", vault.read())
            assertFalse(context.getSharedPreferences("avc_native_session_v1", Context.MODE_PRIVATE)
                .getString("sealed", "").orEmpty().contains("fixture-session-not-real"))
        } finally { vault.clear() }
        assertNull(vault.read())
    }
}
