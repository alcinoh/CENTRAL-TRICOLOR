package br.com.centraltricolor.app.widget

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class WidgetSnapshotParserTest {

    @Test
    fun parseRealisticSnapshotV2_preservesAllBlocksAccurately() {
        val snapshot = WidgetSnapshotParser.parse(REALISTIC_V2_SNAPSHOT_JSON)
        assertNotNull(snapshot)
        snapshot!!

        assertEquals("2.0", snapshot.schemaVersion)
        assertEquals("SPFC", snapshot.clubCode)
        assertEquals("São Paulo Futebol Clube", snapshot.clubName)
        assertEquals("ready", snapshot.dataStatus)
        assertEquals("pre_season", snapshot.seasonPhase)
        assertEquals("Pré-temporada", snapshot.seasonPhaseLabel)
        assertEquals(2026, snapshot.season)
        assertEquals(true, snapshot.isSeasonEnded)

        // liveMatch
        assertFalse(snapshot.liveMatch.isActive)
        assertEquals("ready", snapshot.liveMatch.status)
        assertEquals("Sem partida do SPFC ao vivo", snapshot.liveMatch.summaryLabel)
        assertNull(snapshot.liveMatch.fixture)

        // nextMatch (Agenda 2027 Copinha)
        val nextMatch = snapshot.nextMatch
        assertNotNull(nextMatch)
        assertEquals("scheduled", nextMatch!!.status)
        assertEquals("São Paulo × Quixadá", nextMatch.label)
        assertEquals("Copinha 2027", nextMatch.competition)
        assertEquals("2027-01-04T19:00:00-03:00", nextMatch.kickoffIso)
        assertEquals("Cazé TV / YouTube", nextMatch.broadcastLabel)
        assertEquals("free_streaming", nextMatch.broadcastDistribution)
        assertEquals("confirmed", nextMatch.confirmationLevel)
        assertEquals("sub20", nextMatch.squadCategory)
        assertEquals("FPF (Oficial)", nextMatch.sourceLabel)
        assertNull(nextMatch.scoreLabel)

        // lastResult (Brasileirão 2026)
        val lastResult = snapshot.lastResult
        assertNotNull(lastResult)
        assertEquals(3083, lastResult!!.fixtureId)
        assertEquals("finished", lastResult.status)
        assertEquals(1, lastResult.homeScore)
        assertEquals(1, lastResult.awayScore)
        assertEquals("1 × 1", lastResult.scoreLabel)
        assertEquals(false, lastResult.isSpfcHome)

        // standingsSummary
        assertEquals("ready", snapshot.standingsSummary.status)
        assertEquals(11, snapshot.standingsSummary.position)
        assertEquals(49, snapshot.standingsSummary.points)
        assertEquals(38, snapshot.standingsSummary.played)

        // agenda2027Summary
        val agenda = snapshot.agenda2027Summary
        assertNotNull(agenda)
        assertEquals(3, agenda!!.confirmedCount)
        assertEquals(8, agenda.partialCount)
        assertEquals(3, agenda.competitionsCount)
        assertEquals("São Paulo × Mirassol", agenda.nextProfessionalMatch?.label)
        assertNull(agenda.nextProfessionalMatch?.kickoffIso)

        // meta & deepLinks
        assertEquals(900, snapshot.meta.recommendedRefreshSeconds)
        assertFalse(snapshot.meta.preservedLastValid)
        assertEquals("centraltricolor://inicio", snapshot.deepLinks["inicio"])
        assertEquals("centraltricolor://jogos", snapshot.deepLinks["jogos"])
        assertEquals("centraltricolor://classificacao", snapshot.deepLinks["classificacao"])
    }

    @Test
    fun parseSnapshotWithMissingOptionalFields_doesNotFabricateValues() {
        val minimalJson = """
            {
              "schemaVersion": "2.0",
              "clubCode": "SPFC",
              "dataStatus": "partial",
              "seasonPhase": "off_season"
            }
        """.trimIndent()

        val snapshot = WidgetSnapshotParser.parse(minimalJson)
        assertNotNull(snapshot)
        snapshot!!

        assertNull(snapshot.season)
        assertNull(snapshot.isSeasonEnded)
        assertNull(snapshot.updatedAtIso)
        assertNull(snapshot.nextMatch)
        assertNull(snapshot.lastResult)
        assertNull(snapshot.agenda2027Summary)
        assertFalse(snapshot.liveMatch.isActive)
        assertEquals("unavailable", snapshot.standingsSummary.status)
        assertNull(snapshot.standingsSummary.position)
        assertEquals(900, snapshot.meta.recommendedRefreshSeconds)
        assertTrue(snapshot.deepLinks.isEmpty())
    }

    @Test
    fun parseInvalidJsonOrUnsupportedSchema_returnsNullSafely() {
        assertNull(WidgetSnapshotParser.parse(null))
        assertNull(WidgetSnapshotParser.parse(""))
        assertNull(WidgetSnapshotParser.parse("   "))
        assertNull(WidgetSnapshotParser.parse("{not-valid-json"))
        assertNull(WidgetSnapshotParser.parse("[]"))
        assertNull(WidgetSnapshotParser.parse("""{"schemaVersion":"1.1","clubCode":"SPFC"}"""))
        assertNull(WidgetSnapshotParser.parse("""{"schemaVersion":"2.0"}"""))
    }

    @Test
    fun parseSnapshotWithoutNextMatch_keepsNextMatchNullAndLastResultIntact() {
        val noNextMatchJson = """
            {
              "schemaVersion": "2.0",
              "clubCode": "SPFC",
              "clubName": "São Paulo Futebol Clube",
              "dataStatus": "ready",
              "seasonPhase": "off_season",
              "seasonPhaseLabel": "Entressafra",
              "season": 2026,
              "isSeasonEnded": true,
              "liveMatch": {
                "isActive": false,
                "status": "ready",
                "summaryLabel": "Sem partida do SPFC ao vivo",
                "fixture": null,
                "detailsLimited": true
              },
              "nextMatch": null,
              "lastResult": {
                "fixtureId": 3083,
                "status": "finished",
                "label": "Athletico Paranaense 1 × 1 São Paulo",
                "homeTeam": "Athletico Paranaense",
                "awayTeam": "São Paulo",
                "homeScore": 1,
                "awayScore": 1,
                "scoreLabel": "1 × 1",
                "competition": "Brasileirão Série A 2026 (encerrada)",
                "round": "38ª Rodada · 02 de dez de 2026",
                "kickoffIso": "2026-12-02T21:30:00-03:00",
                "venueLabel": "Arena da Baixada",
                "statusLabel": "Encerrado",
                "isSpfcHome": false
              }
            }
        """.trimIndent()

        val snapshot = WidgetSnapshotParser.parse(noNextMatchJson)
        assertNotNull(snapshot)
        assertNull(snapshot!!.nextMatch)
        assertNotNull(snapshot.lastResult)
        assertEquals("1 × 1", snapshot.lastResult!!.scoreLabel)
    }

    @Test
    fun parseLiveMatchSnapshot_parsesLiveFixtureAndSanitizesDeepLinks() {
        val liveJson = """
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
                "ao-vivo": "centraltricolor://ao-vivo",
                "inseguro": "http://malicious.example/phish",
                "js": "javascript:alert(1)"
              }
            }
        """.trimIndent()

        val snapshot = WidgetSnapshotParser.parse(liveJson)
        assertNotNull(snapshot)
        snapshot!!

        assertTrue(snapshot.liveMatch.isActive)
        assertEquals("live_match", snapshot.seasonPhase)
        assertNotNull(snapshot.liveMatch.fixture)
        assertEquals(2, snapshot.liveMatch.fixture!!.homeScore)
        assertEquals(0, snapshot.liveMatch.fixture!!.awayScore)
        assertEquals("2º tempo · 68'", snapshot.liveMatch.fixture!!.statusLabel)
        assertEquals(1, snapshot.deepLinks.size)
        assertEquals("centraltricolor://ao-vivo", snapshot.deepLinks["ao-vivo"])
    }

    companion object {
        val REALISTIC_V2_SNAPSHOT_JSON = """
            {
              "schemaVersion": "2.0",
              "clubCode": "SPFC",
              "clubName": "São Paulo Futebol Clube",
              "dataStatus": "ready",
              "seasonPhase": "pre_season",
              "seasonPhaseLabel": "Pré-temporada",
              "season": 2026,
              "isSeasonEnded": true,
              "updatedAtIso": "2026-12-16T19:32:50.276Z",
              "liveMatch": {
                "isActive": false,
                "status": "ready",
                "summaryLabel": "Sem partida do SPFC ao vivo",
                "fixture": null,
                "detailsLimited": true
              },
              "nextMatch": {
                "fixtureId": null,
                "status": "scheduled",
                "label": "São Paulo × Quixadá",
                "homeTeam": "São Paulo",
                "awayTeam": "Quixadá",
                "homeScore": null,
                "awayScore": null,
                "scoreLabel": null,
                "competition": "Copinha 2027",
                "round": "Grupo 15 · 1ª rodada (São Carlos) · 04 de jan de 2027",
                "kickoffIso": "2027-01-04T19:00:00-03:00",
                "venueLabel": "Prof. Luiz Augusto de Oliveira · São Carlos",
                "statusLabel": "Confirmado oficialmente",
                "isSpfcHome": true,
                "confirmationLevel": "confirmed",
                "squadCategory": "sub20",
                "broadcastLabel": "Cazé TV / YouTube",
                "broadcastDistribution": "free_streaming",
                "sourceLabel": "FPF (Oficial)"
              },
              "lastResult": {
                "fixtureId": 3083,
                "status": "finished",
                "label": "Athletico Paranaense 1 × 1 São Paulo",
                "homeTeam": "Athletico Paranaense",
                "awayTeam": "São Paulo",
                "homeScore": 1,
                "awayScore": 1,
                "scoreLabel": "1 × 1",
                "competition": "Brasileirão Série A 2026 (encerrada)",
                "round": "38ª Rodada · 02 de dez de 2026",
                "kickoffIso": "2026-12-02T21:30:00-03:00",
                "venueLabel": "Arena da Baixada",
                "statusLabel": "Encerrado",
                "isSpfcHome": false
              },
              "standingsSummary": {
                "status": "ready",
                "leagueName": "Brasileirão Série A",
                "season": 2026,
                "position": 11,
                "points": 49,
                "played": 38,
                "label": "11º lugar · 49 pts · 38 J (Brasileirão Série A 2026 (encerrada))"
              },
              "agenda2027Summary": {
                "nextConfirmedMatch": {
                  "fixtureId": null,
                  "status": "scheduled",
                  "label": "São Paulo × Quixadá",
                  "homeTeam": "São Paulo",
                  "awayTeam": "Quixadá",
                  "homeScore": null,
                  "awayScore": null,
                  "scoreLabel": null,
                  "competition": "Copinha 2027",
                  "round": "Grupo 15 · 1ª rodada (São Carlos) · 04 de jan de 2027",
                  "kickoffIso": "2027-01-04T19:00:00-03:00",
                  "venueLabel": "Prof. Luiz Augusto de Oliveira · São Carlos",
                  "statusLabel": "Confirmado oficialmente",
                  "isSpfcHome": true,
                  "confirmationLevel": "confirmed",
                  "squadCategory": "sub20",
                  "broadcastLabel": "Cazé TV / YouTube",
                  "broadcastDistribution": "free_streaming",
                  "sourceLabel": "FPF (Oficial)"
                },
                "nextProfessionalMatch": {
                  "fixtureId": null,
                  "status": "ready",
                  "label": "São Paulo × Mirassol",
                  "homeTeam": "São Paulo",
                  "awayTeam": "Mirassol",
                  "homeScore": null,
                  "awayScore": null,
                  "scoreLabel": null,
                  "competition": "Paulistão 2027",
                  "round": "1ª fase · Jogo 1",
                  "kickoffIso": null,
                  "venueLabel": "MorumBIS · São Paulo",
                  "statusLabel": "Data e horário a definir",
                  "isSpfcHome": true,
                  "confirmationLevel": "partial",
                  "squadCategory": "profissional",
                  "broadcastLabel": null,
                  "broadcastDistribution": "unannounced",
                  "sourceLabel": "SPFC (Oficial)"
                },
                "nextSub20Match": null,
                "confirmedCount": 3,
                "partialCount": 8,
                "competitionsCount": 3
              },
              "meta": {
                "fromCache": false,
                "preservedLastValid": false,
                "recommendedRefreshSeconds": 900
              },
              "deepLinks": {
                "inicio": "centraltricolor://inicio",
                "ao-vivo": "centraltricolor://ao-vivo",
                "jogos": "centraltricolor://jogos",
                "classificacao": "centraltricolor://classificacao",
                "widget": "centraltricolor://widget"
              }
            }
        """.trimIndent()
    }
}
