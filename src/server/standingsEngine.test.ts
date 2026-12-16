import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BASIC_UNVALIDATED_RULESET,
  BRASILEIRAO_2026_SERIE_A_RULESET,
  calculateStandings,
  calculateWinRatePercent,
  convertDadosFutebolRoundsToStandingsMatches,
  evaluateMatchEligibility,
  getCompetitionRuleset2027,
  loadCachedDadosFutebol2026Snapshot,
  type StandingsMatchInput,
  type StandingsRulesetConfig,
} from './standingsEngine';

function makeMatch(
  overrides: Partial<StandingsMatchInput> & {
    id: string | number;
    homeName: string;
    awayName: string;
  }
): StandingsMatchInput {
  const { homeName, awayName, ...rest } = overrides;
  return {
    id: rest.id,
    roundNumber: rest.roundNumber ?? 1,
    kickoffIso: rest.kickoffIso ?? '2026-05-01T19:00:00-03:00',
    competitionContext: rest.competitionContext ?? 'Brasileirão Série A 2026',
    status: rest.status ?? 'finished',
    homeTeam: rest.homeTeam ?? { name: homeName },
    awayTeam: rest.awayTeam ?? { name: awayName },
    homeScore: 'homeScore' in rest ? rest.homeScore : 1,
    awayScore: 'awayScore' in rest ? rest.awayScore : 0,
    scoreReliable: rest.scoreReliable,
    walkover: rest.walkover,
    discipline: rest.discipline,
  };
}

test('1. Overall, home, and away standings calculations are accurate and additive', () => {
  const matches: StandingsMatchInput[] = [
    makeMatch({
      id: 1,
      roundNumber: 1,
      kickoffIso: '2026-04-01T19:00:00-03:00',
      homeName: 'São Paulo',
      awayName: 'Palmeiras',
      homeScore: 2,
      awayScore: 1,
    }),
    makeMatch({
      id: 2,
      roundNumber: 2,
      kickoffIso: '2026-04-08T19:00:00-03:00',
      homeName: 'Palmeiras',
      awayName: 'Corinthians',
      homeScore: 3,
      awayScore: 0,
    }),
    makeMatch({
      id: 3,
      roundNumber: 3,
      kickoffIso: '2026-04-15T19:00:00-03:00',
      homeName: 'Corinthians',
      awayName: 'São Paulo',
      homeScore: 1,
      awayScore: 1,
    }),
  ];

  const result = calculateStandings(matches);
  assert.equal(result.audit.eligibleMatches, 3);
  assert.equal(result.audit.excludedMatches, 0);

  // Overall: São Paulo 4 pts (1V 1E 0D, 3:2, +1), Palmeiras 3 pts (1V 0E 1D, 4:2, +2), Corinthians 1 pt (0V 1E 1D, 1:4, -3)
  assert.deepEqual(
    result.overall.map((r) => [r.canonicalId, r.position, r.points, r.played, r.won, r.drawn, r.lost, r.goalsFor, r.goalsAgainst, r.goalDifference]),
    [
      ['sao-paulo', 1, 4, 2, 1, 1, 0, 3, 2, 1],
      ['palmeiras', 2, 3, 2, 1, 0, 1, 4, 2, 2],
      ['corinthians', 3, 1, 2, 0, 1, 1, 1, 4, -3],
    ]
  );

  // Home standings: Palmeiras (3 pts, +3), São Paulo (3 pts, +1), Corinthians (1 pt, 0)
  assert.deepEqual(
    result.home.map((r) => [r.canonicalId, r.position, r.points, r.played, r.goalDifference]),
    [
      ['palmeiras', 1, 3, 1, 3],
      ['sao-paulo', 2, 3, 1, 1],
      ['corinthians', 3, 1, 1, 0],
    ]
  );

  // Away standings: São Paulo (1 pt, 0), Palmeiras (0 pt, -1), Corinthians (0 pt, -3)
  assert.deepEqual(
    result.away.map((r) => [r.canonicalId, r.position, r.points, r.played, r.goalDifference]),
    [
      ['sao-paulo', 1, 1, 1, 0],
      ['palmeiras', 2, 0, 1, -1],
      ['corinthians', 3, 0, 1, -3],
    ]
  );

  // Home + Away === Overall for every club
  for (const row of result.overall) {
    const h = result.home.find((r) => r.clubKey === row.clubKey)!;
    const a = result.away.find((r) => r.clubKey === row.clubKey)!;
    assert.equal(h.played + a.played, row.played);
    assert.equal(h.points + a.points, row.points);
    assert.equal(h.goalsFor + a.goalsFor, row.goalsFor);
    assert.equal(h.goalsAgainst + a.goalsAgainst, row.goalsAgainst);
  }
});

