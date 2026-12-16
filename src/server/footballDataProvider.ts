import fs from 'fs';
import os from 'os';
import path from 'path';
import type {
  FootballClubInfo,
  FootballCompetitionInfo,
  FootballOverviewPayload,
  FootballQuotaMeta,
  FootballStandingsPayload,
  RealLiveEvent,
  RealLiveLineupSide,
  RealLiveMatchData,
  RealLiveStatMetric,
  RealMatchFixture,
  RealStandingsGroup,
  RealStandingsRow,
} from '../types/football';

const API_BASE_URL = 'https://v3.football.api-sports.io';
const CACHE_FILE_PATH = path.resolve(
  process.env.CACHE_DIR?.trim() || os.tmpdir(),
  'central-tricolor-api-football-cache-v1.json'
);

const TTL_MS = {
  club: 7 * 24 * 60 * 60 * 1000, // 7 days
  leagues: 24 * 60 * 60 * 1000, // 24 hours
  fixtures: 20 * 60 * 1000, // 20 minutes
  standings: 30 * 60 * 1000, // 30 minutes
  live: 90 * 1000, // 90 seconds during active match
  liveIdle: 5 * 60 * 1000, // 5 minutes when no live match is running
  manualCooldown: 60 * 1000, // 60 seconds guard against repeated manual clicks
} as const;

const LIVE_STATUS_CODES = new Set(['1H', 'HT', '2H', 'ET', 'BT', 'P', 'SUSP', 'INT', 'LIVE']);
const FINISHED_STATUS_CODES = new Set(['FT', 'AET', 'PEN']);

interface CacheEntry<T> {
  value: T;
  fetchedAtMs: number;
  expiresAtMs: number;
  endpoint: string;
}

interface ApiFootballEnvelope<T> {
  errors?: Record<string, string> | string[] | null;
  results?: number;
  response?: T;
}

interface RawTeamEntry {
  team: {
    id: number;
    name: string;
    code: string | null;
    country: string;
    founded: number | null;
    national?: boolean;
  };
  venue?: {
    name?: string | null;
    city?: string | null;
  };
}

interface RawLeagueEntry {
  league: {
    id: number;
    name: string;
    type: string;
  };
  country: {
    name: string;
  };
  seasons: Array<{
    year: number;
    current: boolean;
    coverage?: {
      standings?: boolean;
      fixtures?: {
        events?: boolean;
        lineups?: boolean;
        statistics_fixtures?: boolean;
      };
    };
  }>;
}

interface RawFixtureEntry {
  fixture: {
    id: number;
    date: string;
    venue?: {
      name?: string | null;
      city?: string | null;
    };
    status: {
      long: string;
      short: string;
      elapsed: number | null;
    };
  };
  league: {
    id: number;
    name: string;
    season: number;
    round?: string | null;
  };
  teams: {
    home: { id: number; name: string };
    away: { id: number; name: string };
  };
  goals: {
    home: number | null;
    away: number | null;
  };
  events?: Array<{
    time?: { elapsed?: number | null; extra?: number | null };
    team?: { id?: number; name?: string };
    player?: { name?: string | null };
    assist?: { name?: string | null };
    type?: string;
    detail?: string;
  }>;
}

interface RawStandingEntry {
  league: {
    id: number;
    name: string;
    season: number;
    standings: Array<
      Array<{
        rank: number;
        team: { id: number; name: string };
        points: number;
        goalsDiff: number;
        group?: string | null;
        form?: string | null;
        description?: string | null;
        all: {
          played: number;
          win: number;
          draw: number;
          lose: number;
          goals: { for: number; against: number };
        };
      }>
    >;
  };
}

interface RawTeamStatsEntry {
  team: { id: number; name: string };
  statistics: Array<{ type: string; value: string | number | null }>;
}

interface RawLineupEntry {
  team: { id: number; name: string };
  formation?: string | null;
  coach?: { name?: string | null };
  startXI?: Array<{ player: { number?: number | null; name: string; pos?: string | null } }>;
  substitutes?: Array<{ player: { number?: number | null; name: string; pos?: string | null } }>;
}

export function extractApiErrors(errors: ApiFootballEnvelope<unknown>['errors']): string[] {
  if (!errors) {
    return [];
  }
  if (Array.isArray(errors)) {
    return errors.filter((e): e is string => typeof e === 'string' && e.trim().length > 0);
  }
  if (typeof errors === 'object') {
    return Object.entries(errors)
      .filter(([, v]) => typeof v === 'string' && v.trim().length > 0)
      .map(([k, v]) => `${k}: ${v.trim()}`);
  }
  return [];
}

