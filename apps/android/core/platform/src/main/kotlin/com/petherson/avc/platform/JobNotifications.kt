package com.petherson.avc.platform

import android.Manifest
import android.annotation.SuppressLint
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.NetworkType
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import androidx.work.workDataOf
import com.petherson.avc.contracts.JobEvent
import com.petherson.avc.contracts.JobEventPolicy
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.util.UUID
import java.util.concurrent.TimeUnit

/** Local opt-in and cursor for the authenticated account. No token enters WorkManager data. */
object JobNotifications {
    const val ACTION_OPEN_JOB = "com.petherson.avc.OPEN_JOB"
    private const val CHANNEL = "avc_tasks"
    private const val ACCOUNT = "account"
    private const val JOB = "job"
    private const val MAX_HISTORY = 30

    data class Target(val accountId: String, val jobId: String)
    data class Record(val jobId: String, val status: String, val occurredAt: String)
    data class Settings(val enabled: Boolean, val permission: Boolean, val persistentSession: Boolean,
                        val history: List<Record>)

    private fun key(account: String): String {
        require(account.isNotBlank() && account.length <= 128)
        return UUID.nameUUIDFromBytes("avc:notifications:$account".toByteArray(Charsets.UTF_8)).toString()
    }
    private fun prefs(context: Context, account: String) =
        context.getSharedPreferences("avc_notifications_${key(account)}", Context.MODE_PRIVATE)
    private fun manager(context: Context) = requireNotNull(context.getSystemService(NotificationManager::class.java))
    private fun workName(account: String) = "avc-task-events-${key(account)}"
    private fun tag(account: String, eventId: Long) = "avc:${key(account)}:$eventId"

    fun permission(context: Context): Boolean =
        (Build.VERSION.SDK_INT < 33 || context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED) &&
            manager(context).areNotificationsEnabled()

    private fun persistent(context: Context): Boolean = runCatching { SessionVault(context).read() != null }.getOrDefault(false)

    @Synchronized fun settings(context: Context, account: String): Settings {
        val p = prefs(context, account)
        return Settings(p.getBoolean("enabled", false), permission(context), persistent(context), history(context, account))
    }

    private fun history(context: Context, account: String): List<Record> = runCatching {
        val entries = JSONArray(prefs(context, account).getString("history", "[]") ?: "[]")
        (0 until minOf(entries.length(), MAX_HISTORY)).map { i ->
            val item = entries.getJSONObject(i)
            Record(item.getString("jobId"), item.getString("status"), item.getString("occurredAt"))
        }
    }.getOrDefault(emptyList())

    @Synchronized fun setEnabled(context: Context, account: String, enabled: Boolean): Boolean {
        val p = prefs(context, account)
        if (!enabled) {
            check(p.edit().putBoolean("enabled", false).putBoolean("active", false).commit())
            cancel(context, account)
            return true
        }
        if (!permission(context) || !persistent(context)) return false
        val edit = p.edit().putBoolean("enabled", true).putBoolean("active", true)
        if (!p.getBoolean("enabled", false)) edit.putLong("enabledAt", System.currentTimeMillis())
        check(edit.commit())
        schedule(context, account)
        return true
    }

    /** Re-enable scheduling only after successful login, with a kept session. */
    @Synchronized fun activate(context: Context, account: String) {
        val p = prefs(context, account)
        val active = p.getBoolean("enabled", false) && persistent(context)
        check(p.edit().putBoolean("active", active).commit())
        if (active) schedule(context, account) else cancel(context, account)
    }

    /** Disable before remote logout so an in-flight worker cannot post for the old session. */
    @Synchronized fun deactivate(context: Context, account: String) {
        check(prefs(context, account).edit().putBoolean("active", false).commit())
        cancel(context, account)
    }

