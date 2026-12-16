import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildYouTubeEmbedUrl,
  buildYouTubeWatchUrl,
  classifyYouTubePlayerError,
  extractYouTubeVideoId,
  resolveOfficialEmbedSource,
  sanitizeExternalHttpsUrl,
} from './mediaPlayer';

test('extractYouTubeVideoId parses watch, live, shorts, embed, and youtu.be URLs safely', () => {
  assert.equal(
    extractYouTubeVideoId('https://www.youtube.com/watch?v=dQw4w9WgXcQ'),
    'dQw4w9WgXcQ'
  );
  assert.equal(
    extractYouTubeVideoId('https://www.youtube.com/live/AbCdEf12345?si=abc'),
    'AbCdEf12345'
  );
  assert.equal(
    extractYouTubeVideoId('https://youtu.be/XyZ_987-654'),
    'XyZ_987-654'
  );
  assert.equal(
    extractYouTubeVideoId('https://www.youtube.com/embed/1234567890a'),
    '1234567890a'
  );
  assert.equal(extractYouTubeVideoId('javascript:alert(1)'), null);
  assert.equal(extractYouTubeVideoId('http://www.youtube.com/watch?v=dQw4w9WgXcQ'), null);
  assert.equal(extractYouTubeVideoId('https://evil.example/watch?v=dQw4w9WgXcQ'), null);
});

test('buildYouTubeEmbedUrl enforces autoplay=0 and playsinline=1 for Android/desktop', () => {
  const url = buildYouTubeEmbedUrl('dQw4w9WgXcQ', 'https://centraltricolor.app');
  assert.ok(url);
  const parsed = new URL(url);
  assert.equal(parsed.hostname, 'www.youtube.com');
  assert.equal(parsed.pathname, '/embed/dQw4w9WgXcQ');
  assert.equal(parsed.searchParams.get('autoplay'), '0');
  assert.equal(parsed.searchParams.get('playsinline'), '1');
  assert.equal(parsed.searchParams.get('rel'), '0');
  assert.equal(parsed.searchParams.get('enablejsapi'), '1');
  assert.equal(parsed.searchParams.get('origin'), 'https://centraltricolor.app');
  assert.equal(buildYouTubeWatchUrl('dQw4w9WgXcQ'), 'https://www.youtube.com/watch?v=dQw4w9WgXcQ');
});

test('resolveOfficialEmbedSource allows YouTube and allowlisted official embeds, rejecting untrusted hosts', () => {
  const yt = resolveOfficialEmbedSource({
    url: 'https://www.youtube.com/watch?v=AbCdEf12345',
    videoId: 'AbCdEf12345',
  });
  assert.equal(yt.ok, true);
  if (yt.ok) {
    assert.equal(yt.provider, 'youtube');
    assert.match(yt.embedUrl, /autoplay=0/);
    assert.equal(yt.externalUrl, 'https://www.youtube.com/watch?v=AbCdEf12345');
  }

  const twitch = resolveOfficialEmbedSource({
    url: 'https://www.twitch.tv/cazetv',
    embedUrl: 'https://player.twitch.tv/?channel=cazetv&parent=localhost',
  });
  assert.equal(twitch.ok, true);
  if (twitch.ok) {
    assert.equal(twitch.provider, 'official-embed');
    assert.match(twitch.embedUrl, /autoplay=false/);
    assert.equal(twitch.externalUrl, 'https://www.twitch.tv/cazetv');
  }

  const untrusted = resolveOfficialEmbedSource({
    url: 'https://pirate-stream.example/watch/123',
    embedUrl: 'https://pirate-stream.example/embed/123',
  });
  assert.equal(untrusted.ok, false);
  if (!untrusted.ok) {
    assert.equal(untrusted.reason, 'untrusted_host');
  }

  const unsafe = resolveOfficialEmbedSource({
    url: 'javascript:alert(1)',
  });
  assert.equal(unsafe.ok, false);
  assert.equal(sanitizeExternalHttpsUrl('javascript:alert(1)'), null);
});

test('classifyYouTubePlayerError distinguishes embed-blocked (101/150) from connection errors', () => {
  const blocked101 = classifyYouTubePlayerError(101);
  assert.equal(blocked101.kind, 'embed_blocked');
  assert.equal(blocked101.canRetry, false);
  assert.match(blocked101.title, /incorporação bloqueada/i);

  const blocked150 = classifyYouTubePlayerError(150);
  assert.equal(blocked150.kind, 'embed_blocked');
  assert.equal(blocked150.canRetry, false);

  const unavailable = classifyYouTubePlayerError(100);
  assert.equal(unavailable.kind, 'video_unavailable');

  const network = classifyYouTubePlayerError(null);
  assert.equal(network.kind, 'connection_error');
  assert.equal(network.canRetry, true);
});
