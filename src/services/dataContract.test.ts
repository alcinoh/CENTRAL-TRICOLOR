import test from 'node:test';
import assert from 'node:assert/strict';
import {
  filterBroadcastPlatforms,
  filterNewsSources,
  filterVideoChannels,
  getLiveMatchSnapshot,
  getMatchesFeed,
  getNewsFeed,
  getStandingsCompetitions,
  getStandingsTable,
  getVideoFeed,
} from './tricolorRepository';

test('all unintegrated feeds return awaiting_integration with zero fabricated items', () => {
  const news = getNewsFeed();
  assert.equal(news.status, 'awaiting_integration');
  assert.equal(news.data.length, 0);

  const videos = getVideoFeed();
  assert.equal(videos.status, 'awaiting_integration');
  assert.equal(videos.data.length, 0);

  const matches = getMatchesFeed('brasileirao');
  assert.equal(matches.status, 'awaiting_integration');
  assert.equal(matches.data.length, 0);

  const live = getLiveMatchSnapshot();
  assert.equal(live.status, 'awaiting_integration');
  assert.equal(live.data.fixture, null);
  assert.equal(live.data.events.length, 0);
  assert.ok(live.data.stats.every((s) => s.spfcValue === null && s.opponentValue === null));

  const standings = getStandingsTable('libertadores');
  assert.equal(standings.status, 'awaiting_integration');
  assert.equal(standings.data.length, 0);
});

test('video channel directory includes SPFCTV, Nicola, Gabriel Sá, UOL, and ESPN', () => {
  const allChannels = filterVideoChannels('todos');
  const ids = allChannels.map((c) => c.id);
  assert.deepEqual(ids, ['spfctv', 'nicola', 'gabriel-sa', 'uol', 'espn']);

  const gabrielOnly = filterVideoChannels('gabriel-sa');
  assert.equal(gabrielOnly.length, 1);
  assert.equal(gabrielOnly[0].name, 'Gabriel Sá');
});

test('news sources and broadcast platforms filter deterministically', () => {
  const baseSources = filterNewsSources('base');
  assert.equal(baseSources.length, 1);
  assert.equal(baseSources[0].id, 'cotia-base');

  const queryMatch = filterNewsSources('todas', 'uol');
  assert.equal(queryMatch.length, 1);
  assert.equal(queryMatch[0].id, 'uol-spfc');

  const streaming = filterBroadcastPlatforms('streaming');
  assert.ok(streaming.length >= 3);
  assert.ok(streaming.every((p) => p.category === 'streaming'));

  const tableComps = getStandingsCompetitions();
  assert.ok(tableComps.some((c) => c.id === 'brasileirao'));
  assert.ok(tableComps.every((c) => c.standingsSupported));
});
