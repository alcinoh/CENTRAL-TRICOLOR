import type { NewsCategoryId, VideoChannelId } from './domain';

export interface RealNewsArticle {
  id: string;
  title: string;
  summary: string;
  sourceId: string;
  sourceName: string;
  sourceUrl: string;
  category: Exclude<NewsCategoryId, 'todas'>;
  publishedAtIso: string;
  url: string;
  imageUrl: string | null;
}

export interface NewsSourceStatus {
  id: string;
  name: string;
  feedUrl: string;
  status: 'ready' | 'unavailable';
  itemCount: number;
  errorMessage: string | null;
  checkedAtIso: string;
}

export interface NewsFeedPayload {
  status: 'ready' | 'unavailable';
  articles: RealNewsArticle[];
  sources: NewsSourceStatus[];
  fromCache: boolean;
  fetchedAtIso: string;
  cacheTtlMinutes: number;
  message: string;
}

export interface RealVideoItem {
  id: string;
  videoId: string;
  channelId: Exclude<VideoChannelId, 'todos'>;
  channelName: string;
  youtubeChannelId: string;
  isOfficial: boolean;
  isSpfcRelated: boolean;
  title: string;
  publishedAtIso: string;
  url: string;
  thumbnailUrl: string;
}

export interface VideoChannelStatus {
  id: Exclude<VideoChannelId, 'todos'>;
  name: string;
  handle: string;
  youtubeChannelId: string;
  feedUrl: string;
  isOfficial: boolean;
  status: 'ready' | 'unavailable';
  videoCount: number;
  spfcVideoCount: number;
  errorMessage: string | null;
  checkedAtIso: string;
}

export interface VideosFeedPayload {
  status: 'ready' | 'unavailable';
  videos: RealVideoItem[];
  channels: VideoChannelStatus[];
  fromCache: boolean;
  fetchedAtIso: string;
  cacheTtlMinutes: number;
  message: string;
}