test('2. Win rate percentage (aproveitamento) rounds accurately and returns null when played === 0', () => {
  assert.equal(calculateWinRatePercent(49, 38, 3), 43.0);
  assert.equal(calculateWinRatePercent(82, 38, 3), 71.9);
  assert.equal(calculateWinRatePercent(9, 3, 3), 100.0);
  assert.equal(calculateWinRatePercent(0, 3, 3), 0.0);
  assert.equal(calculateWinRatePercent(0, 0, 3), null);

  // Zero-match participant keeps winRatePercent = null (never fabricated as 0)
  const result = calculateStandings([], {
    participants: [{ name: 'São Paulo' }, { name: 'Mirassol' }],
  });
  assert.equal(result.overall.length, 2);
  assert.equal(result.overall[0].played, 0);
  assert.equal(result.overall[0].winRatePercent, null);
});

test('3. Last five matches (últimos cinco jogos) follow strict chronological order regardless of input order', () => {
  // Supply 7 matches for São Paulo in deliberately scrambled order
  const matches: StandingsMatchInput[] = [
    makeMatch({ id: 'm6', roundNumber: 6, kickoffIso: '2026-06-06T16:00:00-03:00', homeName: 'São Paulo', awayName: 'Santos', homeScore: 0, awayScore: 1 }), // D
    makeMatch({ id: 'm2', roundNumber: 2, kickoffIso: '2026-05-02T16:00:00-03:00', homeName: 'São Paulo', awayName: 'Santos', homeScore: 1, awayScore: 1 }), // E (dropped: >5)
    makeMatch({ id: 'm7', roundNumber: 7, kickoffIso: '2026-06-13T16:00:00-03:00', homeName: 'Santos', awayName: 'São Paulo', homeScore: 0, awayScore: 2 }), // V (most recent)
    makeMatch({ id: 'm4', roundNumber: 4, kickoffIso: '2026-05-16T16:00:00-03:00', homeName: 'São Paulo', awayName: 'Santos', homeScore: 2, awayScore: 0 }), // V
    makeMatch({ id: 'm1', roundNumber: 1, kickoffIso: '2026-04-25T16:00:00-03:00', homeName: 'São Paulo', awayName: 'Santos', homeScore: 3, awayScore: 0 }), // V (dropped: >5)
    makeMatch({ id: 'm5', roundNumber: 5, kickoffIso: '2026-05-23T16:00:00-03:00', homeName: 'Santos', awayName: 'São Paulo', homeScore: 2, awayScore: 2 }), // E
    makeMatch({ id: 'm3', roundNumber: 3, kickoffIso: '2026-05-09T16:00:00-03:00', homeName: 'Santos', awayName: 'São Paulo', homeScore: 1, awayScore: 0 }), // D
  ];

  const result = calculateStandings(matches);
  const spfc = result.overall.find((r) => r.canonicalId === 'sao-paulo')!;
  const santos = result.overall.find((r) => r.canonicalId === 'santos')!;

  // Chronological m3..m7 for SPFC: D, V, E, D, V
  assert.deepEqual(spfc.lastFive, ['D', 'V', 'E', 'D', 'V']);
  assert.equal(spfc.lastFiveLabel, 'DVEDV');

  // Mirror for Santos: V, D, E, V, D
  assert.deepEqual(santos.lastFive, ['V', 'D', 'E', 'V', 'D']);
  assert.equal(santos.lastFiveLabel, 'VDEVD');
});

test('4. Position variation (variação de posição) is computed ONLY when valid previous standings exist', () => {
  const matches: StandingsMatchInput[] = [
    makeMatch({ id: 1, homeName: 'São Paulo', awayName: 'Santos', homeScore: 2, awayScore: 0 }),
    makeMatch({ id: 2, homeName: 'Flamengo', awayName: 'Vasco', homeScore: 1, awayScore: 1 }),
  ];

  // Without previous standings: previousPosition and positionChange MUST be null
  const withoutPrev = calculateStandings(matches);
  assert.equal(withoutPrev.hasValidPreviousStandings, false);
  for (const row of withoutPrev.overall) {
    assert.equal(row.previousPosition, null);
    assert.equal(row.positionChange, null);
  }

  // With valid previous standings: SPFC climbed from 4th to 1st (+3), Flamengo dropped from 1st to 2nd (-1)
  const withPrev = calculateStandings(matches, {
    previousOverallStandings: [
      { canonicalId: 'flamengo', position: 1 },
      { canonicalId: 'vasco', position: 2 },
      { canonicalId: 'santos', position: 3 },
      { canonicalId: 'sao-paulo', position: 4 },
    ],
  });
  assert.equal(withPrev.hasValidPreviousStandings, true);
  const spfc = withPrev.overall.find((r) => r.canonicalId === 'sao-paulo')!;
  const fla = withPrev.overall.find((r) => r.canonicalId === 'flamengo')!;
  const santos = withPrev.overall.find((r) => r.canonicalId === 'santos')!;
  assert.equal(spfc.position, 1);
  assert.equal(spfc.previousPosition, 4);
  assert.equal(spfc.positionChange, 3);
  assert.equal(fla.position, 2);
  assert.equal(fla.previousPosition, 1);
  assert.equal(fla.positionChange, -1);
  assert.equal(santos.position, 4);
  assert.equal(santos.previousPosition, 3);
  assert.equal(santos.positionChange, -1);
});

