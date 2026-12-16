import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  OFFICIAL_SPFC_CREST_PATH,
  cloneClubRegistrySeed,
  normalizeClubLookupText,
  sanitizeVerifiedExternalCrestUrl,
  type ClubCrestSource,
  type ClubRegistryEntry,
  type ClubRegistryPayload,
  type ClubRegistryStats,
} from '../config/clubRegistrySeed';
import {
  dadosFutebolProvider,
  type CachedDadosFutebolTeamRecord,
} from './dadosFutebolProvider';

const CLUB_REGISTRY_CACHE_FILE = path.resolve(
  process.env.CACHE_DIR?.trim() || os.tmpdir(),
  'central-tricolor-club-registry-cache-v2.json'
);

export const CLUB_REGISTRY_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
export const CLUB_REGISTRY_MANUAL_COOLDOWN_MS = 90 * 1000; // 90 seconds

interface CachedRegistryRecord {
  payload: ClubRegistryPayload;
  etag: string;
  fetchedAtMs: number;
  expiresAtMs: number;
  cachedTeamFingerprint: string;
}

export interface ClubRegistrySnapshotResult {
  httpStatus: 200;
  payload: ClubRegistryPayload;
  etag: string;
  cacheControl: string;
}

export function computeClubRegistryStats(clubs: readonly ClubRegistryEntry[]): ClubRegistryStats {
  const sourcesBreakdown: Record<ClubCrestSource, number> = {
    local_official_spfc: 0,
    dados_futebol_verified: 0,
    verified_local_asset: 0,
    api_football_historical: 0,
    monogram_fallback: 0,
  };

  let verifiedCrests = 0;
  let fallbackClubs = 0;

  for (const club of clubs) {
    sourcesBreakdown[club.crestSource] += 1;
    if (club.crestVerified && club.crestUrl) {
      verifiedCrests += 1;
    } else {
      fallbackClubs += 1;
    }
  }

  return {
    totalClubs: clubs.length,
    verifiedCrests,
    fallbackClubs,
    sourcesBreakdown,
  };
}

export function computeClubRegistryEtag(payload: ClubRegistryPayload): string {
  const stableContent = {
    schemaVersion: payload.schemaVersion,
    clubs: payload.clubs,
    stats: payload.stats,
  };
  const hash = crypto
    .createHash('sha256')
    .update(JSON.stringify(stableContent))
    .digest('hex')
    .slice(0, 20);
  return `W/"ct-clubs-v1-${hash}"`;
}

function buildCachedTeamsFingerprint(teams: readonly CachedDadosFutebolTeamRecord[]): string {
  if (teams.length === 0) {
    return 'empty';
  }
  return teams
    .map((t) => `${t.id}:${t.escudoUrl ?? ''}:${t.sigla ?? ''}`)
    .sort()
    .join('|');
}

/**
 * Pure enrichment function: merges ONLY verified cached Dados Futebol team metadata
 * into the canonical club seed using strict ID matching (zero guesswork, zero homonym collisions,
 * and São Paulo FC NEVER leaves `/assets/spfc-escudo-oficial.svg`).
 */
export function buildEnrichedClubRegistry(
  seedClubs: readonly ClubRegistryEntry[],
  cachedDadosFutebolTeams: readonly CachedDadosFutebolTeamRecord[]
): ClubRegistryEntry[] {
  const byDadosId = new Map<number, CachedDadosFutebolTeamRecord>();
  for (const team of cachedDadosFutebolTeams) {
    if (typeof team.id === 'number' && team.id > 0) {
      const existing = byDadosId.get(team.id);
      if (!existing || (!existing.escudoUrl && team.escudoUrl)) {
        byDadosId.set(team.id, team);
      }
    }
  }

  return seedClubs.map((seedClub) => {
    const entry: ClubRegistryEntry = {
      ...seedClub,
      aliases: [...seedClub.aliases],
      externalIds: { ...seedClub.externalIds },
      competitions: [...seedClub.competitions],
    };

    // Absolute SPFC rule: always local official SVG, never external URL
    if (entry.isOfficialSpfc || entry.canonicalId === 'sao-paulo') {
      entry.crestUrl = OFFICIAL_SPFC_CREST_PATH;
      entry.crestSource = 'local_official_spfc';
      entry.crestVerified = true;
      entry.isOfficialSpfc = true;
      return entry;
    }

    // Strict ID-first association from cached Dados Futebol teams
    let verifiedTeam: CachedDadosFutebolTeamRecord | undefined;
    if (entry.externalIds.dadosFutebolId !== null) {
      verifiedTeam = byDadosId.get(entry.externalIds.dadosFutebolId);
    }

    // Secondary exact alias match ONLY for non-homonymous clubs without an explicit ID yet
    if (!verifiedTeam && entry.externalIds.dadosFutebolId === null) {
      const homonymProtectedIds = new Set([
        'botafogo-sp',
        'botafogo-rj',
        'atletico-mg',
        'athletico-pr',
        'gremio-rs',
        'gremio-sao-carlense',
        'portuguesa-sp',
      ]);

      if (!homonymProtectedIds.has(entry.canonicalId)) {
        const matchedByAlias = cachedDadosFutebolTeams.filter((team) => {
          const normTeamName = normalizeClubLookupText(team.nome);
          return normTeamName !== '' && entry.aliases.includes(normTeamName);
        });
        if (matchedByAlias.length === 1) {
          verifiedTeam = matchedByAlias[0];
          entry.externalIds.dadosFutebolId = verifiedTeam.id;
        }
      }
    }

    if (verifiedTeam) {
      const safeUrl = sanitizeVerifiedExternalCrestUrl(verifiedTeam.escudoUrl);
      if (safeUrl) {
        entry.crestUrl = safeUrl;
        entry.crestSource = 'dados_futebol_verified';
        entry.crestVerified = true;
      }
      if (verifiedTeam.sigla && verifiedTeam.sigla.trim().length >= 2) {
        entry.abbr = verifiedTeam.sigla.trim().toUpperCase().slice(0, 3);
      }
    }

    return entry;
  });
}

