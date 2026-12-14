package com.petherson.avc.platform
import android.content.Context
import androidx.room.*
import kotlinx.coroutines.flow.Flow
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
