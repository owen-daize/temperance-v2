package com.temperance.shared

import com.temperance.shared.data.ConfigRepository

/**
 * Singleton that both Temperance and Dominion initialize in their
 * Application.onCreate(). Provides access to the shared config
 * without coupling to a specific Application subclass.
 */
object SharedApp {
    lateinit var config: ConfigRepository
        private set

    fun init(config: ConfigRepository) {
        this.config = config
    }
}
