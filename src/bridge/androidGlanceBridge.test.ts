import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_WIDGET_PREFERENCES,
  normalizeWidgetPreferences,
} from '../config/refreshPolicy';
import {
  buildGlanceWidgetSnapshot,
  resolveAndroidDeepLink,
} from './androidGlanceBridge';

test('resolveAndroidDeepLink maps valid deep links and falls back to inicio', () => {
  assert.equal(resolveAndroidDeepLink('centraltricolor://ao-vivo'), 'ao-vivo');
  assert.equal(resolveAndroidDeepLink('centraltricolor://onde-assistir'), 'onde-assistir');
  assert.equal(resolveAndroidDeepLink('/classificacao'), 'classificacao');
  assert.equal(resolveAndroidDeepLink('widget'), 'widget');
  assert.equal(resolveAndroidDeepLink('centraltricolor://unknown-route'), 'inicio');
  assert.equal(resolveAndroidDeepLink(null), 'inicio');
});

test('buildGlanceWidgetSnapshot emits awaiting_integration contract with all 8 module deep links', () => {
  const prefs = normalizeWidgetPreferences({
    size: '4x4',
    theme: 'oled-black',
    refreshIntervalMinutes: 5,
    showBroadcastSlot: false,
    showStandingsSlot: true,
  });

  const uncheckedSnapshot = buildGlanceWidgetSnapshot(prefs);
  assert.equal(uncheckedSnapshot.generatedAtIso, null);

  const snapshot = buildGlanceWidgetSnapshot(prefs, '2026-01-01T12:00:00.000Z');
  assert.equal(snapshot.clubCode, 'SPFC');
  assert.equal(snapshot.generatedAtIso, '2026-01-01T12:00:00.000Z');
  assert.equal(snapshot.dataStatus, 'awaiting_integration');
  assert.equal(snapshot.nextMatch.kickoffIso, null);
  assert.equal(snapshot.nextMatch.broadcastLabel, null);
  assert.equal(snapshot.liveMatch.isActive, false);
  assert.equal(Object.keys(snapshot.deepLinks).length, 8);
  assert.equal(snapshot.deepLinks.widget, 'centraltricolor://widget');
});

test('normalizeWidgetPreferences guards invalid persisted inputs', () => {
  const normalized = normalizeWidgetPreferences({
    size: '9x9' as never,
    refreshIntervalMinutes: 99 as never,
  });
  assert.equal(normalized.size, DEFAULT_WIDGET_PREFERENCES.size);
  assert.equal(
    normalized.refreshIntervalMinutes,
    DEFAULT_WIDGET_PREFERENCES.refreshIntervalMinutes
  );
});

