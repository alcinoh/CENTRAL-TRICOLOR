import test from 'node:test';
import assert from 'node:assert/strict';
import {
  NewsProvider,
  deduplicateAndSortNews,
  parseRssArticles,
  OFFICIAL_NEWS_FEEDS,
} from './newsProvider';
import {
  VideosProvider,
  VERIFIED_YOUTUBE_CHANNELS,
  parseYouTubeAtomVideos,
} from './videosProvider';
import {
  isUolSaoPauloFootballItem,
  sanitizeExternalHttpUrl,
  sanitizePlainText,
} from './xmlFeedUtils';

test('sanitizePlainText strips HTML/scripts and decodes entities safely', () => {
  const dirty =
    '<![CDATA[<script>alert("xss")</script><p>S&atilde;o Paulo vence no MorumBIS &#8211; <b>2 a 0</b></p>]]>';
  const clean = sanitizePlainText(dirty);
  assert.equal(clean, 'São Paulo vence no MorumBIS – 2 a 0');
  assert.ok(!clean.includes('<script>'));
  assert.ok(!clean.includes('alert'));
});

test('sanitizeExternalHttpUrl rejects javascript:, data:, and private hosts', () => {
  assert.equal(sanitizeExternalHttpUrl('javascript:alert(1)'), null);
  assert.equal(sanitizeExternalHttpUrl('data:text/html,<script>1</script>'), null);
  assert.equal(sanitizeExternalHttpUrl('http://127.0.0.1/secret'), null);
  assert.equal(sanitizeExternalHttpUrl('http://169.254.169.254/latest/meta-data/'), null);
  assert.equal(
    sanitizeExternalHttpUrl('https://www.saopaulofc.net/noticia-teste/'),
    'https://www.saopaulofc.net/noticia-teste/'
  );
});

test('isUolSaoPauloFootballItem includes SPFC football news and excludes non-sports city news', () => {
  assert.equal(
    isUolSaoPauloFootballItem(
      'São Paulo define escalação para rodada do Brasileirão',
      '',
      'https://www.uol.com.br/esporte/futebol/ultimas-noticias/2026/12/15/sao-paulo.htm'
    ),
    true
  );
  assert.equal(
    isUolSaoPauloFootballItem(
      'Chuva em São Paulo deixa trânsito parado e Defesa Civil em alerta',
      '',
      'https://noticias.uol.com.br/cotidiano/ultimas-noticias/2026/12/15/chuva-sp.htm'
    ),
    false
  );
});

test('parseRssArticles handles UOL title-less items, extracts images, and deduplicates across feeds', () => {
  const uolSpec = OFFICIAL_NEWS_FEEDS.find((f) => f.id === 'uol-spfc')!;
  const geSpec = OFFICIAL_NEWS_FEEDS.find((f) => f.id === 'ge-spfc')!;

  const uolXml = `
    <rss><channel>
      <item>
        <description><![CDATA[ São Paulo acerta renovação de atacante no CT da Barra Funda ]]></description>
        <link>https://www.uol.com.br/esporte/futebol/2026/12/15/spfc.htm?utm_source=rss</link>
        <pubDate>Tue, 15 Dec 2026 18:00:00 -0300</pubDate>
      </item>
      <item>
        <description><![CDATA[ Previsão do tempo aponta chuva em São Paulo ]]></description>
        <link>https://noticias.uol.com.br/cotidiano/chuva.htm</link>
        <pubDate>Tue, 15 Dec 2026 17:00:00 -0300</pubDate>
      </item>
    </channel></rss>`;

  const geXml = `
    <rss><channel>
      <item>
        <title>São Paulo acerta renovação de atacante no CT da Barra Funda</title>
        <atom:subtitle>Atleta assina novo vínculo no MorumBIS</atom:subtitle>
        <link>https://ge.globo.com/futebol/times/sao-paulo/noticia.ghtml</link>
        <description><![CDATA[<img src="https://s2-ge.glbimg.com/foto.jpg" /><br />Texto completo...]]></description>
        <pubDate>Tue, 15 Dec 2026 19:00:00 -0300</pubDate>
      </item>
    </channel></rss>`;

  const uolItems = parseRssArticles(uolXml, uolSpec);
  const geItems = parseRssArticles(geXml, geSpec);

  assert.equal(uolItems.length, 1);
  assert.equal(geItems.length, 1);
  assert.equal(geItems[0].imageUrl, 'https://s2-ge.glbimg.com/foto.jpg');
  assert.equal(geItems[0].summary, 'Atleta assina novo vínculo no MorumBIS');

  // Same normalized title should deduplicate keeping the newest entry
  const deduped = deduplicateAndSortNews([...uolItems, ...geItems]);
  assert.equal(deduped.length, 1);
  assert.equal(deduped[0].sourceId, 'ge-spfc');
});