test('5. Tied points and configurable tiebreakers (wins, GD, GF, head-to-head, cards, and custom order)', () => {
  // Team A (Flamengo) vs Team B (Palmeiras): both finish with 4 points, 1 win, +1 GD, 3 GF.
  // Head-to-head: Palmeiras beat Flamengo 2-1, so H2H puts Palmeiras ahead of Flamengo!
  const matches: StandingsMatchInput[] = [
    makeMatch({
      id: 1,
      homeName: 'Palmeiras',
      awayName: 'Flamengo',
      homeScore: 2,
      awayScore: 1,
      discipline: { homeRedCards: 1, awayRedCards: 0, homeYellowCards: 3, awayYellowCards: 1 },
    }),
    makeMatch({
      id: 2,
      homeName: 'Flamengo',
      awayName: 'Bahia',
      homeScore: 2,
      awayScore: 0,
      discipline: { homeRedCards: 0, awayRedCards: 0, homeYellowCards: 1, awayYellowCards: 2 },
    }),
    makeMatch({
      id: 3,
      homeName: 'Bahia',
      awayName: 'Palmeiras',
      homeScore: 1,
      awayScore: 1,
      discipline: { homeRedCards: 0, awayRedCards: 0, homeYellowCards: 2, awayYellowCards: 2 },
    }),
    makeMatch({
      id: 4,
      homeName: 'Flamengo',
      awayName: 'Bahia',
      homeScore: 0,
      awayScore: 0,
      discipline: { homeRedCards: 0, awayRedCards: 0, homeYellowCards: 0, awayYellowCards: 1 },
    }),
    makeMatch({
      id: 5,
      homeName: 'Palmeiras',
      awayName: 'Bahia',
      homeScore: 0,
      awayScore: 1,
      discipline: { homeRedCards: 0, awayRedCards: 0, homeYellowCards: 1, awayYellowCards: 1 },
    }),
  ];
  // Wait: verify totals:
  // Flamengo: vs PAL (1-2 D), vs BAH (2-0 V), vs BAH (0-0 E) => 4 pts, 1V 1E 1D, GP=3, GC=2, SG=+1, RC=0, YC=2
  // Palmeiras: vs FLA (2-1 V), vs BAH (1-1 E), vs BAH (0-1 D) => 4 pts, 1V 1E 1D, GP=3, GC=3, SG=0
  // Let's make Palmeiras 1-0 over Bahia in match 5? No, then 7 pts. Make match 3 0-0 and match 5 1-1?
  // Let's keep match 2 = 2-1, match 3 = 1-1, match 4 = 0-0, match 5 = 0-0 => wait:
  const tiedH2hMatches: StandingsMatchInput[] = [
    // Palmeiras beats Flamengo 2-1 (H2H favors Palmeiras), but Flamengo has fewer red cards (0 vs 1)
    makeMatch({
      id: 1,
      homeName: 'Palmeiras',
      awayName: 'Flamengo',
      homeScore: 2,
      awayScore: 1,
      discipline: { homeRedCards: 1, awayRedCards: 0, homeYellowCards: 4, awayYellowCards: 1 },
    }),
    makeMatch({
      id: 2,
      homeName: 'Flamengo',
      awayName: 'Bahia',
      homeScore: 2,
      awayScore: 0,
      discipline: { homeRedCards: 0, awayRedCards: 0, homeYellowCards: 1, awayYellowCards: 1 },
    }),
    makeMatch({
      id: 3,
      homeName: 'Palmeiras',
      awayName: 'Bahia',
      homeScore: 1,
      awayScore: 1,
      discipline: { homeRedCards: 0, awayRedCards: 0, homeYellowCards: 1, awayYellowCards: 1 },
    }),
    makeMatch({
      id: 4,
      homeName: 'Flamengo',
      awayName: 'Vasco',
      homeScore: 0,
      awayScore: 0,
      discipline: { homeRedCards: 0, awayRedCards: 0, homeYellowCards: 1, awayYellowCards: 1 },
    }),
    makeMatch({
      id: 5,
      homeName: 'Palmeiras',
      awayName: 'Vasco',
      homeScore: 0,
      awayScore: 0,
      discipline: { homeRedCards: 0, awayRedCards: 0, homeYellowCards: 1, awayYellowCards: 1 },
    }),
  ];
  // Totals for Flamengo and Palmeiras in tiedH2hMatches:
  // Flamengo: 4 pts, 1V 1E 1D (wait: m1 L 1-2, m2 W 2-0, m4 D 0-0 -> 4 pts, 1V, GP=3, GC=2, SG=+1, RC=0)
  // Palmeiras: m1 W 2-1, m3 D 1-1, m5 D 0-0 -> 5 pts! Let's make m3 loss 0-1? No, m5 loss 0-0 -> need 4 pts for Palmeiras!
  // Simple exact symmetric 2-match setup:
  // PAL 2-1 FLA (PAL: 3pt, 1V, GP 2, GC 1, SG +1; FLA: 0pt, GP 1, GC 2, SG -1)
  // FLA 2-0 BAH (FLA: 3pt, 1V, GP 3, GC 2, SG +1)
  // PAL 1-1 BAH -> PAL has 4 pts; instead PAL 1-1 BAH + FLA 1-1 VAS => PAL: 4pt, 1V, GP 3, GC 2, SG +1; FLA: 4pt, 1V, GP 4, GC 3, SG +1.
  // Use 0-0 for FLA vs VAS and 0-0? Wait: FLA GP=3, GC=2 (1-2 + 2-0 + 0-0); PAL GP=3, GC=2 (2-1 + 1-1 + 0-0 = 5 pts).
  // Exact tie in P, V, SG, GP:
  // m1: PAL 2-1 FLA
  // m2: FLA 2-0 BAH
  // m3: PAL 1-2 BAH  -> PAL: 3 pts, 1V 0E 1D, GP=3, GC=3, SG=0
  // m4: FLA 0-1 VAS  -> FLA: 3 pts, 1V 0E 1D, GP=3, GC=3, SG=0 !!
  // BOTH Flamengo and Palmeiras have P=3, V=1, E=0, D=1, GP=3, GC=3, SG=0!
  void matches;
  void tiedH2hMatches;
  const exactTieMatches: StandingsMatchInput[] = [
    makeMatch({
      id: 1,
      homeName: 'Palmeiras',
      awayName: 'Flamengo',
      homeScore: 2,
      awayScore: 1,
      discipline: { homeRedCards: 2, awayRedCards: 0, homeYellowCards: 5, awayYellowCards: 1 },
    }),
    makeMatch({
      id: 2,
      homeName: 'Flamengo',
      awayName: 'Bahia',
      homeScore: 2,
      awayScore: 0,
      discipline: { homeRedCards: 0, awayRedCards: 0, homeYellowCards: 1, awayYellowCards: 1 },
    }),
    makeMatch({
      id: 3,
      homeName: 'Palmeiras',
      awayName: 'Bahia',
      homeScore: 1,
      awayScore: 2,
      discipline: { homeRedCards: 0, awayRedCards: 0, homeYellowCards: 1, awayYellowCards: 1 },
    }),
    makeMatch({
      id: 4,
      homeName: 'Flamengo',
      awayName: 'Vasco',
      homeScore: 0,
      awayScore: 1,
      discipline: { homeRedCards: 0, awayRedCards: 0, homeYellowCards: 1, awayYellowCards: 1 },
    }),
  ];

  // With Brasileirão 2026 ruleset (H2H before cards): Palmeiras > Flamengo
  const h2hFirst = calculateStandings(exactTieMatches, {
    ruleset: BRASILEIRAO_2026_SERIE_A_RULESET,
  });
  const flaH2h = h2hFirst.overall.find((r) => r.canonicalId === 'flamengo')!;
  const palH2h = h2hFirst.overall.find((r) => r.canonicalId === 'palmeiras')!;
  assert.equal(flaH2h.points, 3);
  assert.equal(palH2h.points, 3);
  assert.equal(flaH2h.goalDifference, 0);
  assert.equal(palH2h.goalDifference, 0);
  assert.equal(flaH2h.goalsFor, 3);
  assert.equal(palH2h.goalsFor, 3);
  assert.ok(palH2h.position < flaH2h.position, 'H2H winner Palmeiras must rank ahead of Flamengo');

  // With custom ruleset prioritizing fewest_red_cards before H2H: Flamengo (0 RC) > Palmeiras (2 RC)
  const cardsFirstRuleset: StandingsRulesetConfig = {
    ...BASIC_UNVALIDATED_RULESET,
    id: 'custom-cards-first',
    tiebreakers: ['points', 'wins', 'goal_difference', 'goals_for', 'fewest_red_cards', 'head_to_head_points'],
  };
  const cardsFirst = calculateStandings(exactTieMatches, { ruleset: cardsFirstRuleset });
  const flaCards = cardsFirst.overall.find((r) => r.canonicalId === 'flamengo')!;
  const palCards = cardsFirst.overall.find((r) => r.canonicalId === 'palmeiras')!;
  assert.ok(flaCards.position < palCards.position, 'Fewer red cards Flamengo must rank ahead of Palmeiras');
});

