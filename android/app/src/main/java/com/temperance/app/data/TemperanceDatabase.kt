package com.temperance.app.data

import android.content.Context
import android.util.Log
import androidx.room.Database
import androidx.room.Room
import androidx.room.RoomDatabase

@Database(
    entities = [
        ConfigEntry::class,
        EventRow::class,
        BlocklistEntry::class,
        SpecialBlockEntry::class,
        AppRule::class,
    ],
    version = 3,
    exportSchema = true,
)
abstract class TemperanceDatabase : RoomDatabase() {
    abstract fun configDao(): ConfigDao
    abstract fun eventDao(): EventDao
    abstract fun blocklistDao(): BlocklistDao
    abstract fun specialBlockDao(): SpecialBlockDao
    abstract fun appRuleDao(): AppRuleDao

    companion object {
        private val MIGRATION_2_3 = object : androidx.room.migration.Migration(2, 3) {
            override fun migrate(db: androidx.sqlite.db.SupportSQLiteDatabase) {
                db.execSQL("CREATE INDEX IF NOT EXISTS index_events_timestamp ON events(timestamp)")
                db.execSQL("CREATE INDEX IF NOT EXISTS index_events_severity_timestamp ON events(severity, timestamp)")
            }
        }

        fun create(context: Context): TemperanceDatabase =
            Room.databaseBuilder(
                context.applicationContext,
                TemperanceDatabase::class.java,
                "temperance.db",
            )
                .addMigrations(MIGRATION_2_3)
                .fallbackToDestructiveMigration()
                .addCallback(object : RoomDatabase.Callback() {
                    override fun onDestructiveMigration(db: androidx.sqlite.db.SupportSQLiteDatabase) {
                        Log.w("TemperanceDatabase",
                            "Destructive migration triggered — all data was wiped. " +
                            "A proper migration should be added for the next version bump.")
                    }
                })
                .build()
    }
}
