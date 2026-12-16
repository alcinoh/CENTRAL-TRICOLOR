package br.com.centraltricolor.app.widget

import android.content.Context
import android.content.SharedPreferences

/**
 * Abstração leve de chave-valor para permitir persistência real via SharedPreferences no Android
 * e testes determinísticos em JVM sem mocks de framework.
 */
interface WidgetKeyValueStorage {
    fun getString(key: String, defaultValue: String? = null): String?
    fun getLong(key: String, defaultValue: Long = -1L): Long
    fun getInt(key: String, defaultValue: Int = 0): Int
    fun getBoolean(key: String, defaultValue: Boolean = false): Boolean
    fun writeBatch(block: WidgetStorageEditor.() -> Unit)
}

interface WidgetStorageEditor {
    fun putString(key: String, value: String?)
    fun putLong(key: String, value: Long)
    fun putInt(key: String, value: Int)
    fun putBoolean(key: String, value: Boolean)
    fun remove(key: String)
}

class SharedPreferencesWidgetStorage(
    private val prefs: SharedPreferences,
) : WidgetKeyValueStorage {

    constructor(context: Context) : this(
        context.applicationContext.getSharedPreferences(PREFS_FILE_NAME, Context.MODE_PRIVATE)
    )

    override fun getString(key: String, defaultValue: String?): String? =
        prefs.getString(key, defaultValue)

    override fun getLong(key: String, defaultValue: Long): Long =
        prefs.getLong(key, defaultValue)

    override fun getInt(key: String, defaultValue: Int): Int =
        prefs.getInt(key, defaultValue)

    override fun getBoolean(key: String, defaultValue: Boolean): Boolean =
        prefs.getBoolean(key, defaultValue)

    override fun writeBatch(block: WidgetStorageEditor.() -> Unit) {
        val editor = prefs.edit()
        val adapter = object : WidgetStorageEditor {
            override fun putString(key: String, value: String?) {
                if (value == null) editor.remove(key) else editor.putString(key, value)
            }

            override fun putLong(key: String, value: Long) {
                editor.putLong(key, value)
            }

            override fun putInt(key: String, value: Int) {
                editor.putInt(key, value)
            }

            override fun putBoolean(key: String, value: Boolean) {
                editor.putBoolean(key, value)
            }

            override fun remove(key: String) {
                editor.remove(key)
            }
        }
        adapter.block()
        editor.apply()
    }

    companion object {
        const val PREFS_FILE_NAME = "central_tricolor_widget_store_v1"
    }
}

/**
 * Armazenamento local persistente do snapshot v2.0, ETag, metadados de sincronização e preferências.
 * Regra invariante: falhas transitórias, HTTP 304 ou JSON inválido NUNCA apagam o último snapshot válido.
 */