test('6. 2027 competition rulesets do NOT invent unvalidated tiebreak orders and flag officialRegulationValidated: false', () => {
  for (const id of ['copinha-2027', 'paulistao-2027', 'brasileirao-2027'] as const) {
    const ruleset = getCompetitionRuleset2027(id);
    assert.equal(ruleset.officialRegulationValidated, false);
    assert.deepEqual(ruleset.tiebreakers, ['points', 'wins', 'goal_difference', 'goals_for']);
    assert.match(ruleset.regulationSourceNote, /ainda não foi validado/i);
  }
});

test('7. Match eligibility strictly excludes postponed, suspended, cancelled, live, scheduled, missing score, and unreliable score', () => {
  const mixedMatches: StandingsMatchInput[] = [
    // Only 1 valid finished match
    makeMatch({ id: 'ok-1', homeName: 'São Paulo', awayName: 'Santos', status: 'encerrado', homeScore: 2, awayScore: 1 }),
    // Excluded statuses
    makeMatch({ id: 'sched', homeName: 'São Paulo', awayName: 'Santos', status: 'aguardando', homeScore: null, awayScore: null }),
    makeMatch({ id: 'live', homeName: 'São Paulo', awayName: 'Santos', status: 'ao_vivo', homeScore: 1, awayScore: 0 }),
    makeMatch({ id: 'pst', homeName: 'São Paulo', awayName: 'Santos', status: 'adiado', homeScore: null, awayScore: null }),
    makeMatch({ id: 'susp', homeName: 'São Paulo', awayName: 'Santos', status: 'suspenso', homeScore: 0, awayScore: 0 }),
    makeMatch({ id: 'canc', homeName: 'São Paulo', awayName: 'Santos', status: 'cancelado', homeScore: 3, awayScore: 0 }),
    makeMatch({ id: 'anul', homeName: 'São Paulo', awayName: 'Santos', status: 'anulada', homeScore: 1, awayScore: 1 }),
    // Finished without score or invalid/NaN/negative score (MUST NOT turn null into 0!)
    makeMatch({ id: 'null-score', homeName: 'São Paulo', awayName: 'Santos', status: 'encerrado', homeScore: null, awayScore: null }),
    makeMatch({ id: 'half-null', homeName: 'São Paulo', awayName: 'Santos', status: 'encerrado', homeScore: 1, awayScore: undefined }),
    makeMatch({ id: 'nan-score', homeName: 'São Paulo', awayName: 'Santos', status: 'encerrado', homeScore: Number.NaN, awayScore: 0 }),
    makeMatch({ id: 'neg-score', homeName: 'São Paulo', awayName: 'Santos', status: 'encerrado', homeScore: -1, awayScore: 0 }),
    // Finished with unreliable score flag
    makeMatch({ id: 'unreliable', homeName: 'São Paulo', awayName: 'Santos', status: 'encerrado', homeScore: 2, awayScore: 2, scoreReliable: false }),
    // Unknown status
    makeMatch({ id: 'unknown', homeName: 'São Paulo', awayName: 'Santos', status: 'desconhecido_xyz', homeScore: 1, awayScore: 1 }),
  ];

  const result = calculateStandings(mixedMatches);
  assert.equal(result.audit.totalInputMatches, 13);
  assert.equal(result.audit.eligibleMatches, 1);
  assert.equal(result.audit.excludedMatches, 12);
  assert.equal(result.audit.excludedByReason.not_started, 1);
  assert.equal(result.audit.excludedByReason.in_progress, 1);
  assert.equal(result.audit.excludedByReason.postponed, 1);
  assert.equal(result.audit.excludedByReason.suspended, 1);
  assert.equal(result.audit.excludedByReason.cancelled_or_annulled, 2);
  assert.equal(result.audit.excludedByReason.missing_or_invalid_score, 4);
  assert.equal(result.audit.excludedByReason.unreliable_score, 1);
  assert.equal(result.audit.excludedByReason.unknown_status, 1);

  const spfc = result.overall.find((r) => r.canonicalId === 'sao-paulo')!;
  assert.equal(spfc.played, 1);
  assert.equal(spfc.points, 3);
  assert.equal(spfc.goalsFor, 2);
  assert.equal(spfc.goalsAgainst, 1);
});

