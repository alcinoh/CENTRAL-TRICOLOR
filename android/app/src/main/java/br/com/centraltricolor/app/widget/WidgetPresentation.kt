package br.com.centraltricolor.app.widget

import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone

enum class WidgetSizeTier {
    COMPACT_2X2,
    CLASSIC_4X2,
    COMPLETE_4X4,
}

data class WidgetPalette(
    val surfaceHex: Long,
    val cardHex: Long,
    val borderHex: Long,
    val primaryTextHex: Long,
    val secondaryTextHex: Long,
    val mutedTextHex: Long,
    val accentRedHex: Long,
    val stripeBlackHex: Long,
    val stripeWhiteHex: Long,
)

data class WidgetDisplayModel(
    val hasData: Boolean,
    val isLive: Boolean,
    val isOledBlack: Boolean,
    val headerTag: String,
    val primaryHeading: String,
    val primaryMatchup: String,
    val primaryRightBadge: String,
    val primaryCompetitionLine: String?,
    val confirmedBroadcastLine: String?,
    val lastResultLine: String?,
    val standingsHeading: String,
    val standingsValue: String?,
    val showStandingsBlock: Boolean,
    val syncStatusFooter: String,
    val primaryDeepLink: String,
    val jogosDeepLink: String,
    val classificacaoDeepLink: String,
    val aoVivoDeepLink: String,
    val palette: WidgetPalette,
)

/**
 * Camada pura de apresentação do widget nativo.
 * Garante honestidade absoluta dos dados:
 * - Zero dados fictícios quando não há snapshot.
 * - Transmissão exibida SOMENTE quando oficialmente confirmada.
 * - Classificação de temporada encerrada sempre rotulada como "Tabela final {ano}".
 * - Deep links restritos ao esquema centraltricolor://.
 */
object WidgetPresentation {
    private const val DEFAULT_INICIO_LINK = "centraltricolor://inicio"
    private const val DEFAULT_AO_VIVO_LINK = "centraltricolor://ao-vivo"
    private const val DEFAULT_JOGOS_LINK = "centraltricolor://jogos"
    private const val DEFAULT_CLASSIFICACAO_LINK = "centraltricolor://classificacao"

    private val TRICOLOR_DARK_PALETTE = WidgetPalette(
        surfaceHex = 0xFF141419L,
        cardHex = 0xFF1C1C24L,
        borderHex = 0xFF2B2B35L,
        primaryTextHex = 0xFFFFFFFFL,
        secondaryTextHex = 0xFFD4D4D8L,
        mutedTextHex = 0xFFA1A1AAL,
        accentRedHex = 0xFFE10600L,
        stripeBlackHex = 0xFF09090BL,
        stripeWhiteHex = 0xFFFFFFFFL,
    )

    private val OLED_BLACK_PALETTE = WidgetPalette(
        surfaceHex = 0xFF000000L,
        cardHex = 0xFF0E0E12L,
        borderHex = 0xFF26262EL,
        primaryTextHex = 0xFFFFFFFFL,
        secondaryTextHex = 0xFFD4D4D8L,
        mutedTextHex = 0xFFA1A1AAL,
        accentRedHex = 0xFFE10600L,
        stripeBlackHex = 0xFF000000L,
        stripeWhiteHex = 0xFFFFFFFFL,
    )

    fun classifySizeTier(widthDp: Float, heightDp: Float): WidgetSizeTier {
        return when {
            widthDp >= 220f && heightDp >= 210f -> WidgetSizeTier.COMPLETE_4X4
            widthDp >= 220f -> WidgetSizeTier.CLASSIC_4X2
            else -> WidgetSizeTier.COMPACT_2X2
        }
    }

    fun resolvePalette(theme: String): WidgetPalette {
        return if (WidgetPreferences.sanitizeTheme(theme) == WidgetPreferences.THEME_OLED_BLACK) {
            OLED_BLACK_PALETTE
        } else {
            TRICOLOR_DARK_PALETTE
        }
    }