    private fun schedule(context: Context, account: String) {
        val request = PeriodicWorkRequestBuilder<JobNotificationWorker>(15, TimeUnit.MINUTES)
            .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
            .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS)
            .setInputData(workDataOf(ACCOUNT to account))
            .build()
        WorkManager.getInstance(context).enqueueUniquePeriodicWork(workName(account), ExistingPeriodicWorkPolicy.KEEP, request)
    }

    private fun cancel(context: Context, account: String) {
        WorkManager.getInstance(context).cancelUniqueWork(workName(account))
        val prefix = "avc:${key(account)}:"
        val notifications = manager(context)
        notifications.activeNotifications.filter { it.tag?.startsWith(prefix) == true }
            .forEach { notifications.cancel(it.tag, it.id) }
    }

    @Synchronized internal fun active(context: Context, account: String): Boolean {
        val p = prefs(context, account)
        return p.getBoolean("enabled", false) && p.getBoolean("active", false)
    }

    @Synchronized internal fun cursor(context: Context, account: String): Long = prefs(context, account).getLong("cursor", 0L)

    fun target(intent: Intent?): Target? {
        if (intent?.action != ACTION_OPEN_JOB) return null
        val account = intent.getStringExtra(ACCOUNT)?.takeIf { it.isNotBlank() && it.length <= 128 } ?: return null
        val job = intent.getStringExtra(JOB)?.let(JobEventPolicy::canonicalJobId) ?: return null
        return Target(account, job)
    }

    @SuppressLint("MissingPermission") // Runtime permission is checked before notification delivery.
    @Synchronized internal fun consume(context: Context, account: String, event: JobEvent): Boolean {
        if (!active(context, account) || !permission(context)) return false
        val p = prefs(context, account)
        if (event.id <= p.getLong("cursor", 0L)) return true
        val job = JobEventPolicy.canonicalJobId(event.jobId)
        val shouldPost = job != null && JobEventPolicy.shouldNotify(event.status, event.occurredAt, p.getLong("enabledAt", Long.MAX_VALUE))
        val edit = p.edit().putLong("cursor", event.id)
        if (shouldPost && job != null) {
            val launch = context.packageManager.getLaunchIntentForPackage(context.packageName) ?: return false
            launch.action = ACTION_OPEN_JOB
            launch.data = Uri.parse("avc-notification://job/$job")
            launch.putExtra(ACCOUNT, account).putExtra(JOB, job)
            launch.addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP)
            val pending = PendingIntent.getActivity(context, event.id.hashCode(), launch,
                PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
            val notifications = manager(context)
            notifications.createNotificationChannel(NotificationChannel(CHANNEL, "Tarefas de produção", NotificationManager.IMPORTANCE_DEFAULT))
            val title = when (event.status) {
                "succeeded" -> "Etapa concluída"
                "interrupted" -> "Produção interrompida"
                else -> "Falha na produção"
            }
            val notification = Notification.Builder(context, CHANNEL)
                .setSmallIcon(android.R.drawable.stat_notify_more)
                .setContentTitle(title)
                .setContentText("Abra o Estúdio para consultar o estado da tarefa.")
                .setVisibility(Notification.VISIBILITY_SECRET)
                .setOnlyAlertOnce(true).setAutoCancel(true).setContentIntent(pending).build()
            // Stable tag avoids duplicate notification cards if the cursor write is retried.
            notifications.notify(tag(account, event.id), 1, notification)
            val records = listOf(Record(job, event.status, event.occurredAt)) + history(context, account)
            val data = JSONArray()
            records.take(MAX_HISTORY).forEach { item ->
                data.put(JSONObject().put("jobId", item.jobId).put("status", item.status).put("occurredAt", item.occurredAt))
            }
            edit.putString("history", data.toString())
        }
        check(edit.commit())
        return true
    }
}

/** The server owns processing. This worker only checks already-persisted task events. */
class JobNotificationWorker(context: Context, parameters: WorkerParameters) : CoroutineWorker(context, parameters) {
    override suspend fun doWork(): Result = withContext(Dispatchers.IO) {
        val account = inputData.getString("account")?.takeIf { it.isNotBlank() && it.length <= 128 }
            ?: return@withContext Result.failure()
        val context = applicationContext
        if (!JobNotifications.active(context, account) || !JobNotifications.permission(context)) return@withContext Result.success()
        val vault = SessionVault(context)
        val token = runCatching { vault.read() }.getOrNull() ?: return@withContext Result.success()
        // Re-read the vault for every request; never use a new account or a logged-out token.
        val api = NativeApi {
            if (JobNotifications.active(context, account)) runCatching { vault.read() }.getOrNull()?.takeIf { it == token }
            else null
        }
        try {
            if (api.account().accountId != account) return@withContext Result.success()
            repeat(4) {
                currentCoroutineContext().ensureActive()
                val after = JobNotifications.cursor(context, account)
                val page = api.events(after)
                if (!JobEventPolicy.validCursor(after, page.events.map { it.id }, page.nextCursor)) return@withContext Result.retry()
                for (event in page.events) {
                    currentCoroutineContext().ensureActive()
                    if (vault.read() != token || !JobNotifications.consume(context, account, event)) return@withContext Result.success()
                }
                if (page.events.size < 100) return@withContext Result.success()
            }
            // Bound each run to 400 events; WorkManager backs off on a large backlog.
            Result.retry()
        } catch (e: CancellationException) {
            throw e
        } catch (e: ApiFailure) {
            if (e.status in setOf(401, 403)) Result.success() else Result.retry()
        } catch (_: Exception) {
            Result.retry()
        }
    }
}