test('8. Walkover (WO) counts ONLY when officially confirmed with valid awarded scores', () => {
  const validWo = makeMatch({
    id: 'wo-valid',
    homeName: 'São Paulo',
    awayName: 'Quixadá',
    competitionContext: 'copinha-2027',
    status: 'wo',
    homeScore: null,
    awayScore: null,
    walkover: {
      officialConfirmed: true,
      winnerSide: 'home',
      awardedHomeScore: 3,
      awardedAwayScore: 0,
      officialNote: 'Resolução oficial FPF',
    },
  });

  const unconfirmedWo = makeMatch({
    id: 'wo-unconfirmed',
    homeName: 'São Paulo',
    awayName: 'Quixadá',
    competitionContext: 'copinha-2027',
    status: 'wo',
    homeScore: 3,
    awayScore: 0,
    walkover: {
      officialConfirmed: false,
      winnerSide: 'home',
    },
  });

  const incompleteWo = makeMatch({
    id: 'wo-incomplete',
    homeName: 'São Paulo',
    awayName: 'Quixadá',
    competitionContext: 'copinha-2027',
    status: 'wo',
    homeScore: null,
    awayScore: null,
    walkover: {
      officialConfirmed: true,
      winnerSide: 'home',
      // Missing official awarded score -> engine refuses to invent 3x0
    },
  });

  const inconsistentWo = makeMatch({
    id: 'wo-inconsistent',
    homeName: 'São Paulo',
    awayName: 'Quixadá',
    competitionContext: 'copinha-2027',
    status: 'wo',
    homeScore: 0,
    awayScore: 3,
    walkover: {
      officialConfirmed: true,
      winnerSide: 'home', // Contradicts 0-3
    },
  });

  assert.equal(evaluateMatchEligibility(validWo).eligible, true);
  assert.equal(evaluateMatchEligibility(unconfirmedWo).reason, 'unconfirmed_walkover');
  assert.equal(evaluateMatchEligibility(incompleteWo).reason, 'incomplete_walkover_info');
  assert.equal(evaluateMatchEligibility(inconsistentWo).reason, 'incomplete_walkover_info');

  const result = calculateStandings([validWo, unconfirmedWo, incompleteWo, inconsistentWo], {
    competitionContext: 'copinha-2027',
  });
  assert.equal(result.audit.eligibleMatches, 1);
  assert.equal(result.audit.eligibleWalkoverMatches, 1);
  assert.equal(result.audit.excludedByReason.unconfirmed_walkover, 1);
  assert.equal(result.audit.excludedByReason.incomplete_walkover_info, 2);

  const spfc = result.overall.find((r) => r.canonicalId === 'sao-paulo')!;
  const quixada = result.overall.find((r) => r.canonicalId === 'quixada')!;
  assert.equal(spfc.points, 3);
  assert.equal(spfc.goalsFor, 3);
  assert.equal(quixada.points, 0);
  assert.equal(quixada.goalsAgainst, 3);
});