    fun buildDisplayModel(state: WidgetStoredState): WidgetDisplayModel {
        val prefs = state.preferences
        val isOled = WidgetPreferences.sanitizeTheme(prefs.theme) == WidgetPreferences.THEME_OLED_BLACK
        val palette = resolvePalette(prefs.theme)
        val snapshot = state.snapshot

        if (snapshot == null) {
            val footer = when (state.lastSyncStatus) {
                WidgetSyncStatus.UNAVAILABLE_NO_CACHE -> "Sem conexão · toque em ↻"
                else -> "Toque em ↻ para sincronizar"
            }
            return WidgetDisplayModel(
                hasData = false,
                isLive = false,
                isOledBlack = isOled,
                headerTag = "SPFC",
                primaryHeading = "Aguardando dados",
                primaryMatchup = "Toque para sincronizar",
                primaryRightBadge = "—",
                primaryCompetitionLine = "Nenhuma partida carregada ainda",
                confirmedBroadcastLine = null,
                lastResultLine = null,
                standingsHeading = "Classificação",
                standingsValue = null,
                showStandingsBlock = false,
                syncStatusFooter = footer,
                primaryDeepLink = DEFAULT_INICIO_LINK,
                jogosDeepLink = DEFAULT_JOGOS_LINK,
                classificacaoDeepLink = DEFAULT_CLASSIFICACAO_LINK,
                aoVivoDeepLink = DEFAULT_AO_VIVO_LINK,
                palette = palette,
            )
        }

        val liveFixture = if (snapshot.liveMatch.isActive) snapshot.liveMatch.fixture else null
        val nextMatch = snapshot.nextMatch
        val lastResult = snapshot.lastResult

        val isLive = snapshot.liveMatch.isActive
        val primaryMatch: WidgetMatchSummary? = liveFixture ?: nextMatch ?: lastResult

        val headerTag = when {
            isLive -> "AO VIVO"
            nextMatch != null && nextMatch.competition?.contains("2027") == true -> "AGENDA 2027"
            snapshot.season != null -> if (snapshot.isSeasonEnded == true) "${snapshot.season} (final)" else "${snapshot.season}"
            else -> "SPFC"
        }

        val primaryHeading = when {
            isLive -> "AO VIVO"
            nextMatch != null -> {
                if (nextMatch.squadCategory == "sub20") {
                    "PRÓXIMO JOGO · SUB-20"
                } else {
                    "PRÓXIMO JOGO"
                }
            }
            lastResult != null -> {
                if (snapshot.isSeasonEnded == true && snapshot.season != null) {
                    "ÚLTIMO JOGO · ${snapshot.season}"
                } else {
                    "ÚLTIMO JOGO"
                }
            }
            else -> "CALENDÁRIO"
        }

        val primaryMatchup = when {
            liveFixture != null -> formatCompactMatchup(liveFixture)
            isLive -> snapshot.liveMatch.summaryLabel
            primaryMatch != null -> formatCompactMatchup(primaryMatch)
            else -> "Sem partida confirmada"
        }

        val primaryRightBadge = when {
            liveFixture != null -> liveFixture.scoreLabel
                ?: formatScoreOrNull(liveFixture)
                ?: (liveFixture.statusLabel ?: "AO VIVO")
            nextMatch != null -> formatKickoffShortPtBr(nextMatch.kickoffIso)
                ?: if (nextMatch.confirmationLevel == "partial") "A definir" else "—"
            lastResult != null -> lastResult.scoreLabel ?: formatScoreOrNull(lastResult) ?: "—"
            else -> "—"
        }

        val primaryCompetitionLine = when {
            liveFixture != null -> buildCompetitionLine(liveFixture)
            nextMatch != null -> buildCompetitionLine(nextMatch)
            lastResult != null -> buildCompetitionLine(lastResult)
            else -> snapshot.seasonPhaseLabel
        }

        // Regra estrita: exibir transmissão SOMENTE quando confirmada oficialmente e habilitada nas preferências
        val confirmedBroadcastLine = if (prefs.showBroadcastSlot && !isLive && nextMatch != null) {
            extractConfirmedBroadcast(nextMatch)
        } else {
            null
        }

        // Último resultado separado quando o bloco principal mostra Ao vivo ou Próximo jogo
        val lastResultLine = if (lastResult != null && (isLive || nextMatch != null)) {
            formatLastResultLine(lastResult)
        } else {
            null
        }

        // Classificação: nunca apresentar temporada encerrada como temporada atual
        val standings = snapshot.standingsSummary
        val standingsAvailable = standings.status == "ready" &&
            standings.position != null &&
            standings.points != null

        val isEndedStandings = snapshot.isSeasonEnded == true ||
            standings.label.lowercase(Locale.ROOT).contains("encerrada")

        val standingsHeading = when {
            standings.season != null && isEndedStandings -> "Tabela final ${standings.season}"
            standings.season != null -> "${standings.leagueName ?: "Tabela"} ${standings.season}"
            else -> "Classificação"
        }

        val standingsValue = if (prefs.showStandingsSlot && standingsAvailable) {
            val playedPart = standings.played?.let { " · ${it}J" } ?: ""
            "${standings.position}º · ${standings.points} pts$playedPart"
        } else {
            null
        }

        val inicioLink = safeDeepLink(snapshot.deepLinks["inicio"], DEFAULT_INICIO_LINK)
        val aoVivoLink = safeDeepLink(snapshot.deepLinks["ao-vivo"], DEFAULT_AO_VIVO_LINK)
        val jogosLink = safeDeepLink(snapshot.deepLinks["jogos"], DEFAULT_JOGOS_LINK)
        val classificacaoLink = safeDeepLink(snapshot.deepLinks["classificacao"], DEFAULT_CLASSIFICACAO_LINK)

        val primaryDeepLink = when {
            isLive -> aoVivoLink
            nextMatch != null -> jogosLink
            else -> inicioLink
        }

        val syncStatusFooter = formatSyncFooter(state)

        return WidgetDisplayModel(
            hasData = true,
            isLive = isLive,
            isOledBlack = isOled,
            headerTag = headerTag,
            primaryHeading = primaryHeading,
            primaryMatchup = primaryMatchup,
            primaryRightBadge = primaryRightBadge,
            primaryCompetitionLine = primaryCompetitionLine,
            confirmedBroadcastLine = confirmedBroadcastLine,
            lastResultLine = lastResultLine,
            standingsHeading = standingsHeading,
            standingsValue = standingsValue,
            showStandingsBlock = prefs.showStandingsSlot && standingsValue != null,
            syncStatusFooter = syncStatusFooter,
            primaryDeepLink = primaryDeepLink,
            jogosDeepLink = jogosLink,
            classificacaoDeepLink = classificacaoLink,
            aoVivoDeepLink = aoVivoLink,
            palette = palette,
        )
    }