class WidgetSnapshotStore(
    private val storage: WidgetKeyValueStorage,
) {
    constructor(context: Context) : this(SharedPreferencesWidgetStorage(context))

    fun loadState(): WidgetStoredState {
        val rawJson = storage.getString(KEY_SNAPSHOT_JSON)
        val parsedSnapshot = WidgetSnapshotParser.parse(rawJson)
        val validRawJson = if (parsedSnapshot != null) rawJson else null

        val etag = storage.getString(KEY_ETAG)?.trim()?.takeIf { it.isNotEmpty() }
        val lastSynced = storage.getLong(KEY_LAST_SYNCED_EPOCH_MS, -1L).takeIf { it > 0L }
        val lastAttempt = storage.getLong(KEY_LAST_ATTEMPT_EPOCH_MS, -1L).takeIf { it > 0L }
        val rawStatus = storage.getString(KEY_LAST_SYNC_STATUS)
        val status = parseSyncStatus(rawStatus)
        val lastError = storage.getString(KEY_LAST_ERROR_MESSAGE)?.trim()?.takeIf { it.isNotEmpty() }

        return WidgetStoredState(
            snapshot = parsedSnapshot,
            rawSnapshotJson = validRawJson,
            etag = etag,
            lastSyncedAtEpochMs = lastSynced,
            lastAttemptAtEpochMs = lastAttempt,
            lastSyncStatus = status,
            lastErrorMessage = lastError,
            preferences = loadPreferences(),
        )
    }

    fun getCachedEtag(): String? {
        // Só envia If-None-Match se houver snapshot válido salvo localmente.
        val rawJson = storage.getString(KEY_SNAPSHOT_JSON)
        if (WidgetSnapshotParser.parse(rawJson) == null) {
            return null
        }
        return storage.getString(KEY_ETAG)?.trim()?.takeIf { it.isNotEmpty() }
    }

    fun hasValidSnapshot(): Boolean {
        val rawJson = storage.getString(KEY_SNAPSHOT_JSON)
        return WidgetSnapshotParser.parse(rawJson) != null
    }

    fun saveValidSnapshot(
        rawJson: String,
        snapshot: WidgetSnapshotV2,
        etag: String?,
        syncedAtEpochMs: Long,
    ): Boolean {
        if (snapshot.schemaVersion != WidgetSnapshotParser.SUPPORTED_SCHEMA_VERSION) {
            return false
        }
        val cleanEtag = etag?.trim()?.takeIf { it.isNotEmpty() }
        storage.writeBatch {
            putString(KEY_SNAPSHOT_JSON, rawJson)
            if (cleanEtag != null) {
                putString(KEY_ETAG, cleanEtag)
            } else {
                remove(KEY_ETAG)
            }
            putLong(KEY_LAST_SYNCED_EPOCH_MS, syncedAtEpochMs)
            putLong(KEY_LAST_ATTEMPT_EPOCH_MS, syncedAtEpochMs)
            putString(KEY_LAST_SYNC_STATUS, WidgetSyncStatus.UPDATED.name)
            remove(KEY_LAST_ERROR_MESSAGE)
        }
        return true
    }

    fun recordNotModified(
        etag: String?,
        checkedAtEpochMs: Long,
    ) {
        val cleanEtag = etag?.trim()?.takeIf { it.isNotEmpty() }
        storage.writeBatch {
            if (cleanEtag != null) {
                putString(KEY_ETAG, cleanEtag)
            }
            putLong(KEY_LAST_SYNCED_EPOCH_MS, checkedAtEpochMs)
            putLong(KEY_LAST_ATTEMPT_EPOCH_MS, checkedAtEpochMs)
            putString(KEY_LAST_SYNC_STATUS, WidgetSyncStatus.NOT_MODIFIED.name)
            remove(KEY_LAST_ERROR_MESSAGE)
        }
    }

    fun recordFailurePreservingCache(
        isNetworkError: Boolean,
        errorMessage: String,
        attemptAtEpochMs: Long,
    ): WidgetSyncStatus {
        val hasCache = hasValidSnapshot()
        val resolvedStatus = when {
            !hasCache -> WidgetSyncStatus.UNAVAILABLE_NO_CACHE
            isNetworkError -> WidgetSyncStatus.PRESERVED_CACHE_OFFLINE
            else -> WidgetSyncStatus.PRESERVED_CACHE_ERROR
        }
        val safeError = errorMessage.trim().take(MAX_ERROR_LENGTH)

        // Nunca toca em KEY_SNAPSHOT_JSON nem em KEY_ETAG: último snapshot válido permanece intacto.
        storage.writeBatch {
            putLong(KEY_LAST_ATTEMPT_EPOCH_MS, attemptAtEpochMs)
            putString(KEY_LAST_SYNC_STATUS, resolvedStatus.name)
            putString(KEY_LAST_ERROR_MESSAGE, safeError)
        }
        return resolvedStatus
    }

    fun loadPreferences(): WidgetPreferences {
        val theme = WidgetPreferences.sanitizeTheme(
            storage.getString(KEY_PREF_THEME, WidgetPreferences.THEME_TRICOLOR_DARK)
        )
        val showBroadcast = storage.getBoolean(KEY_PREF_SHOW_BROADCAST, true)
        val showStandings = storage.getBoolean(KEY_PREF_SHOW_STANDINGS, true)
        val interval = WidgetPreferences.sanitizeRefreshIntervalMinutes(
            storage.getInt(
                KEY_PREF_REFRESH_INTERVAL_MINUTES,
                WidgetPreferences.DEFAULT_REFRESH_INTERVAL_MINUTES,
            )
        )
        return WidgetPreferences(
            theme = theme,
            showBroadcastSlot = showBroadcast,
            showStandingsSlot = showStandings,
            refreshIntervalMinutes = interval,
        )
    }

    fun savePreferences(preferences: WidgetPreferences): WidgetPreferences {
        val sanitized = WidgetPreferences(
            theme = WidgetPreferences.sanitizeTheme(preferences.theme),
            showBroadcastSlot = preferences.showBroadcastSlot,
            showStandingsSlot = preferences.showStandingsSlot,
            refreshIntervalMinutes = WidgetPreferences.sanitizeRefreshIntervalMinutes(
                preferences.refreshIntervalMinutes
            ),
        )
        storage.writeBatch {
            putString(KEY_PREF_THEME, sanitized.theme)
            putBoolean(KEY_PREF_SHOW_BROADCAST, sanitized.showBroadcastSlot)
            putBoolean(KEY_PREF_SHOW_STANDINGS, sanitized.showStandingsSlot)
            putInt(KEY_PREF_REFRESH_INTERVAL_MINUTES, sanitized.refreshIntervalMinutes)
        }
        return sanitized
    }

    private fun parseSyncStatus(raw: String?): WidgetSyncStatus {
        if (raw.isNullOrBlank()) {
            return WidgetSyncStatus.IDLE
        }
        return try {
            WidgetSyncStatus.valueOf(raw)
        } catch (_: IllegalArgumentException) {
            WidgetSyncStatus.IDLE
        }
    }

    companion object {
        private const val KEY_SNAPSHOT_JSON = "snapshot_v2_json"
        private const val KEY_ETAG = "snapshot_v2_etag"
        private const val KEY_LAST_SYNCED_EPOCH_MS = "last_synced_epoch_ms"
        private const val KEY_LAST_ATTEMPT_EPOCH_MS = "last_attempt_epoch_ms"
        private const val KEY_LAST_SYNC_STATUS = "last_sync_status"
        private const val KEY_LAST_ERROR_MESSAGE = "last_error_message"

        private const val KEY_PREF_THEME = "pref_theme"
        private const val KEY_PREF_SHOW_BROADCAST = "pref_show_broadcast"
        private const val KEY_PREF_SHOW_STANDINGS = "pref_show_standings"
        private const val KEY_PREF_REFRESH_INTERVAL_MINUTES = "pref_refresh_interval_minutes"

        private const val MAX_ERROR_LENGTH = 180
    }
}