test('9. Missing/null team data and self-matches are rejected safely without crashing', () => {
  const brokenInputs: StandingsMatchInput[] = [
    {
      id: 'null-home',
      status: 'finished',
      homeTeam: null,
      awayTeam: { name: 'São Paulo' },
      homeScore: 1,
      awayScore: 1,
    },
    {
      id: 'empty-away',
      status: 'finished',
      homeTeam: { name: 'São Paulo' },
      awayTeam: { name: '   ' },
      homeScore: 2,
      awayScore: 0,
    },
    {
      id: 'same-club',
      status: 'finished',
      homeTeam: { name: 'São Paulo', dadosFutebolId: 6 },
      awayTeam: { name: 'São Paulo FC' },
      homeScore: 1,
      awayScore: 1,
    },
  ];

  const result = calculateStandings(brokenInputs);
  assert.equal(result.audit.eligibleMatches, 0);
  assert.equal(result.audit.excludedByReason.invalid_teams, 3);
  assert.equal(result.overall.length, 0);
});

test('10. Homonymous clubs preserve distinct canonical IDs and NEVER merge rows', () => {
  const homonymMatches: StandingsMatchInput[] = [
    // Botafogo-RJ vs Botafogo-SP
    {
      id: 'h1',
      status: 'finished',
      competitionContext: 'Amistoso',
      homeTeam: { name: 'Botafogo', dadosFutebolId: 9, state: 'RJ' },
      awayTeam: { name: 'Botafogo-SP', state: 'SP' },
      homeScore: 2,
      awayScore: 0,
    },
    // Atlético-MG vs Athletico-PR
    {
      id: 'h2',
      status: 'finished',
      competitionContext: 'Brasileirão Série A 2026',
      homeTeam: { name: 'Atlético-MG', dadosFutebolId: 3 },
      awayTeam: { name: 'Athletico Paranaense', dadosFutebolId: 15 },
      homeScore: 1,
      awayScore: 1,
    },
    // Grêmio-RS vs Grêmio São-Carlense
    {
      id: 'h3',
      status: 'finished',
      competitionContext: 'Amistoso',
      homeTeam: { name: 'Grêmio', dadosFutebolId: 7, state: 'RS' },
      awayTeam: { name: 'Grêmio São-Carlense', state: 'SP' },
      homeScore: 3,
      awayScore: 1,
    },
    // São Paulo FC vs São Paulo-RS
    {
      id: 'h4',
      status: 'finished',
      competitionContext: 'Amistoso',
      homeTeam: { name: 'São Paulo', dadosFutebolId: 6, state: 'SP' },
      awayTeam: { name: 'São Paulo-RS', state: 'RS' },
      homeScore: 4,
      awayScore: 0,
    },
  ];

  const result = calculateStandings(homonymMatches);
  assert.equal(result.overall.length, 8);

  const keys = new Set(result.overall.map((r) => r.clubKey));
  assert.equal(keys.size, 8);
  assert.ok(keys.has('botafogo-rj'));
  assert.ok(keys.has('botafogo-sp'));
  assert.ok(keys.has('atletico-mg'));
  assert.ok(keys.has('athletico-pr'));
  assert.ok(keys.has('gremio-rs'));
  assert.ok(keys.has('gremio-sao-carlense'));
  assert.ok(keys.has('sao-paulo'));

  const spfcRows = result.overall.filter((r) => r.isSpfc);
  assert.equal(spfcRows.length, 1);
  assert.equal(spfcRows[0].canonicalId, 'sao-paulo');
  assert.equal(spfcRows[0].points, 3);
});

