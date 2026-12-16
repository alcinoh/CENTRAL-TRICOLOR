package br.com.centraltricolor.app.widget

import androidx.work.NetworkType
import java.io.IOException
import java.net.SocketTimeoutException
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class WidgetSyncLayerTest {

    private class InMemoryWidgetStorage : WidgetKeyValueStorage {
        private val values = LinkedHashMap<String, Any>()

        override fun getString(key: String, defaultValue: String?): String? =
            values[key] as? String ?: defaultValue

        override fun getLong(key: String, defaultValue: Long): Long =
            values[key] as? Long ?: defaultValue

        override fun getInt(key: String, defaultValue: Int): Int =
            values[key] as? Int ?: defaultValue

        override fun getBoolean(key: String, defaultValue: Boolean): Boolean =
            values[key] as? Boolean ?: defaultValue

        override fun writeBatch(block: WidgetStorageEditor.() -> Unit) {
            val editor = object : WidgetStorageEditor {
                override fun putString(key: String, value: String?) {
                    if (value == null) values.remove(key) else values[key] = value
                }

                override fun putLong(key: String, value: Long) {
                    values[key] = value
                }

                override fun putInt(key: String, value: Int) {
                    values[key] = value
                }

                override fun putBoolean(key: String, value: Boolean) {
                    values[key] = value
                }

                override fun remove(key: String) {
                    values.remove(key)
                }
            }
            editor.block()
        }
    }

    private class FakeTransport(
        private val handler: (
            endpointUrl: String,
            ifNoneMatch: String?,
            connectTimeoutMs: Int,
            readTimeoutMs: Int,
        ) -> WidgetHttpResponse,
    ) : WidgetHttpTransport {
        var lastEndpointUrl: String? = null
        var lastIfNoneMatch: String? = null
        var lastConnectTimeoutMs: Int = -1
        var lastReadTimeoutMs: Int = -1

        override fun get(
            endpointUrl: String,
            ifNoneMatch: String?,
            connectTimeoutMs: Int,
            readTimeoutMs: Int,
        ): WidgetHttpResponse {
            lastEndpointUrl = endpointUrl
            lastIfNoneMatch = ifNoneMatch
            lastConnectTimeoutMs = connectTimeoutMs
            lastReadTimeoutMs = readTimeoutMs
            return handler(endpointUrl, ifNoneMatch, connectTimeoutMs, readTimeoutMs)
        }
    }

    @Test
    fun resolveSnapshotEndpointUrl_enforcesPublicHttpsAndRejectsUnsafeUrls() {
        assertEquals(
            "https://central-tricolor-bff.onrender.com/api/widget/snapshot",
            WidgetSnapshotFetcher.resolveSnapshotEndpointUrl("https://central-tricolor-bff.onrender.com"),
        )
        assertEquals(
            "https://central-tricolor-bff.onrender.com/api/widget/snapshot",
            WidgetSnapshotFetcher.resolveSnapshotEndpointUrl("https://central-tricolor-bff.onrender.com///"),
        )

        assertNull(WidgetSnapshotFetcher.resolveSnapshotEndpointUrl(""))
        assertNull(WidgetSnapshotFetcher.resolveSnapshotEndpointUrl("   "))
        assertNull(WidgetSnapshotFetcher.resolveSnapshotEndpointUrl("http://central-tricolor-bff.onrender.com"))
        assertNull(WidgetSnapshotFetcher.resolveSnapshotEndpointUrl("https://localhost:3000"))
        assertNull(WidgetSnapshotFetcher.resolveSnapshotEndpointUrl("https://127.0.0.1"))
        assertNull(WidgetSnapshotFetcher.resolveSnapshotEndpointUrl("https://192.168.0.10"))
        assertNull(WidgetSnapshotFetcher.resolveSnapshotEndpointUrl("https://user:pass@central-tricolor-bff.onrender.com"))
        assertNull(WidgetSnapshotFetcher.resolveSnapshotEndpointUrl("https://central-tricolor-bff.onrender.com?foo=bar"))
        assertNull(WidgetSnapshotFetcher.resolveSnapshotEndpointUrl("https://central-tricolor-bff.onrender.com#frag"))
    }

    @Test
    fun sync200Then304_persistsSnapshotSendsIfNoneMatchAndPreservesCache() {
        val store = WidgetSnapshotStore(InMemoryWidgetStorage())
        var nowMs = 1_766_000_000_000L
        var callCount = 0

        val transport = FakeTransport { _, _, _, _ ->
            callCount += 1
            if (callCount == 1) {
                WidgetHttpResponse(
                    statusCode = 200,
                    body = WidgetSnapshotParserTest.REALISTIC_V2_SNAPSHOT_JSON,
                    etag = """W/"ct-v2-abc123"""",
                )
            } else {
                WidgetHttpResponse(
                    statusCode = 304,
                    body = null,
                    etag = """W/"ct-v2-abc123"""",
                )
            }
        }

        val fetcher = WidgetSnapshotFetcher(
            apiBaseUrl = "https://central-tricolor-bff.onrender.com",
            transport = transport,
        )
        val coordinator = WidgetSyncCoordinator(fetcher = fetcher, store = store, clockEpochMs = { nowMs })

        // First call -> HTTP 200
        val firstOutcome = coordinator.syncNow()
        assertEquals(WidgetSyncStatus.UPDATED, firstOutcome.status)
        assertFalse(firstOutcome.shouldRetry)
        assertTrue(firstOutcome.updatedSnapshot)
        assertEquals("https://central-tricolor-bff.onrender.com/api/widget/snapshot", transport.lastEndpointUrl)
        assertNull(transport.lastIfNoneMatch)
        assertEquals(25_000, transport.lastConnectTimeoutMs)
        assertEquals(25_000, transport.lastReadTimeoutMs)

        val stateAfter200 = store.loadState()
        assertNotNull(stateAfter200.snapshot)
        assertEquals("""W/"ct-v2-abc123"""", stateAfter200.etag)
        assertEquals(nowMs, stateAfter200.lastSyncedAtEpochMs)

        // Second call -> HTTP 304 with If-None-Match
        nowMs += 900_000L
        val secondOutcome = coordinator.syncNow()
        assertEquals(WidgetSyncStatus.NOT_MODIFIED, secondOutcome.status)
        assertFalse(secondOutcome.shouldRetry)
        assertFalse(secondOutcome.updatedSnapshot)
        assertEquals("""W/"ct-v2-abc123"""", transport.lastIfNoneMatch)

        val stateAfter304 = store.loadState()
        assertNotNull(stateAfter304.snapshot)
        assertEquals("São Paulo × Quixadá", stateAfter304.snapshot!!.nextMatch?.label)
        assertEquals(nowMs, stateAfter304.lastSyncedAtEpochMs)
        assertNull(stateAfter304.lastErrorMessage)
    }

    @Test
    fun connectionTimeoutAndRender503AndInvalidJson_preserveLastValidSnapshot() {
        val store = WidgetSnapshotStore(InMemoryWidgetStorage())
        val initialSnapshot = WidgetSnapshotParser.parse(WidgetSnapshotParserTest.REALISTIC_V2_SNAPSHOT_JSON)!!
        store.saveValidSnapshot(
            rawJson = WidgetSnapshotParserTest.REALISTIC_V2_SNAPSHOT_JSON,
            snapshot = initialSnapshot,
            etag = """W/"ct-v2-valid"""",
            syncedAtEpochMs = 1_000_000L,
        )

        // 1. Timeout / offline IOException
        val timeoutCoordinator = WidgetSyncCoordinator(
            fetcher = WidgetSnapshotFetcher(
                apiBaseUrl = "https://central-tricolor-bff.onrender.com",
                transport = FakeTransport { _, _, _, _ -> throw SocketTimeoutException("timeout") },
            ),
            store = store,
            clockEpochMs = { 2_000_000L },
        )
        val timeoutOutcome = timeoutCoordinator.syncNow()
        assertEquals(WidgetSyncStatus.PRESERVED_CACHE_OFFLINE, timeoutOutcome.status)
        assertTrue(timeoutOutcome.shouldRetry)
        assertNotNull(store.loadState().snapshot)
        assertEquals("""W/"ct-v2-valid"""", store.loadState().etag)
        assertEquals(1_000_000L, store.loadState().lastSyncedAtEpochMs)

        // 2. Render unavailable (HTTP 503)
        val render503Coordinator = WidgetSyncCoordinator(
            fetcher = WidgetSnapshotFetcher(
                apiBaseUrl = "https://central-tricolor-bff.onrender.com",
                transport = FakeTransport { _, _, _, _ ->
                    WidgetHttpResponse(statusCode = 503, body = """{"status":"unavailable"}""", etag = null)
                },
            ),
            store = store,
            clockEpochMs = { 3_000_000L },
        )
        val outageOutcome = render503Coordinator.syncNow()
        assertEquals(WidgetSyncStatus.PRESERVED_CACHE_ERROR, outageOutcome.status)
        assertTrue(outageOutcome.shouldRetry)
        assertEquals("São Paulo × Quixadá", store.loadState().snapshot?.nextMatch?.label)

        // 3. Invalid JSON on HTTP 200 MUST NOT wipe cached snapshot
        val badJsonCoordinator = WidgetSyncCoordinator(
            fetcher = WidgetSnapshotFetcher(
                apiBaseUrl = "https://central-tricolor-bff.onrender.com",
                transport = FakeTransport { _, _, _, _ ->
                    WidgetHttpResponse(statusCode = 200, body = "{corrupted", etag = """W/"bad"""")
                },
            ),
            store = store,
            clockEpochMs = { 4_000_000L },
        )
        val badJsonOutcome = badJsonCoordinator.syncNow()
        assertEquals(WidgetSyncStatus.PRESERVED_CACHE_ERROR, badJsonOutcome.status)
        assertFalse(badJsonOutcome.shouldRetry)
        assertEquals("São Paulo × Quixadá", store.loadState().snapshot?.nextMatch?.label)
        assertEquals("""W/"ct-v2-valid"""", store.loadState().etag)

        // 4. General network IOException with empty cache -> UNAVAILABLE_NO_CACHE
        val emptyStore = WidgetSnapshotStore(InMemoryWidgetStorage())
        val offlineNoCache = WidgetSyncCoordinator(
            fetcher = WidgetSnapshotFetcher(
                apiBaseUrl = "https://central-tricolor-bff.onrender.com",
                transport = FakeTransport { _, _, _, _ -> throw IOException("No network") },
            ),
            store = emptyStore,
            clockEpochMs = { 5_000_000L },
        ).syncNow()
        assertEquals(WidgetSyncStatus.UNAVAILABLE_NO_CACHE, offlineNoCache.status)
        assertTrue(offlineNoCache.shouldRetry)
        assertNull(emptyStore.loadState().snapshot)
    }

    @Test
    fun preferencesAndScheduler_enforceMinimum15MinutesAndConnectedNetwork() {
        val store = WidgetSnapshotStore(InMemoryWidgetStorage())
        val saved = store.savePreferences(
            WidgetPreferences(
                theme = "oled-black",
                showBroadcastSlot = false,
                showStandingsSlot = true,
                refreshIntervalMinutes = 5,
            )
        )
        assertEquals(WidgetPreferences.THEME_OLED_BLACK, saved.theme)
        assertEquals(15, saved.refreshIntervalMinutes)
        assertEquals(saved, store.loadPreferences())

        // Scheduler enforces 15-minute Android minimum and allows manual mode (0 -> null)
        assertNull(WidgetSyncScheduler.computeEffectivePeriodicIntervalMinutes(0))
        assertNull(WidgetSyncScheduler.computeEffectivePeriodicIntervalMinutes(-5))
        assertEquals(15L, WidgetSyncScheduler.computeEffectivePeriodicIntervalMinutes(5))
        assertEquals(15L, WidgetSyncScheduler.computeEffectivePeriodicIntervalMinutes(14))
        assertEquals(15L, WidgetSyncScheduler.computeEffectivePeriodicIntervalMinutes(15))
        assertEquals(30L, WidgetSyncScheduler.computeEffectivePeriodicIntervalMinutes(30))

        assertEquals(
            NetworkType.CONNECTED,
            WidgetSyncScheduler.buildConnectedConstraints().requiredNetworkType,
        )
        assertNull(WidgetSyncScheduler.buildPeriodicWorkRequest(0))
        assertNotNull(WidgetSyncScheduler.buildPeriodicWorkRequest(5))
        assertNotNull(WidgetSyncScheduler.buildPeriodicWorkRequest(30))
        assertNotNull(WidgetSyncScheduler.buildImmediateWorkRequest())
    }
}
