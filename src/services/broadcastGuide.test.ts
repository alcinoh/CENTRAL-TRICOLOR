import test from 'node:test';
import assert from 'node:assert/strict';
import { BROADCAST_PLATFORMS } from '../config/sources';
import {
  BROADCAST_STATUS_LEGEND,
  buildBroadcastMatchContext,
  extractConfirmedAgenda2027Broadcasts,
  isTypicalRightsHolderForCompetition,
  resolveBroadcastPlaybackPlan,
  resolveOfficialBroadcastCatalog,
  type OfficialBroadcastStream,
} from './broadcastGuide';
import type { FootballOverviewPayload } from '../types/football';

function createBaseOverview(): FootballOverviewPayload {
  return {
    status: 'ready',
    sourceProvider: 'dados-futebol',
    sourceLabel: 'API Dados Futebol (Plano Gratuito)',
    isHistoricalArchive: false,
    isSeasonEnded: true,
    message: 'Dados carregados',
    club: null,
    activeSeason: 2026,
    availableSeasons: [2026],
    planLimitationNote: null,
    competitions: [],
    upcomingFixtures: [],
    recentResults: [
      {
        id: 1,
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
    spfcPrimaryStanding: null,
    live: {
      isLive: false,
      fixture: null,
      events: [],
      stats: [],
      lineups: {
        spfc: null,
        opponent: null,
      },
      message: 'Nenhuma partida em andamento.',
    },
    meta: {
      fetchedAtIso: '2026-12-15T15:00:00.000Z',
      fromCache: true,
      requestsRemaining: 9,
      requestsLimit: 10,
      sessionUpstreamCalls: 0,
      endpointsUsed: ['/v1/campeonatos/3/rodadas'],
    },
  };
}

test('buildBroadcastMatchContext resolves latest 2026 finished match honestly when season ended', () => {
  const ctx = buildBroadcastMatchContext(createBaseOverview());
  assert.equal(ctx.kind, 'recent');
  assert.equal(ctx.competitionLabel, 'Brasileirão Série A 2026 (encerrada)');
  assert.equal(ctx.competitionKeyword, 'brasileirao');
  assert.equal(ctx.match?.homeTeamName, 'Athletico Paranaense');
  assert.match(ctx.transparencyNote, /38 rodadas/i);
});

test('buildBroadcastMatchContext prioritizes live match over upcoming and recent', () => {
  const overview = createBaseOverview();
  overview.isSeasonEnded = false;
  overview.live.isLive = true;
  overview.live.fixture = {
    ...overview.recentResults[0],
    id: 2,
    statusShort: 'LIVE',
    category: 'live',
  };

  const ctx = buildBroadcastMatchContext(overview);
  assert.equal(ctx.kind, 'live');
  assert.equal(ctx.match?.id, 2);
});

test('isTypicalRightsHolderForCompetition identifies Brasileirao holders without marking unrelated channels', () => {
  const globo = BROADCAST_PLATFORMS.find((p) => p.id === 'tv-globo')!;
  const disney = BROADCAST_PLATFORMS.find((p) => p.id === 'disney-plus')!;

  assert.equal(isTypicalRightsHolderForCompetition(globo, 'brasileirao'), true);
  assert.equal(isTypicalRightsHolderForCompetition(disney, 'brasileirao'), false);
  assert.equal(isTypicalRightsHolderForCompetition(disney, 'libertadores'), true);
});

test('resolveBroadcastPlaybackPlan supports authorized free embeddable broadcast and blocks paid/non-embeddable streams', () => {
  const freeYoutubeStream: OfficialBroadcastStream = {
    id: 'official-yt-live',
    title: 'São Paulo × Adversário — Transmissão Oficial Aberta',
    providerName: 'CazéTV (YouTube Oficial)',
    providerType: 'youtube',
    matchLabel: 'São Paulo × Adversário',
    competitionLabel: 'Paulistão',
    scheduledAtIso: '2026-03-10T22:00:00.000Z',
    isFreeOfficial: true,
    embedAllowed: true,
    externalUrl: 'https://www.youtube.com/live/AbCdEf12345',
    youtubeVideoId: 'AbCdEf12345',
    availabilityStatus: 'confirmed_free',
  };

  const freePlan = resolveBroadcastPlaybackPlan(freeYoutubeStream);
  assert.equal(freePlan.canEmbed, true);
  assert.equal(freePlan.mode, 'embedded');
  if (freePlan.mode === 'embedded') {
    assert.equal(freePlan.provider, 'youtube');
    assert.match(freePlan.embedUrl, /autoplay=0/);
  }

  const nonEmbeddableFreeStream: OfficialBroadcastStream = {
    ...freeYoutubeStream,
    id: 'free-external-only',
    embedAllowed: false,
    providerType: 'external-only',
  };
  const blockedFreePlan = resolveBroadcastPlaybackPlan(nonEmbeddableFreeStream);
  assert.equal(blockedFreePlan.canEmbed, false);
  assert.equal(blockedFreePlan.mode, 'external_only');
  assert.equal(blockedFreePlan.externalUrl, 'https://www.youtube.com/live/AbCdEf12345');

  const paidStream: OfficialBroadcastStream = {
    id: 'premiere-paid',
    title: 'São Paulo × Adversário — Premiere',
    providerName: 'Premiere',
    providerType: 'external-only',
    matchLabel: 'São Paulo × Adversário',
    competitionLabel: 'Brasileirão Série A',
    scheduledAtIso: '2026-08-10T22:00:00.000Z',
    isFreeOfficial: false,
    embedAllowed: true, // even if mistakenly toggled, paid streams must NEVER be embedded
    externalUrl: 'https://premiere.globo.com/',
    availabilityStatus: 'confirmed_paid',
  };
  const paidPlan = resolveBroadcastPlaybackPlan(paidStream);
  assert.equal(paidPlan.canEmbed, false);
  assert.equal(paidPlan.mode, 'external_only');
  if (paidPlan.mode === 'external_only') {
    assert.equal(paidPlan.reason, 'requires_subscription');
  }
});

test('resolveOfficialBroadcastCatalog reports unavailable when season ended and unconfirmed when live/upcoming lacks broadcaster feed', () => {
  assert.equal(BROADCAST_STATUS_LEGEND.length, 4);

  const endedCatalog = resolveOfficialBroadcastCatalog(createBaseOverview());
  assert.equal(endedCatalog.overallStatus, 'unavailable');
  assert.equal(endedCatalog.streams.length, 0);
  assert.equal(endedCatalog.statusLabel, 'Transmissão indisponível');

  const upcomingOverview = createBaseOverview();
  upcomingOverview.isSeasonEnded = false;
  upcomingOverview.upcomingFixtures = [
    {
      ...upcomingOverview.recentResults[0],
      id: 99,
      category: 'scheduled',
      statusShort: 'NS',
    },
  ];
  const unconfirmedCatalog = resolveOfficialBroadcastCatalog(upcomingOverview);
  assert.equal(unconfirmedCatalog.overallStatus, 'unconfirmed');
  assert.equal(unconfirmedCatalog.statusLabel, 'Informação ainda não confirmada');
  assert.equal(unconfirmedCatalog.streams.length, 0);
});

test('extractConfirmedAgenda2027Broadcasts surfaces only confirmed Copinha 2027 broadcasts distinguishing free YouTube from open TV', async () => {
  const { cloneOfficialAgendaMatches2027, cloneOfficialCompetitions2027 } = await import(
    '../config/agenda2027OfficialSeed'
  );
  const confirmed = extractConfirmedAgenda2027Broadcasts({
    status: 'ready',
    season: 2027,
    generatedAtIso: '2026-12-16T12:00:00.000Z',
    verifiedAtIso: '2026-12-16T00:00:00-03:00',
    competitions: cloneOfficialCompetitions2027(),
    matches: cloneOfficialAgendaMatches2027(),
    nextConfirmedMatch: null,
    nextProfessionalMatch: null,
    nextSub20Match: null,
    officialUpdateNotices: [],
    informativeReferences: [],
    divergences: [],
    syncStatus: {
      officialSeedActive: true,
      secondaryApiChecked: false,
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
  });

  // Only the 3 Copinha matches are confirmed; all 8 Paulistão matches remain unannounced
  assert.equal(confirmed.length, 3);
  assert.equal(confirmed[0].broadcastLabel, 'Cazé TV / YouTube');
  assert.equal(confirmed[0].distributionType, 'free_streaming');
  assert.equal(confirmed[1].broadcastLabel, 'Record');
  assert.equal(confirmed[1].distributionType, 'open_tv');
  assert.equal(confirmed[2].broadcastLabel, 'Record TV aberta');
  assert.equal(confirmed[2].distributionType, 'open_tv');
  assert.ok(confirmed.every((item) => item.sourceOrganization === 'FPF' && Boolean(item.documentUrl)));
});

