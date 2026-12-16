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
import type {
  FootballOverviewPayload,
  FootballStandingsPayload,
} from '../types/football';

export interface FootballDataContextValue {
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
let sharedCurrentOverviewInflight: Promise<FootballOverviewPayload> | null = null;
const sharedCurrentStandingsInflight = new Map<string, Promise<FootballStandingsPayload>>();

let sharedHistoricalOverviewInflight: Promise<FootballOverviewPayload> | null = null;
const sharedHistoricalStandingsInflight = new Map<string, Promise<FootballStandingsPayload>>();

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

  const standingsCacheRef = useRef<Record<string, FootballStandingsPayload>>({});
  standingsCacheRef.current = standingsByKey;

  const historicalOverviewRef = useRef<FootballOverviewPayload | null>(null);
  historicalOverviewRef.current = historicalOverview;

  const historicalStandingsCacheRef = useRef<Record<string, FootballStandingsPayload>>({});
  historicalStandingsCacheRef.current = historicalStandingsByKey;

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

  // Single centralized initial load on app boot (2026 Dados Futebol only; historical is lazy)
  useEffect(() => {
    void refreshOverview(false);
  }, [refreshOverview]);

  const value = useMemo<FootballDataContextValue>(
    () => ({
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
