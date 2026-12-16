import fs from 'fs';
import os from 'os';
import path from 'path';
import type { NewsFeedPayload, NewsSourceStatus, RealNewsArticle } from '../types/media';
import {
  canonicalizeUrlForDedup,
  classifyNewsCategory,
  extractAllTagContents,
  extractBlocks,
  extractImageUrlFromRssItem,
  extractTagContent,
  isUolSaoPauloFootballItem,
  normalizeText,
  parsePublishedIso,
  sanitizeExternalHttpUrl,
  sanitizePlainText,
} from './xmlFeedUtils';

const NEWS_CACHE_FILE = path.resolve(
  process.env.CACHE_DIR?.trim() || os.tmpdir(),
  'central-tricolor-news-cache-v1.json'
);
const NEWS_TTL_MS = 15 * 60 * 1000; // 15 minutes
const MANUAL_COOLDOWN_MS = 60 * 1000; // 60 seconds guard

interface NewsFeedSpec {
  id: string;
  name: string;
  feedUrl: string;
  sourceUrl: string;
  filterForSpfc: 'none' | 'uol-spfc';
  maxItemsPerSource: number;
}

export const OFFICIAL_NEWS_FEEDS: readonly NewsFeedSpec[] = [
  {
    id: 'spfc-oficial',
    name: 'São Paulo FC Oficial',
    feedUrl: 'https://www.saopaulofc.net/feed/',
    sourceUrl: 'https://www.saopaulofc.net',
    filterForSpfc: 'none',
    maxItemsPerSource: 15,
  },
  {
    id: 'ge-spfc',
    name: 'ge.globo — São Paulo',
    feedUrl: 'https://ge.globo.com/rss/ge/futebol/times/sao-paulo/',
    sourceUrl: 'https://ge.globo.com/futebol/times/sao-paulo/',
    filterForSpfc: 'none',
    maxItemsPerSource: 25,
  },
  {
    id: 'uol-spfc',
    name: 'UOL Esporte — SPFC',
    feedUrl: 'https://www.uol.com.br/vueland/api/?loadComponent=XmlFeedRss',
    sourceUrl: 'https://www.uol.com.br/esporte/futebol/times/sao-paulo/',
    filterForSpfc: 'uol-spfc',
    maxItemsPerSource: 20,
  },
  {
    id: 'conmebol-oficial',
    name: 'CONMEBOL Oficial',
    feedUrl: 'https://www.conmebol.com/feed/',
    sourceUrl: 'https://www.conmebol.com',
    filterForSpfc: 'none',
    maxItemsPerSource: 10,
  },
] as const;

export function parseRssArticles(xml: string, spec: NewsFeedSpec): RealNewsArticle[] {
  const blocks = extractBlocks(xml, 'item');
  const parsed: RealNewsArticle[] = [];

  for (const block of blocks) {
    const rawLink = extractTagContent(block, 'link') ?? extractTagContent(block, 'guid');
    const url = sanitizeExternalHttpUrl(rawLink);
    if (!url) {
      continue;
    }

    const rawTitle = extractTagContent(block, 'title');
    const rawSubtitle = extractTagContent(block, 'atom:subtitle');
    const rawDescription = extractTagContent(block, 'description');

    const cleanTitle = rawTitle ? sanitizePlainText(rawTitle, 180) : '';
    const cleanSubtitle = rawSubtitle ? sanitizePlainText(rawSubtitle, 220) : '';
    const cleanDescription = rawDescription ? sanitizePlainText(rawDescription, 220) : '';

    // UOL RSS items often omit <title> and carry the headline inside <description>
    const title = cleanTitle || cleanDescription;
    if (!title || title.length < 6) {
      continue;
    }

    // Keep only short editorial summary (never full copyrighted article body)
    let summary = cleanSubtitle || (cleanTitle ? cleanDescription : '');
    if (summary && normalizeText(summary) === normalizeText(title)) {
      summary = '';
    }

    if (spec.filterForSpfc === 'uol-spfc' && !isUolSaoPauloFootballItem(title, summary, url)) {
      continue;
    }

    const publishedAtIso =
      parsePublishedIso(extractTagContent(block, 'pubDate')) ??
      parsePublishedIso(extractTagContent(block, 'dc:date')) ??
      parsePublishedIso(extractTagContent(block, 'published')) ??
      new Date().toISOString();

    const categories = extractAllTagContents(block, 'category').map((c) => sanitizePlainText(c));
    const category = classifyNewsCategory(spec.id, title, summary, categories);
    const imageUrl = extractImageUrlFromRssItem(block);

    parsed.push({
      id: `${spec.id}-${canonicalizeUrlForDedup(url)}`,
      title,
      summary,
      sourceId: spec.id,
      sourceName: spec.name,
      sourceUrl: spec.sourceUrl,
      category,
      publishedAtIso,
      url,
      imageUrl,
    });

    if (parsed.length >= spec.maxItemsPerSource) {
      break;
    }
  }

  return parsed;
}