test('NewsProvider isolates individual source failures and caches valid responses', async () => {
  let fetchCalls = 0;
  const mockFetch = (async (url: string) => {
    fetchCalls += 1;
    if (url.includes('conmebol')) {
      return new Response('Service Unavailable', { status: 503 });
    }
    if (url.includes('saopaulofc.net')) {
      return new Response(
        `<rss><channel><item>
          <title>Treino no CT da Barra Funda prepara o São Paulo</title>
          <link>https://www.saopaulofc.net/treino-ct/</link>
          <description>Resumo oficial do treino.</description>
          <pubDate>Tue, 15 Dec 2026 15:00:00 +0000</pubDate>
        </item></channel></rss>`,
        { status: 200 }
      );
    }
    return new Response('<rss><channel></channel></rss>', { status: 200 });
  }) as unknown as typeof fetch;

  const provider = new NewsProvider({ persistToDisk: false, fetchImpl: mockFetch });
  const first = await provider.getNews();
  const second = await provider.getNews();

  assert.equal(first.status, 'ready');
  assert.equal(first.articles.length, 1);
  assert.equal(first.sources.find((s) => s.id === 'conmebol-oficial')?.status, 'unavailable');
  assert.equal(first.sources.find((s) => s.id === 'spfc-oficial')?.status, 'ready');
  assert.equal(second.fromCache, true);
  assert.equal(fetchCalls, OFFICIAL_NEWS_FEEDS.length); // Zero extra fetches on cached call
});

test('parseYouTubeAtomVideos parses entries and prioritizes SPFC-related videos for ESPN/UOL', () => {
  const espnSpec = VERIFIED_YOUTUBE_CHANNELS.find((c) => c.id === 'espn')!;
  const atomXml = `
    <feed>
      <entry>
        <yt:videoId>AAAAAAAAAAA</yt:videoId>
        <title>Análise da rodada europeia</title>
        <link rel="alternate" href="https://www.youtube.com/watch?v=AAAAAAAAAAA"/>
        <published>2026-12-15T18:00:00+00:00</published>
        <media:group>
          <media:thumbnail url="https://i.ytimg.com/vi/AAAAAAAAAAA/hqdefault.jpg"/>
          <media:description>Futebol internacional</media:description>
        </media:group>
      </entry>
      <entry>
        <yt:videoId>BBBBBBBBBBB</yt:videoId>
        <title>Bastidores do São Paulo no MorumBIS</title>
        <link rel="alternate" href="https://www.youtube.com/watch?v=BBBBBBBBBBB"/>
        <published>2026-12-15T12:00:00+00:00</published>
        <media:group>
          <media:thumbnail url="https://i.ytimg.com/vi/BBBBBBBBBBB/hqdefault.jpg"/>
          <media:description>Cobertura do SPFC</media:description>
        </media:group>
      </entry>
    </feed>`;

  const videos = parseYouTubeAtomVideos(atomXml, espnSpec);
  assert.equal(videos.length, 2);
  assert.equal(videos[0].videoId, 'BBBBBBBBBBB'); // SPFC prioritized ahead of newer non-SPFC video
  assert.equal(videos[0].isSpfcRelated, true);
  assert.equal(videos[1].isSpfcRelated, false);
});

test('VideosProvider isolates channel failure and caches responses', async () => {
  let fetchCalls = 0;
  const mockFetch = (async (url: string) => {
    fetchCalls += 1;
    if (url.includes('UCw5-xj3AKqEizC7MvHaIPqA')) {
      return new Response('Timeout', { status: 504 });
    }
    return new Response(
      `<feed><entry>
        <yt:videoId>VID${fetchCalls}ABCDEF</yt:videoId>
        <title>Treino do São Paulo FC hoje</title>
        <link rel="alternate" href="https://www.youtube.com/watch?v=VID${fetchCalls}ABCDEF"/>
        <published>2026-12-15T15:00:00+00:00</published>
        <media:group>
          <media:thumbnail url="https://i.ytimg.com/vi/VID${fetchCalls}ABCDEF/hqdefault.jpg"/>
        </media:group>
      </entry></feed>`,
      { status: 200 }
    );
  }) as unknown as typeof fetch;

  const provider = new VideosProvider({ persistToDisk: false, fetchImpl: mockFetch });
  const first = await provider.getVideos();
  const second = await provider.getVideos();

  assert.equal(first.status, 'ready');
  assert.equal(first.channels.find((c) => c.id === 'espn')?.status, 'unavailable');
  assert.equal(first.channels.find((c) => c.id === 'spfctv')?.status, 'ready');
  assert.equal(first.videos.length, 4);
  assert.equal(second.fromCache, true);
  assert.equal(fetchCalls, VERIFIED_YOUTUBE_CHANNELS.length);
});