/**
 * Pure helper: identifies the exact São Paulo FC men's first-team club entry from /teams search.
 */
export function selectSaoPauloClub(entries: RawTeamEntry[]): FootballClubInfo | null {
  if (!Array.isArray(entries) || entries.length === 0) {
    return null;
  }

  const normalize = (value: string) =>
    value
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim();

  const exactMatch =
    entries.find(
      (item) =>
        normalize(item.team.name) === 'sao paulo' &&
        normalize(item.team.country) === 'brazil' &&
        !item.team.national
    ) ??
    entries.find(
      (item) =>
        normalize(item.team.name) === 'sao paulo fc' &&
        normalize(item.team.country) === 'brazil'
    );

  if (!exactMatch) {
    return null;
  }

  return {
    id: exactMatch.team.id,
    name: exactMatch.team.name,
    code: exactMatch.team.code ?? null,
    country: exactMatch.team.country,
    founded: exactMatch.team.founded ?? null,
    venueName: exactMatch.venue?.name ?? null,
    venueCity: exactMatch.venue?.city ?? null,
  };
}

/**
 * Pure helper: maps API-Football raw fixture objects into domain RealMatchFixture items.
 */
export function mapFixtures(rawFixtures: RawFixtureEntry[], spfcTeamId: number): RealMatchFixture[] {
  return rawFixtures.map((entry) => {
    const statusShort = entry.fixture.status.short ?? 'NS';
    let category: RealMatchFixture['category'] = 'scheduled';
    if (LIVE_STATUS_CODES.has(statusShort)) {
      category = 'live';
    } else if (FINISHED_STATUS_CODES.has(statusShort)) {
      category = 'finished';
    }

    return {
      id: entry.fixture.id,
      leagueId: entry.league.id,
      leagueName: entry.league.name,
      leagueRound: entry.league.round ?? null,
      season: entry.league.season,
      kickoffIso: entry.fixture.date,
      venueName: entry.fixture.venue?.name ?? null,
      venueCity: entry.fixture.venue?.city ?? null,
      statusShort,
      statusLong: entry.fixture.status.long ?? statusShort,
      elapsedMinutes: entry.fixture.status.elapsed ?? null,
      category,
      homeTeamId: entry.teams.home.id,
      homeTeamName: entry.teams.home.name,
      awayTeamId: entry.teams.away.id,
      awayTeamName: entry.teams.away.name,
      homeScore: entry.goals.home,
      awayScore: entry.goals.away,
      isSpfcHome: entry.teams.home.id === spfcTeamId,
    };
  });
}

/**
 * Pure helper: splits fixtures into upcoming (asc) and recent results (desc).
 */
export function partitionFixtures(fixtures: RealMatchFixture[]): {
  upcomingFixtures: RealMatchFixture[];
  recentResults: RealMatchFixture[];
  allFixtures: RealMatchFixture[];
} {
  const sortedAsc = [...fixtures].sort(
    (a, b) => new Date(a.kickoffIso).getTime() - new Date(b.kickoffIso).getTime()
  );
  const upcomingFixtures = sortedAsc.filter((f) => f.category === 'scheduled');
  const recentResults = [...fixtures]
    .filter((f) => f.category === 'finished')
    .sort((a, b) => new Date(b.kickoffIso).getTime() - new Date(a.kickoffIso).getTime());

  return {
    upcomingFixtures,
    recentResults,
    allFixtures: sortedAsc,
  };
}

/**
 * Pure helper: maps API-Football standings groups into RealStandingsGroup[].
 */
export function mapStandingsGroups(
  rawEntry: RawStandingEntry | undefined,
  spfcTeamId: number
): RealStandingsGroup[] {
  if (!rawEntry?.league?.standings || !Array.isArray(rawEntry.league.standings)) {
    return [];
  }

  return rawEntry.league.standings
    .filter((group) => Array.isArray(group) && group.length > 0)
    .map((group, index) => {
      const groupName = group[0]?.group?.trim() || `Classificação ${index + 1}`;
      const rows: RealStandingsRow[] = group.map((row) => ({
        position: row.rank,
        teamId: row.team.id,
        clubName: row.team.name,
        isSpfc: row.team.id === spfcTeamId,
        points: row.points,
        played: row.all.played,
        won: row.all.win,
        drawn: row.all.draw,
        lost: row.all.lose,
        goalsFor: row.all.goals.for,
        goalsAgainst: row.all.goals.against,
        goalDifference: row.goalsDiff,
        form: row.form ?? null,
        description: row.description ?? null,
      }));
      return { groupName, rows };
    });
}