test('11. Reproducibility: identical standings regardless of input match order', () => {
  const baseMatches: StandingsMatchInput[] = [
    makeMatch({ id: 101, roundNumber: 1, kickoffIso: '2026-04-01T16:00:00-03:00', homeName: 'São Paulo', awayName: 'Flamengo', homeScore: 1, awayScore: 0 }),
    makeMatch({ id: 102, roundNumber: 1, kickoffIso: '2026-04-01T18:30:00-03:00', homeName: 'Palmeiras', awayName: 'Santos', homeScore: 2, awayScore: 2 }),
    makeMatch({ id: 103, roundNumber: 2, kickoffIso: '2026-04-08T19:00:00-03:00', homeName: 'Flamengo', awayName: 'Palmeiras', homeScore: 3, awayScore: 1 }),
    makeMatch({ id: 104, roundNumber: 2, kickoffIso: '2026-04-08T21:30:00-03:00', homeName: 'Santos', awayName: 'São Paulo', homeScore: 0, awayScore: 2 }),
    makeMatch({ id: 105, roundNumber: 3, kickoffIso: '2026-04-15T19:00:00-03:00', homeName: 'São Paulo', awayName: 'Palmeiras', homeScore: 1, awayScore: 1 }),
    makeMatch({ id: 106, roundNumber: 3, kickoffIso: '2026-04-15T21:30:00-03:00', homeName: 'Santos', awayName: 'Flamengo', homeScore: 1, awayScore: 2 }),
  ];

  const reversed = [...baseMatches].reverse();
  const rotated = [baseMatches[3], baseMatches[0], baseMatches[5], baseMatches[2], baseMatches[4], baseMatches[1]];

  const r1 = calculateStandings(baseMatches, { ruleset: BRASILEIRAO_2026_SERIE_A_RULESET });
  const r2 = calculateStandings(reversed, { ruleset: BRASILEIRAO_2026_SERIE_A_RULESET });
  const r3 = calculateStandings(rotated, { ruleset: BRASILEIRAO_2026_SERIE_A_RULESET });

  assert.deepEqual(r1, r2);
  assert.deepEqual(r1, r3);
});

