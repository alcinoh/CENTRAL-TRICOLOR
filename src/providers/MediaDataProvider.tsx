import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { apiFetch } from '../config/api';
import type { NewsFeedPayload, VideosFeedPayload } from '../types/media';

export interface MediaDataContextValue {
  news: NewsFeedPayload | null;
  isLoadingNews: boolean;
  newsError: string | null;
  loadNews: (forceRefresh?: boolean) => Promise<void>;
  videos: VideosFeedPayload | null;
  isLoadingVideos: boolean;
  videosError: string | null;
  loadVideos: (forceRefresh?: boolean) => Promise<void>;
}

const MediaDataContext = createContext<MediaDataContextValue | null>(null);

let sharedNewsInflight: Promise<NewsFeedPayload> | null = null;
let sharedVideosInflight: Promise<VideosFeedPayload> | null = null;

async function fetchNewsFromServer(forceRefresh: boolean): Promise<NewsFeedPayload> {
  if (!forceRefresh && sharedNewsInflight) {
    return sharedNewsInflight;
  }
  const url = forceRefresh ? '/api/news?refresh=1' : '/api/news';
  const req = apiFetch(url, {
    method: 'GET',
  }).then(async (res) => {
    const payload = (await res.json()) as NewsFeedPayload;
    if (!res.ok && payload.status !== 'unavailable') {
      throw new Error(payload.message || `Falha HTTP ${res.status} ao carregar notícias.`);
    }
    return payload;
  });

  if (!forceRefresh) {
    sharedNewsInflight = req;
    req.finally(() => {
      sharedNewsInflight = null;
    });
  }
  return req;
}

async function fetchVideosFromServer(forceRefresh: boolean): Promise<VideosFeedPayload> {
  if (!forceRefresh && sharedVideosInflight) {
    return sharedVideosInflight;
  }
  const url = forceRefresh ? '/api/videos?refresh=1' : '/api/videos';
  const req = apiFetch(url, {
    method: 'GET',
  }).then(async (res) => {
    const payload = (await res.json()) as VideosFeedPayload;
    if (!res.ok && payload.status !== 'unavailable') {
      throw new Error(payload.message || `Falha HTTP ${res.status} ao carregar vídeos.`);
    }
    return payload;
  });

  if (!forceRefresh) {
    sharedVideosInflight = req;
    req.finally(() => {
      sharedVideosInflight = null;
    });
  }
  return req;
}

export function MediaDataProvider({ children }: { children: ReactNode }) {
  const [news, setNews] = useState<NewsFeedPayload | null>(null);
  const [isLoadingNews, setIsLoadingNews] = useState(false);
  const [newsError, setNewsError] = useState<string | null>(null);

  const [videos, setVideos] = useState<VideosFeedPayload | null>(null);
  const [isLoadingVideos, setIsLoadingVideos] = useState(false);
  const [videosError, setVideosError] = useState<string | null>(null);

  const newsRef = useRef<NewsFeedPayload | null>(null);
  newsRef.current = news;
  const videosRef = useRef<VideosFeedPayload | null>(null);
  videosRef.current = videos;

  const loadNews = useCallback(async (forceRefresh = false) => {
    if (!forceRefresh && newsRef.current) {
      return;
    }
    setIsLoadingNews(true);
    setNewsError(null);
    try {
      const payload = await fetchNewsFromServer(forceRefresh);
      setNews(payload);
      if (payload.status === 'unavailable') {
        setNewsError(payload.message);
      }
    } catch (err) {
      setNewsError(
        err instanceof Error ? err.message : 'Erro de conexão ao consultar feeds RSS de notícias.'
      );
    } finally {
      setIsLoadingNews(false);
    }
  }, []);

  const loadVideos = useCallback(async (forceRefresh = false) => {
    if (!forceRefresh && videosRef.current) {
      return;
    }
    setIsLoadingVideos(true);
    setVideosError(null);
    try {
      const payload = await fetchVideosFromServer(forceRefresh);
      setVideos(payload);
      if (payload.status === 'unavailable') {
        setVideosError(payload.message);
      }
    } catch (err) {
      setVideosError(
        err instanceof Error ? err.message : 'Erro de conexão ao consultar canais do YouTube.'
      );
    } finally {
      setIsLoadingVideos(false);
    }
  }, []);

  const value = useMemo<MediaDataContextValue>(
    () => ({
      news,
      isLoadingNews,
      newsError,
      loadNews,
      videos,
      isLoadingVideos,
      videosError,
      loadVideos,
    }),
    [news, isLoadingNews, newsError, loadNews, videos, isLoadingVideos, videosError, loadVideos]
  );

  return <MediaDataContext.Provider value={value}>{children}</MediaDataContext.Provider>;
}

export function useMediaData(): MediaDataContextValue {
  const ctx = useContext(MediaDataContext);
  if (!ctx) {
    throw new Error('useMediaData deve ser utilizado dentro de MediaDataProvider.');
  }
  return ctx;
}