/**
 * Pure helper: parses plan season window if API-Football returns a Free plan restriction error.
 * Example API-Football message: "Free plans do not have access to this season, try from 2022 to 2024."
 */
export function parsePlanMaxAllowedSeason(errors: string[]): number | null {
  const joined = errors.join(' ');
  const rangeMatch = joined.match(/from\s+(\d{4})\s+to\s+(\d{4})/i);
  if (rangeMatch) {
    return Number(rangeMatch[2]);
  }
  return null;
}

const STAT_LABEL_MAP: ReadonlyArray<{ apiType: string; key: string; label: string }> = [
  { apiType: 'Ball Possession', key: 'possession', label: 'Posse de bola' },
  { apiType: 'Total Shots', key: 'shots_total', label: 'Finalizações totais' },
  { apiType: 'Shots on Goal', key: 'shots_on_target', label: 'Finalizações no gol' },
  { apiType: 'Corner Kicks', key: 'corners', label: 'Escanteios' },
  { apiType: 'Fouls', key: 'fouls', label: 'Faltas cometidas' },
  { apiType: 'Yellow Cards', key: 'yellow_cards', label: 'Cartões amarelos' },
  { apiType: 'Red Cards', key: 'red_cards', label: 'Cartões vermelhos' },
];

export function mapLiveStats(
  rawStats: RawTeamStatsEntry[],
  spfcTeamId: number
): RealLiveStatMetric[] {
  const spfcEntry = rawStats.find((s) => s.team.id === spfcTeamId);
  const oppEntry = rawStats.find((s) => s.team.id !== spfcTeamId);

  const findVal = (entry: RawTeamStatsEntry | undefined, type: string): string | null => {
    const found = entry?.statistics?.find((st) => st.type === type);
    if (found?.value === null || found?.value === undefined) {
      return null;
    }
    return String(found.value);
  };

  return STAT_LABEL_MAP.map((spec) => ({
    key: spec.key,
    label: spec.label,
    spfcValue: findVal(spfcEntry, spec.apiType),
    opponentValue: findVal(oppEntry, spec.apiType),
  }));
}

export function mapLiveLineups(
  rawLineups: RawLineupEntry[],
  spfcTeamId: number
): { spfc: RealLiveLineupSide | null; opponent: RealLiveLineupSide | null } {
  const toSide = (entry: RawLineupEntry | undefined): RealLiveLineupSide | null => {
    if (!entry) {
      return null;
    }
    return {
      teamName: entry.team.name,
      formation: entry.formation ?? null,
      coachName: entry.coach?.name ?? null,
      starters: (entry.startXI ?? []).map((s) => ({
        number: s.player.number ?? null,
        name: s.player.name,
        pos: s.player.pos ?? null,
      })),
      substitutes: (entry.substitutes ?? []).map((s) => ({
        number: s.player.number ?? null,
        name: s.player.name,
        pos: s.player.pos ?? null,
      })),
    };
  };

  return {
    spfc: toSide(rawLineups.find((l) => l.team.id === spfcTeamId)),
    opponent: toSide(rawLineups.find((l) => l.team.id !== spfcTeamId)),
  };
}

export function mapLiveEvents(rawFixture: RawFixtureEntry): RealLiveEvent[] {
  if (!Array.isArray(rawFixture.events)) {
    return [];
  }
  return rawFixture.events.map((ev, idx) => ({
    id: `${rawFixture.fixture.id}-${idx}-${ev.time?.elapsed ?? 0}`,
    minute: ev.time?.elapsed ?? 0,
    extraMinute: ev.time?.extra ?? null,
    teamId: ev.team?.id ?? 0,
    teamName: ev.team?.name ?? '',
    playerName: ev.player?.name ?? null,
    assistName: ev.assist?.name ?? null,
    type: ev.type ?? 'Event',
    detail: ev.detail ?? '',
  }));
}

export class FootballDataProvider {
  private readonly cache = new Map<string, CacheEntry<unknown>>();
  private readonly inflight = new Map<string, Promise<unknown>>();
  private readonly persistToDisk: boolean;
  private readonly fetchImpl: typeof fetch;
  private requestsRemaining: number | null = null;
  private requestsLimit: number | null = null;
  private sessionUpstreamCalls = 0;

