import express, { type Express } from 'express';
import { agenda2027Provider } from './agenda2027Provider';
import { clubRegistryService, type ClubRegistryService } from './clubRegistry';
import {
  competitions2027Provider,
  isValidCompetition2027Id,
  isValidCompetitionMatchId,
  type Competitions2027Provider,
} from './competitions2027Provider';
import { checkDadosFutebolHealth } from './dadosFutebolHealth';
import { dadosFutebolProvider } from './dadosFutebolProvider';
import { footballDataProvider } from './footballDataProvider';
import { checkApiFootballHealth } from './footballHealth';
import { newsProvider } from './newsProvider';
import {
  buildAllowedOriginsSet,
  collectRuntimeSecrets,
  createCorsMiddleware,
  createRateLimiter,
  createSecurityHeadersAndHttpsMiddleware,
  parseOptionalBooleanFlag,
  safeApiErrorHandler,
  sanitizeJsonPayload,
  validateAllowedQueryKeys,
  type RateLimitConfig,
} from './securityMiddleware';
import { videosProvider } from './videosProvider';
import {
  matchesIfNoneMatch,
  widgetSnapshotProvider,
  type WidgetSnapshotProvider,
} from './widgetSnapshotProvider';

export interface CreateAppOptions {
  env?: NodeJS.ProcessEnv;
  isProduction?: boolean;
  dadosFutebol?: Pick<
    typeof dadosFutebolProvider,
    'getCurrentOverview' | 'getCurrentStandings' | 'validateFreePlanAccess'
  >;
  footballHistorical?: Pick<
    typeof footballDataProvider,
    'getOverview' | 'getStandings' | 'probeTeamSeason'
  >;
  agenda2027?: Pick<typeof agenda2027Provider, 'getAgenda2027'>;
  clubRegistry?: Pick<ClubRegistryService, 'getRegistrySnapshot'>;
  competitions2027?: Pick<
    Competitions2027Provider,
    'getOverviewSnapshot' | 'getCompetitionDetailSnapshot' | 'getMatchDetailSnapshot'
  >;
  news?: Pick<typeof newsProvider, 'getNews'>;
  videos?: Pick<typeof videosProvider, 'getVideos'>;
  widgetSnapshot?: Pick<WidgetSnapshotProvider, 'getSnapshot'>;
  checkDadosFutebolHealthFn?: typeof checkDadosFutebolHealth;
  checkApiFootballHealthFn?: typeof checkApiFootballHealth;
  rateLimits?: {
    widget?: Partial<RateLimitConfig>;
    api?: Partial<RateLimitConfig>;
    health?: Partial<RateLimitConfig>;
  };
}