export class ClubRegistryService {
  private cached: CachedRegistryRecord | null = null;
  private lastValid: CachedRegistryRecord | null = null;
  private inflight: Promise<ClubRegistrySnapshotResult> | null = null;
  private lastManualRefreshMs = 0;

  private readonly cacheFilePath: string;
  private readonly now: () => number;
  private readonly extraSeedClubs: ClubRegistryEntry[] = [];
  private readonly getCachedDadosFutebolTeams: () => CachedDadosFutebolTeamRecord[];

  constructor(options?: {
    cacheFilePath?: string;
    disableDiskCache?: boolean;
    now?: () => number;
    extraClubs?: ClubRegistryEntry[];
    getCachedDadosFutebolTeams?: () => CachedDadosFutebolTeamRecord[];
  }) {
    this.cacheFilePath = options?.disableDiskCache
      ? ''
      : (options?.cacheFilePath ?? CLUB_REGISTRY_CACHE_FILE);
    this.now = options?.now ?? (() => Date.now());
    this.getCachedDadosFutebolTeams =
      options?.getCachedDadosFutebolTeams ??
      (() => dadosFutebolProvider.getCachedTeamsSnapshot());

    if (options?.extraClubs?.length) {
      this.extraSeedClubs.push(...options.extraClubs);
    }

    this.loadDiskCache();
  }

  /**
   * Allows registering newly confirmed clubs (e.g. remaining Copinha 2027 clubs)
   * without changing ClubCrest rendering logic.
   */
  registerAdditionalClubs(entries: readonly ClubRegistryEntry[]): void {
    const existingIds = new Set([
      ...cloneClubRegistrySeed().map((c) => c.canonicalId),
      ...this.extraSeedClubs.map((c) => c.canonicalId),
    ]);
    for (const entry of entries) {
      if (!entry.canonicalId || existingIds.has(entry.canonicalId)) {
        continue;
      }
      existingIds.add(entry.canonicalId);
      this.extraSeedClubs.push({
        ...entry,
        aliases: [...entry.aliases],
        externalIds: { ...entry.externalIds },
        competitions: [...entry.competitions],
      });
    }
    this.cached = null;
  }

  invalidateMemoryCache(): void {
    this.cached = null;
  }

  private loadDiskCache(): void {
    if (!this.cacheFilePath) {
      return;
    }
    try {
      if (!fs.existsSync(this.cacheFilePath)) {
        return;
      }
      const parsed = JSON.parse(
        fs.readFileSync(this.cacheFilePath, 'utf8')
      ) as CachedRegistryRecord;
      if (
        parsed &&
        parsed.payload?.schemaVersion === '1.0' &&
        Array.isArray(parsed.payload.clubs) &&
        typeof parsed.etag === 'string'
      ) {
        this.lastValid = parsed;
        if (typeof parsed.expiresAtMs === 'number' && parsed.expiresAtMs > this.now()) {
          this.cached = parsed;
        }
      }
    } catch {
      // Ignore corrupt cache files
    }
  }

  private persistDiskCache(record: CachedRegistryRecord): void {
    if (!this.cacheFilePath) {
      return;
    }
    try {
      fs.writeFileSync(this.cacheFilePath, JSON.stringify(record), 'utf8');
    } catch {
      // Non-fatal in read-only environments
    }
  }

