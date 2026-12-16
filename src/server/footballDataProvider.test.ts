import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FootballDataProvider,
  mapFixtures,
  mapStandingsGroups,
  parsePlanMaxAllowedSeason,
  partitionFixtures,
  selectSaoPauloClub,
} from './footballDataProvider';

test('selectSaoPauloClub identifies exact Brazilian São Paulo club without hardcoding IDs', () => {
  const club = selectSaoPauloClub([
    {
      team: { id: 9999, name: 'Sao Paulo U20', code: null, country: 'Brazil', founded: null },
    },
    {
      team: { id: 126, name: 'Sao Paulo', code: 'SAO', country: 'Brazil', founded: 1930 },
      venue: { name: 'Estádio Cícero Pompeu de Toledo', city: 'São Paulo' },
    },
  ]);

  assert.ok(club);
  assert.equal(club.id, 126);
  assert.equal(club.name, 'Sao Paulo');
  assert.equal(club.venueName, 'Estádio Cícero Pompeu de Toledo');
});

test('parsePlanMaxAllowedSeason extracts upper bound from API-Football Free plan message', () => {
  assert.equal(
    parsePlanMaxAllowedSeason([
      'plan: Free plans do not have access to this season, try from 2022 to 2024.',
    ]),
    2024
  );
  assert.equal(parsePlanMaxAllowedSeason(['other error']), null);
});

test('mapFixtures and partitionFixtures separate upcoming and finished matches accurately', () => {
  const fixtures = mapFixtures(
    [
      {
        fixture: {
          id: 1,
          date: '2024-11-01T21:00:00+00:00',
          venue: { name: 'MorumBIS', city: 'São Paulo' },
          status: { long: 'Match Finished', short: 'FT', elapsed: 90 },
        },
        league: { id: 71, name: 'Serie A', season: 2024, round: 'Regular Season - 32' },
        teams: { home: { id: 126, name: 'Sao Paulo' }, away: { id: 127, name: 'Flamengo' } },
        goals: { home: 2, away: 1 },
      },
      {
        fixture: {
          id: 2,
          date: '2024-12-01T21:00:00+00:00',
          venue: { name: 'Arena', city: 'Porto Alegre' },
          status: { long: 'Not Started', short: 'NS', elapsed: null },
        },
        league: { id: 71, name: 'Serie A', season: 2024, round: 'Regular Season - 36' },
        teams: { home: { id: 130, name: 'Gremio' }, away: { id: 126, name: 'Sao Paulo' } },
        goals: { home: null, away: null },
      },
    ],
    126
  );

  const { upcomingFixtures, recentResults } = partitionFixtures(fixtures);
  assert.equal(upcomingFixtures.length, 1);
  assert.equal(upcomingFixtures[0].id, 2);
  assert.equal(upcomingFixtures[0].isSpfcHome, false);
  assert.equal(recentResults.length, 1);
  assert.equal(recentResults[0].id, 1);
  assert.equal(recentResults[0].homeScore, 2);
});

test('mapStandingsGroups flags São Paulo FC row accurately', () => {
  const groups = mapStandingsGroups(
    {
      league: {
        id: 71,
        name: 'Serie A',
        season: 2024,
        standings: [
          [
            {
              rank: 6,
              team: { id: 126, name: 'Sao Paulo' },
              points: 59,
              goalsDiff: 12,
              group: 'Serie A',
              form: 'WDLWW',
              description: 'Copa Libertadores',
              all: { played: 38, win: 17, draw: 8, lose: 13, goals: { for: 53, against: 41 } },
            },
          ],
        ],
      },
    },
    126
  );

  assert.equal(groups.length, 1);
  assert.equal(groups[0].rows[0].isSpfc, true);
  assert.equal(groups[0].rows[0].points, 59);
});

test('FootballDataProvider caches upstream calls and avoids duplicate requests', async () => {
  const prevKey = process.env.API_FOOTBALL_KEY;
  process.env.API_FOOTBALL_KEY = 'test-key-not-logged';
  let upstreamCount = 0;

  const mockFetch = (async (url: string) => {
    upstreamCount += 1;
    if (url.includes('/teams')) {
      return new Response(
        JSON.stringify({
          errors: [],
          response: [{ team: { id: 126, name: 'Sao Paulo', code: 'SAO', country: 'Brazil', founded: 1930 } }],
        }),
        { status: 200, headers: { 'x-ratelimit-requests-remaining': '99', 'x-ratelimit-requests-limit': '100' } }
      );
    }
    if (url.includes('/leagues')) {
      return new Response(
        JSON.stringify({
          errors: [],
          response: [
            {
              league: { id: 71, name: 'Serie A', type: 'League' },
              country: { name: 'Brazil' },
              seasons: [{ year: 2024, current: true, coverage: { standings: true } }],
            },
          ],
        }),
        { status: 200 }
      );
    }
    return new Response(JSON.stringify({ errors: [], response: [] }), { status: 200 });
  }) as unknown as typeof fetch;

  try {
    const provider = new FootballDataProvider({ persistToDisk: false, fetchImpl: mockFetch });
    const first = await provider.getOverview();
    const second = await provider.getOverview();

    assert.equal(first.status, 'ready');
    assert.equal(second.status, 'ready');
    assert.equal(second.meta.fromCache, true);
    assert.equal(upstreamCount, 4); // /teams + /leagues + /fixtures(season) + /fixtures(live=all) once, zero on second call
  } finally {
    if (prevKey === undefined) {
      delete process.env.API_FOOTBALL_KEY;
    } else {
      process.env.API_FOOTBALL_KEY = prevKey;
    }
  }
});

test('FootballDataProvider does not cache non-plan API error responses', async () => {
  const prevKey = process.env.API_FOOTBALL_KEY;
  process.env.API_FOOTBALL_KEY = 'test-key-not-logged';
  let calls = 0;

  const mockFetch = (async () => {
    calls += 1;
    if (calls === 1) {
      return new Response(
        JSON.stringify({ errors: { rate: 'Temporary error' }, response: [] }),
        { status: 200 }
      );
    }
    return new Response(
      JSON.stringify({
        errors: [],
        response: [{ team: { id: 126, name: 'Sao Paulo', code: 'SAO', country: 'Brazil', founded: 1930 } }],
      }),
      { status: 200 }
    );
  }) as unknown as typeof fetch;

  try {
    const provider = new FootballDataProvider({ persistToDisk: false, fetchImpl: mockFetch });
    await assert.rejects(() => provider.discoverClub());
    const recovered = await provider.discoverClub();
    assert.equal(recovered.club.id, 126);
    assert.equal(calls, 2);
  } finally {
    if (prevKey === undefined) {
      delete process.env.API_FOOTBALL_KEY;
    } else {
      process.env.API_FOOTBALL_KEY = prevKey;
    }
  }
});

