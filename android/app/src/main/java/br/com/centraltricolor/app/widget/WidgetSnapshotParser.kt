package br.com.centraltricolor.app.widget

import org.json.JSONObject

/**
 * Parser defensivo para o contrato schemaVersion "2.0" de GET /api/widget/snapshot.
 * Nunca fabrica resultados, datas, horários ou classificações ausentes e nunca lança exceção não tratada.
 */
object WidgetSnapshotParser {
    const val SUPPORTED_SCHEMA_VERSION = "2.0"
    private const val ALLOWED_DEEP_LINK_PREFIX = "centraltricolor://"
    private const val DEFAULT_RECOMMENDED_REFRESH_SECONDS = 900

    fun parse(rawJson: String?): WidgetSnapshotV2? {
        val trimmed = rawJson?.trim() ?: return null
        if (trimmed.isEmpty() || !trimmed.startsWith("{")) {
            return null
        }

        return try {
            val root = JSONObject(trimmed)
            val schemaVersion = root.optNullableString("schemaVersion") ?: return null
            if (schemaVersion != SUPPORTED_SCHEMA_VERSION) {
                return null
            }

            val clubCode = root.optNullableString("clubCode") ?: return null
            val clubName = root.optNullableString("clubName") ?: "São Paulo Futebol Clube"
            val dataStatus = root.optNullableString("dataStatus") ?: "unavailable"
            val seasonPhase = root.optNullableString("seasonPhase") ?: "unavailable"
            val seasonPhaseLabel = root.optNullableString("seasonPhaseLabel") ?: "Fase indisponível"
            val season = root.optNullableInt("season")
            val isSeasonEnded = root.optNullableBoolean("isSeasonEnded")
            val updatedAtIso = root.optNullableString("updatedAtIso")

            val liveMatchObj = root.optJSONObject("liveMatch")
            val liveMatch = parseLiveMatch(liveMatchObj)

            val nextMatch = parseMatchSummary(root.optJSONObject("nextMatch"))
            val lastResult = parseMatchSummary(root.optJSONObject("lastResult"))
            val standingsSummary = parseStandingsSummary(root.optJSONObject("standingsSummary"))
            val agenda2027Summary = parseAgenda2027Summary(root.optJSONObject("agenda2027Summary"))
            val meta = parseMeta(root.optJSONObject("meta"))
            val deepLinks = parseDeepLinks(root.optJSONObject("deepLinks"))

            WidgetSnapshotV2(
                schemaVersion = schemaVersion,
                clubCode = clubCode,
                clubName = clubName,
                dataStatus = dataStatus,
                seasonPhase = seasonPhase,
                seasonPhaseLabel = seasonPhaseLabel,
                season = season,
                isSeasonEnded = isSeasonEnded,
                updatedAtIso = updatedAtIso,
                liveMatch = liveMatch,
                nextMatch = nextMatch,
                lastResult = lastResult,
                standingsSummary = standingsSummary,
                agenda2027Summary = agenda2027Summary,
                meta = meta,
                deepLinks = deepLinks,
            )
        } catch (_: Exception) {
            null
        }
    }

    private fun parseLiveMatch(obj: JSONObject?): WidgetLiveMatch {
        if (obj == null) {
            return WidgetLiveMatch(
                isActive = false,
                status = "unavailable",
                summaryLabel = "Sem partida do SPFC ao vivo",
                fixture = null,
                detailsLimited = true,
            )
        }
        return WidgetLiveMatch(
            isActive = obj.optNullableBoolean("isActive") ?: false,
            status = obj.optNullableString("status") ?: "unavailable",
            summaryLabel = obj.optNullableString("summaryLabel") ?: "Sem partida do SPFC ao vivo",
            fixture = parseMatchSummary(obj.optJSONObject("fixture")),
            detailsLimited = obj.optNullableBoolean("detailsLimited") ?: true,
        )
    }

