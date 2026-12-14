package com.petherson.avc.platform
import android.content.Context
import androidx.datastore.preferences.core.booleanPreferencesKey
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.preferencesDataStore
import androidx.room.*
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map
private val Context.avcPreferences by preferencesDataStore("avc_native_preferences")
class LocalPreferences(private val context: Context) {
    private val capture = booleanPreferencesKey("allow_screen_capture")
    // APK 31 opt-in is device-local. Do not erase or overwrite legacy preferences.
    private val oldCapture = context.getSharedPreferences("avc_screen_privacy", Context.MODE_PRIVATE)
    val allowCapture: Flow<Boolean> = context.avcPreferences.data.map { it[capture] ?: oldCapture.getBoolean("allow_screen_capture", false) }
    suspend fun setAllowCapture(value: Boolean) { context.avcPreferences.edit { it[capture] = value } }
}
@Entity(tableName = "job_index", primaryKeys = ["accountId", "jobId"])
data class JobIndex(val accountId: String, val jobId: String, val status: String, val updatedAt: String?)
@Dao interface JobIndexDao {
    @Query("SELECT * FROM job_index WHERE accountId = :accountId ORDER BY updatedAt DESC")
    fun observe(accountId: String): Flow<List<JobIndex>>
    @Insert(onConflict = OnConflictStrategy.REPLACE) suspend fun upsert(rows: List<JobIndex>)
    @Query("DELETE FROM job_index WHERE accountId = :accountId") suspend fun clear(accountId: String)
}
@Database(entities = [JobIndex::class], version = 1, exportSchema = false)
abstract class LocalDatabase : RoomDatabase() {
    abstract fun jobs(): JobIndexDao
    companion object {
        fun open(context: Context) = Room.databaseBuilder(context.applicationContext,
            LocalDatabase::class.java, "avc-native-index.db").build()
    }
}
