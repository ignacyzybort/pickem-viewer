#!/usr/bin/env node
// Builds a self-contained HTML viewer for a Pick'Em history exported from
// Steam (community.steamcommunity.com/my/gcpd/730/?tab=majors).
//
// Joins the picks in pickem.json with:
//   - stage standings (results_*.json, fetched from Wikipedia by fetch_results.js)
//   - playoff results (playoffs.js)
//   - official layouts (layout_<event>.json, from Valve's
//     ICSGOTournaments_730/GetTournamentLayout, optional)
//
// Usage: node build_viewer.js [pickem.json] [viewer.html]
const fs = require('fs');
const path = require('path');
const playoffs = require('./playoffs');
const { findMajor, bucketsOfStage, slug } = require('./majors');

// Root of the bundled files (repo folder, or the snapshot when packaged).
const BASE = __dirname;

function renderViewer(data) {

// --- team name normalisation -------------------------------------------
// Aliases map abbreviations (mostly Wikipedia's) to canonical names.
// Values must already be in canonical form (see canon()).
const aliases = {
  navi: 'natus vincere',
  '1win': 'the one',
  parivision: 'pvision',
  pari: 'pvision',
  betboom: 'bb',
  bbt: 'bb',
  cph: 'copenhagen flames',
  tdu: 'thunderdownunder',
  her: 'heroic',
  ast: 'astralis',
  moz: 'mouz',
  faz: 'faze',
  enc: 'ence',
  ent: 'entropiq',
  vtp: 'virtus pro',
  pai: 'pain',
  ren: 'renegades',
  ty: 'tyloo',
  mvr: 'movistar riders',
  den: 'dendele',
  bcg: 'gosh',
  fq: 'flyquest',
  gl: 'gamerlegion',
  fnc: 'fnatic',
  aur: 'aurora',
  flc: 'falcons',
  ts: 'spirit',
  tm: 'the mongolz',
  lv: 'lynn vision',
  th: 'the huns',
  ra: 'rare atom',
  pua: 'passion ua',
  '100t': '100 thieves',
  tl: 'liquid',
  nip: 'ninjas in pyjamas',
  gg: 'gaimin gladiators',
  sin: 'sinners',
  mnt: 'monte',
};

function canon(name) {
  let s = String(name)
    .toLowerCase()
    .replace(/[.'’]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  s = s.replace(/^team /, '').replace(/ (esports|gaming|clan)$/, '').replace(/ team$/, '');
  return aliases[s] || s;
}

function sameTeam(a, b) {
  const ca = canon(a);
  const cb = canon(b);
  if (ca === cb) return true;
  // tolerate "g2" vs "g2 esports"-style suffixes
  if (ca.length >= 3 && cb.length >= 3 && (ca.startsWith(cb) || cb.startsWith(ca))) return true;
  return false;
}

// --- score a stage -------------------------------------------------------
function judge(team, bucket, kind) {
  if (!bucket) return 'unknown';
  if (kind === '3-0') return bucket.threeZero.some((t) => sameTeam(t, team)) ? 'hit' : 'miss';
  if (kind === '0-3') return bucket.zeroThree.some((t) => sameTeam(t, team)) ? 'hit' : 'miss';
  // advance: only counts for 3-1 / 3-2 (not for a team that went 3-0)
  if (bucket.advance.some((t) => sameTeam(t, team))) return 'hit';
  if (bucket.threeZero.some((t) => sameTeam(t, team))) return 'wasted'; // advanced but 3-0
  return 'miss';
}

// --- split groups into stages + playoffs ----------------------------------
function eventParts(ev) {
  const stageGroups = [];
  const playoffGroups = [];
  for (const g of ev.groups) {
    if (g.picks.length >= 8) stageGroups.push(g);
    else if (g.picks.length === 1) playoffGroups.push(g);
  }
  stageGroups.sort((a, b) => a.groupId - b.groupId);
  playoffGroups.sort((a, b) => a.groupId - b.groupId);
  return { stageGroups, playoffGroups };
}

// --- official tournament layouts (ICSGOTournaments_730/GetTournamentLayout) --
// Saved with GetTournamentLayout/v1?key=...&event=<id>. Only recent events are
// still served by the API; older Majors fall back to the Wikipedia results.
const layouts = {};
const layoutDir = path.join(BASE, 'data/layouts');
if (fs.existsSync(layoutDir)) {
  for (const f of fs.readdirSync(layoutDir).filter((f) => /^layout_\d+\.json$/.test(f))) {
    const layout = JSON.parse(fs.readFileSync(path.join(layoutDir, f), 'utf8')).result;
    if (layout && layout.name) layouts[layout.name] = layout;
  }
}

function layoutGroupFor(layout, groupId) {
  if (!layout) return null;
  for (const section of layout.sections || []) {
    for (const group of section.groups || []) {
      if (group.groupid === groupId) return { section, group };
    }
  }
  return null;
}

function layoutTeamNames(layout, pickids) {
  const byId = new Map((layout.teams || []).map((t) => [t.pickid, t.name]));
  return [...new Set((pickids || []).map((id) => byId.get(id)).filter(Boolean))];
}

// Valve's own "correct answer" sets for a stage group: slots 0-1 = 3-0,
// 2-7 = advance (3-1/3-2 only), 8-9 = 0-3.
function layoutBuckets(layout, group) {
  const picks = group.picks || [];
  const names = (ns) => [...new Set(ns.flatMap((n) => layoutTeamNames(layout, picks[n] && picks[n].pickids)))];
  return {
    threeZero: names([0, 1]),
    advance: names([2, 3, 4, 5, 6, 7]),
    zeroThree: names([8, 9]),
  };
}

function verifyBuckets(event, groupId, official, wiki) {
  const check = (a, b) => a.length === b.length && a.every((x) => b.some((y) => sameTeam(x, y)));
  for (const k of ['threeZero', 'advance', 'zeroThree']) {
    if (!check(official[k], wiki[k])) {
      console.warn(`MISMATCH ${event} group ${groupId} ${k}: official=[${official[k]}] wiki=[${wiki[k]}]`);
    }
  }
}

function shortPlayoffLabel(name) {
  const [round, match] = name.split('|').map((s) => s.trim());
  if (/^Quarterfinal/i.test(round)) return `QF${(match.match(/\d+/) || [0])[0]}`;
  if (/^Semifinal/i.test(round)) return `SF${(match.match(/\d+/) || [0])[0]}`;
  if (/^Grand ?Final/i.test(round)) return 'Final';
  return name;
}

// --- helpers -------------------------------------------------------------
const playoffLabels = ['QF1', 'QF2', 'QF3', 'QF4', 'SF1', 'SF2', 'Final'];
const htmlEscape = (s) =>
  String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const icon = { hit: '✔', miss: '✘', wasted: '✘', pending: '…', unknown: '?' };
const rowClass = (s) => (s === 'hit' ? 'hit' : s === 'miss' || s === 'wasted' ? 'miss' : 'pending');

function findResultsFile(eventName) {
  const major = findMajor(eventName);
  const registered = major && major.results ? path.join(BASE, major.results) : null;
  if (registered && fs.existsSync(registered)) return registered;
  const candidate = path.join(BASE, `data/results/results_${slug(eventName)}.json`);
  return fs.existsSync(candidate) ? candidate : null;
}

// Playoff winners: hand-curated entries in playoffs.js first, then any JSON
// written by pickem.js auto-fetch (data/playoffs/playoffs_<slug>.json).
function playoffFor(eventName) {
  const major = findMajor(eventName);
  if (major && playoffs[major.id]) return playoffs[major.id];
  const file = path.join(BASE, `data/playoffs/playoffs_${slug(eventName)}.json`);
  if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, 'utf8'));
  return {};
}

function tally(list) {
  const t = { hit: 0, miss: 0, wasted: 0, pending: 0, unknown: 0 };
  for (const x of list) t[x.status] = (t[x.status] || 0) + 1;
  return t;
}

// Rendered counts: "wasted" shows as a miss, unknown as pending.
function summarize(list) {
  const t = tally(list);
  return { hit: t.hit, miss: t.miss + t.wasted, pending: t.pending + t.unknown };
}

// --- build one major ------------------------------------------------------
const majorSections = [];
const global = { hit: 0, miss: 0, pending: 0 };

for (const ev of data.events) {
  const resultsFile = findResultsFile(ev.event);
  const results = resultsFile ? JSON.parse(fs.readFileSync(resultsFile, 'utf8')) : null;
  const { stageGroups, playoffGroups } = eventParts(ev);
  const po = playoffFor(ev.event);
  const layout = layouts[ev.event] || null;

  // stages
  const stageData = stageGroups.map((g, i) => {
    const resStage = results && results.stages[i];
    const lg = layoutGroupFor(layout, g.groupId);
    const wikiBucket = resStage ? bucketsOfStage(resStage) : null;
    const bucket = lg ? layoutBuckets(layout, lg.group) : wikiBucket;
    if (lg && wikiBucket) verifyBuckets(ev.event, g.groupId, bucket, wikiBucket);
    const name = lg
      ? lg.group.name.split('|').pop().trim()
      : resStage && resStage.section
        ? resStage.section
        : `Stage ${i + 1}`;
    const pointsPerPick = lg ? lg.group.points_per_pick : 1;

    const picks = g.picks
      .map((p) => ({ ...p }))
      .sort((a, b) => (a.index === null ? -1 : b.index === null ? 1 : a.index - b.index))
      .map((p, n) => {
        let kind;
        if (g.picks.length === 10) kind = n < 2 ? '3-0' : n < 8 ? 'advance' : '0-3';
        else if (g.picks.length === 9) kind = n === 0 ? '3-0' : n < 8 ? 'advance' : '0-3';
        else kind = 'pick';
        return { ...p, kind, status: judge(p.team, bucket, kind) };
      });

    return { groupId: g.groupId, name, submitted: g.picks[0].submitted, picks, bucket, pointsPerPick };
  });

  // playoffs
  const poData = playoffGroups.map((g, i) => {
    const lg = layoutGroupFor(layout, g.groupId);
    const label = lg ? shortPlayoffLabel(lg.group.name) : playoffLabels[i] || `pick ${i}`;
    const points = lg ? lg.group.points_per_pick : null;
    const team = g.picks[0].team;
    let status = 'unknown';
    if (label.startsWith('QF')) status = po.qf ? (po.qf.some((t) => sameTeam(t, team)) ? 'hit' : 'miss') : 'unknown';
    if (label.startsWith('SF')) status = po.sf ? (po.sf.some((t) => sameTeam(t, team)) ? 'hit' : 'miss') : 'unknown';
    if (label === 'Final')
      status = po.final === null ? 'pending' : po.final ? (sameTeam(po.final, team) ? 'hit' : 'miss') : 'unknown';
    return { label, points, team, status };
  });

  // stats
  const allPicks = [...stageData.flatMap((s) => s.picks), ...poData];
  const t = summarize(allPicks);
  const decided = t.hit + t.miss;
  const accuracy = decided ? Math.round((100 * t.hit) / decided) : null;
  global.hit += t.hit;
  global.miss += t.miss;
  global.pending += t.pending;

  const counts = new Map();
  for (const p of allPicks) {
    const k = canon(p.team);
    const e = counts.get(k) || { name: p.team, n: 0 };
    e.n++;
    counts.set(k, e);
  }
  const mostPicked = [...counts.values()].sort((a, b) => b.n - a.n)[0];

  const stageHits = stageData.map((s) => tally(s.picks).hit);
  const best = stageData.length ? stageData[stageHits.indexOf(Math.max(...stageHits))] : null;

  // coin challenges (inferred): activate + per stage (place + 5 right) + playoffs (place + 2 QF + 1 SF + final)
  const isCs2Stage = stageGroups.length && stageGroups[0].picks.length === 10;
  const qfHits = poData.filter((p) => p.label.startsWith('QF') && p.status === 'hit').length;
  const sfHits = poData.filter((p) => p.label.startsWith('SF') && p.status === 'hit').length;
  const finalHit = poData.some((p) => p.label === 'Final' && p.status === 'hit');
  let challenges = null;
  if (isCs2Stage) {
    challenges = 1;
    for (const h of stageHits) challenges += 1 + (h >= 5 ? 1 : 0);
    challenges += 1 + (qfHits >= 2 ? 1 : 0) + (sfHits >= 1 ? 1 : 0) + (finalHit ? 1 : 0);
    challenges = Math.min(challenges, 11);
  }

  // board snapshots
  const boardFor = {
    'PGL Singapore 2026 CS2 Major Championship': 'pickem_singapore2026_team',
    'IEM Cologne 2026 CS2 Major Championship': 'pickem_cologne2026_team',
    'StarLadder Budapest 2025 CS2 Major Championship': 'pickem_bud2025_team',
  };
  const boardName = boardFor[ev.event];
  const board = data.leaderboard
    .filter((r) => r.board === boardName)
    .sort((a, b) => a.updated.localeCompare(b.updated));

  // --- render stage cards ---
  const stageCards = stageData.map((s, i) => {
    const st = tally(s.picks);
    const rows = s.picks
      .map(
        (p) => `<tr class="${rowClass(p.status)}">
          <td class="slot">${p.kind === 'advance' ? 'adv' : htmlEscape(p.kind)}</td>
          <td class="team">${htmlEscape(p.team)}</td>
          <td class="mark" title="${p.status}">${icon[p.status] || ''}</td>
        </tr>`
      )
      .join('');
    const record = s.bucket
      ? `3-0: ${s.bucket.threeZero.join(', ') || '–'} · 3-1/3-2: ${s.bucket.advance.join(', ') || '–'} · 0-3: ${s.bucket.zeroThree.join(', ') || '–'}`
      : 'No results loaded for this stage';
    return `<details class="stage" ${i === stageData.length - 1 ? 'open' : ''}>
      <summary>
        <span class="stage-name">${htmlEscape(s.name)}</span>
        <span class="dim">group ${s.groupId} · ${htmlEscape(s.submitted.replace(' GMT', ' UTC'))}</span>
        <span class="score">${st.hit} ✔${layout ? ` · ${st.hit * s.pointsPerPick} pts` : ''}</span>
        <span class="bar"><i style="width:${Math.round((100 * st.hit) / s.picks.length)}%"></i></span>
      </summary>
      <div class="stage-body">
        <table class="picks">${rows}</table>
        <p class="record">${htmlEscape(record)}</p>
      </div>
    </details>`;
  });

  const bracketRounds = [
    { title: 'Quarterfinals', picks: poData.filter((p) => p.label.startsWith('QF')) },
    { title: 'Semifinals', picks: poData.filter((p) => p.label.startsWith('SF')) },
    { title: 'Grand final', picks: poData.filter((p) => p.label === 'Final') },
  ];
  const bracket = `<div class="bracket">${bracketRounds
    .map(
      (r) => `<div class="round">
        <div class="round-title">${r.title}</div>
        ${r.picks
          .map(
            (p) => `<div class="match ${rowClass(p.status)}">
              <span class="label">${p.label}${p.points ? ` · ${p.points}p` : ''}</span>
              <span class="pick">${htmlEscape(p.team)}</span>
              <span class="mark">${icon[p.status] || ''}</span>
            </div>`
          )
          .join('')}
      </div>`
    )
    .join('')}</div>`;

  const coin = challenges === null
    ? ''
    : `<div class="coin"><span class="coin-cap">Challenges (inferred)</span>${Array.from({ length: 11 }, (_, n) =>
        `<span class="dot ${n < challenges ? 'on' : ''}" title="challenge ${n + 1}${n < challenges ? ' – completed' : ''}"></span>`
      ).join('')}<span class="dim">${challenges}/11</span></div>`;

  const boardHtml = board.length
    ? `<details class="board-box">
        <summary>Official board snapshots <span class="dim">(${htmlEscape(boardName)})</span></summary>
        <table class="board">${board
          .map((r) => `<tr><td>${htmlEscape(r.updated.replace(' GMT', ' UTC'))}</td><td>${r.score}</td></tr>`)
          .join('')}</table>
        <p class="record">Score = Pick'Em challenges completed (0–11, coin progress), inferred from the board values.</p>
      </details>`
    : '';

  const quip = [
    mostPicked && mostPicked.n > 3 ? `<span class="quip">Most picked: ${htmlEscape(mostPicked.name)} ×${mostPicked.n}</span>` : '',
    best ? `<span class="quip">Best stage: ${htmlEscape(best.name)} (${tally(best.picks).hit} ✔)</span>` : '',
    poData.length && poData.every((p) => p.status === 'hit') ? `<span class="quip good">Perfect playoff bracket 🏆</span>` : '',
  ]
    .filter(Boolean)
    .join('');

  majorSections.push(`<section class="major">
    <div class="major-head">
      <h2>${htmlEscape(ev.event)}</h2>
      <div class="chips">
        <span class="chip good">${t.hit} ✔</span>
        <span class="chip bad">${t.miss} ✘</span>
        ${t.pending ? `<span class="chip warn">${t.pending} …</span>` : ''}
        <span class="chip">${accuracy === null ? '–' : accuracy + '%'} accuracy</span>
        ${quip}
      </div>
    </div>
    ${coin}
    <div class="stages">${stageCards.join('\n')}</div>
    ${poData.length ? `<h3>Playoffs</h3>${bracket}` : ''}
    ${boardHtml}
  </section>`);
}

const globalDecided = global.hit + global.miss;
const globalAccuracy = globalDecided ? Math.round((100 * global.hit) / globalDecided) : 0;

const souvenirs = data.souvenirs
  .map((s) => `<li>${htmlEscape(s.item)} <span class="dim">#${htmlEscape(s.itemId)}</span></li>`)
  .join('');

const souvenirSection = data.souvenirs.length
  ? `<section class="major">
  <h2>Souvenir packages</h2>
  <ul class="souvenirs">${souvenirs}</ul>
</section>`
  : '';

const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>CS2 Major Pick'Em history</title>
<style>
  :root {
    color-scheme: dark;
    --bg: #0b0f16; --panel: #141a24; --panel2: #101620; --border: #232d3d;
    --text: #dbe4ef; --dim: #7c8a9c; --good: #3fb950; --bad: #f85149;
    --warn: #d29922; --accent: #58a6ff; --gold: #e3b341;
  }
  body.light {
    color-scheme: light;
    --bg: #f4f6f9; --panel: #ffffff; --panel2: #f0f3f7; --border: #d9e0e9;
    --text: #1c2430; --dim: #66738a; --good: #1a7f37; --bad: #cf222e;
    --warn: #9a6700; --accent: #0969da; --gold: #bf8700;
  }
  * { box-sizing: border-box; }
  body {
    font: 15px/1.5 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    background: var(--bg); color: var(--text); margin: 0; padding: 0 24px 60px;
    transition: background .3s, color .3s;
  }
  body::before {
    content: ''; position: fixed; inset: -25%; z-index: -1; pointer-events: none;
    background:
      radial-gradient(600px 420px at 18% 8%, rgba(88,166,255,.10), transparent 60%),
      radial-gradient(520px 380px at 82% 22%, rgba(63,185,80,.07), transparent 60%),
      radial-gradient(560px 420px at 60% 85%, rgba(227,179,65,.05), transparent 60%);
    animation: drift 26s ease-in-out infinite alternate;
  }
  @keyframes drift { to { transform: translate3d(3%, 2%, 0) scale(1.06) rotate(1.5deg); } }
  header.hero { max-width: 900px; margin: 0 auto; padding: 44px 0 10px; }
  h1 { font-size: clamp(24px, 4vw, 34px); margin: 0 0 6px; letter-spacing: -.02em; }
  h1 .accent { color: var(--accent); }
  .sub { color: var(--dim); margin: 0 0 18px; }
  .chips { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
  .chip {
    background: var(--panel); border: 1px solid var(--border); color: var(--text);
    border-radius: 999px; padding: 3px 11px; font-size: 13px;
  }
  .chip.good { color: var(--good); border-color: color-mix(in srgb, var(--good) 40%, var(--border)); }
  .chip.bad { color: var(--bad); border-color: color-mix(in srgb, var(--bad) 40%, var(--border)); }
  .chip.warn { color: var(--warn); }
  .quip { font-size: 13px; color: var(--dim); font-style: italic; }
  .quip.good { color: var(--gold); font-style: normal; font-weight: 600; }
  .controls { display: flex; gap: 14px; align-items: center; margin: 16px 0 0; font-size: 13px; color: var(--dim); }
  .controls label { cursor: pointer; user-select: none; }
  .controls input { accent-color: var(--accent); vertical-align: -1px; }
  .controls button {
    background: var(--panel); color: var(--text); border: 1px solid var(--border);
    border-radius: 8px; padding: 4px 12px; font: inherit; font-size: 13px; cursor: pointer;
    transition: border-color .15s, transform .15s;
  }
  .controls button:hover { border-color: var(--accent); transform: translateY(-1px); }
  main { max-width: 900px; margin: 0 auto; }
  .major {
    background: var(--panel); border: 1px solid var(--border); border-radius: 14px;
    padding: 22px 24px; margin: 22px 0; animation: rise .5s ease both;
    transition: background .3s, border-color .3s;
  }
  main > .major:nth-child(2) { animation-delay: .05s; }
  main > .major:nth-child(3) { animation-delay: .1s; }
  main > .major:nth-child(4) { animation-delay: .15s; }
  main > .major:nth-child(5) { animation-delay: .2s; }
  @keyframes rise { from { opacity: 0; transform: translateY(12px); } to { opacity: 1; transform: none; } }
  .major-head { display: flex; flex-wrap: wrap; gap: 10px; align-items: baseline; justify-content: space-between; }
  h2 { font-size: 19px; margin: 0 0 12px; letter-spacing: -.01em; }
  h3 { font-size: 14px; margin: 20px 0 8px; color: var(--dim); text-transform: uppercase; letter-spacing: .1em; }
  .dim { color: var(--dim); font-weight: normal; font-size: 13px; }
  .coin { display: flex; align-items: center; gap: 6px; margin: 4px 0 14px; }
  .coin-cap { font-size: 12px; color: var(--dim); text-transform: uppercase; letter-spacing: .08em; margin-right: 6px; }
  .dot { width: 13px; height: 13px; border-radius: 50%; background: var(--panel2); border: 1px solid var(--border); transition: background .2s; }
  .dot.on { background: linear-gradient(135deg, var(--gold), #b8860b); border-color: var(--gold); box-shadow: 0 0 9px rgba(227,179,65,.45); }
  .stage { border: 1px solid var(--border); border-radius: 10px; margin: 10px 0; background: var(--panel2); overflow: hidden; }
  .stage summary {
    cursor: pointer; padding: 12px 15px; list-style: none; position: relative;
    display: flex; flex-wrap: wrap; gap: 4px 12px; align-items: baseline;
  }
  .stage summary::-webkit-details-marker { display: none; }
  .stage summary::before { content: '▸'; color: var(--dim); transition: transform .2s; display: inline-block; }
  .stage[open] summary::before { transform: rotate(90deg); }
  .stage-name { font-weight: 600; }
  .score { margin-left: auto; color: var(--good); font-weight: 600; font-size: 13px; }
  .bar { flex-basis: 100%; height: 3px; background: var(--border); border-radius: 3px; overflow: hidden; }
  .bar i { display: block; height: 100%; background: linear-gradient(90deg, var(--good), var(--accent)); border-radius: 3px; transition: width .6s cubic-bezier(.2,.8,.2,1); }
  .stage-body { padding: 0 15px 12px; animation: fade .35s ease; }
  @keyframes fade { from { opacity: 0; transform: translateY(-4px); } to { opacity: 1; transform: none; } }
  table { border-collapse: collapse; width: 100%; }
  td, th { padding: 4px 8px; text-align: left; border-bottom: 1px solid color-mix(in srgb, var(--border) 55%, transparent); }
  .slot { width: 86px; color: var(--dim); font-size: 12px; text-transform: uppercase; letter-spacing: .06em; }
  .mark { width: 30px; text-align: center; display: inline-block; transition: transform .15s; }
  tr:hover .mark, .match:hover .mark { transform: scale(1.3); }
  tr.hit .mark, .match.hit .mark { color: var(--good); }
  tr.miss .mark, .match.miss .mark { color: var(--bad); }
  tr.miss .team { color: var(--dim); text-decoration: line-through; text-decoration-color: color-mix(in srgb, var(--bad) 60%, transparent); }
  tr.pending .mark, .match.pending .mark { color: var(--warn); }
  .record { color: var(--dim); font-size: 12.5px; margin: 10px 0 2px; }
  .bracket { display: flex; gap: 14px; align-items: stretch; }
  .round { flex: 1; display: flex; flex-direction: column; justify-content: space-around; gap: 10px; min-width: 0; }
  .round-title { font-size: 11px; text-transform: uppercase; letter-spacing: .1em; color: var(--dim); }
  .match {
    background: var(--panel2); border: 1px solid var(--border); border-left: 3px solid var(--border);
    border-radius: 8px; padding: 7px 10px; display: flex; gap: 8px; align-items: center;
    transition: transform .15s, border-color .15s; min-width: 0;
  }
  .match:hover { transform: translateY(-2px); border-color: var(--accent); }
  .match.hit { border-left-color: var(--good); }
  .match.miss { border-left-color: var(--bad); }
  .match.pending { border-left-color: var(--warn); }
  .match .label { font-size: 11px; color: var(--dim); text-transform: uppercase; letter-spacing: .06em; white-space: nowrap; }
  .match .pick { font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .match .mark { margin-left: auto; width: auto; }
  .match.miss .pick { color: var(--dim); text-decoration: line-through; }
  .board-box { margin-top: 16px; border: 1px dashed var(--border); border-radius: 10px; padding: 10px 14px; }
  .board-box summary { cursor: pointer; color: var(--dim); font-size: 13px; }
  .board td:first-child { color: var(--dim); }
  .souvenirs { padding-left: 20px; }
  .souvenirs li { margin: 3px 0; }
  .guide ol { padding-left: 22px; }
  .guide li { margin: 6px 0; }
  code {
    background: var(--panel2); border: 1px solid var(--border); border-radius: 6px;
    padding: 1px 6px; font: 13px ui-monospace, SFMono-Regular, Menlo, monospace;
  }
  pre {
    background: var(--panel2); border: 1px solid var(--border); border-radius: 10px;
    padding: 12px 14px; overflow-x: auto; font: 13px ui-monospace, SFMono-Regular, Menlo, monospace;
    line-height: 1.6;
  }
  a { color: var(--accent); }
  footer { max-width: 900px; margin: 30px auto 0; color: var(--dim); font-size: 12.5px; text-align: center; }
  body.only-misses tr.hit, body.only-misses .match.hit { display: none; }
  @media (max-width: 700px) {
    .bracket { flex-direction: column; }
    .round { flex-direction: row; flex-wrap: wrap; }
    .round .match { flex: 1 1 45%; }
  }
  @media (prefers-reduced-motion: reduce) {
    *, *::before, *::after { animation: none !important; transition: none !important; }
  }
  @media print {
    body { background: #fff; color: #000; padding: 0; }
    body::before, .controls { display: none; }
    .major { break-inside: avoid; border-color: #ccc; }
  }
</style>
</head>
<body>
<header class="hero">
  <h1>CS2 Major <span class="accent">Pick'Em</span> history</h1>
  <p class="sub">Parsed from a Steam personal-data export · ${data.events.length} Majors · ${data.events.length ? global.hit : 0} picks correct on decided picks (unofficial count)</p>
  <div class="chips">
    <span class="chip good">${global.hit} ✔</span>
    <span class="chip bad">${global.miss} ✘</span>
    ${global.pending ? `<span class="chip warn">${global.pending} …</span>` : ''}
    <span class="chip">${globalAccuracy}% accuracy</span>
  </div>
  <div class="controls">
    <label><input type="checkbox" id="onlyMisses"> only misses</label>
    <button id="theme" type="button">◐ toggle theme</button>
  </div>
</header>
<main>
${majorSections.join('\n')}
${souvenirSection}
<section class="major guide">
  <h2>Use this for your own Pick'Em history</h2>
  <ol>
    <li>Log in to Steam and open your personal CS2 game data:
      <a href="https://steamcommunity.com/my/gcpd/730/?tab=majors">steamcommunity.com/my/gcpd/730/?tab=majors</a>
      (the "Pick'Em Challenge" tab).</li>
    <li>Save the page as HTML: <code>Cmd+S</code> on macOS, <code>Ctrl+S</code> elsewhere.</li>
    <li>Install <a href="https://nodejs.org/">Node.js</a> 18 or newer.</li>
    <li>Parse the export into JSON:
      <pre>node parse_pickem.js "Dane osobiste.html" pickem.json</pre></li>
    <li>Build the viewer and open it:
      <pre>node build_viewer.js pickem.json viewer.html
open viewer.html</pre></li>
    <li>Optional, for a Major that is not in the results map yet: fetch its stage
      standings from Wikipedia and register it in <code>build_viewer.js</code>:
      <pre>node fetch_results.js PGL_Major_Singapore_2026 results_singapore2026.json</pre></li>
    <li>Optional, for official stage names and point values: fetch Valve's
      tournament layout with your Steam Web API key and drop it next to the scripts:
      <pre>curl "https://api.steampowered.com/ICSGOTournaments_730/GetTournamentLayout/v1/?key=KEY&event=27" -o layout_27.json</pre>
      Any <code>layout_&lt;id&gt;.json</code> is picked up automatically by event name.</li>
  </ol>
  <p class="record">Older Majors (CS:GO era) may use different slot layouts; the 2021 export is read as
  1x 3-0, 7x advance, 1x 0-3. Picks you cannot verify are shown as … / ? instead of guessing.</p>
</section>
</main>
<footer>Built from a Steam personal-data export · results from Wikipedia/Liquipedia · layouts from Valve's Steam Web API</footer>
<script>
  const only = document.getElementById('onlyMisses');
  only.addEventListener('change', () => document.body.classList.toggle('only-misses', only.checked));
  document.getElementById('theme').addEventListener('click', () => document.body.classList.toggle('light'));
</script>
</body>
</html>`;

  return html;
}

if (require.main === module) {
  const pickemFile = process.argv[2] || 'pickem.json';
  const outFile = process.argv[3] || 'viewer.html';
  const html = renderViewer(JSON.parse(fs.readFileSync(pickemFile, 'utf8')));
  fs.writeFileSync(outFile, html);
  console.log(`wrote ${outFile}`);
}

module.exports = { renderViewer };