  constructor(options?: { persistToDisk?: boolean; fetchImpl?: typeof fetch }) {
    this.persistToDisk = options?.persistToDisk ?? true;
    this.fetchImpl = options?.fetchImpl ?? fetch;
    if (this.persistToDisk) {
      this.loadDiskCache();
    }
  }

  private loadDiskCache(): void {
    try {
      if (!fs.existsSync(CACHE_FILE_PATH)) {
        return;
      }
      const raw = fs.readFileSync(CACHE_FILE_PATH, 'utf8');
      const parsed = JSON.parse(raw) as {
        entries?: Record<string, CacheEntry<unknown>>;
        requestsRemaining?: number | null;
        requestsLimit?: number | null;
      };
      const now = Date.now();
      if (parsed.entries && typeof parsed.entries === 'object') {
        for (const [key, entry] of Object.entries(parsed.entries)) {
          if (entry && typeof entry.expiresAtMs === 'number' && entry.expiresAtMs > now) {
            this.cache.set(key, entry);
          }
        }
      }
      if (typeof parsed.requestsRemaining === 'number') {
        this.requestsRemaining = parsed.requestsRemaining;
      }
      if (typeof parsed.requestsLimit === 'number') {
        this.requestsLimit = parsed.requestsLimit;
      }
    } catch {
      // Ignore corrupt or missing disk cache
    }
  }

  private saveDiskCache(): void {
    if (!this.persistToDisk) {
      return;
    }
    try {
      const entries: Record<string, CacheEntry<unknown>> = {};
      const now = Date.now();
      for (const [key, entry] of this.cache.entries()) {
        if (entry.expiresAtMs > now) {
          entries[key] = entry;
        }
      }
      fs.writeFileSync(
        CACHE_FILE_PATH,
        JSON.stringify({
          entries,
          requestsRemaining: this.requestsRemaining,
          requestsLimit: this.requestsLimit,
        }),
        'utf8'
      );
    } catch {
      // Non-fatal disk cache write failure
    }
  }

  private getApiKey(): string | null {
    const key = process.env.API_FOOTBALL_KEY?.trim();
    return key && key.length > 0 ? key : null;
  }