test('12. Real validation against all 380 cached Brasileirão 2026 matches matches SPFC official campaign and all 20 clubs stats with ZERO external API calls', () => {
  const cached = loadCachedDadosFutebol2026Snapshot();
  assert.ok(
    cached,
    'Local Dados Futebol 2026 disk cache (rounds_3) must be present for validation'
  );

  const matches = convertDadosFutebolRoundsToStandingsMatches(cached.rounds, 'Brasileirão Série A 2026');
  assert.equal(matches.length, 380);

  const calculated = calculateStandings(matches, {
    ruleset: BRASILEIRAO_2026_SERIE_A_RULESET,
    competitionContext: 'Brasileirão Série A 2026',
  });

  // All 380 finished matches counted, 0 excluded
  assert.equal(calculated.audit.totalInputMatches, 380);
  assert.equal(calculated.audit.eligibleMatches, 380);
  assert.equal(calculated.audit.excludedMatches, 0);
  assert.equal(calculated.overall.length, 20);
  assert.equal(calculated.home.length, 20);
  assert.equal(calculated.away.length, 20);

  // São Paulo FC exact official 2026 campaign
  const spfc = calculated.overall.find((r) => r.canonicalId === 'sao-paulo');
  assert.ok(spfc, 'São Paulo FC must be resolved to canonicalId sao-paulo');
  assert.equal(spfc.isSpfc, true);
  assert.equal(spfc.position, 11);
  assert.equal(spfc.points, 49);
  assert.equal(spfc.played, 38);
  assert.equal(spfc.won, 13);
  assert.equal(spfc.drawn, 10);
  assert.equal(spfc.lost, 15);
  assert.equal(spfc.goalsFor, 44);
  assert.equal(spfc.goalsAgainst, 43);
  assert.equal(spfc.goalDifference, 1);
  assert.equal(spfc.winRatePercent, 43.0);
  assert.equal(spfc.lastFive.length, 5);
  assert.equal(spfc.previousPosition, null);
  assert.equal(spfc.positionChange, null);

  // Home + Away === Overall for all 20 clubs
  for (const row of calculated.overall) {
    assert.ok(row.canonicalId, `Club ${row.clubName} must preserve canonicalId from ClubRegistry`);
    const homeRow = calculated.home.find((r) => r.clubKey === row.clubKey)!;
    const awayRow = calculated.away.find((r) => r.clubKey === row.clubKey)!;
    assert.equal(homeRow.played, 19);
    assert.equal(awayRow.played, 19);
    assert.equal(homeRow.points + awayRow.points, row.points);
    assert.equal(homeRow.won + awayRow.won, row.won);
    assert.equal(homeRow.drawn + awayRow.drawn, row.drawn);
    assert.equal(homeRow.lost + awayRow.lost, row.lost);
    assert.equal(homeRow.goalsFor + awayRow.goalsFor, row.goalsFor);
    assert.equal(homeRow.goalsAgainst + awayRow.goalsAgainst, row.goalsAgainst);
  }

  // Exact numerical comparison against official standings_3 in cache for ALL 20 clubs
  const officialRows = cached.officialStandings?.classificacao ?? [];
  assert.equal(officialRows.length, 20);
  for (const official of officialRows) {
    const calc = calculated.overall.find((r) => r.dadosFutebolId === official.time.id);
    assert.ok(calc, `Missing calculated row for ${official.time.nome}`);
    assert.equal(calc.points, official.pontos, `Points mismatch for ${official.time.nome}`);
    assert.equal(calc.played, official.jogos, `Played mismatch for ${official.time.nome}`);
    assert.equal(calc.won, official.vitorias, `Wins mismatch for ${official.time.nome}`);
    assert.equal(calc.drawn, official.empates, `Draws mismatch for ${official.time.nome}`);
    assert.equal(calc.lost, official.derrotas, `Losses mismatch for ${official.time.nome}`);
    assert.equal(calc.goalsFor, official.gols_pro, `GF mismatch for ${official.time.nome}`);
    assert.equal(calc.goalsAgainst, official.gols_contra, `GA mismatch for ${official.time.nome}`);
    assert.equal(calc.goalDifference, official.saldo, `GD mismatch for ${official.time.nome}`);
    assert.equal(calc.winRatePercent, official.aproveitamento, `WinRate mismatch for ${official.time.nome}`);

    // All 18 clubs outside the card-dependent Mirassol/Grêmio tie MUST match exact rank 1..20!
    if (calc.canonicalId !== 'mirassol' && calc.canonicalId !== 'gremio-rs') {
      assert.equal(calc.position, official.posicao, `Position mismatch for ${official.time.nome}`);
    }
  }

  // Verify honest reporting of the Mirassol vs Grêmio unresolved tie (missing red/yellow cards in Free plan)
  assert.deepEqual(calculated.tiebreakAudit.unavailableCriteria, [
    'fewest_red_cards',
    'fewest_yellow_cards',
  ]);
  assert.equal(calculated.tiebreakAudit.unresolvedTiesOverall.length, 1);
  assert.deepEqual(
    [...calculated.tiebreakAudit.unresolvedTiesOverall[0].clubKeys].sort(),
    ['gremio-rs', 'mirassol']
  );

  // Reproducibility check on all 380 matches reversed
  const reversedCalc = calculateStandings([...matches].reverse(), {
    ruleset: BRASILEIRAO_2026_SERIE_A_RULESET,
    competitionContext: 'Brasileirão Série A 2026',
  });
  assert.deepEqual(calculated, reversedCalc);
});