    private fun parseMatchSummary(obj: JSONObject?): WidgetMatchSummary? {
        if (obj == null) {
            return null
        }
        val label = obj.optNullableString("label") ?: return null
        return WidgetMatchSummary(
            fixtureId = obj.optNullableInt("fixtureId"),
            status = obj.optNullableString("status") ?: "unavailable",
            label = label,
            homeTeam = obj.optNullableString("homeTeam"),
            awayTeam = obj.optNullableString("awayTeam"),
            homeScore = obj.optNullableInt("homeScore"),
            awayScore = obj.optNullableInt("awayScore"),
            scoreLabel = obj.optNullableString("scoreLabel"),
            competition = obj.optNullableString("competition"),
            round = obj.optNullableString("round"),
            kickoffIso = obj.optNullableString("kickoffIso"),
            venueLabel = obj.optNullableString("venueLabel"),
            statusLabel = obj.optNullableString("statusLabel"),
            isSpfcHome = obj.optNullableBoolean("isSpfcHome"),
            confirmationLevel = obj.optNullableString("confirmationLevel"),
            squadCategory = obj.optNullableString("squadCategory"),
            broadcastLabel = obj.optNullableString("broadcastLabel"),
            broadcastDistribution = obj.optNullableString("broadcastDistribution"),
            sourceLabel = obj.optNullableString("sourceLabel"),
        )
    }

    private fun parseStandingsSummary(obj: JSONObject?): WidgetStandingsSummary {
        if (obj == null) {
            return WidgetStandingsSummary(
                status = "unavailable",
                leagueName = null,
                season = null,
                position = null,
                points = null,
                played = null,
                label = "Classificação indisponível no momento",
            )
        }
        return WidgetStandingsSummary(
            status = obj.optNullableString("status") ?: "unavailable",
            leagueName = obj.optNullableString("leagueName"),
            season = obj.optNullableInt("season"),
            position = obj.optNullableInt("position"),
            points = obj.optNullableInt("points"),
            played = obj.optNullableInt("played"),
            label = obj.optNullableString("label") ?: "Classificação indisponível no momento",
        )
    }

    private fun parseAgenda2027Summary(obj: JSONObject?): WidgetAgenda2027Summary? {
        if (obj == null) {
            return null
        }
        return WidgetAgenda2027Summary(
            nextConfirmedMatch = parseMatchSummary(obj.optJSONObject("nextConfirmedMatch")),
            nextProfessionalMatch = parseMatchSummary(obj.optJSONObject("nextProfessionalMatch")),
            nextSub20Match = parseMatchSummary(obj.optJSONObject("nextSub20Match")),
            confirmedCount = obj.optNullableInt("confirmedCount") ?: 0,
            partialCount = obj.optNullableInt("partialCount") ?: 0,
            competitionsCount = obj.optNullableInt("competitionsCount") ?: 0,
        )
    }

    private fun parseMeta(obj: JSONObject?): WidgetMeta {
        if (obj == null) {
            return WidgetMeta(
                fromCache = false,
                preservedLastValid = false,
                recommendedRefreshSeconds = DEFAULT_RECOMMENDED_REFRESH_SECONDS,
            )
        }
        val rawRefresh = obj.optNullableInt("recommendedRefreshSeconds")
        val safeRefresh = if (rawRefresh != null && rawRefresh > 0) {
            rawRefresh
        } else {
            DEFAULT_RECOMMENDED_REFRESH_SECONDS
        }
        return WidgetMeta(
            fromCache = obj.optNullableBoolean("fromCache") ?: false,
            preservedLastValid = obj.optNullableBoolean("preservedLastValid") ?: false,
            recommendedRefreshSeconds = safeRefresh,
        )
    }

    private fun parseDeepLinks(obj: JSONObject?): Map<String, String> {
        if (obj == null) {
            return emptyMap()
        }
        val result = LinkedHashMap<String, String>()
        val keys = obj.keys()
        while (keys.hasNext()) {
            val key = keys.next()?.trim() ?: continue
            if (key.isEmpty()) continue
            val value = obj.optNullableString(key) ?: continue
            if (value.startsWith(ALLOWED_DEEP_LINK_PREFIX)) {
                result[key] = value
            }
        }
        return result
    }

    private fun JSONObject.optNullableString(key: String): String? {
        if (!has(key) || isNull(key)) {
            return null
        }
        val value = opt(key)
        if (value == null || value === JSONObject.NULL || value is JSONObject) {
            return null
        }
        return value.toString().trim().takeIf { it.isNotEmpty() }
    }

    private fun JSONObject.optNullableInt(key: String): Int? {
        if (!has(key) || isNull(key)) {
            return null
        }
        val value = opt(key)
        return when (value) {
            is Number -> value.toInt()
            is String -> value.trim().toIntOrNull()
            else -> null
        }
    }

    private fun JSONObject.optNullableBoolean(key: String): Boolean? {
        if (!has(key) || isNull(key)) {
            return null
        }
        val value = opt(key)
        return when (value) {
            is Boolean -> value
            else -> null
        }
    }
}