  private async fetchApi<T>(
    cacheKey: string,
    endpointPath: string,
    ttlMs: number,
    forceRefresh = false
  ): Promise<{ data: ApiFootballEnvelope<T>; fromCache: boolean; fetchedAtIso: string }> {
    const now = Date.now();
    const cached = this.cache.get(cacheKey) as CacheEntry<ApiFootballEnvelope<T>> | undefined;

    if (cached && cached.expiresAtMs > now) {
      // Guard against accidental quota drain from rapid manual refresh clicks
      const withinCooldown = now - cached.fetchedAtMs < TTL_MS.manualCooldown;
      if (!forceRefresh || withinCooldown) {
        return {
          data: cached.value,
          fromCache: true,
          fetchedAtIso: new Date(cached.fetchedAtMs).toISOString(),
        };
      }
    }

    const existingPromise = this.inflight.get(cacheKey) as
      | Promise<{ data: ApiFootballEnvelope<T>; fromCache: boolean; fetchedAtIso: string }>
      | undefined;
    if (existingPromise) {
      return existingPromise;
    }

    const run = (async () => {
      const apiKey = this.getApiKey();
      if (!apiKey) {
        throw new Error('Variável API_FOOTBALL_KEY não configurada no backend.');
      }

      const url = `${API_BASE_URL}${endpointPath}`;
      const response = await this.fetchImpl(url, {
        method: 'GET',
        headers: {
          'x-apisports-key': apiKey,
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(12_000),
      });

      const remHeader = response.headers.get('x-ratelimit-requests-remaining');
      const limHeader = response.headers.get('x-ratelimit-requests-limit');
      if (remHeader !== null && !Number.isNaN(Number(remHeader))) {
        this.requestsRemaining = Number(remHeader);
      }
      if (limHeader !== null && !Number.isNaN(Number(limHeader))) {
        this.requestsLimit = Number(limHeader);
      }

      this.sessionUpstreamCalls += 1;

      const body = (await response.json()) as ApiFootballEnvelope<T>;
      if (!response.ok) {
        throw new Error(`API-Football retornou HTTP ${response.status} em ${endpointPath}.`);
      }

      const fetchedAtMs = Date.now();
      const apiErrors = extractApiErrors(body.errors);
      const isPlanWindowError = apiErrors.length > 0 && parsePlanMaxAllowedSeason(apiErrors) !== null;

      if (apiErrors.length === 0 || isPlanWindowError) {
        const effectiveTtlMs = isPlanWindowError ? TTL_MS.leagues : ttlMs;
        const entry: CacheEntry<ApiFootballEnvelope<T>> = {
          value: body,
          fetchedAtMs,
          expiresAtMs: fetchedAtMs + effectiveTtlMs,
          endpoint: endpointPath,
        };
        this.cache.set(cacheKey, entry);
        this.saveDiskCache();
      }

      return {
        data: body,
        fromCache: false,
        fetchedAtIso: new Date(fetchedAtMs).toISOString(),
      };
    })();

    this.inflight.set(cacheKey, run);
    try {
      return await run;
    } finally {
      this.inflight.delete(cacheKey);
    }
  }

  private buildMeta(
    fromCache: boolean,
    fetchedAtIso: string,
    endpointsUsed: string[]
  ): FootballQuotaMeta {
    return {
      fromCache,
      fetchedAtIso,
      requestsRemaining: this.requestsRemaining,
      requestsLimit: this.requestsLimit,
      sessionUpstreamCalls: this.sessionUpstreamCalls,
      endpointsUsed,
    };
  }

  async discoverClub(): Promise<{
    club: FootballClubInfo;
    fromCache: boolean;
    fetchedAtIso: string;
    endpoint: string;
  }> {
    const endpoint = '/teams?search=Sao%20Paulo';
    const res = await this.fetchApi<RawTeamEntry[]>('spfc_club_discovery', endpoint, TTL_MS.club);
    const errors = extractApiErrors(res.data.errors);
    if (errors.length > 0) {
      throw new Error(errors.join(' | '));
    }
    const club = selectSaoPauloClub(res.data.response ?? []);
    if (!club) {
      throw new Error('São Paulo FC não foi encontrado na consulta /teams da API-Football.');
    }
    return {
      club,
      fromCache: res.fromCache,
      fetchedAtIso: res.fetchedAtIso,
      endpoint,
    };
  }

  async getLeaguesForClub(teamId: number): Promise<{
    rawLeagues: RawLeagueEntry[];
    fromCache: boolean;
    fetchedAtIso: string;
    endpoint: string;
  }> {
    const endpoint = `/leagues?team=${teamId}`;
    const res = await this.fetchApi<RawLeagueEntry[]>(
      `spfc_leagues_${teamId}`,
      endpoint,
      TTL_MS.leagues
    );
    const errors = extractApiErrors(res.data.errors);
    if (errors.length > 0) {
      throw new Error(errors.join(' | '));
    }
    return {
      rawLeagues: res.data.response ?? [],
      fromCache: res.fromCache,
      fetchedAtIso: res.fetchedAtIso,
      endpoint,
    };
  }

  async getOverview(options?: { forceRefresh?: boolean }): Promise<FootballOverviewPayload> {
    const endpointsUsed: string[] = [];
    let allFromCache = true;
    let latestFetchedIso = new Date().toISOString();

    try {
      const clubRes = await this.discoverClub();
      endpointsUsed.push(clubRes.endpoint);
      allFromCache = allFromCache && clubRes.fromCache;
      latestFetchedIso = clubRes.fetchedAtIso;

      const leaguesRes = await this.getLeaguesForClub(clubRes.club.id);
      endpointsUsed.push(leaguesRes.endpoint);
      allFromCache = allFromCache && leaguesRes.fromCache;
      latestFetchedIso = leaguesRes.fetchedAtIso;

      // Determine all seasons available for SPFC from /leagues response (no invented years)
      const seasonSet = new Set<number>();
      for (const entry of leaguesRes.rawLeagues) {
        for (const s of entry.seasons ?? []) {
          if (typeof s.year === 'number') {
            seasonSet.add(s.year);
          }
        }
      }
      const availableSeasons = Array.from(seasonSet).sort((a, b) => b - a);
      const preferredSeason = availableSeasons[0] ?? new Date().getUTCFullYear();

      // Fetch fixtures for preferredSeason; if Free Plan rejects that season, detect max allowed season automatically
      let activeSeason = preferredSeason;
      let planLimitationNote: string | null = null;
      let rawFixtures: RawFixtureEntry[] = [];

      const firstEndpoint = `/fixtures?team=${clubRes.club.id}&season=${preferredSeason}`;
      const firstFixturesRes = await this.fetchApi<RawFixtureEntry[]>(
        `spfc_fixtures_${clubRes.club.id}_${preferredSeason}`,
        firstEndpoint,
        TTL_MS.fixtures,
        Boolean(options?.forceRefresh)
      );
      endpointsUsed.push(firstEndpoint);
      allFromCache = allFromCache && firstFixturesRes.fromCache;
      latestFetchedIso = firstFixturesRes.fetchedAtIso;

      const firstErrors = extractApiErrors(firstFixturesRes.data.errors);
      if (firstErrors.length > 0) {
        const planMaxSeason = parsePlanMaxAllowedSeason(firstErrors);
        if (planMaxSeason && availableSeasons.includes(planMaxSeason)) {
          planLimitationNote = `Plano Free da API-Football restringe a temporada ${preferredSeason} (${firstErrors.join(' ')}). Exibindo dados reais da temporada mais recente liberada pelo plano (${planMaxSeason}).`;
          activeSeason = planMaxSeason;
          const fallbackEndpoint = `/fixtures?team=${clubRes.club.id}&season=${activeSeason}`;
          const fallbackRes = await this.fetchApi<RawFixtureEntry[]>(
            `spfc_fixtures_${clubRes.club.id}_${activeSeason}`,
            fallbackEndpoint,
            TTL_MS.fixtures,
            Boolean(options?.forceRefresh)
          );
          endpointsUsed.push(fallbackEndpoint);
          allFromCache = allFromCache && fallbackRes.fromCache;
          latestFetchedIso = fallbackRes.fetchedAtIso;

          const fallbackErrors = extractApiErrors(fallbackRes.data.errors);
          if (fallbackErrors.length > 0) {
            throw new Error(fallbackErrors.join(' | '));
          }
          rawFixtures = fallbackRes.data.response ?? [];
        } else {
          throw new Error(firstErrors.join(' | '));
        }
      } else {
        rawFixtures = firstFixturesRes.data.response ?? [];
      }

      // Extract real competitions for activeSeason (prefer those with fixtures or present in activeSeason)
      const competitions: FootballCompetitionInfo[] = [];
      for (const entry of leaguesRes.rawLeagues) {
        const seasonInfo = (entry.seasons ?? []).find((s) => s.year === activeSeason);
        if (!seasonInfo) {
          continue;
        }
        competitions.push({
          id: entry.league.id,
          name: entry.league.name,
          type: entry.league.type,
          country: entry.country.name,
          season: activeSeason,
          hasStandings: Boolean(seasonInfo.coverage?.standings),
          hasEvents: Boolean(seasonInfo.coverage?.fixtures?.events),
          hasStatistics: Boolean(seasonInfo.coverage?.fixtures?.statistics_fixtures),
          hasLineups: Boolean(seasonInfo.coverage?.fixtures?.lineups),
        });
      }

      // Sort competitions so major Brazilian/Continental league competitions appear first
      const leagueFixtureCounts = new Map<number, number>();
      for (const fx of rawFixtures) {
        leagueFixtureCounts.set(fx.league.id, (leagueFixtureCounts.get(fx.league.id) ?? 0) + 1);
      }
      competitions.sort((a, b) => {
        if (a.hasStandings !== b.hasStandings) {
          return a.hasStandings ? -1 : 1;
        }
        return (leagueFixtureCounts.get(b.id) ?? 0) - (leagueFixtureCounts.get(a.id) ?? 0);
      });

      const mappedFixtures = mapFixtures(rawFixtures, clubRes.club.id);
      const { upcomingFixtures, recentResults, allFixtures } = partitionFixtures(mappedFixtures);

      // Detect live match strictly from real API-Football endpoint /fixtures?team=<id>&live=all (never simulated)
      let liveRawFixture: RawFixtureEntry | undefined = rawFixtures.find((fx) =>
        LIVE_STATUS_CODES.has(fx.fixture.status.short ?? '')
      );
      let liveCheckNote: string | null = null;

      if (!liveRawFixture) {
        const liveCheckEndpoint = `/fixtures?team=${clubRes.club.id}&live=all`;
        try {
          const liveCheckRes = await this.fetchApi<RawFixtureEntry[]>(
            `spfc_live_check_${clubRes.club.id}`,
            liveCheckEndpoint,
            TTL_MS.liveIdle,
            Boolean(options?.forceRefresh)
          );
          endpointsUsed.push(liveCheckEndpoint);
          allFromCache = allFromCache && liveCheckRes.fromCache;
          latestFetchedIso = liveCheckRes.fetchedAtIso;

          const liveErrors = extractApiErrors(liveCheckRes.data.errors);
          if (liveErrors.length > 0) {
            liveCheckNote = `Verificação ao vivo limitada pelo plano atual (${liveErrors.join(' ')}).`;
          } else {
            liveRawFixture = (liveCheckRes.data.response ?? []).find((fx) =>
              LIVE_STATUS_CODES.has(fx.fixture.status.short ?? '')
            );
          }
        } catch {
          liveCheckNote = 'Não foi possível verificar partidas ao vivo no momento.';
        }
      }

      let live: RealLiveMatchData;
      if (liveRawFixture) {
        const liveFixture = mapFixtures([liveRawFixture], clubRes.club.id)[0];
        let events: RealLiveEvent[] = mapLiveEvents(liveRawFixture);
        let stats: RealLiveStatMetric[] = [];
        let lineups: RealLiveMatchData['lineups'] = { spfc: null, opponent: null };

        // Only fetch live details when a real match is actively in progress!
        const liveDetailEndpoint = `/fixtures?id=${liveFixture.id}`;
        try {
          const detailRes = await this.fetchApi<RawFixtureEntry[]>(
            `spfc_live_detail_${liveFixture.id}`,
            liveDetailEndpoint,
            TTL_MS.live,
            Boolean(options?.forceRefresh)
          );
          endpointsUsed.push(liveDetailEndpoint);
          const detailedEntry = detailRes.data.response?.[0];
          if (detailedEntry) {
            events = mapLiveEvents(detailedEntry);
          }

          const statsEndpoint = `/fixtures/statistics?fixture=${liveFixture.id}`;
          const statsRes = await this.fetchApi<RawTeamStatsEntry[]>(
            `spfc_live_stats_${liveFixture.id}`,
            statsEndpoint,
            TTL_MS.live
          );
          endpointsUsed.push(statsEndpoint);
          stats = mapLiveStats(statsRes.data.response ?? [], clubRes.club.id);

          const lineupsEndpoint = `/fixtures/lineups?fixture=${liveFixture.id}`;
          const lineupsRes = await this.fetchApi<RawLineupEntry[]>(
            `spfc_live_lineups_${liveFixture.id}`,
            lineupsEndpoint,
            TTL_MS.fixtures
          );
          endpointsUsed.push(lineupsEndpoint);
          lineups = mapLiveLineups(lineupsRes.data.response ?? [], clubRes.club.id);
        } catch {
          // Keep core scoreboard even if auxiliary live stats/lineups fail
        }

        live = {
          isLive: true,
          fixture: liveFixture,
          events,
          stats,
          lineups,
          message: `Partida em andamento: ${liveFixture.homeTeamName} × ${liveFixture.awayTeamName}.`,
        };
      } else {
        live = {
          isLive: false,
          fixture: null,
          events: [],
          stats: [],
          lineups: { spfc: null, opponent: null },
          message:
            liveCheckNote ??
            'Nenhuma partida do São Paulo em andamento neste momento (verificado na API-Football).',
        };
      }

      // Check if we already have cached primary standings (zero extra API call if not yet loaded)
      let spfcPrimaryStanding: FootballOverviewPayload['spfcPrimaryStanding'] = null;
      const primaryLeague = competitions.find((c) => c.hasStandings);
      if (primaryLeague) {
        const standingCacheKey = `spfc_standings_${primaryLeague.id}_${activeSeason}`;
        const cachedStanding = this.cache.get(standingCacheKey) as
          | CacheEntry<ApiFootballEnvelope<RawStandingEntry[]>>
          | undefined;
        if (cachedStanding) {
          const groups = mapStandingsGroups(cachedStanding.value.response?.[0], clubRes.club.id);
          for (const g of groups) {
            const spfcRow = g.rows.find((r) => r.isSpfc);
            if (spfcRow) {
              spfcPrimaryStanding = {
                leagueId: primaryLeague.id,
                leagueName: primaryLeague.name,
                season: activeSeason,
                position: spfcRow.position,
                points: spfcRow.points,
                played: spfcRow.played,
              };
              break;
            }
          }
        }
      }

      return {
        status: 'ready',
        club: clubRes.club,
        activeSeason,
        availableSeasons,
        planLimitationNote,
        competitions,
        upcomingFixtures,
        recentResults,
        allFixtures,
        live,
        spfcPrimaryStanding,
        message: `Dados reais carregados da API-Football para ${clubRes.club.name} (ID ${clubRes.club.id}, temporada ${activeSeason}).`,
        meta: this.buildMeta(allFromCache, latestFetchedIso, endpointsUsed),
      };
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Falha ao consultar a API-Football.';
      return {
        status: 'unavailable',
        club: null,
        activeSeason: null,
        availableSeasons: [],
        planLimitationNote: null,
        competitions: [],
        upcomingFixtures: [],
        recentResults: [],
        allFixtures: [],
        live: {
          isLive: false,
          fixture: null,
          events: [],
          stats: [],
          lineups: { spfc: null, opponent: null },
          message: msg,
        },
        spfcPrimaryStanding: null,
        message: msg,
        meta: this.buildMeta(false, new Date().toISOString(), endpointsUsed),
      };
    }
  }

  async getStandings(
    leagueId: number,
    season: number,
    options?: { forceRefresh?: boolean }
  ): Promise<FootballStandingsPayload> {
    const endpoint = `/standings?league=${leagueId}&season=${season}`;
    const endpointsUsed = [endpoint];

    try {
      const clubRes = await this.discoverClub();
      const res = await this.fetchApi<RawStandingEntry[]>(
        `spfc_standings_${leagueId}_${season}`,
        endpoint,
        TTL_MS.standings,
        Boolean(options?.forceRefresh)
      );

      const errors = extractApiErrors(res.data.errors);
      if (errors.length > 0) {
        return {
          status: 'unavailable',
          leagueId,
          leagueName: `Competição #${leagueId}`,
          season,
          hasStandings: false,
          groups: [],
          message: `Classificação indisponível na API-Football: ${errors.join(' ')}`,
          meta: this.buildMeta(res.fromCache, res.fetchedAtIso, endpointsUsed),
        };
      }

      const rawEntry = res.data.response?.[0];
      const groups = mapStandingsGroups(rawEntry, clubRes.club.id);

      if (groups.length === 0) {
        return {
          status: 'ready',
          leagueId,
          leagueName: rawEntry?.league?.name ?? `Competição #${leagueId}`,
          season,
          hasStandings: false,
          groups: [],
          message:
            'Esta competição não possui tabela de classificação disponível na API-Football (formato eliminatório ou sem tabela publicada para esta temporada).',
          meta: this.buildMeta(res.fromCache, res.fetchedAtIso, endpointsUsed),
        };
      }

      return {
        status: 'ready',
        leagueId,
        leagueName: rawEntry?.league?.name ?? `Competição #${leagueId}`,
        season,
        hasStandings: true,
        groups,
        message: `Tabela real carregada da API-Football (${rawEntry?.league?.name ?? leagueId} · ${season}).`,
        meta: this.buildMeta(res.fromCache, res.fetchedAtIso, endpointsUsed),
      };
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Falha ao carregar classificação da API-Football.';
      return {
        status: 'unavailable',
        leagueId,
        leagueName: `Competição #${leagueId}`,
        season,
        hasStandings: false,
        groups: [],
        message: msg,
        meta: this.buildMeta(false, new Date().toISOString(), endpointsUsed),
      };
    }
  }

  /**
   * Read-only single-shot diagnostic probe for checking whether the active API-Football plan
   * permits querying a specific season (e.g. 2026) for a team ID (e.g. 126).
   * Cached for 24h on disk/memory so it is never repeated unnecessarily.
   */
  async probeTeamSeason(
    teamId: number,
    season: number
  ): Promise<{
    endpoint: string;
    teamId: number;
    season: number;
    allowed: boolean;
    resultsCount: number;
    errors: string[];
    fromCache: boolean;
    fetchedAtIso: string;
    requestsRemaining: number | null;
    requestsLimit: number | null;
  }> {
    const endpoint = `/fixtures?team=${teamId}&season=${season}`;
    const cacheKey = `spfc_fixtures_${teamId}_${season}`;
    const res = await this.fetchApi<RawFixtureEntry[]>(cacheKey, endpoint, TTL_MS.leagues, false);
    const errors = extractApiErrors(res.data.errors);
    const resultsCount = Array.isArray(res.data.response) ? res.data.response.length : 0;

    return {
      endpoint,
      teamId,
      season,
      allowed: errors.length === 0,
      resultsCount,
      errors,
      fromCache: res.fromCache,
      fetchedAtIso: res.fetchedAtIso,
      requestsRemaining: this.requestsRemaining,
      requestsLimit: this.requestsLimit,
    };
  }
}

export const footballDataProvider = new FootballDataProvider();
