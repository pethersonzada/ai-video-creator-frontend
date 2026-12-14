package com.petherson.avc.platform
import android.app.Activity
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.content.pm.PackageInstaller
import android.os.Bundle
import android.view.WindowManager

/** Non-exported system installer callback, also accepts the legacy explicit activity alias. */
class NativeUpdateStatusActivity : Activity() {
    @Suppress("DEPRECATION")
    override fun onCreate(state: Bundle?) {
        window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
        super.onCreate(state)
        try {
            val p = getSharedPreferences("avc_updates_v1",MODE_PRIVATE)
            val id = intent.getIntExtra("sessionId",-1)
            if (intent.action != "com.petherson.avc.UPDATE_STATUS" || id < 0 || id != p.getInt("pendingSession",-1)) return
            val status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS,PackageInstaller.STATUS_FAILURE)
            if (status == PackageInstaller.STATUS_PENDING_USER_ACTION) {
                val confirm = intent.getParcelableExtra<Intent>(Intent.EXTRA_INTENT)
                val target = confirm?.resolveActivityInfo(packageManager,0)
                if (confirm != null && target != null &&
                    (target.applicationInfo.flags and ApplicationInfo.FLAG_SYSTEM) != 0) {
                    startActivity(confirm)
                }
            } else {
                val edit = p.edit().remove("pendingSession")
                if (status != PackageInstaller.STATUS_SUCCESS) edit.remove("pendingCode").remove("pendingVersion")
                edit.commit()
            }
        } finally { finish() }
    }
}
