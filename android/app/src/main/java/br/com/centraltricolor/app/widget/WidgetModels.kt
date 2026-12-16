package br.com.centraltricolor.app.widget

/**
 * Modelos imutáveis da camada nativa de dados do widget CENTRAL TRICOLOR.
 * Alinhados ao contrato schemaVersion "2.0" do endpoint HTTPS /api/widget/snapshot.
 */
data class WidgetMatchSummary(
    val fixtureId: Int?,
    val status: String,
    val label: String,
    val homeTeam: String?,
    val awayTeam: String?,
    val homeScore: Int?,
    val awayScore: Int?,
    val scoreLabel: String?,
    val competition: String?,
    val round: String?,
    val kickoffIso: String?,
    val venueLabel: String?,
    val statusLabel: String?,
    val isSpfcHome: Boolean?,
    val confirmationLevel: String? = null,
    val squadCategory: String? = null,
    val broadcastLabel: String? = null,
    val broadcastDistribution: String? = null,
    val sourceLabel: String? = null,
)

data class WidgetLiveMatch(
    val isActive: Boolean,
    val status: String,
    val summaryLabel: String,
    val fixture: WidgetMatchSummary?,
    val detailsLimited: Boolean,
)

data class WidgetStandingsSummary(
    val status: String,
    val leagueName: String?,
    val season: Int?,
    val position: Int?,
    val points: Int?,
    val played: Int?,
    val label: String,
)

data class WidgetAgenda2027Summary(
    val nextConfirmedMatch: WidgetMatchSummary?,
    val nextProfessionalMatch: WidgetMatchSummary?,
    val nextSub20Match: WidgetMatchSummary?,
    val confirmedCount: Int,
    val partialCount: Int,
    val competitionsCount: Int,
)

data class WidgetMeta(
    val fromCache: Boolean,
    val preservedLastValid: Boolean,
    val recommendedRefreshSeconds: Int,
)

data class WidgetSnapshotV2(
    val schemaVersion: String,
    val clubCode: String,
    val clubName: String,
    val dataStatus: String,
    val seasonPhase: String,
    val seasonPhaseLabel: String,
    val season: Int?,
    val isSeasonEnded: Boolean?,
    val updatedAtIso: String?,
    val liveMatch: WidgetLiveMatch,
    val nextMatch: WidgetMatchSummary?,
    val lastResult: WidgetMatchSummary?,
    val standingsSummary: WidgetStandingsSummary,
    val agenda2027Summary: WidgetAgenda2027Summary?,
    val meta: WidgetMeta,
    val deepLinks: Map<String, String>,
)

data class WidgetPreferences(
    val theme: String = THEME_TRICOLOR_DARK,
    val showBroadcastSlot: Boolean = true,
    val showStandingsSlot: Boolean = true,
    val refreshIntervalMinutes: Int = DEFAULT_REFRESH_INTERVAL_MINUTES,
) {
    companion object {
        const val THEME_TRICOLOR_DARK = "tricolor-dark"
        const val THEME_OLED_BLACK = "oled-black"
        const val DEFAULT_REFRESH_INTERVAL_MINUTES = 15
        const val MINIMUM_PERIODIC_INTERVAL_MINUTES = 15
        const val MANUAL_REFRESH_INTERVAL_MINUTES = 0

        fun sanitizeTheme(raw: String?): String {
            return when (raw?.trim()?.lowercase()) {
                THEME_OLED_BLACK -> THEME_OLED_BLACK
                else -> THEME_TRICOLOR_DARK
            }
        }

        fun sanitizeRefreshIntervalMinutes(raw: Int): Int {
            return when {
                raw <= 0 -> MANUAL_REFRESH_INTERVAL_MINUTES
                raw < MINIMUM_PERIODIC_INTERVAL_MINUTES -> MINIMUM_PERIODIC_INTERVAL_MINUTES
                else -> raw
            }
        }
    }
}

enum class WidgetSyncStatus {
    IDLE,
    UPDATED,
    NOT_MODIFIED,
    PRESERVED_CACHE_OFFLINE,
    PRESERVED_CACHE_ERROR,
    UNAVAILABLE_NO_CACHE,
}

data class WidgetStoredState(
    val snapshot: WidgetSnapshotV2?,
    val rawSnapshotJson: String?,
    val etag: String?,
    val lastSyncedAtEpochMs: Long?,
    val lastAttemptAtEpochMs: Long?,
    val lastSyncStatus: WidgetSyncStatus,
    val lastErrorMessage: String?,
    val preferences: WidgetPreferences,
)

sealed class WidgetFetchResult {
    data class Success200(
        val rawJson: String,
        val snapshot: WidgetSnapshotV2,
        val etag: String?,
    ) : WidgetFetchResult()

    data class NotModified304(
        val etag: String?,
    ) : WidgetFetchResult()

    data class HttpError(
        val statusCode: Int,
        val message: String,
    ) : WidgetFetchResult()

    data class InvalidPayload(
        val reason: String,
    ) : WidgetFetchResult()

    data class NetworkError(
        val reason: String,
        val isTimeout: Boolean,
    ) : WidgetFetchResult()

    data class MisconfiguredUrl(
        val reason: String,
    ) : WidgetFetchResult()
}
