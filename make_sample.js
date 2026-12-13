#!/usr/bin/env node
// Builds an anonymized demo dataset from a real Pick'Em export.
//
// Keeps the event / group / slot structure, but:
//   - replaces every pick with deterministic pseudo-random ones (some right,
//     some wrong, a few "wasted" 3-0 teams in advance slots)
//   - drops souvenir packages (they carry inventory item IDs)
//   - replaces personal board values with a synthetic progression
//
// Usage: node make_sample.js [pickem.json] [pickem.sample.json]
const fs = require('fs');
const path = require('path');
const { findMajor, bucketsOfStage } = require('./majors');
const playoffs = require('./playoffs');

const data = JSON.parse(fs.readFileSync(process.argv[2] || 'pickem.json', 'utf8'));
const out = process.argv[3] || 'pickem.sample.json';

// deterministic PRNG so the sample is stable across runs
function mulberry32(a) {
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = mulberry32(0x5eed);
const pick = (arr) => arr[Math.floor(rand() * arr.length)];
const chance = (p) => rand() < p;
const shuffle = (arr) => {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

function takeUnique(pool, n, used) {
  const out = [];
  for (const t of shuffle(pool)) {
    if (out.length === n) break;
    if (!used.has(t)) {
      out.push(t);
      used.add(t);
    }
  }
  return out;
}

const events = data.events.map((ev) => {
  const major = findMajor(ev.event);
  const resultsFile = major ? major.results : null;
  const results = resultsFile ? JSON.parse(fs.readFileSync(path.join(__dirname, resultsFile), 'utf8')) : null;
  const po = (major && playoffs[major.id]) || {};

  const stageGroups = ev.groups.filter((g) => g.picks.length >= 8).sort((a, b) => a.groupId - b.groupId);
  const playoffGroups = ev.groups.filter((g) => g.picks.length === 1).sort((a, b) => a.groupId - b.groupId);

  const groups = stageGroups.map((g, i) => {
    const resStage = results && results.stages[i];
    const bucket = resStage ? bucketsOfStage(resStage) : { threeZero: [], advance: [], zeroThree: [] };
    const everyone = resStage ? resStage.teams.map((t) => t.team) : [];
    const used = new Set();
    const isCs2 = g.picks.length === 10;
    const n30 = isCs2 ? 2 : 1;
    const nAdv = isCs2 ? 6 : 7;
    const n03 = isCs2 ? 2 : 1;

    const picks30 = takeUnique(bucket.threeZero, Math.min(n30, bucket.threeZero.length), used);
    if (picks30.length < n30) picks30.push(...takeUnique(everyone, n30 - picks30.length, used));

    const adv = takeUnique(bucket.advance, Math.min(4, bucket.advance.length), used);
    if (chance(0.5)) adv.push(...takeUnique(bucket.threeZero, 1, used)); // wasted pick
    if (adv.length < nAdv) adv.push(...takeUnique(everyone, nAdv - adv.length, used));

    const zero = takeUnique(bucket.zeroThree, Math.min(n03 - 1, bucket.zeroThree.length), used);
    while (zero.length < n03) {
      const t = takeUnique(everyone, 1, used);
      if (!t.length) break;
      zero.push(...t);
    }

    // keep Steam's slot order: "" + n30 picks, then advance, then 0-3
    const ordered = [...picks30, ...adv.slice(0, nAdv), ...zero.slice(0, n03)];
    return {
      groupId: g.groupId,
      picks: ordered.map((team, n) => ({
        index: n === 0 ? null : n,
        team,
        submitted: g.picks[0].submitted,
        itemId: '0',
      })),
    };
  });

  const winnersByRound = [
    po.qf && po.qf.length ? po.qf : [],
    po.sf && po.sf.length ? po.sf : [],
    po.final ? [po.final] : [],
  ];
  const pool = results ? results.stages.flatMap((s) => s.teams.map((t) => t.team)) : [];

  const playoffPicks = playoffGroups.map((g, i) => {
    const round = i < 4 ? 0 : i < 6 ? 1 : 2;
    const winners = winnersByRound[round];
    let team;
    if (winners.length && chance(0.55)) team = pick(winners);
    else team = pick(pool.length ? pool : winners);
    return { groupId: g.groupId, picks: [{ index: null, team, submitted: g.picks[0].submitted, itemId: '0' }] };
  });

  return { event: ev.event, groups: [...groups, ...playoffPicks] };
});

// synthetic board progression: keeps the event dates, invents the values
const leaderboard = [];
const byBoard = {};
for (const row of data.leaderboard) {
  if (!row.board.startsWith('pickem_')) continue;
  (byBoard[row.board] ||= []).push(row.updated);
}
for (const [board, dates] of Object.entries(byBoard)) {
  let value = 1;
  for (const updated of dates.sort()) {
    leaderboard.push({ board, updated, score: value });
    if (chance(0.7)) value += 1;
  }
}

const sample = { events, leaderboard, souvenirs: [] };
fs.writeFileSync(out, JSON.stringify(sample, null, 2));
console.log(`wrote ${out} (${events.length} events, ${leaderboard.length} board rows, no souvenirs)`);
