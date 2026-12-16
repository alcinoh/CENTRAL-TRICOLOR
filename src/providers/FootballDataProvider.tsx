import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { apiFetch } from '../config/api';
import {
  CLUB_REGISTRY_SEED,
  type ClubRegistryEntry,
  type ClubRegistryPayload,
} from '../config/clubRegistrySeed';
import { sharedCompetitions2027Client } from '../services/competitions2027Client';
import type { Agenda2027Payload } from '../types/agenda';
import type {
  Competition2027DetailPayload,
  Competition2027Id,
  CompetitionMatch2027DetailPayload,
  Competitions2027OverviewPayload,
  Competitions2027RefreshStatus,
} from '../types/competitions2027';
import type {
  FootballOverviewPayload,
  FootballStandingsPayload,
} from '../types/football';

export interface FootballDataContextValue {
  // Canonical Clubs & Crests Registry (cached 7 days on BFF, zero extra upstream API calls)
  clubRegistry: ClubRegistryPayload | null;
  isLoadingClubRegistry: boolean;
  refreshClubRegistry: (forceRefresh?: boolean) => Promise<void>;

  // Official 2027 schedule (FPF / SPFC / CBF primary authority)
  agenda2027: Agenda2027Payload | null;
  isLoadingAgenda2027: boolean;
  agenda2027Error: string | null;
  refreshAgenda2027: (forceRefresh?: boolean) => Promise<void>;

  // Central de Competições 2027 (lazy-loaded BFF overview, competition detail & match detail with ETag/304)
  competitions2027Overview: Competitions2027OverviewPayload | null;
  isLoadingCompetitions2027Overview: boolean;
  competitions2027OverviewError: string | null;
  competitions2027RefreshStatus: Competitions2027RefreshStatus;
  competitions2027LastCheckedAtIso: string | null;
  competition2027DetailsById: Partial<Record<Competition2027Id, Competition2027DetailPayload>>;
  loadingCompetition2027Ids: Partial<Record<Competition2027Id, boolean>>;
  competition2027DetailErrors: Partial<Record<Competition2027Id, string | null>>;
  match2027DetailsById: Record<string, CompetitionMatch2027DetailPayload>;
  loadingMatch2027Ids: Record<string, boolean>;
  match2027DetailErrors: Record<string, string | null>;
  loadCompetitions2027Overview: (
    forceRefresh?: boolean
  ) => Promise<Competitions2027OverviewPayload | null>;
  loadCompetition2027Detail: (
    competitionId: Competition2027Id,
    forceRefresh?: boolean
  ) => Promise<Competition2027DetailPayload | null>;
  loadMatch2027Detail: (
    matchId: string,
    forceRefresh?: boolean
  ) => Promise<CompetitionMatch2027DetailPayload | null>;

  // Current 2026 season (API Dados Futebol - Free plan)
  overview: FootballOverviewPayload | null;
  isLoadingOverview: boolean;
  overviewError: string | null;
  standingsByKey: Record<string, FootballStandingsPayload>;
  loadingStandingsKeys: Record<string, boolean>;
  standingsErrorByKey: Record<string, string | null>;
  refreshOverview: (
    forceRefresh?: boolean,
    options?: { includeLive?: boolean }
  ) => Promise<void>;
  loadStandings: (
    competitionId: number,
    season: number,
    forceRefresh?: boolean
  ) => Promise<FootballStandingsPayload | null>;

  // Strictly separated Historical Archive (API-Football 2022-2024, lazy-loaded on demand)
  historicalOverview: FootballOverviewPayload | null;
  isLoadingHistoricalOverview: boolean;
  historicalOverviewError: string | null;
  historicalStandingsByKey: Record<string, FootballStandingsPayload>;
  loadingHistoricalStandingsKeys: Record<string, boolean>;
  historicalStandingsErrorByKey: Record<string, string | null>;
  loadHistoricalOverview: (forceRefresh?: boolean) => Promise<void>;
  loadHistoricalStandings: (
    leagueId: number,
    season: number,
    forceRefresh?: boolean
  ) => Promise<FootballStandingsPayload | null>;
}

