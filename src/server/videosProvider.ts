import fs from 'fs';
import os from 'os';
import path from 'path';
import type { VideoChannelId } from '../types/domain';
import type { RealVideoItem, VideoChannelStatus, VideosFeedPayload } from '../types/media';
import {
  extractBlocks,
  extractTagContent,
  isSpfcRelatedText,
  parsePublishedIso,
  sanitizeExternalHttpUrl,
  sanitizePlainText,
} from './xmlFeedUtils';

const VIDEOS_CACHE_FILE = path.resolve(
  process.env.CACHE_DIR?.trim() || os.tmpdir(),
  'central-tricolor-videos-cache-v1.json'
);
const VIDEOS_TTL_MS = 25 * 60 * 1000; // 25 minutes (within 20–30 min requirement)
const MANUAL_COOLDOWN_MS = 60 * 1000; // 60 seconds guard

export interface YouTubeChannelFeedSpec {
  id: Exclude<VideoChannelId, 'todos'>;
  name: string;
  handle: string;
  youtubeChannelId: string;
  isOfficial: boolean;
  prioritizeSpfcFilter: boolean;
}

/**
 * All 5 YouTube channel IDs verified directly against
 * https://www.youtube.com/feeds/videos.xml?channel_id=<ID> (HTTP 200).
 */
export const VERIFIED_YOUTUBE_CHANNELS: readonly YouTubeChannelFeedSpec[] = [
  {
    id: 'spfctv',
    name: 'SPFCTV',
    handle: 'São Paulo FC',
    youtubeChannelId: 'UCX3zTAsEoZ61rQMYb_08Tow',
    isOfficial: true,
    prioritizeSpfcFilter: false,
  },
  {
    id: 'nicola',
    name: 'Canal do Nicola',
    handle: '@CanaldoNicola',
    youtubeChannelId: 'UCx0RRbF4EJOUQ28SurIU7Eg',
    isOfficial: false,
    prioritizeSpfcFilter: true,
  },
  {
    id: 'gabriel-sa',
    name: 'Gabriel Sá',
    handle: '@GabrielSaPedroLopes',
    youtubeChannelId: 'UC0wJW-zXgLlKLZSfNpDA8dQ',
    isOfficial: false,
    prioritizeSpfcFilter: false,
  },
  {
    id: 'uol',
    name: 'UOL Esporte',
    handle: '@UOLEsporte',
    youtubeChannelId: 'UC3KHYFWeB0WimMBfm3NEahQ',
    isOfficial: false,
    prioritizeSpfcFilter: true,
  },
  {
    id: 'espn',
    name: 'ESPN Brasil',
    handle: '@espnbrasil',
    youtubeChannelId: 'UCw5-xj3AKqEizC7MvHaIPqA',
    isOfficial: false,
    prioritizeSpfcFilter: true,
  },
] as const;

export function buildYouTubeAtomFeedUrl(youtubeChannelId: string): string {
  return `https://www.youtube.com/feeds/videos.xml?channel_id=${encodeURIComponent(
    youtubeChannelId
  )}`;
}