export function deduplicateAndSortNews(articles: RealNewsArticle[]): RealNewsArticle[] {
  const sorted = [...articles].sort(
    (a, b) => new Date(b.publishedAtIso).getTime() - new Date(a.publishedAtIso).getTime()
  );
  const seenUrls = new Set<string>();
  const seenTitles = new Set<string>();
  const unique: RealNewsArticle[] = [];

  for (const article of sorted) {
    const canonUrl = canonicalizeUrlForDedup(article.url);
    const canonTitle = normalizeText(article.title).replace(/[^a-z0-9]/g, '');
    if (seenUrls.has(canonUrl) || (canonTitle.length >= 16 && seenTitles.has(canonTitle))) {
      continue;
    }
    seenUrls.add(canonUrl);
    if (canonTitle.length >= 16) {
      seenTitles.add(canonTitle);
    }
    unique.push(article);
  }

  return unique;
}

interface NewsCacheRecord {
  payload: NewsFeedPayload;
  fetchedAtMs: number;
  expiresAtMs: number;
}

export class NewsProvider {
  private cached: NewsCacheRecord | null = null;
  private inflight: Promise<NewsFeedPayload> | null = null;
  private readonly persistToDisk: boolean;
  private readonly fetchImpl: typeof fetch;
  private readonly feeds: readonly NewsFeedSpec[];

  constructor(options?: {
    persistToDisk?: boolean;
    fetchImpl?: typeof fetch;
    feeds?: readonly NewsFeedSpec[];
  }) {
    this.persistToDisk = options?.persistToDisk ?? true;
    this.fetchImpl = options?.fetchImpl ?? fetch;
    this.feeds = options?.feeds ?? OFFICIAL_NEWS_FEEDS;
    if (this.persistToDisk) {
      this.loadDiskCache();
    }
  }

  private loadDiskCache(): void {
    try {
      if (!fs.existsSync(NEWS_CACHE_FILE)) {
        return;
      }
      const parsed = JSON.parse(fs.readFileSync(NEWS_CACHE_FILE, 'utf8')) as NewsCacheRecord;
      if (parsed && typeof parsed.expiresAtMs === 'number' && parsed.expiresAtMs > Date.now()) {
        this.cached = parsed;
      }
    } catch {
      // Ignore corrupt cache file
    }
  }

  private saveDiskCache(record: NewsCacheRecord): void {
    if (!this.persistToDisk) {
      return;
    }
    try {
      fs.writeFileSync(NEWS_CACHE_FILE, JSON.stringify(record), 'utf8');
    } catch {
      // Non-fatal
    }
  }

  async getNews(options?: { forceRefresh?: boolean }): Promise<NewsFeedPayload> {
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

    const run = (async (): Promise<NewsFeedPayload> => {
      const settled = await Promise.allSettled(
        this.feeds.map(async (spec) => {
          const checkedAtIso = new Date().toISOString();
          const response = await this.fetchImpl(spec.feedUrl, {
            method: 'GET',
            headers: {
              'User-Agent': 'CentralTricolor-RSS/1.0 (+https://centraltricolor.app)',
              Accept: 'application/rss+xml, application/xml, text/xml;q=0.9, */*;q=0.1',
            },
            signal: AbortSignal.timeout(10_000),
          });

          if (!response.ok) {
            throw new Error(`HTTP ${response.status} ao consultar ${spec.name}.`);
          }

          const xml = await response.text();
          const items = parseRssArticles(xml, spec);
          const sourceStatus: NewsSourceStatus = {
            id: spec.id,
            name: spec.name,
            feedUrl: spec.feedUrl,
            status: 'ready',
            itemCount: items.length,
            errorMessage: null,
            checkedAtIso,
          };

          return { items, sourceStatus };
        })
      );

      const allArticles: RealNewsArticle[] = [];
      const sources: NewsSourceStatus[] = [];

      settled.forEach((result, idx) => {
        const spec = this.feeds[idx];
        if (result.status === 'fulfilled') {
          allArticles.push(...result.value.items);
          sources.push(result.value.sourceStatus);
        } else {
          const reason =
            result.reason instanceof Error
              ? result.reason.message
              : `Fonte ${spec.name} indisponível no momento.`;
          sources.push({
            id: spec.id,
            name: spec.name,
            feedUrl: spec.feedUrl,
            status: 'unavailable',
            itemCount: 0,
            errorMessage: reason,
            checkedAtIso: new Date().toISOString(),
          });
        }
      });

      const articles = deduplicateAndSortNews(allArticles);
      const readySourcesCount = sources.filter((s) => s.status === 'ready').length;
      const fetchedAtMs = Date.now();
      const fetchedAtIso = new Date(fetchedAtMs).toISOString();

      const payload: NewsFeedPayload = {
        status: readySourcesCount > 0 ? 'ready' : 'unavailable',
        articles,
        sources,
        fromCache: false,
        fetchedAtIso,
        cacheTtlMinutes: 15,
        message:
          readySourcesCount > 0
            ? `${articles.length} notícias reais carregadas de ${readySourcesCount} de ${sources.length} fontes RSS.`
            : 'Nenhuma fonte RSS respondeu no momento. Tente novamente em instantes.',
      };

      if (readySourcesCount > 0) {
        const record: NewsCacheRecord = {
          payload,
          fetchedAtMs,
          expiresAtMs: fetchedAtMs + NEWS_TTL_MS,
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

export const newsProvider = new NewsProvider();