const FootballDataContext = createContext<FootballDataContextValue | null>(null);

// Module-level deduplication prevents duplicate fetches in React StrictMode double-mount
let sharedClubRegistryInflight: Promise<ClubRegistryPayload> | null = null;
let sharedAgenda2027Inflight: Promise<Agenda2027Payload> | null = null;
let sharedCurrentOverviewInflight: Promise<FootballOverviewPayload> | null = null;
const sharedCurrentStandingsInflight = new Map<string, Promise<FootballStandingsPayload>>();

let sharedHistoricalOverviewInflight: Promise<FootballOverviewPayload> | null = null;
const sharedHistoricalStandingsInflight = new Map<string, Promise<FootballStandingsPayload>>();

async function fetchClubRegistryFromServer(
  forceRefresh: boolean
): Promise<ClubRegistryPayload> {
  if (!forceRefresh && sharedClubRegistryInflight) {
    return sharedClubRegistryInflight;
  }

  const url = forceRefresh ? '/api/clubs/registry?refresh=1' : '/api/clubs/registry';
  const req = apiFetch(url, {
    method: 'GET',
  }).then(async (res) => {
    const payload = (await res.json()) as ClubRegistryPayload & { message?: string };
    if (!res.ok) {
      throw new Error(
        payload.message || `Falha HTTP ${res.status} ao consultar o cadastro de clubes e escudos.`
      );
    }
    return payload;
  });

  if (!forceRefresh) {
    sharedClubRegistryInflight = req;
    req.finally(() => {
      sharedClubRegistryInflight = null;
    });
  }

  return req;
}

async function fetchAgenda2027FromServer(forceRefresh: boolean): Promise<Agenda2027Payload> {
  if (!forceRefresh && sharedAgenda2027Inflight) {
    return sharedAgenda2027Inflight;
  }

  const url = forceRefresh ? '/api/agenda/2027?refresh=1' : '/api/agenda/2027';
  const req = apiFetch(url, {
    method: 'GET',
  }).then(async (res) => {
    const payload = (await res.json()) as Agenda2027Payload & { message?: string };
    if (!res.ok) {
      throw new Error(
        payload.message || `Falha HTTP ${res.status} ao consultar a Agenda 2027 oficial.`
      );
    }
    return payload;
  });

  if (!forceRefresh) {
    sharedAgenda2027Inflight = req;
    req.finally(() => {
      sharedAgenda2027Inflight = null;
    });
  }

  return req;
}

async function fetchCurrentOverviewFromServer(
  forceRefresh: boolean,
  includeLive = false
): Promise<FootballOverviewPayload> {
  if (!forceRefresh && !includeLive && sharedCurrentOverviewInflight) {
    return sharedCurrentOverviewInflight;
  }

  const params = new URLSearchParams();
  if (forceRefresh) {
    params.set('refresh', '1');
  }
  if (includeLive) {
    params.set('scope', 'live');
  }
  const queryString = params.toString();
  const url = queryString
    ? `/api/football/current/overview?${queryString}`
    : '/api/football/current/overview';
  const req = apiFetch(url, {
    method: 'GET',
  }).then(async (res) => {
    const payload = (await res.json()) as FootballOverviewPayload;
    if (!res.ok && payload.status !== 'unavailable') {
      throw new Error(
        payload.message || `Falha HTTP ${res.status} ao consultar dados atuais de 2026.`
      );
    }
    return payload;
  });

  if (!forceRefresh) {
    sharedCurrentOverviewInflight = req;
    req.finally(() => {
      sharedCurrentOverviewInflight = null;
    });
  }

  return req;
}