  async getRegistrySnapshot(options?: {
    forceRefresh?: boolean;
  }): Promise<ClubRegistrySnapshotResult> {
    const nowMs = this.now();
    const forceRequested = Boolean(options?.forceRefresh);
    const withinCooldown = nowMs - this.lastManualRefreshMs < CLUB_REGISTRY_MANUAL_COOLDOWN_MS;

    // Inspect already-cached Dados Futebol teams (0 external API calls!)
    let cachedTeams: CachedDadosFutebolTeamRecord[] = [];
    let cacheReadFailed = false;
    try {
      cachedTeams = this.getCachedDadosFutebolTeams();
    } catch {
      cacheReadFailed = true;
    }

    const currentFingerprint = buildCachedTeamsFingerprint(cachedTeams);

    if (
      !cacheReadFailed &&
      this.cached &&
      this.cached.expiresAtMs > nowMs &&
      this.cached.cachedTeamFingerprint === currentFingerprint &&
      (!forceRequested || withinCooldown)
    ) {
      return {
        httpStatus: 200,
        payload: {
          ...this.cached.payload,
          meta: {
            ...this.cached.payload.meta,
            fromCache: true,
          },
        },
        etag: this.cached.etag,
        cacheControl: 'public, max-age=3600, stale-while-revalidate=86400',
      };
    }

    if (this.inflight) {
      return this.inflight;
    }

    if (forceRequested && !withinCooldown) {
      this.lastManualRefreshMs = nowMs;
    }

    const run = (async (): Promise<ClubRegistrySnapshotResult> => {
      try {
        if (cacheReadFailed && this.lastValid) {
          return {
            httpStatus: 200,
            payload: {
              ...this.lastValid.payload,
              meta: {
                ...this.lastValid.payload.meta,
                fromCache: true,
                preservedLastValid: true,
              },
            },
            etag: this.lastValid.etag,
            cacheControl: 'public, max-age=300, stale-while-revalidate=86400',
          };
        }

        const baseSeed = [...cloneClubRegistrySeed(), ...this.extraSeedClubs];
        const clubs = buildEnrichedClubRegistry(baseSeed, cachedTeams);
        const stats = computeClubRegistryStats(clubs);
        const copinhaConfirmedClubs = clubs.filter((c) =>
          c.competitions.includes('copinha-2027')
        ).length;

        const payload: ClubRegistryPayload = {
          schemaVersion: '1.0',
          generatedAtIso: new Date(nowMs).toISOString(),
          clubs,
          stats,
          meta: {
            fromCache: false,
            cacheTtlHours: Math.round(CLUB_REGISTRY_TTL_MS / (60 * 60 * 1000)),
            preservedLastValid: false,
            upstreamCallsMade: 0,
            copinhaSlotCapacity: 128,
            copinhaConfirmedClubs,
          },
        };

        const etag = computeClubRegistryEtag(payload);
        const record: CachedRegistryRecord = {
          payload,
          etag,
          fetchedAtMs: nowMs,
          expiresAtMs: nowMs + CLUB_REGISTRY_TTL_MS,
          cachedTeamFingerprint: currentFingerprint,
        };

        this.cached = record;
        this.lastValid = record;
        this.persistDiskCache(record);

        return {
          httpStatus: 200,
          payload,
          etag,
          cacheControl: 'public, max-age=3600, stale-while-revalidate=86400',
        };
      } catch {
        if (this.lastValid) {
          return {
            httpStatus: 200,
            payload: {
              ...this.lastValid.payload,
              meta: {
                ...this.lastValid.payload.meta,
                fromCache: true,
                preservedLastValid: true,
              },
            },
            etag: this.lastValid.etag,
            cacheControl: 'public, max-age=300, stale-while-revalidate=86400',
          };
        }
        // Deterministic fallback strictly from official seed (never crashes)
        const seedClubs = cloneClubRegistrySeed();
        const stats = computeClubRegistryStats(seedClubs);
        const payload: ClubRegistryPayload = {
          schemaVersion: '1.0',
          generatedAtIso: new Date(nowMs).toISOString(),
          clubs: seedClubs,
          stats,
          meta: {
            fromCache: false,
            cacheTtlHours: Math.round(CLUB_REGISTRY_TTL_MS / (60 * 60 * 1000)),
            preservedLastValid: false,
            upstreamCallsMade: 0,
            copinhaSlotCapacity: 128,
            copinhaConfirmedClubs: seedClubs.filter((c) =>
              c.competitions.includes('copinha-2027')
            ).length,
          },
        };
        const etag = computeClubRegistryEtag(payload);
        return {
          httpStatus: 200,
          payload,
          etag,
          cacheControl: 'public, max-age=300, stale-while-revalidate=86400',
        };
      }
    })();

    this.inflight = run;
    try {
      return await run;
    } finally {
      this.inflight = null;
    }
  }
}

export const clubRegistryService = new ClubRegistryService();