export function createApiApp(options: CreateAppOptions = {}): Express {
  const env = options.env ?? process.env;
  const isProduction = options.isProduction ?? env.NODE_ENV === 'production';
  const enforceHttps = env.ENFORCE_HTTPS !== 'false';
  const disablePublicDiagnostics = env.DISABLE_PUBLIC_DIAGNOSTICS === 'true';

  const agenda2027 = options.agenda2027 ?? agenda2027Provider;
  const clubRegistry = options.clubRegistry ?? clubRegistryService;
  const competitions2027 = options.competitions2027 ?? competitions2027Provider;
  const dadosFutebol = options.dadosFutebol ?? dadosFutebolProvider;
  const footballHistorical = options.footballHistorical ?? footballDataProvider;
  const news = options.news ?? newsProvider;
  const videos = options.videos ?? videosProvider;
  const widgetSnapshot = options.widgetSnapshot ?? widgetSnapshotProvider;
  const checkDadosHealth = options.checkDadosFutebolHealthFn ?? checkDadosFutebolHealth;
  const checkApiHealth = options.checkApiFootballHealthFn ?? checkApiFootballHealth;

  const allowedOrigins = buildAllowedOriginsSet(env);
  const secrets = () => collectRuntimeSecrets(env);

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(createSecurityHeadersAndHttpsMiddleware({ isProduction, enforceHttps }));
  app.use(express.json({ limit: '64kb' }));

  const corsMiddleware = createCorsMiddleware(allowedOrigins);
  const widgetRateLimiter = createRateLimiter({
    windowMs: 60_000,
    maxRequests: 30,
    ...options.rateLimits?.widget,
  });
  const healthRateLimiter = createRateLimiter({
    windowMs: 60_000,
    maxRequests: 10,
    ...options.rateLimits?.health,
  });
  const apiRateLimiter = createRateLimiter({
    windowMs: 60_000,
    maxRequests: 60,
    ...options.rateLimits?.api,
  });

  app.use('/api', corsMiddleware);

  // Lightweight liveness probe for Render Free healthCheckPath (zero secrets, zero upstream calls)
  app.get('/api/health', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json({
      status: 'ok',
      service: 'central-tricolor-bff',
      timestampIso: new Date().toISOString(),
    });
  });

  // Consolidated Android Jetpack Glance Widget Snapshot v2.0 (cached + ETag + 304)
  app.get('/api/widget/snapshot', widgetRateLimiter, async (req, res, next) => {
    try {
      const queryCheck = validateAllowedQueryKeys(req.query as Record<string, unknown>, []);
      if (!queryCheck.ok) {
        res.setHeader('Cache-Control', 'no-store');
        res.status(400).json({
          status: 'invalid_request',
          message: queryCheck.message,
        });
        return;
      }

      const result = await widgetSnapshot.getSnapshot();
      const safePayload = sanitizeJsonPayload(result.payload, secrets());

      res.vary('Origin');
      res.vary('Accept-Encoding');
      res.setHeader('Cache-Control', result.cacheControl);

      if (result.etag) {
        res.setHeader('ETag', result.etag);
      }

      if (result.httpStatus === 200 && matchesIfNoneMatch(req.headers['if-none-match'], result.etag)) {
        res.status(304).end();
        return;
      }

      res.status(result.httpStatus).json(safePayload);
    } catch (err) {
      next(err);
    }
  });

  // Existing diagnostic routes (sanitized, rate-limited, optionally disableable in public deploys)
  const diagnosticGuard: express.RequestHandler = (_req, res, next) => {
    if (disablePublicDiagnostics) {
      res.setHeader('Cache-Control', 'no-store');
      res.status(404).json({
        status: 'not_found',
        message: 'Rota não disponível neste ambiente.',
      });
      return;
    }
    next();
  };

  app.get('/api/health/football', healthRateLimiter, diagnosticGuard, async (_req, res, next) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const result = await checkApiHealth(env.API_FOOTBALL_KEY);
      const httpStatus =
        result.outcome === 'authenticated'
          ? 200
          : result.outcome === 'auth_rejected'
            ? 401
            : 503;
      res.status(httpStatus).json(sanitizeJsonPayload(result, secrets()));
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/health/dados-futebol', healthRateLimiter, diagnosticGuard, async (_req, res, next) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const result = await checkDadosHealth(env.DADOS_FUTEBOL_TOKEN);
      const httpStatus =
        result.outcome === 'authenticated'
          ? 200
          : result.outcome === 'auth_rejected'
            ? 401
            : 503;
      res.status(httpStatus).json(sanitizeJsonPayload(result, secrets()));
    } catch (err) {
      next(err);
    }
  });

  app.get(
    '/api/health/dados-futebol/access',
    healthRateLimiter,
    diagnosticGuard,
    async (_req, res, next) => {
      try {
        res.setHeader('Cache-Control', 'no-store');
        const report = await dadosFutebol.validateFreePlanAccess();
        res
          .status(report.tokenConfigured ? 200 : 503)
          .json(sanitizeJsonPayload(report, secrets()));
      } catch (err) {
        next(err);
      }
    }
  );

  app.get(
    '/api/health/football/season',
    healthRateLimiter,
    diagnosticGuard,
    async (req, res, next) => {
      try {
        res.setHeader('Cache-Control', 'no-store');
        const queryCheck = validateAllowedQueryKeys(req.query as Record<string, unknown>, [
          'team',
          'season',
        ]);
        if (!queryCheck.ok) {
          res.status(400).json({ message: queryCheck.message });
          return;
        }
        const teamId = req.query.team ? Number(req.query.team) : 126;
        const season = req.query.season ? Number(req.query.season) : 2026;
        if (
          !Number.isInteger(teamId) ||
          teamId <= 0 ||
          !Number.isInteger(season) ||
          season < 1990 ||
          season > 2100
        ) {
          res.status(400).json({ message: 'Parâmetros team e season inválidos.' });
          return;
        }
        try {
          const probe = await footballHistorical.probeTeamSeason(teamId, season);
          res.status(200).json(sanitizeJsonPayload(probe, secrets()));
        } catch {
          res.status(503).json({
            allowed: false,
            errors: ['Falha temporária ao consultar temporada na API-Football.'],
          });
        }
      } catch (err) {
        next(err);
      }
    }
  );

  // Official 2027 schedule route (FPF, SPFC, CBF primary seed + non-promoting secondary reference check)
  app.get('/api/agenda/2027', apiRateLimiter, async (req, res, next) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const queryCheck = validateAllowedQueryKeys(req.query as Record<string, unknown>, ['refresh']);
      if (!queryCheck.ok) {
        res.status(400).json({ status: 'invalid_request', message: queryCheck.message });
        return;
      }
      const refreshFlag = parseOptionalBooleanFlag(req.query.refresh, 'refresh');
      if (!refreshFlag.ok) {
        res.status(400).json({ status: 'invalid_request', message: refreshFlag.message });
        return;
      }
      const payload = await agenda2027.getAgenda2027({ forceRefresh: refreshFlag.value });
      res.status(200).json(sanitizeJsonPayload(payload, secrets()));
    } catch (err) {
      next(err);
    }
  });

  // Canonical Clubs & Crests Registry (7-day cached, ETag + 304, zero extra upstream API calls)
  app.get('/api/clubs/registry', apiRateLimiter, async (req, res, next) => {
    try {
      const queryCheck = validateAllowedQueryKeys(req.query as Record<string, unknown>, ['refresh']);
      if (!queryCheck.ok) {
        res.setHeader('Cache-Control', 'no-store');
        res.status(400).json({ status: 'invalid_request', message: queryCheck.message });
        return;
      }
      const refreshFlag = parseOptionalBooleanFlag(req.query.refresh, 'refresh');
      if (!refreshFlag.ok) {
        res.setHeader('Cache-Control', 'no-store');
        res.status(400).json({ status: 'invalid_request', message: refreshFlag.message });
        return;
      }

      const result = await clubRegistry.getRegistrySnapshot({
        forceRefresh: refreshFlag.value,
      });
      const safePayload = sanitizeJsonPayload(result.payload, secrets());

      res.vary('Origin');
      res.vary('Accept-Encoding');
      res.setHeader('Cache-Control', result.cacheControl);

      if (result.etag) {
        res.setHeader('ETag', result.etag);
      }

      if (result.httpStatus === 200 && matchesIfNoneMatch(req.headers['if-none-match'], result.etag)) {
        res.status(304).end();
        return;
      }

      res.status(result.httpStatus).json(safePayload);
    } catch (err) {
      next(err);
    }
  });

  // Centralized 2027 Competitions overview (Copinha, Paulistão, Brasileirão — cached + ETag + 304)
  app.get('/api/competitions/2027', apiRateLimiter, async (req, res, next) => {
    try {
      const queryCheck = validateAllowedQueryKeys(req.query as Record<string, unknown>, ['refresh']);
      if (!queryCheck.ok) {
        res.setHeader('Cache-Control', 'no-store');
        res.status(400).json({ status: 'invalid_request', message: queryCheck.message });
        return;
      }
      const refreshFlag = parseOptionalBooleanFlag(req.query.refresh, 'refresh');
      if (!refreshFlag.ok) {
        res.setHeader('Cache-Control', 'no-store');
        res.status(400).json({ status: 'invalid_request', message: refreshFlag.message });
        return;
      }

      const result = await competitions2027.getOverviewSnapshot({
        forceRefresh: refreshFlag.value,
      });
      const safePayload = sanitizeJsonPayload(result.payload, secrets());

      res.vary('Origin');
      res.vary('Accept-Encoding');
      res.setHeader('Cache-Control', result.cacheControl);

      if (result.etag) {
        res.setHeader('ETag', result.etag);
      }

      if (result.httpStatus === 200 && matchesIfNoneMatch(req.headers['if-none-match'], result.etag)) {
        res.status(304).end();
        return;
      }

      res.status(result.httpStatus).json(safePayload);
    } catch (err) {
      next(err);
    }
  });

  // Individual 2027 match detail (registered before /:competitionId for defensive route clarity)
  app.get('/api/competitions/2027/matches/:matchId', apiRateLimiter, async (req, res, next) => {
    try {
      const queryCheck = validateAllowedQueryKeys(req.query as Record<string, unknown>, ['refresh']);
      if (!queryCheck.ok) {
        res.setHeader('Cache-Control', 'no-store');
        res.status(400).json({ status: 'invalid_request', message: queryCheck.message });
        return;
      }
      const refreshFlag = parseOptionalBooleanFlag(req.query.refresh, 'refresh');
      if (!refreshFlag.ok) {
        res.setHeader('Cache-Control', 'no-store');
        res.status(400).json({ status: 'invalid_request', message: refreshFlag.message });
        return;
      }

      const rawMatchId = typeof req.params.matchId === 'string' ? req.params.matchId : '';
      if (!isValidCompetitionMatchId(rawMatchId)) {
        res.setHeader('Cache-Control', 'no-store');
        res.status(400).json({
          status: 'invalid_request',
          message: 'Identificador de partida 2027 inválido.',
        });
        return;
      }

      const result = await competitions2027.getMatchDetailSnapshot(rawMatchId, {
        forceRefresh: refreshFlag.value,
      });
      const safePayload = sanitizeJsonPayload(result.payload, secrets());

      res.vary('Origin');
      res.vary('Accept-Encoding');
      res.setHeader('Cache-Control', result.cacheControl);

      if (result.etag) {
        res.setHeader('ETag', result.etag);
      }

      if (result.httpStatus === 200 && matchesIfNoneMatch(req.headers['if-none-match'], result.etag)) {
        res.status(304).end();
        return;
      }

      res.status(result.httpStatus).json(safePayload);
    } catch (err) {
      next(err);
    }
  });

  // Individual 2027 competition detail (strict allowlist: copinha-2027 | paulistao-2027 | brasileirao-2027)
  app.get('/api/competitions/2027/:competitionId', apiRateLimiter, async (req, res, next) => {
    try {
      const queryCheck = validateAllowedQueryKeys(req.query as Record<string, unknown>, ['refresh']);
      if (!queryCheck.ok) {
        res.setHeader('Cache-Control', 'no-store');
        res.status(400).json({ status: 'invalid_request', message: queryCheck.message });
        return;
      }
      const refreshFlag = parseOptionalBooleanFlag(req.query.refresh, 'refresh');
      if (!refreshFlag.ok) {
        res.setHeader('Cache-Control', 'no-store');
        res.status(400).json({ status: 'invalid_request', message: refreshFlag.message });
        return;
      }

      const rawCompId = typeof req.params.competitionId === 'string' ? req.params.competitionId : '';
      if (!isValidCompetition2027Id(rawCompId)) {
        res.setHeader('Cache-Control', 'no-store');
        res.status(400).json({
          status: 'invalid_request',
          message: 'Competição 2027 inválida. Valores permitidos: copinha-2027, paulistao-2027, brasileirao-2027.',
        });
        return;
      }

      const result = await competitions2027.getCompetitionDetailSnapshot(rawCompId, {
        forceRefresh: refreshFlag.value,
      });
      const safePayload = sanitizeJsonPayload(result.payload, secrets());

      res.vary('Origin');
      res.vary('Accept-Encoding');
      res.setHeader('Cache-Control', result.cacheControl);

      if (result.etag) {
        res.setHeader('ETag', result.etag);
      }

      if (result.httpStatus === 200 && matchesIfNoneMatch(req.headers['if-none-match'], result.etag)) {
        res.status(304).end();
        return;
      }

      res.status(result.httpStatus).json(safePayload);
    } catch (err) {
      next(err);
    }
  });

  // Current 2026 season routes via API Dados Futebol (Free plan, disk-cached)
  app.get('/api/football/current/overview', apiRateLimiter, async (req, res, next) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const queryCheck = validateAllowedQueryKeys(req.query as Record<string, unknown>, [
        'refresh',
        'scope',
      ]);
      if (!queryCheck.ok) {
        res.status(400).json({ status: 'unavailable', message: queryCheck.message });
        return;
      }
      const refreshFlag = parseOptionalBooleanFlag(req.query.refresh, 'refresh');
      if (!refreshFlag.ok) {
        res.status(400).json({ status: 'unavailable', message: refreshFlag.message });
        return;
      }
      if (
        req.query.scope !== undefined &&
        req.query.scope !== 'live' &&
        req.query.scope !== 'default'
      ) {
        res.status(400).json({
          status: 'unavailable',
          message: 'Parâmetro scope inválido.',
        });
        return;
      }
      const includeLive = req.query.scope === 'live';
      const payload = await dadosFutebol.getCurrentOverview({
        forceRefresh: refreshFlag.value,
        includeLive,
      });
      res
        .status(payload.status === 'ready' ? 200 : 503)
        .json(sanitizeJsonPayload(payload, secrets()));
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/football/current/standings', apiRateLimiter, async (req, res, next) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const queryCheck = validateAllowedQueryKeys(req.query as Record<string, unknown>, [
        'competition',
        'refresh',
      ]);
      if (!queryCheck.ok) {
        res.status(400).json({ status: 'unavailable', message: queryCheck.message });
        return;
      }
      const competitionId = Number(req.query.competition);
      if (!Number.isInteger(competitionId) || competitionId <= 0) {
        res.status(400).json({
          status: 'unavailable',
          message: 'Parâmetro competition inválido.',
        });
        return;
      }
      const refreshFlag = parseOptionalBooleanFlag(req.query.refresh, 'refresh');
      if (!refreshFlag.ok) {
        res.status(400).json({ status: 'unavailable', message: refreshFlag.message });
        return;
      }
      const payload = await dadosFutebol.getCurrentStandings(competitionId, {
        forceRefresh: refreshFlag.value,
      });
      res
        .status(payload.status === 'ready' ? 200 : 503)
        .json(sanitizeJsonPayload(payload, secrets()));
    } catch (err) {
      next(err);
    }
  });

  // Historical 2022–2024 routes via API-Football (preserved strictly separated from 2026)
  app.get('/api/football/overview', apiRateLimiter, async (req, res, next) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const queryCheck = validateAllowedQueryKeys(req.query as Record<string, unknown>, ['refresh']);
      if (!queryCheck.ok) {
        res.status(400).json({ status: 'unavailable', message: queryCheck.message });
        return;
      }
      const refreshFlag = parseOptionalBooleanFlag(req.query.refresh, 'refresh');
      if (!refreshFlag.ok) {
        res.status(400).json({ status: 'unavailable', message: refreshFlag.message });
        return;
      }
      const payload = await footballHistorical.getOverview({ forceRefresh: refreshFlag.value });
      res
        .status(payload.status === 'ready' ? 200 : 503)
        .json(sanitizeJsonPayload(payload, secrets()));
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/football/standings', apiRateLimiter, async (req, res, next) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const queryCheck = validateAllowedQueryKeys(req.query as Record<string, unknown>, [
        'league',
        'season',
        'refresh',
      ]);
      if (!queryCheck.ok) {
        res.status(400).json({ status: 'unavailable', message: queryCheck.message });
        return;
      }
      const leagueId = Number(req.query.league);
      const season = Number(req.query.season);
      if (
        !Number.isInteger(leagueId) ||
        leagueId <= 0 ||
        !Number.isInteger(season) ||
        season < 1990 ||
        season > 2100
      ) {
        res.status(400).json({
          status: 'unavailable',
          message: 'Parâmetros league e season inválidos.',
        });
        return;
      }
      const refreshFlag = parseOptionalBooleanFlag(req.query.refresh, 'refresh');
      if (!refreshFlag.ok) {
        res.status(400).json({ status: 'unavailable', message: refreshFlag.message });
        return;
      }
      const payload = await footballHistorical.getStandings(leagueId, season, {
        forceRefresh: refreshFlag.value,
      });
      res
        .status(payload.status === 'ready' ? 200 : 503)
        .json(sanitizeJsonPayload(payload, secrets()));
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/news', apiRateLimiter, async (req, res, next) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const queryCheck = validateAllowedQueryKeys(req.query as Record<string, unknown>, ['refresh']);
      if (!queryCheck.ok) {
        res.status(400).json({ status: 'unavailable', message: queryCheck.message });
        return;
      }
      const refreshFlag = parseOptionalBooleanFlag(req.query.refresh, 'refresh');
      if (!refreshFlag.ok) {
        res.status(400).json({ status: 'unavailable', message: refreshFlag.message });
        return;
      }
      const payload = await news.getNews({ forceRefresh: refreshFlag.value });
      res
        .status(payload.status === 'ready' ? 200 : 503)
        .json(sanitizeJsonPayload(payload, secrets()));
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/videos', apiRateLimiter, async (req, res, next) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const queryCheck = validateAllowedQueryKeys(req.query as Record<string, unknown>, ['refresh']);
      if (!queryCheck.ok) {
        res.status(400).json({ status: 'unavailable', message: queryCheck.message });
        return;
      }
      const refreshFlag = parseOptionalBooleanFlag(req.query.refresh, 'refresh');
      if (!refreshFlag.ok) {
        res.status(400).json({ status: 'unavailable', message: refreshFlag.message });
        return;
      }
      const payload = await videos.getVideos({ forceRefresh: refreshFlag.value });
      res
        .status(payload.status === 'ready' ? 200 : 503)
        .json(sanitizeJsonPayload(payload, secrets()));
    } catch (err) {
      next(err);
    }
  });

  // Unknown API routes return clean JSON 404 instead of SPA HTML
  app.use('/api', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.status(404).json({
      status: 'not_found',
      message: 'Endpoint da API não encontrado.',
    });
  });

  app.use('/api', safeApiErrorHandler);

  return app;
}