async function fetchCurrentStandingsFromServer(
  competitionId: number,
  forceRefresh: boolean
): Promise<FootballStandingsPayload> {
  const key = `current_${competitionId}`;
  if (!forceRefresh && sharedCurrentStandingsInflight.has(key)) {
    return sharedCurrentStandingsInflight.get(key)!;
  }

  const query = new URLSearchParams({
    competition: String(competitionId),
  });
  if (forceRefresh) {
    query.set('refresh', '1');
  }

  const req = apiFetch(`/api/football/current/standings?${query.toString()}`, {
    method: 'GET',
  }).then(async (res) => {
    const payload = (await res.json()) as FootballStandingsPayload;
    if (!res.ok && payload.status !== 'unavailable') {
      throw new Error(
        payload.message || `Falha HTTP ${res.status} ao consultar classificação atual.`
      );
    }
    return payload;
  });

  if (!forceRefresh) {
    sharedCurrentStandingsInflight.set(key, req);
    req.finally(() => {
      sharedCurrentStandingsInflight.delete(key);
    });
  }

  return req;
}

async function fetchHistoricalOverviewFromServer(
  forceRefresh: boolean
): Promise<FootballOverviewPayload> {
  if (!forceRefresh && sharedHistoricalOverviewInflight) {
    return sharedHistoricalOverviewInflight;
  }

  const url = forceRefresh ? '/api/football/overview?refresh=1' : '/api/football/overview';
  const req = apiFetch(url, {
    method: 'GET',
  }).then(async (res) => {
    const payload = (await res.json()) as FootballOverviewPayload;
    if (!res.ok && payload.status !== 'unavailable') {
      throw new Error(
        payload.message || `Falha HTTP ${res.status} ao consultar dados históricos.`
      );
    }
    return {
      ...payload,
      sourceProvider: 'api-football' as const,
      sourceLabel: 'API-Football (Arquivo histórico)',
      isHistoricalArchive: true,
    };
  });

  if (!forceRefresh) {
    sharedHistoricalOverviewInflight = req;
    req.finally(() => {
      sharedHistoricalOverviewInflight = null;
    });
  }

  return req;
}

async function fetchHistoricalStandingsFromServer(
  leagueId: number,
  season: number,
  forceRefresh: boolean
): Promise<FootballStandingsPayload> {
  const key = `hist_${leagueId}_${season}`;
  if (!forceRefresh && sharedHistoricalStandingsInflight.has(key)) {
    return sharedHistoricalStandingsInflight.get(key)!;
  }

  const query = new URLSearchParams({
    league: String(leagueId),
    season: String(season),
  });
  if (forceRefresh) {
    query.set('refresh', '1');
  }

  const req = apiFetch(`/api/football/standings?${query.toString()}`, {
    method: 'GET',
  }).then(async (res) => {
    const payload = (await res.json()) as FootballStandingsPayload;
    if (!res.ok && payload.status !== 'unavailable') {
      throw new Error(
        payload.message || `Falha HTTP ${res.status} ao consultar classificação histórica.`
      );
    }
    return {
      ...payload,
      sourceProvider: 'api-football' as const,
      sourceLabel: 'API-Football (Arquivo histórico)',
      isHistoricalArchive: true,
    };
  });

  if (!forceRefresh) {
    sharedHistoricalStandingsInflight.set(key, req);
    req.finally(() => {
      sharedHistoricalStandingsInflight.delete(key);
    });
  }

  return req;
}