test('buildGlanceWidgetSnapshot populates real 2026 match, live, and standings without faking broadcast', () => {
  const prefs = normalizeWidgetPreferences({
    size: '4x4',
    theme: 'tricolor-dark',
    refreshIntervalMinutes: 15,
    showBroadcastSlot: true,
    showStandingsSlot: true,
  });

  const snapshot = buildGlanceWidgetSnapshot(prefs, '2026-12-15T15:00:00.000Z', {
    status: 'ready',
    sourceProvider: 'dados-futebol',
    sourceLabel: 'API Dados Futebol (Plano Gratuito)',
    isHistoricalArchive: false,
    message: 'Dados carregados',
    club: {
      id: 6,
      name: 'São Paulo',
      code: 'SAO',
      country: 'Brasil',
      founded: 1930,
      venueName: 'Morumbis',
      venueCity: 'São Paulo',
    },
    activeSeason: 2026,
    availableSeasons: [2026],
    planLimitationNote: null,
    competitions: [],
    upcomingFixtures: [],
    recentResults: [
      {
        id: 999,
        kickoffIso: '2026-12-02T22:00:00.000Z',
        statusShort: 'FT',
        statusLong: 'Encerrado',
        elapsedMinutes: null,
        category: 'finished',
        leagueId: 3,
        leagueName: 'Brasileirão Série A',
        leagueRound: '38ª Rodada',
        season: 2026,
        venueName: 'Arena da Baixada',
        venueCity: null,
        homeTeamId: 10,
        homeTeamName: 'Athletico Paranaense',
        awayTeamId: 6,
        awayTeamName: 'São Paulo',
        homeScore: 1,
        awayScore: 1,
        isSpfcHome: false,
      },
    ],
    allFixtures: [],
    spfcPrimaryStanding: {
      leagueId: 3,
      leagueName: 'Brasileirão Série A',
      season: 2026,
      position: 11,
      points: 49,
      played: 38,
    },
    live: {
      isLive: false,
      fixture: null,
      events: [],
      stats: [],
      lineups: {
        spfc: null,
        opponent: null,
      },
      message: 'Nenhuma partida do São Paulo em andamento.',
      freePlanDetailsLimited: true,
      detailsLimitationNote: null,
      totalLiveTrackedMatches: 2,
    },
    meta: {
      fetchedAtIso: '2026-12-15T15:00:00.000Z',
      fromCache: true,
      requestsRemaining: 9,
      requestsLimit: 10,
      sessionUpstreamCalls: 0,
      endpointsUsed: ['/v1/campeonatos/3/rodadas'],
    },
  });

  assert.equal(snapshot.dataStatus, 'ready');
  assert.equal(snapshot.season, 2026);
  assert.equal(snapshot.nextMatch.status, 'finished');
  assert.equal(snapshot.nextMatch.label, 'Athletico Paranaense 1 × 1 São Paulo');
  assert.equal(snapshot.nextMatch.scoreLabel, '1 × 1');
  assert.equal(snapshot.nextMatch.competition, 'Brasileirão Série A 2026 (encerrada)');
  assert.match(snapshot.nextMatch.broadcastLabel ?? '', /API gratuita/i);
  assert.equal(snapshot.liveMatch.isActive, false);
  assert.equal(snapshot.liveMatch.status, 'ready');
  assert.equal(snapshot.standingsSummary.status, 'ready');
  assert.equal(snapshot.standingsSummary.position, 11);
  assert.equal(snapshot.standingsSummary.points, 49);
  assert.match(snapshot.standingsSummary.label, /11º lugar · 49 pts · 38 J/);
});

test('buildGlanceWidgetSnapshot surfaces confirmed Agenda 2027 next match and broadcast while preserving 2026 standings', async () => {
  const { OFFICIAL_COPINHA_2027_MATCHES, cloneOfficialCompetitions2027 } = await import(
    '../config/agenda2027OfficialSeed'
  );
  const prefs = normalizeWidgetPreferences({
    size: '4x4',
    theme: 'tricolor-dark',
    refreshIntervalMinutes: 15,
    showBroadcastSlot: true,
    showStandingsSlot: true,
  });

  const snapshot = buildGlanceWidgetSnapshot(
    prefs,
    '2026-12-16T12:00:00.000Z',
    null,
    {
      status: 'ready',
      season: 2027,
      generatedAtIso: '2026-12-16T12:00:00.000Z',
      verifiedAtIso: '2026-12-16T00:00:00-03:00',
      competitions: cloneOfficialCompetitions2027(),
      matches: [...OFFICIAL_COPINHA_2027_MATCHES],
      nextConfirmedMatch: OFFICIAL_COPINHA_2027_MATCHES[0],
      nextProfessionalMatch: null,
      nextSub20Match: OFFICIAL_COPINHA_2027_MATCHES[0],
      officialUpdateNotices: [],
      informativeReferences: [],
      divergences: [],
      syncStatus: {
        officialSeedActive: true,
        secondaryApiChecked: true,
        secondaryApiHas2027Coverage: false,
        secondaryApiEnrichedMatches: 0,
        secondaryApiSourceLabel: 'mock',
        officialNoticesCount: 0,
        informativeReferencesCount: 0,
        divergencesCount: 0,
        lastCheckedAtIso: '2026-12-16T12:00:00.000Z',
      },
      meta: {
        fromCache: false,
        cacheTtlMinutes: 360,
        policySummary: 'Oficial',
      },
    }
  );

  assert.equal(snapshot.dataStatus, 'ready');
  assert.equal(snapshot.season, 2027);
  assert.equal(snapshot.nextMatch.status, 'scheduled');
  assert.equal(snapshot.nextMatch.label, 'São Paulo × Quixadá');
  assert.equal(snapshot.nextMatch.competition, 'Copinha 2027');
  assert.equal(snapshot.nextMatch.confirmationLevel, 'confirmed');
  assert.equal(snapshot.nextMatch.squadCategory, 'sub20');
  assert.match(snapshot.nextMatch.broadcastLabel ?? '', /Cazé TV \/ YouTube/);
  assert.equal(snapshot.nextMatch.venueLabel, 'Prof. Luiz Augusto de Oliveira · São Carlos');
});

