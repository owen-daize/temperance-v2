package com.temperance.shared.data

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import kotlinx.coroutines.flow.Flow

@Dao
interface ConfigDao {
    @Query("SELECT value FROM config WHERE `key` = :key")
    suspend fun get(key: String): String?

    @Query("SELECT value FROM config WHERE `key` = :key")
    fun observe(key: String): Flow<String?>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun set(entry: ConfigEntry)

    @Query("DELETE FROM config WHERE `key` = :key")
    suspend fun delete(key: String)
}

@Dao
interface EventDao {
    @Insert
    suspend fun insert(event: EventRow): Long

    @Query("SELECT * FROM events ORDER BY timestamp DESC LIMIT :limit")
    fun recent(limit: Int = 200): Flow<List<EventRow>>

    @Query("DELETE FROM events WHERE timestamp < :cutoff")
    suspend fun purgeOlderThan(cutoff: Long)
}

@Dao
interface BlocklistDao {
    @Query("SELECT * FROM blocklist WHERE enabled = 1")
    fun activeEntries(): Flow<List<BlocklistEntry>>

    @Query("SELECT * FROM blocklist WHERE enabled = 1 AND kind = :kind")
    suspend fun activeOfKind(kind: String): List<BlocklistEntry>

    @Query("SELECT * FROM blocklist WHERE kind = :kind")
    fun entriesOfKind(kind: String): Flow<List<BlocklistEntry>>

    @Insert(onConflict = OnConflictStrategy.IGNORE)
    suspend fun insert(entry: BlocklistEntry): Long

    @Query("UPDATE blocklist SET enabled = :enabled WHERE id = :id")
    suspend fun setEnabled(id: Long, enabled: Boolean)

    @Query("DELETE FROM blocklist WHERE id = :id")
    suspend fun delete(id: Long)

    @Query("DELETE FROM blocklist WHERE kind = :kind AND value = :value")
    suspend fun deleteByKindAndValue(kind: String, value: String)
}

@Dao
interface SpecialBlockDao {
    @Query("SELECT * FROM special_blocks")
    fun all(): Flow<List<SpecialBlockEntry>>

    @Query("SELECT * FROM special_blocks WHERE protocol = :protocol")
    suspend fun get(protocol: String): SpecialBlockEntry?

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsert(entry: SpecialBlockEntry)
}

@Dao
interface AppRuleDao {
    @Query("SELECT * FROM app_rules")
    fun all(): Flow<List<AppRule>>

    @Query("SELECT * FROM app_rules WHERE packageName = :pkg")
    suspend fun get(pkg: String): AppRule?

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsert(rule: AppRule)

    @Query("DELETE FROM app_rules WHERE packageName = :pkg")
    suspend fun delete(pkg: String)
}
