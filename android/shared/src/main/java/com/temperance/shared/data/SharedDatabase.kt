package com.temperance.shared.data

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
    version = 1,
    exportSchema = false,
)
abstract class SharedDatabase : RoomDatabase() {
    abstract fun configDao(): ConfigDao
    abstract fun eventDao(): EventDao
    abstract fun blocklistDao(): BlocklistDao
    abstract fun specialBlockDao(): SpecialBlockDao
    abstract fun appRuleDao(): AppRuleDao

    companion object {
        fun create(context: Context, name: String = "temperance.db"): SharedDatabase =
            Room.databaseBuilder(
                context.applicationContext,
                SharedDatabase::class.java,
                name,
            )
                .fallbackToDestructiveMigration()
                .addCallback(object : RoomDatabase.Callback() {
                    override fun onDestructiveMigration(db: androidx.sqlite.db.SupportSQLiteDatabase) {
                        Log.w("SharedDatabase",
                            "Destructive migration triggered — all data was wiped. " +
                            "A proper migration should be added for the next version bump.")
                    }
                })
                .build()
    }
}