export function FootballDataProvider({ children }: { children: ReactNode }) {
  // Canonical Clubs & Crests Registry
  const [clubRegistry, setClubRegistry] = useState<ClubRegistryPayload | null>(null);
  const [isLoadingClubRegistry, setIsLoadingClubRegistry] = useState<boolean>(true);

  // Official 2027 schedule state (FPF / SPFC / CBF)
  const [agenda2027, setAgenda2027] = useState<Agenda2027Payload | null>(null);
  const [isLoadingAgenda2027, setIsLoadingAgenda2027] = useState<boolean>(true);
  const [agenda2027Error, setAgenda2027Error] = useState<string | null>(null);

  // Central de Competições 2027 state (lazy-loaded on demand via ETag/304 BFF client)
  const [competitions2027Overview, setCompetitions2027Overview] =
    useState<Competitions2027OverviewPayload | null>(null);
  const [isLoadingCompetitions2027Overview, setIsLoadingCompetitions2027Overview] =
    useState<boolean>(false);
  const [competitions2027OverviewError, setCompetitions2027OverviewError] = useState<string | null>(
    null
  );
  const [competitions2027RefreshStatus, setCompetitions2027RefreshStatus] =
    useState<Competitions2027RefreshStatus>('idle');
  const [competitions2027LastCheckedAtIso, setCompetitions2027LastCheckedAtIso] = useState<
    string | null
  >(null);
  const [competition2027DetailsById, setCompetition2027DetailsById] = useState<
    Partial<Record<Competition2027Id, Competition2027DetailPayload>>
  >({});
  const [loadingCompetition2027Ids, setLoadingCompetition2027Ids] = useState<
    Partial<Record<Competition2027Id, boolean>>
  >({});
  const [competition2027DetailErrors, setCompetition2027DetailErrors] = useState<
    Partial<Record<Competition2027Id, string | null>>
  >({});
  const [match2027DetailsById, setMatch2027DetailsById] = useState<
    Record<string, CompetitionMatch2027DetailPayload>
  >({});
  const [loadingMatch2027Ids, setLoadingMatch2027Ids] = useState<Record<string, boolean>>({});
  const [match2027DetailErrors, setMatch2027DetailErrors] = useState<Record<string, string | null>>(
    {}
  );

  // Current 2026 season state (API Dados Futebol)
  const [overview, setOverview] = useState<FootballOverviewPayload | null>(null);
  const [isLoadingOverview, setIsLoadingOverview] = useState<boolean>(true);
  const [overviewError, setOverviewError] = useState<string | null>(null);
  const [standingsByKey, setStandingsByKey] = useState<Record<string, FootballStandingsPayload>>(
    {}
  );
  const [loadingStandingsKeys, setLoadingStandingsKeys] = useState<Record<string, boolean>>({});
  const [standingsErrorByKey, setStandingsErrorByKey] = useState<Record<string, string | null>>(
    {}
  );

  // Separated Historical Archive state (API-Football 2022-2024)
  const [historicalOverview, setHistoricalOverview] = useState<FootballOverviewPayload | null>(
    null
  );
  const [isLoadingHistoricalOverview, setIsLoadingHistoricalOverview] = useState<boolean>(false);
  const [historicalOverviewError, setHistoricalOverviewError] = useState<string | null>(null);
  const [historicalStandingsByKey, setHistoricalStandingsByKey] = useState<
    Record<string, FootballStandingsPayload>
  >({});
  const [loadingHistoricalStandingsKeys, setLoadingHistoricalStandingsKeys] = useState<
    Record<string, boolean>
  >({});
  const [historicalStandingsErrorByKey, setHistoricalStandingsErrorByKey] = useState<
    Record<string, string | null>
  >({});

  const competitions2027OverviewRef = useRef<Competitions2027OverviewPayload | null>(null);
  competitions2027OverviewRef.current = competitions2027Overview;

  const competition2027DetailsRef = useRef<
    Partial<Record<Competition2027Id, Competition2027DetailPayload>>
  >({});
  competition2027DetailsRef.current = competition2027DetailsById;

  const match2027DetailsRef = useRef<Record<string, CompetitionMatch2027DetailPayload>>({});
  match2027DetailsRef.current = match2027DetailsById;

  const standingsCacheRef = useRef<Record<string, FootballStandingsPayload>>({});
  standingsCacheRef.current = standingsByKey;

  const historicalOverviewRef = useRef<FootballOverviewPayload | null>(null);
  historicalOverviewRef.current = historicalOverview;

  const historicalStandingsCacheRef = useRef<Record<string, FootballStandingsPayload>>({});
  historicalStandingsCacheRef.current = historicalStandingsByKey;

  const refreshClubRegistry = useCallback(async (forceRefresh = false) => {
    setIsLoadingClubRegistry(true);
    try {
      const payload = await fetchClubRegistryFromServer(forceRefresh);
      setClubRegistry(payload);
    } catch {
      // Keep local canonical seed or last valid registry gracefully on transient network failure
    } finally {
      setIsLoadingClubRegistry(false);
    }
  }, []);

  const refreshAgenda2027 = useCallback(async (forceRefresh = false) => {
    setIsLoadingAgenda2027(true);
    setAgenda2027Error(null);
    try {
      const payload = await fetchAgenda2027FromServer(forceRefresh);
      setAgenda2027(payload);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Erro de conexão ao consultar a Agenda Tricolor 2027.';
      setAgenda2027Error(msg);
    } finally {
      setIsLoadingAgenda2027(false);
    }
  }, []);

  const loadCompetitions2027Overview = useCallback(
    async (forceRefresh = false): Promise<Competitions2027OverviewPayload | null> => {
      if (!forceRefresh && competitions2027OverviewRef.current) {
        return competitions2027OverviewRef.current;
      }

      setIsLoadingCompetitions2027Overview(true);
      setCompetitions2027OverviewError(null);
      try {
        const result = await sharedCompetitions2027Client.fetchOverview({ forceRefresh });
        setCompetitions2027Overview(result.payload);
        setCompetitions2027LastCheckedAtIso(new Date().toISOString());
        if (forceRefresh) {
          setCompetitions2027RefreshStatus(result.fromNotModified ? 'not_modified' : 'updated');
        }
        return result.payload;
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Erro temporário ao consultar a Central de Competições 2027.';
        setCompetitions2027OverviewError(msg);
        if (forceRefresh) {
          setCompetitions2027RefreshStatus('error');
        }
        return competitions2027OverviewRef.current;
      } finally {
        setIsLoadingCompetitions2027Overview(false);
      }
    },
    []
  );

  const loadCompetition2027Detail = useCallback(
    async (
      competitionId: Competition2027Id,
      forceRefresh = false
    ): Promise<Competition2027DetailPayload | null> => {
      if (!forceRefresh && competition2027DetailsRef.current[competitionId]) {
        return competition2027DetailsRef.current[competitionId] ?? null;
      }

      setLoadingCompetition2027Ids((prev) => ({ ...prev, [competitionId]: true }));
      setCompetition2027DetailErrors((prev) => ({ ...prev, [competitionId]: null }));
      try {
        const result = await sharedCompetitions2027Client.fetchCompetitionDetail(competitionId, {
          forceRefresh,
        });
        setCompetition2027DetailsById((prev) => ({
          ...prev,
          [competitionId]: result.payload,
        }));
        setCompetitions2027LastCheckedAtIso(new Date().toISOString());
        if (forceRefresh) {
          setCompetitions2027RefreshStatus(result.fromNotModified ? 'not_modified' : 'updated');
        }
        return result.payload;
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Erro temporário ao carregar os detalhes desta competição.';
        setCompetition2027DetailErrors((prev) => ({ ...prev, [competitionId]: msg }));
        if (forceRefresh) {
          setCompetitions2027RefreshStatus('error');
        }
        return competition2027DetailsRef.current[competitionId] ?? null;
      } finally {
        setLoadingCompetition2027Ids((prev) => ({ ...prev, [competitionId]: false }));
      }
    },
    []
  );

  const loadMatch2027Detail = useCallback(
    async (
      matchId: string,
      forceRefresh = false
    ): Promise<CompetitionMatch2027DetailPayload | null> => {
      if (!forceRefresh && match2027DetailsRef.current[matchId]) {
        return match2027DetailsRef.current[matchId];
      }

      setLoadingMatch2027Ids((prev) => ({ ...prev, [matchId]: true }));
      setMatch2027DetailErrors((prev) => ({ ...prev, [matchId]: null }));
      try {
        const result = await sharedCompetitions2027Client.fetchMatchDetail(matchId, {
          forceRefresh,
        });
        setMatch2027DetailsById((prev) => ({
          ...prev,
          [matchId]: result.payload,
        }));
        return result.payload;
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Erro temporário ao carregar os detalhes da partida.';
        setMatch2027DetailErrors((prev) => ({ ...prev, [matchId]: msg }));
        return match2027DetailsRef.current[matchId] ?? null;
      } finally {
        setLoadingMatch2027Ids((prev) => ({ ...prev, [matchId]: false }));
      }
    },
    []
  );

  const refreshOverview = useCallback(
    async (forceRefresh = false, options?: { includeLive?: boolean }) => {
      setIsLoadingOverview(true);
      setOverviewError(null);
      try {
        const payload = await fetchCurrentOverviewFromServer(
          forceRefresh,
          Boolean(options?.includeLive)
        );
        setOverview(payload);
        if (payload.status === 'unavailable') {
          setOverviewError(payload.message);
        }
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Erro de conexão ao consultar dados atuais do São Paulo FC.';
        setOverviewError(msg);
      } finally {
        setIsLoadingOverview(false);
      }
    },
    []
  );

  const loadStandings = useCallback(
    async (
      competitionId: number,
      season: number,
      forceRefresh = false
    ): Promise<FootballStandingsPayload | null> => {
      const key = `${competitionId}_${season}`;
      if (!forceRefresh && standingsCacheRef.current[key]) {
        return standingsCacheRef.current[key];
      }

      setLoadingStandingsKeys((prev) => ({ ...prev, [key]: true }));
      setStandingsErrorByKey((prev) => ({ ...prev, [key]: null }));

      try {
        const payload = await fetchCurrentStandingsFromServer(competitionId, forceRefresh);
        setStandingsByKey((prev) => ({ ...prev, [key]: payload }));

        if (payload.status === 'unavailable') {
          setStandingsErrorByKey((prev) => ({ ...prev, [key]: payload.message }));
        }
        return payload;
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Falha ao consultar tabela de classificação.';
        setStandingsErrorByKey((prev) => ({ ...prev, [key]: msg }));
        return null;
      } finally {
        setLoadingStandingsKeys((prev) => ({ ...prev, [key]: false }));
      }
    },
    []
  );

  const loadHistoricalOverview = useCallback(async (forceRefresh = false) => {
    if (!forceRefresh && historicalOverviewRef.current) {
      return;
    }
    setIsLoadingHistoricalOverview(true);
    setHistoricalOverviewError(null);
    try {
      const payload = await fetchHistoricalOverviewFromServer(forceRefresh);
      setHistoricalOverview(payload);
      if (payload.status === 'unavailable') {
        setHistoricalOverviewError(payload.message);
      }
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Erro ao consultar arquivo histórico da API-Football.';
      setHistoricalOverviewError(msg);
    } finally {
      setIsLoadingHistoricalOverview(false);
    }
  }, []);

  const loadHistoricalStandings = useCallback(
    async (
      leagueId: number,
      season: number,
      forceRefresh = false
    ): Promise<FootballStandingsPayload | null> => {
      const key = `${leagueId}_${season}`;
      if (!forceRefresh && historicalStandingsCacheRef.current[key]) {
        return historicalStandingsCacheRef.current[key];
      }

      setLoadingHistoricalStandingsKeys((prev) => ({ ...prev, [key]: true }));
      setHistoricalStandingsErrorByKey((prev) => ({ ...prev, [key]: null }));

      try {
        const payload = await fetchHistoricalStandingsFromServer(leagueId, season, forceRefresh);
        setHistoricalStandingsByKey((prev) => ({ ...prev, [key]: payload }));
        if (payload.status === 'unavailable') {
          setHistoricalStandingsErrorByKey((prev) => ({ ...prev, [key]: payload.message }));
        }
        return payload;
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Falha ao consultar tabela histórica.';
        setHistoricalStandingsErrorByKey((prev) => ({ ...prev, [key]: msg }));
        return null;
      } finally {
        setLoadingHistoricalStandingsKeys((prev) => ({ ...prev, [key]: false }));
      }
    },
    []
  );

  // Single centralized initial load on app boot (ClubRegistry + Agenda 2027 + 2026 Dados Futebol; Competições 2027 & historical are lazy)
  useEffect(() => {
    void refreshClubRegistry(false);
    void refreshAgenda2027(false);
    void refreshOverview(false);
  }, [refreshClubRegistry, refreshAgenda2027, refreshOverview]);

  const value = useMemo<FootballDataContextValue>(
    () => ({
      clubRegistry,
      isLoadingClubRegistry,
      refreshClubRegistry,
      agenda2027,
      isLoadingAgenda2027,
      agenda2027Error,
      refreshAgenda2027,
      competitions2027Overview,
      isLoadingCompetitions2027Overview,
      competitions2027OverviewError,
      competitions2027RefreshStatus,
      competitions2027LastCheckedAtIso,
      competition2027DetailsById,
      loadingCompetition2027Ids,
      competition2027DetailErrors,
      match2027DetailsById,
      loadingMatch2027Ids,
      match2027DetailErrors,
      loadCompetitions2027Overview,
      loadCompetition2027Detail,
      loadMatch2027Detail,
      overview,
      isLoadingOverview,
      overviewError,
      standingsByKey,
      loadingStandingsKeys,
      standingsErrorByKey,
      refreshOverview,
      loadStandings,
      historicalOverview,
      isLoadingHistoricalOverview,
      historicalOverviewError,
      historicalStandingsByKey,
      loadingHistoricalStandingsKeys,
      historicalStandingsErrorByKey,
      loadHistoricalOverview,
      loadHistoricalStandings,
    }),
    [
      clubRegistry,
      isLoadingClubRegistry,
      refreshClubRegistry,
      agenda2027,
      isLoadingAgenda2027,
      agenda2027Error,
      refreshAgenda2027,
      competitions2027Overview,
      isLoadingCompetitions2027Overview,
      competitions2027OverviewError,
      competitions2027RefreshStatus,
      competitions2027LastCheckedAtIso,
      competition2027DetailsById,
      loadingCompetition2027Ids,
      competition2027DetailErrors,
      match2027DetailsById,
      loadingMatch2027Ids,
      match2027DetailErrors,
      loadCompetitions2027Overview,
      loadCompetition2027Detail,
      loadMatch2027Detail,
      overview,
      isLoadingOverview,
      overviewError,
      standingsByKey,
      loadingStandingsKeys,
      standingsErrorByKey,
      refreshOverview,
      loadStandings,
      historicalOverview,
      isLoadingHistoricalOverview,
      historicalOverviewError,
      historicalStandingsByKey,
      loadingHistoricalStandingsKeys,
      historicalStandingsErrorByKey,
      loadHistoricalOverview,
      loadHistoricalStandings,
    ]
  );

  return <FootballDataContext.Provider value={value}>{children}</FootballDataContext.Provider>;
}

export function useFootballData(): FootballDataContextValue {
  const ctx = useContext(FootballDataContext);
  if (!ctx) {
    throw new Error('useFootballData deve ser utilizado dentro de FootballDataProvider.');
  }
  return ctx;
}

export function useOptionalClubRegistryClubs(): readonly ClubRegistryEntry[] {
  const ctx = useContext(FootballDataContext);
  return ctx?.clubRegistry?.clubs ?? CLUB_REGISTRY_SEED;
}