export function parseYouTubeAtomVideos(
  xml: string,
  spec: YouTubeChannelFeedSpec
): RealVideoItem[] {
  const entries = extractBlocks(xml, 'entry');
  const items: RealVideoItem[] = [];

  for (const entry of entries) {
    const rawVideoId = extractTagContent(entry, 'yt:videoId');
    const videoId = rawVideoId ? sanitizePlainText(rawVideoId, 32) : '';
    if (!videoId || !/^[A-Za-z0-9_-]{6,20}$/.test(videoId)) {
      continue;
    }

    const rawTitle = extractTagContent(entry, 'title');
    const title = rawTitle ? sanitizePlainText(rawTitle, 180) : '';
    if (!title) {
      continue;
    }

    // Prefer official watch link or construct canonical YouTube watch URL
    const linkMatch = entry.match(/<link\b[^>]*\bhref=["']([^"']+)["'][^>]*>/i);
    const parsedLink = sanitizeExternalHttpUrl(linkMatch?.[1]);
    const url =
      parsedLink && parsedLink.includes('youtube.com/')
        ? parsedLink
        : `https://www.youtube.com/watch?v=${videoId}`;

    const thumbMatch = entry.match(/<media:thumbnail\b[^>]*\burl=["']([^"']+)["'][^>]*>/i);
    const thumbnailUrl =
      sanitizeExternalHttpUrl(thumbMatch?.[1]) ??
      `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;

    const publishedAtIso =
      parsePublishedIso(extractTagContent(entry, 'published')) ??
      parsePublishedIso(extractTagContent(entry, 'updated')) ??
      new Date().toISOString();

    const rawDesc = extractTagContent(entry, 'media:description') ?? '';
    const isSpfcRelated =
      !spec.prioritizeSpfcFilter || isSpfcRelatedText(`${title} ${sanitizePlainText(rawDesc, 260)}`);

    items.push({
      id: `${spec.id}-${videoId}`,
      videoId,
      channelId: spec.id,
      channelName: spec.name,
      youtubeChannelId: spec.youtubeChannelId,
      isOfficial: spec.isOfficial,
      isSpfcRelated,
      title,
      publishedAtIso,
      url,
      thumbnailUrl,
    });
  }

  // For UOL, ESPN, and general sports channels, prioritize São Paulo FC videos first, then recency
  if (spec.prioritizeSpfcFilter) {
    items.sort((a, b) => {
      if (a.isSpfcRelated !== b.isSpfcRelated) {
        return a.isSpfcRelated ? -1 : 1;
      }
      return new Date(b.publishedAtIso).getTime() - new Date(a.publishedAtIso).getTime();
    });
  } else {
    items.sort(
      (a, b) => new Date(b.publishedAtIso).getTime() - new Date(a.publishedAtIso).getTime()
    );
  }

  return items;
}

interface VideosCacheRecord {
  payload: VideosFeedPayload;
  fetchedAtMs: number;
  expiresAtMs: number;
}

export class VideosProvider {
  private cached: VideosCacheRecord | null = null;
  private inflight: Promise<VideosFeedPayload> | null = null;
  private readonly persistToDisk: boolean;
  private readonly fetchImpl: typeof fetch;
  private readonly channels: readonly YouTubeChannelFeedSpec[];

  constructor(options?: {
    persistToDisk?: boolean;
    fetchImpl?: typeof fetch;
    channels?: readonly YouTubeChannelFeedSpec[];
  }) {
    this.persistToDisk = options?.persistToDisk ?? true;
    this.fetchImpl = options?.fetchImpl ?? fetch;
    this.channels = options?.channels ?? VERIFIED_YOUTUBE_CHANNELS;
    if (this.persistToDisk) {
      this.loadDiskCache();
    }
  }

  private loadDiskCache(): void {
    try {
      if (!fs.existsSync(VIDEOS_CACHE_FILE)) {
        return;
      }
      const parsed = JSON.parse(fs.readFileSync(VIDEOS_CACHE_FILE, 'utf8')) as VideosCacheRecord;
      if (parsed && typeof parsed.expiresAtMs === 'number' && parsed.expiresAtMs > Date.now()) {
        this.cached = parsed;
      }
    } catch {
      // Ignore corrupt disk cache
    }
  }

  private saveDiskCache(record: VideosCacheRecord): void {
    if (!this.persistToDisk) {
      return;
    }
    try {
      fs.writeFileSync(VIDEOS_CACHE_FILE, JSON.stringify(record), 'utf8');
    } catch {
      // Non-fatal
    }
  }

  async getVideos(options?: { forceRefresh?: boolean }): Promise<VideosFeedPayload> {
    const now = Date.now();
    if (this.cached && this.cached.expiresAtMs > now) {
      const withinCooldown = now - this.cached.fetchedAtMs < MANUAL_COOLDOWN_MS;
      if (!options?.forceRefresh || withinCooldown) {
        return {
          ...this.cached.payload,
          fromCache: true,
        };
      }
    }

    if (this.inflight) {
      return this.inflight;
    }

    const run = (async (): Promise<VideosFeedPayload> => {
      const settled = await Promise.allSettled(
        this.channels.map(async (spec) => {
          const feedUrl = buildYouTubeAtomFeedUrl(spec.youtubeChannelId);
          const checkedAtIso = new Date().toISOString();
          const response = await this.fetchImpl(feedUrl, {
            method: 'GET',
            headers: {
              'User-Agent': 'CentralTricolor-Atom/1.0 (+https://centraltricolor.app)',
              Accept: 'application/atom+xml, application/xml, text/xml;q=0.9',
            },
            signal: AbortSignal.timeout(10_000),
          });

          if (!response.ok) {
            throw new Error(`YouTube retornou HTTP ${response.status} para ${spec.name}.`);
          }

          const xml = await response.text();
          const videos = parseYouTubeAtomVideos(xml, spec);
          const spfcVideoCount = videos.filter((v) => v.isSpfcRelated).length;

          const status: VideoChannelStatus = {
            id: spec.id,
            name: spec.name,
            handle: spec.handle,
            youtubeChannelId: spec.youtubeChannelId,
            feedUrl,
            isOfficial: spec.isOfficial,
            status: 'ready',
            videoCount: videos.length,
            spfcVideoCount,
            errorMessage: null,
            checkedAtIso,
          };

          return { videos, status };
        })
      );

      const allVideos: RealVideoItem[] = [];
      const channelStatuses: VideoChannelStatus[] = [];

      settled.forEach((result, idx) => {
        const spec = this.channels[idx];
        const feedUrl = buildYouTubeAtomFeedUrl(spec.youtubeChannelId);
        if (result.status === 'fulfilled') {
          allVideos.push(...result.value.videos);
          channelStatuses.push(result.value.status);
        } else {
          const reason =
            result.reason instanceof Error
              ? result.reason.message
              : `Canal ${spec.name} indisponível no momento.`;
          channelStatuses.push({
            id: spec.id,
            name: spec.name,
            handle: spec.handle,
            youtubeChannelId: spec.youtubeChannelId,
            feedUrl,
            isOfficial: spec.isOfficial,
            status: 'unavailable',
            videoCount: 0,
            spfcVideoCount: 0,
            errorMessage: reason,
            checkedAtIso: new Date().toISOString(),
          });
        }
      });

      // Deduplicate by videoId and order SPFC-related videos first, then most recent
      const seenIds = new Set<string>();
      const uniqueVideos = allVideos.filter((v) => {
        if (seenIds.has(v.videoId)) {
          return false;
        }
        seenIds.add(v.videoId);
        return true;
      });

      uniqueVideos.sort((a, b) => {
        if (a.isSpfcRelated !== b.isSpfcRelated) {
          return a.isSpfcRelated ? -1 : 1;
        }
        return new Date(b.publishedAtIso).getTime() - new Date(a.publishedAtIso).getTime();
      });

      const readyCount = channelStatuses.filter((c) => c.status === 'ready').length;
      const fetchedAtMs = Date.now();
      const fetchedAtIso = new Date(fetchedAtMs).toISOString();

      const payload: VideosFeedPayload = {
        status: readyCount > 0 ? 'ready' : 'unavailable',
        videos: uniqueVideos,
        channels: channelStatuses,
        fromCache: false,
        fetchedAtIso,
        cacheTtlMinutes: 25,
        message:
          readyCount > 0
            ? `${uniqueVideos.length} vídeos recentes carregados de ${readyCount} de ${channelStatuses.length} canais oficiais do YouTube.`
            : 'Nenhum canal do YouTube respondeu no momento. Tente novamente em instantes.',
      };

      if (readyCount > 0) {
        const record: VideosCacheRecord = {
          payload,
          fetchedAtMs,
          expiresAtMs: fetchedAtMs + VIDEOS_TTL_MS,
        };
        this.cached = record;
        this.saveDiskCache(record);
      }

      return payload;
    })();

    this.inflight = run;
    try {
      return await run;
    } finally {
      this.inflight = null;
    }
  }
}

export const videosProvider = new VideosProvider();