    internal fun extractConfirmedBroadcast(match: WidgetMatchSummary): String? {
        val label = match.broadcastLabel?.trim()?.takeIf { it.isNotEmpty() } ?: return null
        val dist = match.broadcastDistribution?.trim()?.lowercase(Locale.ROOT)
        if (dist == "unannounced") {
            return null
        }
        val conf = match.confirmationLevel?.trim()?.lowercase(Locale.ROOT)
        if (conf != null && conf != "confirmed") {
            return null
        }
        val lowerLabel = label.lowercase(Locale.ROOT)
        if (lowerLabel.contains("não divulgada") || lowerLabel.contains("nao divulgada") || lowerLabel.contains("indisponível")) {
            return null
        }
        return "TV: $label"
    }

    internal fun formatKickoffShortPtBr(kickoffIso: String?): String? {
        val raw = kickoffIso?.trim()?.takeIf { it.isNotEmpty() } ?: return null
        // Extrai DD/MM e HH:mm diretamente do ISO-8601 com offset (-03:00) preservando horário de Brasília
        val match = ISO_DATE_TIME_REGEX.find(raw) ?: return null
        val month = match.groupValues[2]
        val day = match.groupValues[3]
        val hour = match.groupValues[4]
        val minute = match.groupValues[5]
        return "$day/$month $hour:$minute"
    }

    private fun formatCompactMatchup(match: WidgetMatchSummary): String {
        val home = shortenSpfcName(match.homeTeam)
        val away = shortenSpfcName(match.awayTeam)
        if (home != null && away != null) {
            return "$home × $away"
        }
        return match.label
    }

    private fun shortenSpfcName(teamName: String?): String? {
        val clean = teamName?.trim()?.takeIf { it.isNotEmpty() } ?: return null
        val lower = clean.lowercase(Locale.ROOT)
        return if (lower == "são paulo" || lower == "sao paulo" || lower == "são paulo fc") {
            "SPFC"
        } else {
            clean
        }
    }

    private fun formatScoreOrNull(match: WidgetMatchSummary): String? {
        val h = match.homeScore
        val a = match.awayScore
        return if (h != null && a != null) "$h × $a" else null
    }

    private fun buildCompetitionLine(match: WidgetMatchSummary): String? {
        val parts = ArrayList<String>(2)
        match.competition?.trim()?.takeIf { it.isNotEmpty() }?.let { parts.add(it) }
        val secondary = match.venueLabel?.trim()?.takeIf { it.isNotEmpty() }
            ?: match.statusLabel?.trim()?.takeIf { it.isNotEmpty() }
        if (secondary != null) {
            parts.add(secondary)
        }
        return parts.takeIf { it.isNotEmpty() }?.joinToString(" · ")
    }

    private fun formatLastResultLine(lastResult: WidgetMatchSummary): String {
        val home = shortenSpfcName(lastResult.homeTeam)
        val away = shortenSpfcName(lastResult.awayTeam)
        val score = lastResult.scoreLabel ?: formatScoreOrNull(lastResult)
        if (home != null && away != null && score != null) {
            return "Último: $home $score $away"
        }
        return "Último: ${lastResult.label}"
    }

    private fun formatSyncFooter(state: WidgetStoredState): String {
        val timeLabel = state.lastSyncedAtEpochMs?.let { formatEpochHourBrasilia(it) }
        return when (state.lastSyncStatus) {
            WidgetSyncStatus.PRESERVED_CACHE_OFFLINE -> {
                if (timeLabel != null) "Cache ($timeLabel) · offline" else "Cache preservado · offline"
            }
            WidgetSyncStatus.PRESERVED_CACHE_ERROR -> {
                if (timeLabel != null) "Cache ($timeLabel)" else "Cache preservado"
            }
            else -> {
                if (timeLabel != null) "Atualizado $timeLabel" else "Central Tricolor"
            }
        }
    }

    private fun formatEpochHourBrasilia(epochMs: Long): String {
        val formatter = SimpleDateFormat("HH:mm", Locale("pt", "BR"))
        formatter.timeZone = TimeZone.getTimeZone("America/Sao_Paulo")
        return formatter.format(Date(epochMs))
    }

    private fun safeDeepLink(candidate: String?, fallback: String): String {
        val clean = candidate?.trim()
        return if (clean != null && clean.startsWith("centraltricolor://")) {
            clean
        } else {
            fallback
        }
    }

    private val ISO_DATE_TIME_REGEX = Regex("""^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})""")
}
