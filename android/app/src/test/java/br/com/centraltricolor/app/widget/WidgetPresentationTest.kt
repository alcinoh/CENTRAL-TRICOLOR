package br.com.centraltricolor.app.widget

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class WidgetPresentationTest {

    @Test
    fun classifySizeTier_handlesCompact2x2Classic4x2AndComplete4x4() {
        assertEquals(WidgetSizeTier.COMPACT_2X2, WidgetPresentation.classifySizeTier(110f, 110f))
        assertEquals(WidgetSizeTier.COMPACT_2X2, WidgetPresentation.classifySizeTier(180f, 150f))
        assertEquals(WidgetSizeTier.CLASSIC_4X2, WidgetPresentation.classifySizeTier(250f, 110f))
        assertEquals(WidgetSizeTier.CLASSIC_4X2, WidgetPresentation.classifySizeTier(320f, 180f))
        assertEquals(WidgetSizeTier.COMPLETE_4X4, WidgetPresentation.classifySizeTier(250f, 250f))
        assertEquals(WidgetSizeTier.COMPLETE_4X4, WidgetPresentation.classifySizeTier(320f, 300f))
    }

    @Test
    fun buildDisplayModel_withAgenda2027AndEnded2026Standings_showsConfirmedBroadcastAndHonestFinalTable() {
        val snapshot = WidgetSnapshotParser.parse(WidgetSnapshotParserTest.REALISTIC_V2_SNAPSHOT_JSON)!!
        val state = WidgetStoredState(
            snapshot = snapshot,
            rawSnapshotJson = WidgetSnapshotParserTest.REALISTIC_V2_SNAPSHOT_JSON,
            etag = """W/"ct-v2-test"""",
            lastSyncedAtEpochMs = 1_765_913_570_000L,
            lastAttemptAtEpochMs = 1_765_913_570_000L,
            lastSyncStatus = WidgetSyncStatus.UPDATED,
            lastErrorMessage = null,
            preferences = WidgetPreferences(
                theme = WidgetPreferences.THEME_TRICOLOR_DARK,
                showBroadcastSlot = true,
                showStandingsSlot = true,
                refreshIntervalMinutes = 15,
            ),
        )

        val model = WidgetPresentation.buildDisplayModel(state)

        assertTrue(model.hasData)
        assertFalse(model.isLive)
        assertEquals("AGENDA 2027", model.headerTag)
        assertEquals("PRÓXIMO JOGO · SUB-20", model.primaryHeading)
        assertEquals("SPFC × Quixadá", model.primaryMatchup)
        assertEquals("04/01 19:00", model.primaryRightBadge)
        assertEquals("TV: Cazé TV / YouTube", model.confirmedBroadcastLine)
        assertEquals("Último: Athletico Paranaense 1 × 1 SPFC", model.lastResultLine)

        // Nunca apresenta 2026 encerrada como temporada atual
        assertEquals("Tabela final 2026", model.standingsHeading)
        assertEquals("11º · 49 pts · 38J", model.standingsValue)
        assertTrue(model.showStandingsBlock)

        // Deep links válidos
        assertEquals("centraltricolor://jogos", model.primaryDeepLink)
        assertEquals("centraltricolor://jogos", model.jogosDeepLink)
        assertEquals("centraltricolor://classificacao", model.classificacaoDeepLink)
        assertEquals("centraltricolor://ao-vivo", model.aoVivoDeepLink)
        assertEquals(0xFF141419L, model.palette.surfaceHex)
        assertEquals(0xFFE10600L, model.palette.accentRedHex)
    }

    @Test
    fun extractConfirmedBroadcast_blocksUnconfirmedOrUnannouncedBroadcasters() {
        val partialPaulistao = WidgetMatchSummary(
            fixtureId = null,
            status = "ready",
            label = "São Paulo × Mirassol",
            homeTeam = "São Paulo",
            awayTeam = "Mirassol",
            homeScore = null,
            awayScore = null,
            scoreLabel = null,
            competition = "Paulistão 2027",
            round = "1ª fase",
            kickoffIso = null,
            venueLabel = "MorumBIS · São Paulo",
            statusLabel = "Data e horário a definir",
            isSpfcHome = true,
            confirmationLevel = "partial",
            squadCategory = "profissional",
            broadcastLabel = "A confirmar",
            broadcastDistribution = "unannounced",
            sourceLabel = "SPFC (Oficial)",
        )
        assertNull(WidgetPresentation.extractConfirmedBroadcast(partialPaulistao))

        val unconfirmedLabelOnly = partialPaulistao.copy(
            confirmationLevel = "confirmed",
            broadcastDistribution = "open_tv",
            broadcastLabel = "Transmissão não divulgada",
        )
        assertNull(WidgetPresentation.extractConfirmedBroadcast(unconfirmedLabelOnly))

        val confirmedTv = partialPaulistao.copy(
            confirmationLevel = "confirmed",
            broadcastDistribution = "open_tv",
            broadcastLabel = "Record TV aberta",
        )
        assertEquals("TV: Record TV aberta", WidgetPresentation.extractConfirmedBroadcast(confirmedTv))
    }

    @Test
    fun buildDisplayModel_withoutCachedSnapshot_showsHonestEmptyStateWithZeroFakeData() {
        val emptyState = WidgetStoredState(
            snapshot = null,
            rawSnapshotJson = null,
            etag = null,
            lastSyncedAtEpochMs = null,
            lastAttemptAtEpochMs = null,
            lastSyncStatus = WidgetSyncStatus.IDLE,
            lastErrorMessage = null,
            preferences = WidgetPreferences(theme = WidgetPreferences.THEME_OLED_BLACK),
        )

        val model = WidgetPresentation.buildDisplayModel(emptyState)

        assertFalse(model.hasData)
        assertFalse(model.isLive)
        assertTrue(model.isOledBlack)
        assertEquals(0xFF000000L, model.palette.surfaceHex)
        assertEquals("—", model.primaryRightBadge)
        assertNull(model.confirmedBroadcastLine)
        assertNull(model.lastResultLine)
        assertNull(model.standingsValue)
        assertFalse(model.showStandingsBlock)
        assertEquals("centraltricolor://inicio", model.primaryDeepLink)
    }

    @Test
    fun buildDisplayModel_liveMatch_prioritizesLiveScoreAndAoVivoDeepLink() {
        val liveSnapshot = WidgetSnapshotParser.parse(
            """
            {
              "schemaVersion": "2.0",
              "clubCode": "SPFC",
              "clubName": "São Paulo Futebol Clube",
              "dataStatus": "ready",
              "seasonPhase": "live_match",
              "seasonPhaseLabel": "Jogo em andamento",
              "season": 2027,
              "isSeasonEnded": false,
              "liveMatch": {
                "isActive": true,
                "status": "ready",
                "summaryLabel": "São Paulo 2 × 0 Mirassol (2º tempo · 68')",
                "fixture": {
                  "fixtureId": 9901,
                  "status": "ready",
                  "label": "São Paulo 2 × 0 Mirassol",
                  "homeTeam": "São Paulo",
                  "awayTeam": "Mirassol",
                  "homeScore": 2,
                  "awayScore": 0,
                  "scoreLabel": "2 × 0",
                  "competition": "Paulistão 2027",
                  "round": "1ª fase",
                  "kickoffIso": "2027-01-18T19:00:00-03:00",
                  "venueLabel": "MorumBIS · São Paulo",
                  "statusLabel": "2º tempo · 68'",
                  "isSpfcHome": true
                },
                "detailsLimited": false
              },
              "deepLinks": {
                "ao-vivo": "centraltricolor://ao-vivo"
              }
            }
            """.trimIndent()
        )!!

        val model = WidgetPresentation.buildDisplayModel(
            WidgetStoredState(
                snapshot = liveSnapshot,
                rawSnapshotJson = null,
                etag = null,
                lastSyncedAtEpochMs = 1_765_913_570_000L,
                lastAttemptAtEpochMs = 1_765_913_570_000L,
                lastSyncStatus = WidgetSyncStatus.UPDATED,
                lastErrorMessage = null,
                preferences = WidgetPreferences(),
            )
        )

        assertTrue(model.isLive)
        assertEquals("AO VIVO", model.headerTag)
        assertEquals("AO VIVO", model.primaryHeading)
        assertEquals("SPFC × Mirassol", model.primaryMatchup)
        assertEquals("2 × 0", model.primaryRightBadge)
        assertEquals("centraltricolor://ao-vivo", model.primaryDeepLink)
        assertNotNull(model.primaryCompetitionLine)
    }
}
