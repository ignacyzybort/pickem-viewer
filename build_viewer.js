#!/usr/bin/env node
// Builds a self-contained HTML viewer for a Pick'Em history exported from
// Steam (community.steamcommunity.com/my/gcpd/730/?tab=majors).
//
// Joins the picks in pickem.json with:
//   - stage standings (data/results/*.json, fetched from Wikipedia)
//   - playoff results (playoffs.js)
//   - official layouts (data/layouts/layout_<event>.json, from Valve's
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

  // Full match list of a Major (fetch_matches.js), if available.
  function matchesFor(eventName) {
    const major = findMajor(eventName);
    if (!major || !major.matches) return null;
    const file = path.join(BASE, major.matches);
    return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null;
  }

  // Decisive matches of one Swiss stage (qualification / elimination),
  // preferring the ones that involve the user's own picks.
  function decisiveMatchesFor(all, stageIdx, picks) {
    const stageNames = [...new Set(all.map((m) => m.stage))].filter((n) => !/playoff/i.test(n));
    const name = stageNames[stageIdx];
    if (!name) return null;
    const rec = {};
    const decisive = [];
    for (const m of all.filter((x) => x.stage === name)) {
      const win = m.score1 > m.score2 ? m.team1 : m.team2;
      const lose = win === m.team1 ? m.team2 : m.team1;
      const sWin = Math.max(m.score1, m.score2);
      const sLose = Math.min(m.score1, m.score2);
      rec[win] = rec[win] || [0, 0];
      rec[lose] = rec[lose] || [0, 0];
      rec[win][0]++;
      rec[lose][1]++;
      const q = rec[win][0] === 3;
      const e = rec[lose][1] === 3;
      if (q || e) decisive.push({ win, lose, sWin, sLose, q, e });
    }
    const picked = picks.map((p) => canon(p.team));
    const isMine = (t) => picked.some((p) => p === canon(t) || p.startsWith(canon(t)) || canon(t).startsWith(p));
    const mine = decisive.filter((d) => isMine(d.win) || isMine(d.lose));
    const chosen = (mine.length ? mine : decisive.filter((d) => d.q && d.e)).slice(0, 5);
    return chosen.map((d) => ({
      line: d.win + ' ' + d.sWin + '-' + d.sLose + ' ' + d.lose,
      tag: d.q && d.e ? 'decider' : d.q ? 'qualified' : 'eliminated',
      mine: isMine(d.lose) ? 'you had ' + d.lose : isMine(d.win) ? 'you had ' + d.win : '',
    }));
  }

  // Rendered counts: "wasted" shows as a miss, unknown as pending.
  function summarize(list) {
    const t = tally(list);
    return { hit: t.hit, miss: t.miss + t.wasted, pending: t.pending + t.unknown };
  }

  // --- per-Major visual identity -------------------------------------------
  // Each Major gets a full identity kit: accent pair, organizer tag, emblem
  // monogram, emblem silhouette and a header pattern - like each Major's own
  // coin and viewer pass. Coin metal follows the coin tier when it is known.
  const THEMES = {
    katowice2019: { accent: '#f97316', accent2: '#facc15', org: 'IEM', mark: 'KTW', city: 'Katowice', shape: 'hex', pattern: 'chevrons' },
    berlin2019: { accent: '#8b5cf6', accent2: '#22d3ee', org: 'StarLadder', mark: 'BER', city: 'Berlin', shape: 'diamond', pattern: 'dots' },
    stockholm2021: { accent: '#f59e0b', accent2: '#60a5fa', org: 'PGL', mark: 'STO', city: 'Stockholm', shape: 'shield', pattern: 'rings' },
    antwerp2022: { accent: '#fb923c', accent2: '#f43f5e', org: 'PGL', mark: 'ANT', city: 'Antwerp', shape: 'octagon', pattern: 'stripes' },
    rio2022: { accent: '#22c55e', accent2: '#facc15', org: 'IEM', mark: 'RIO', city: 'Rio', shape: 'hex', pattern: 'scan' },
    paris2023: { accent: '#60a5fa', accent2: '#f472b6', org: 'BLAST.tv', mark: 'PAR', city: 'Paris', shape: 'circle', pattern: 'grid' },
    copenhagen2024: { accent: '#ef4444', accent2: '#fb923c', org: 'PGL', mark: 'CPH', city: 'Copenhagen', shape: 'diamond', pattern: 'scan' },
    shanghai2024: { accent: '#dc2626', accent2: '#f59e0b', org: 'Perfect World', mark: 'SHA', city: 'Shanghai', shape: 'octagon', pattern: 'rings' },
    austin2025: { accent: '#f59e0b', accent2: '#a78bfa', org: 'BLAST.tv', mark: 'AUS', city: 'Austin', shape: 'squircle', pattern: 'chevrons' },
    budapest2025: { accent: '#a855f7', accent2: '#22d3ee', org: 'StarLadder', mark: 'BUD', city: 'Budapest', shape: 'shield', pattern: 'dots' },
    cologne2026: { accent: '#38bdf8', accent2: '#4ade80', org: 'IEM', mark: 'CGN', city: 'Cologne', shape: 'hex', pattern: 'grid' },
    singapore2026: { accent: '#22d3ee', accent2: '#fb7185', org: 'PGL', mark: 'SGP', city: 'Singapore', shape: 'circle', pattern: 'stripes' },
  };

  const SHAPES = ['circle', 'hex', 'diamond', 'octagon', 'shield', 'squircle'];
  const PATTERNS = ['grid', 'stripes', 'dots', 'rings', 'chevrons', 'scan'];

  function hashHue(s) {
    let h = 0;
    for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 360;
    return h;
  }

  // Registered Major -> hand-tuned theme; anything else -> stable hue from the name.
  function themeFor(eventName) {
    const major = findMajor(eventName);
    if (major && THEMES[major.id]) return THEMES[major.id];
    const h = hashHue(eventName);
    const year = (eventName.match(/20\d\d/) || [''])[0];
    return {
      accent: `hsl(${h} 75% 60%)`,
      accent2: `hsl(${(h + 45) % 360} 75% 62%)`,
      org: '',
      mark: year ? year.slice(2) : '??',
      shape: SHAPES[h % SHAPES.length],
      pattern: PATTERNS[Math.floor(h / 7) % PATTERNS.length],
    };
  }

  // Coin tier from completed challenges (Valve: silver at 4, gold at 8,
  // diamond at 11; bronze once activated).
  function coinTierFor(score) {
    if (score === null || score === undefined) return null;
    if (score >= 11) return 'diamond';
    if (score >= 8) return 'gold';
    if (score >= 4) return 'silver';
    return 'bronze';
  }

  // Small SVG line chart for the board progression.
  function sparkline(rows, accent) {
    if (rows.length < 2) return '';
    const w = 150;
    const h = 38;
    const pad = 4;
    const max = Math.max(...rows.map((r) => r.score), 1);
    const step = (w - pad * 2) / (rows.length - 1);
    const pts = rows.map((r, i) => [pad + i * step, h - pad - (r.score / max) * (h - pad * 2)]);
    const line = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' ');
    const area = `${line} L${pts[pts.length - 1][0].toFixed(1)} ${h - pad} L${pad} ${h - pad} Z`;
    return `<svg class="spark" viewBox="0 0 ${w} ${h}" role="img" aria-label="board score over time">
      <path d="${area}" fill="${accent}" opacity="0.14"/>
      <path d="${line}" fill="none" stroke="${accent}" stroke-width="2" stroke-linejoin="round"/>
      ${pts.map((p) => `<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="2.2" fill="${accent}"/>`).join('')}
    </svg>`;
  }

  // Laurel sprig ornament for the viewer pass (mirrored with `flip`).
  function sprig(flip) {
    return `<svg class="sprig${flip ? ' right' : ''}" viewBox="0 0 48 48" aria-hidden="true">
      <path d="M42 46 C30 40 20 30 12 6" stroke="currentColor" stroke-width="1.3" fill="none"/>
      <g fill="currentColor">
        <ellipse cx="36" cy="40" rx="6" ry="2.4" transform="rotate(-30 36 40)"/>
        <ellipse cx="30" cy="35" rx="6" ry="2.4" transform="rotate(-40 30 35)"/>
        <ellipse cx="25" cy="29" rx="6" ry="2.4" transform="rotate(-50 25 29)"/>
        <ellipse cx="20" cy="22" rx="6" ry="2.4" transform="rotate(-60 20 22)"/>
        <ellipse cx="16" cy="15" rx="5.5" ry="2.2" transform="rotate(-70 16 15)"/>
        <ellipse cx="13" cy="8" rx="5" ry="2" transform="rotate(-80 13 8)"/>
      </g>
    </svg>`;
  }

  // Deterministic PRNG (for the simulated "field" of pickers).
  function mulberry32(seed) {
    return function () {
      seed |= 0;
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function sample(pool, k, rand) {
    const a = pool.slice();
    const out = [];
    for (let i = 0; i < k && a.length; i++) out.push(a.splice(Math.floor(rand() * a.length), 1)[0]);
    return out;
  }

  // Compare the user's stage score with a field of random pickers using the
  // same slot structure (2x 3-0, 6x advance, 2x 0-3) and the same team pool.
  function fieldForStage(bucket, n30, nAdv, n03, userHits) {
    const pool = [...bucket.threeZero, ...bucket.advance, ...bucket.zeroThree];
    const rand = mulberry32(0x5eed + n30 * 13 + nAdv * 7 + n03);
    const N = 3000;
    let sum = 0;
    let below = 0;
    for (let i = 0; i < N; i++) {
      const p30 = sample(pool, n30, rand);
      let rest = pool.filter((t) => !p30.includes(t));
      const pAdv = sample(rest, nAdv, rand);
      rest = rest.filter((t) => !pAdv.includes(t));
      const p03 = sample(rest, n03, rand);
      let hits = 0;
      for (const t of p30) if (bucket.threeZero.includes(t)) hits++;
      for (const t of pAdv) if (bucket.advance.includes(t)) hits++;
      for (const t of p03) if (bucket.zeroThree.includes(t)) hits++;
      sum += hits;
      if (hits < userHits) below++;
    }
    return { avg: Math.round((sum / N) * 10) / 10, pct: Math.round((100 * below) / N), perfect: n30 + nAdv + n03 };
  }

  // --- build one major ------------------------------------------------------
  const majorSections = [];
  const storyMajors = [];
  const navItems = [];
  const global = { hit: 0, miss: 0, pending: 0 };
  const globalNemesis = new Map();
  const globalWins = new Map();

  for (const ev of data.events) {
    const resultsFile = findResultsFile(ev.event);
    const results = resultsFile ? JSON.parse(fs.readFileSync(resultsFile, 'utf8')) : null;
    const allMatches = matchesFor(ev.event);
    const { stageGroups, playoffGroups } = eventParts(ev);
    const po = playoffFor(ev.event);
    const layout = layouts[ev.event] || null;
    const theme = themeFor(ev.event);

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
      const isCs2Stage = g.picks.length === 10;
      const n30 = isCs2Stage ? 2 : 1;
      const nAdv = isCs2Stage ? 6 : 7;
      const n03 = isCs2Stage ? 2 : 1;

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

      return {
        groupId: g.groupId,
        name,
        submitted: g.picks[0].submitted,
        picks,
        bucket,
        pointsPerPick,
        hits: picks.filter((p) => p.status === 'hit').length,
        field: bucket ? fieldForStage(bucket, n30, nAdv, n03, picks.filter((p) => p.status === 'hit').length) : null,
        matches: allMatches ? decisiveMatchesFor(allMatches, i, picks) : null,
      };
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

    // story "moments": short narrative beats between chapters
    const moment = [];
    const wastedPick = stageData.map((s, i) => [s, i]).find(([s]) => s.picks.some((p) => p.status === 'wasted'));
    if (wastedPick) {
      const [s, i] = wastedPick;
      const p = s.picks.find((x) => x.status === 'wasted');
      moment.push({ afterStage: i, label: 'WASTED PICK', text: `You picked ${p.team} to advance. They went 3-0 - undefeated teams score nothing in an advance slot.`, sub: s.name });
    }
    const boldPick = stageData.map((s, i) => [s, i]).find(([s]) => s.picks.some((p) => p.kind === '0-3' && p.status === 'hit'));
    if (boldPick) {
      const [s, i] = boldPick;
      const p = s.picks.find((x) => x.kind === '0-3' && x.status === 'hit');
      moment.push({ afterStage: i, label: 'BOLD CALL', text: `You called ${p.team} to go 0-3. They did exactly that.`, sub: s.name });
    }
    const painPick = stageData.map((s, i) => [s, i]).find(([s]) => s.bucket && s.picks.some((p) => p.kind === 'advance' && s.bucket.zeroThree.some((x) => sameTeam(x, p.team))));
    if (painPick) {
      const [s, i] = painPick;
      const p = s.picks.find((x) => x.kind === 'advance' && s.bucket.zeroThree.some((y) => sameTeam(y, x.team)));
      moment.push({ afterStage: i, label: 'THE PAINFUL MISS', text: `You backed ${p.team} to advance. They went 0-3.`, sub: s.name });
    }
    const finalPick = poData.find((p) => p.label === 'Final');
    if (finalPick && finalPick.status === 'hit') {
      moment.push({ afterStage: null, label: 'CHAMPION CALL', text: `You picked ${finalPick.team} to win it all. They did.` });
    } else if (finalPick && finalPick.status === 'miss') {
      moment.push({ afterStage: null, label: 'THE ONE THAT GOT AWAY', text: `You had ${finalPick.team} lifting the trophy.` });
    }
    const moments = moment.slice(0, 3);

    // most confident wrong pick + perfect stages (for the career card)
    let certainWrong = null;
    for (const s of stageData) {
      for (const p of s.picks) {
        if (p.status !== 'miss' && p.status !== 'wasted') continue;
        let sev = p.kind === '3-0' ? 2 : 1;
        if (s.bucket && s.bucket.zeroThree.some((x) => sameTeam(x, p.team))) sev += 2;
        if (!certainWrong || sev > certainWrong.sev) certainWrong = { team: p.team, stage: s.name, kind: p.kind, sev };
      }
    }
    const perfectStages = stageData.filter((s) => s.picks.length && s.picks.every((p) => p.status === 'hit')).length;

    // heartbreak index: decider losses on teams you backed
    let decidersLost = 0;
    if (allMatches) {
      const myPicks = stageData.flatMap((s) => s.picks.map((p) => p.team));
      const isMine = (team) => myPicks.some((p) => sameTeam(p, team));
      for (const m of allMatches) {
        const win = m.score1 > m.score2 ? m.team1 : m.team2;
        const lose = win === m.team1 ? m.team2 : m.team1;
        const hi = Math.max(m.score1, m.score2);
        const lo = Math.min(m.score1, m.score2);
        if (isMine(lose) && !isMine(win) && hi === 2 && lo === 1) decidersLost++;
      }
    }
    const fieldTotal = {
      you: stageData.reduce((n, s) => n + s.hits, 0),
      avg: Math.round(stageData.reduce((n, s) => n + (s.field ? s.field.avg : 0), 0) * 10) / 10,
      perfect: stageData.reduce((n, s) => n + (s.field ? s.field.perfect : s.picks.length), 0),
    };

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

    // nemesis: teams that beat a team you picked (from real match lists)
    if (allMatches) {
      const myPicks = stageData.flatMap((s) => s.picks.map((p) => p.team));
      const isMine = (team) => myPicks.some((p) => sameTeam(p, team));
      for (const m of allMatches) {
        const win = m.score1 > m.score2 ? m.team1 : m.team2;
        const lose = win === m.team1 ? m.team2 : m.team1;
        const kw = canon(win);
        globalWins.set(kw, (globalWins.get(kw) || 0) + 1);
        if (!isMine(lose) || isMine(win)) continue;
        const k = canon(win);
        const e = globalNemesis.get(k) || { name: win, n: 0, majors: new Set() };
        e.n++;
        e.majors.add(ev.event);
        globalNemesis.set(k, e);
      }
    }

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
    // near-miss margin: one pick short of the next coin tier
    let nearMiss = null;
    if (challenges !== null && challenges < 11) {
      const nextTier = challenges >= 8 ? 11 : challenges >= 4 ? 8 : 4;
      if (nextTier - challenges === 1) nearMiss = nextTier === 11 ? 'diamond' : nextTier === 8 ? 'gold' : 'silver';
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
        .map((p) => {
          const pillClass =
            p.kind === '3-0' ? 'k30' : p.kind === 'advance' ? 'kadv' : p.kind === '0-3' ? 'k03' : 'kpick';
          const pillText = p.kind === 'advance' ? 'adv' : htmlEscape(p.kind);
          return `<div class="pick ${rowClass(p.status)}">
            <span class="pill ${pillClass}">${pillText}</span>
            <span class="team">${htmlEscape(p.team)}</span>
            <span class="mark" title="${p.status}">${icon[p.status] || ''}</span>
          </div>`;
        })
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
          <div class="picks">${rows}</div>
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
                <span class="pick-name">${htmlEscape(p.team)}</span>
                <span class="mark">${icon[p.status] || ''}</span>
              </div>`
            )
            .join('')}
        </div>`
      )
      .join('')}</div>`;

    const coin =
      challenges === null
        ? ''
        : `<div class="coin"><span class="coin-cap">Challenges (inferred)</span>${Array.from(
            { length: 11 },
            (_, n) =>
              `<span class="dot ${n < challenges ? 'on' : ''}" title="challenge ${n + 1}${
                n < challenges ? ' – completed' : ''
              }"></span>`
          ).join('')}<span class="dim">${challenges}/11</span></div>`;

    const boardHtml = board.length
      ? `<details class="board-box">
          <summary>Official board snapshots <span class="dim">(${htmlEscape(boardName)})</span></summary>
          <div class="board-grid">
            ${sparkline(board, theme.accent)}
            <table class="board">${board
              .map((r) => `<tr><td>${htmlEscape(r.updated.replace(' GMT', ' UTC'))}</td><td>${r.score}</td></tr>`)
              .join('')}</table>
          </div>
          <p class="record">Score = Pick'Em challenges completed (0–11, coin progress), inferred from the board values.</p>
        </details>`
      : '';

    const quip = [
      nearMiss ? `<span class="quip">${nearMiss} coin was 1 pick away</span>` : '',
      finalPick && finalPick.status !== 'unknown'
        ? `<span class="quip">Champion call: ${htmlEscape(finalPick.team)} ${
            finalPick.status === 'hit' ? '✔' : finalPick.status === 'pending' ? '…' : '✘'
          }${po.final && finalPick.status === 'miss' ? ` · ${htmlEscape(po.final)} won` : ''}</span>`
        : '',
      mostPicked && mostPicked.n > 3
        ? `<span class="quip">Most picked: ${htmlEscape(mostPicked.name)} ×${mostPicked.n}</span>`
        : '',
      best ? `<span class="quip">Best stage: ${htmlEscape(best.name)} (${tally(best.picks).hit} ✔)</span>` : '',
      poData.length && poData.every((p) => p.status === 'hit')
        ? `<span class="quip good">Perfect playoff bracket 🏆</span>`
        : '',
    ]
      .filter(Boolean)
      .join('');

    const majorId = `major-${slug(ev.event)}`;
    const year = (ev.event.match(/20\d\d/) || [''])[0];
    const navLabel = (findMajor(ev.event) || {}).label || ev.event.replace(/ (CS2|CS:GO|Major|Championship)/g, '');
    const shape = theme.shape || 'circle';
    const pattern = theme.pattern || 'grid';
    const city = theme.city || navLabel;
    const modernPass = Number(year) >= 2024;
    // Coin tier: the last board snapshot can be stale (taken mid-event), so
    // use the better of it and the challenge count recomputed from the picks.
    const boardFinal = board.length ? board[board.length - 1].score : null;
    const coinScore = Math.max(boardFinal ?? 0, challenges ?? 0);
    const coinTier = coinScore ? coinTierFor(coinScore) : null;

    // viewer pass replica (museum mode)
    const stickerTeams = new Map();
    for (const p of allPicks) {
      const k = canon(p.team);
      const e = stickerTeams.get(k) || { name: p.team, n: 0 };
      e.n++;
      stickerTeams.set(k, e);
    }
    const stickers = [...stickerTeams.values()]
      .sort((a, b) => b.n - a.n)
      .map((x) => `<span class="sticker"><b>${htmlEscape(x.name)}</b><i>×${x.n}</i></span>`)
      .join('');
    const chRows =
      challenges === null
        ? ''
        : [
            ['Activate the coin', true],
            ...stageData.map((s, i) => [`Stage ${i + 1} · 5 correct picks`, tally(s.picks).hit >= 5]),
            ['Playoffs · place all picks', poData.length > 0],
            ['Playoffs · 2 quarterfinals', qfHits >= 2],
            ['Playoffs · 1 semifinal', sfHits >= 1],
            ['Playoffs · grand final', finalHit],
          ]
            .map(([label, ok]) => `<li class="${ok ? 'ok' : ''}"><span>${ok ? '✔' : '○'}</span>${label}</li>`)
            .join('');
    const passReplica = `<details class="pass-replica">
        <summary>Viewer pass replica <span class="dim">· museum mode</span></summary>
        <div class="replica">
          <div class="replica-head">
            <span class="replica-title">Viewer Pass</span>
            <span class="replica-major">${htmlEscape(city)} ${year}</span>
            <span class="replica-org">${htmlEscape(theme.org || '')}</span>
          </div>
          <div class="replica-stickers">${stickers}</div>
          ${chRows ? `<ul class="replica-challenges">${chRows}</ul>` : '<p class="record">Challenge data is not available for this event.</p>'}
          <div class="replica-coin">
            <span class="replica-medal coin-${coinTier || 'bronze'}"></span>
            <span class="replica-tier">${coinTier ? coinTier + ' coin' : 'coin unknown'}</span>
            <span class="replica-bar"><i style="width:${challenges !== null ? Math.round((100 * challenges) / 11) : 0}%"></i></span>
            <span class="dim">${challenges !== null ? challenges + '/11' : ''}</span>
          </div>
        </div>
      </details>`;
    navItems.push({ id: majorId, label: navLabel, color: theme.accent, shape });

    // story-mode data: everything the animated story needs, per Major
    storyMajors.push({
      name: ev.event,
      city,
      year,
      mark: theme.mark,
      accent: theme.accent,
      accent2: theme.accent2,
      shape,
      coinTier,
      hit: t.hit,
      miss: t.miss,
      pending: t.pending,
      accuracy,
      stages: stageData.map((s) => ({
        name: s.name,
        date: s.submitted.replace(' GMT', ' UTC').slice(0, 10),
        picks: s.picks.map((p) => ({ team: p.team, kind: p.kind, status: p.status })),
        field: s.field,
        matches: s.matches,
      })),
      playoffs: poData.map((p) => ({ label: p.label, team: p.team, status: p.status })),
      moments,
      fieldTotal,
      certainWrong,
      perfectStages,
      nearMiss,
      decidersLost,
    });
    const storyIndex = storyMajors.length - 1;

    majorSections.push(`<section class="major pat-${pattern}" id="${majorId}" style="--accent:${theme.accent};--accent2:${theme.accent2}">
      <header class="major-head">
        <div class="pass ${modernPass ? 'modern' : ''} ${coinTier ? `coin-${coinTier}` : ''}" role="img" aria-label="${htmlEscape(city)} ${year} viewer pass">
          <div class="pass-main">
            <div class="pass-title">Viewer Pass</div>
            <div class="pass-center">
              ${sprig(false)}
              <div class="pass-medal shape-${shape}"><span class="pass-medal-inner shape-${shape}">${htmlEscape(theme.mark)}</span></div>
              ${sprig(true)}
            </div>
            <div class="pass-city">${htmlEscape(city)} <span class="year">${year}</span></div>
            <div class="pass-org">${htmlEscape(theme.org)}</div>
          </div>
          <div class="pass-stub">
            <span class="pass-star">★</span>
            <span class="pass-year">${year}</span>
            <span class="pass-coin">1</span>
          </div>
        </div>
        <div class="major-info">
          <div class="major-title">
            <h2>${htmlEscape(ev.event)}</h2>
            <div class="major-meta">
              ${theme.org ? `<span>${htmlEscape(theme.org)}</span><span class="sep">/</span>` : ''}
              ${year ? `<span>${year}</span><span class="sep">/</span>` : ''}
              <span>${stageData.length} Swiss stage${stageData.length === 1 ? '' : 's'}</span>
              ${poData.length ? `<span class="sep">/</span><span>${poData.length} playoff picks</span>` : ''}
              ${coinTier ? `<span class="sep">/</span><span class="coin-tag">${coinTier} coin</span>` : ''}
            </div>
          </div>
          <div class="major-stats">
            <span class="chip good">${t.hit} ✔</span>
            <span class="chip bad">${t.miss} ✘</span>
            ${t.pending ? `<span class="chip warn">${t.pending} …</span>` : ''}
            <span class="chip acc">${accuracy === null ? '–' : accuracy + '%'}</span>
            <button class="story-btn" type="button" data-story="${storyIndex}">▶ story</button>
          </div>
        </div>
      </header>
      <div class="major-body">
        ${coin}
        ${quip ? `<div class="quips">${quip}</div>` : ''}
        <div class="stages">${stageCards.join('\n')}</div>
        ${poData.length ? `<h3>Playoffs</h3>${bracket}` : ''}
        ${boardHtml}
        ${passReplica}
      </div>
    </section>`);
  }

  const globalDecided = global.hit + global.miss;
  const globalAccuracy = globalDecided ? Math.round((100 * global.hit) / globalDecided) : 0;

  // --- cross-Major trivia for the story epilogue ---------------------------
  const trivia = [];
  const teamCount = new Map();
  for (const m of storyMajors) {
    for (const s of m.stages) {
      for (const p of s.picks) {
        const k = canon(p.team);
        const e = teamCount.get(k) || { name: p.team, n: 0 };
        e.n++;
        teamCount.set(k, e);
      }
    }
  }
  const topTeam = [...teamCount.values()].sort((a, b) => b.n - a.n)[0];
  if (topTeam && topTeam.n > 1) trivia.push(`Most picked team: ${topTeam.name} ×${topTeam.n}`);

  const finals = storyMajors.map((m) => m.playoffs.find((p) => p.label === 'Final')).filter((p) => p && p.status !== 'pending');
  if (finals.length) {
    const champHits = finals.filter((p) => p.status === 'hit').length;
    trivia.push(`You called the champion ${champHits} of ${finals.length} times`);
  }
  for (const m of storyMajors) {
    if (m.playoffs.length && m.playoffs.every((p) => p.status === 'hit')) trivia.push(`Perfect playoff bracket: ${m.city} ${m.year}`);
  }
  const withAcc = storyMajors.filter((m) => m.accuracy !== null);
  if (withAcc.length > 1) {
    const bestM = [...withAcc].sort((a, b) => b.accuracy - a.accuracy)[0];
    trivia.push(`Best Major: ${bestM.city} ${bestM.year} - ${bestM.accuracy}% accuracy`);
  }
  const wastedTotal = storyMajors.reduce((n, m) => n + m.stages.reduce((k, s) => k + s.picks.filter((p) => p.status === 'wasted').length, 0), 0);
  if (wastedTotal) trivia.push(`Wasted picks (3-0 teams in advance slots): ${wastedTotal}`);

  // --- career card --------------------------------------------------------
  const teamAgg = new Map();
  for (const m of storyMajors) {
    const all = [...m.stages.flatMap((s) => s.picks), ...m.playoffs];
    for (const p of all) {
      const k = canon(p.team);
      const e = teamAgg.get(k) || { name: p.team, picks: 0, hits: 0 };
      e.picks++;
      if (p.status === 'hit') e.hits++;
      teamAgg.set(k, e);
    }
  }
  const teams = [...teamAgg.values()];
  const favorite = [...teams].sort((a, b) => b.picks - a.picks || b.hits - a.hits)[0];
  const blind = teams.filter((x) => x.picks >= 3).sort((a, b) => a.hits / a.picks - b.hits / b.picks)[0];
  const byAcc = storyMajors.filter((m) => m.accuracy !== null).sort((a, b) => b.accuracy - a.accuracy);
  const bestMajor = byAcc[0];
  const worstMajor = byAcc[byAcc.length - 1];
  const nemeses = [...globalNemesis.values()].sort((a, b) => b.n - a.n).slice(0, 3);
  const champFinals = storyMajors.map((m) => m.playoffs.find((p) => p.label === 'Final')).filter((p) => p && p.status !== 'pending');
  const champHits = champFinals.filter((p) => p.status === 'hit').length;
  const worstSure = storyMajors
    .map((m) => m.certainWrong && { ...m.certainWrong, major: m })
    .filter(Boolean)
    .sort((a, b) => b.sev - a.sev)[0];
  const perfectTotal = storyMajors.reduce((n, m) => n + (m.perfectStages || 0), 0);
  const stageTotal = storyMajors.reduce((n, m) => n + m.stages.length, 0);
  const cursed = teams.filter((x) => x.picks >= 2 && x.hits === 0).sort((a, b) => b.picks - a.picks).slice(0, 3);
  const majorsByTeam = new Map();
  for (const m of storyMajors) {
    const seen = new Set([...m.stages.flatMap((s) => s.picks.map((p) => canon(p.team))), ...m.playoffs.map((p) => canon(p.team))]);
    for (const k of seen) {
      if (!majorsByTeam.has(k)) majorsByTeam.set(k, new Set());
      majorsByTeam.get(k).add(m.city);
    }
  }
  const callback = favorite ? majorsByTeam.get(canon(favorite.name)) : null;
  const accs = storyMajors.filter((m) => m.accuracy !== null).map((m) => m.accuracy);
  const avgAcc = accs.length ? Math.round(accs.reduce((a, b) => a + b, 0) / accs.length) : null;
  for (const m of storyMajors) m.vsAvg = m.accuracy !== null && avgAcc !== null ? m.accuracy - avgAcc : null;
  const deciderTotal = storyMajors.reduce((n, m) => n + (m.decidersLost || 0), 0);
  // homer index: teams you pick far more often than they actually win
  const homer = teams
    .filter((x) => x.picks >= 3 && globalWins.has(canon(x.name)))
    .map((x) => ({ ...x, wins: globalWins.get(canon(x.name)), gap: x.picks - globalWins.get(canon(x.name)) }))
    .sort((a, b) => b.gap - a.gap)[0];

  const careerSection = storyMajors.length
    ? `<section class="major plain career">
        <header class="major-head">
          <div class="major-info">
            <div class="emblem shape-circle"><span class="emblem-inner shape-circle">★</span></div>
            <div class="major-title">
              <h2>Career card</h2>
              <div class="major-meta"><span>${storyMajors.length} Majors</span><span class="sep">/</span><span>${global.hit} correct picks</span><span class="sep">/</span><span>${globalAccuracy}% accuracy</span></div>
            </div>
          </div>
        </header>
        <div class="major-body">
          <div class="career-grid">
            ${favorite ? `<div class="career-stat"><b>${htmlEscape(favorite.name)}</b><span>most picked · ×${favorite.picks}, ${favorite.hits} right${callback ? ` · ${callback.size}/${storyMajors.length} Majors` : ''}</span></div>` : ''}
            ${bestMajor ? `<div class="career-stat"><b>${bestMajor.accuracy}%</b><span>best Major · ${htmlEscape(bestMajor.city)} ${bestMajor.year}</span></div>` : ''}
            ${worstMajor && worstMajor !== bestMajor ? `<div class="career-stat"><b>${worstMajor.accuracy}%</b><span>worst Major · ${htmlEscape(worstMajor.city)} ${worstMajor.year}</span></div>` : ''}
            ${champFinals.length ? `<div class="career-stat"><b>${champHits}/${champFinals.length}</b><span>champion calls correct</span></div>` : ''}
            ${blind ? `<div class="career-stat"><b>${htmlEscape(blind.name)}</b><span>blind spot · ${blind.hits}/${blind.picks} right</span></div>` : ''}
            ${worstSure ? `<div class="career-stat"><b>${htmlEscape(worstSure.team)}</b><span>most certain wrong · ${htmlEscape(worstSure.kind)} pick, ${htmlEscape(worstSure.stage)}</span></div>` : ''}
            <div class="career-stat"><b>${perfectTotal}/${stageTotal}</b><span>perfect stages</span></div>
            ${cursed.length ? `<div class="career-stat"><b>${cursed.map((x) => htmlEscape(x.name)).join(', ')}</b><span>cursed graveyard · never right</span></div>` : ''}
            ${deciderTotal ? `<div class="career-stat"><b>${deciderTotal}</b><span>heartbreak index · decider losses</span></div>` : ''}
            ${homer && homer.gap > 0 ? `<div class="career-stat"><b>${htmlEscape(homer.name)}</b><span>homer index · ${homer.picks} picks, ${homer.wins} wins</span></div>` : ''}
          </div>
          ${nemeses.length ? `<h3>Nemesis board</h3>
          <div class="nemesis-list">${nemeses
            .map(
              (x, i) => `<div class="nemesis-row"><span class="rank">${i + 1}</span><b>${htmlEscape(x.name)}</b><span class="dim">beat your picks ${x.n}×</span></div>`
            )
            .join('')}</div>` : ''}
        </div>
      </section>`
    : '';

  const storyJson = JSON.stringify({ majors: storyMajors, trivia }).replace(/</g, '\\u003c');

  const souvenirs = data.souvenirs
    .map((s) => {
      const from = storyMajors.find((m) => s.item.toLowerCase().includes(String(m.city).toLowerCase()));
      return `<li><span class="sov-name">${htmlEscape(s.item)}</span>${
        from ? `<span class="sov-major">${htmlEscape(from.city)} ${from.year} · ${from.hit} correct</span>` : ''
      }<span class="sov-id">#${htmlEscape(s.itemId)}</span></li>`;
    })
    .join('');

  const souvenirSection = data.souvenirs.length
    ? `<section class="major plain">
        <header class="major-head">
          <div class="major-info">
            <div class="emblem shape-circle"><span class="emblem-inner shape-circle">◆</span></div>
            <div class="major-title">
              <h2>Souvenir packages</h2>
              <div class="major-meta"><span>${data.souvenirs.length} items</span><span class="sep">/</span><span>from your inventory history</span></div>
            </div>
          </div>
        </header>
        <div class="major-body"><ul class="souvenirs">${souvenirs}</ul></div>
      </section>`
    : '';

  const nav = navItems.length
    ? `<nav class="jump-nav" aria-label="Majors">${navItems
        .map((n) => `<a href="#${n.id}" style="--c:${n.color}"><span class="swatch shape-${n.shape}"></span>${htmlEscape(n.label)}</a>`)
        .join('')}</nav>`
    : '';

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Pick'Em archive · CS2 Major history</title>
<style>
  :root {
    color-scheme: dark;
    --bg: #07090d;
    --panel: #0d1017;
    --panel2: #11151d;
    --border: #1c222c;
    --border2: #2a3341;
    --text: #e7ecf3;
    --dim: #8b95a6;
    --faint: #5a6474;
    --good: #34d399;
    --bad: #fb7185;
    --warn: #fbbf24;
    --gold: #f5c542;
    --accent: #38bdf8;
    --accent2: #a78bfa;
    --radius: 16px;
    --shadow: 0 20px 50px -30px rgba(0, 0, 0, .8);
  }
  body.light {
    color-scheme: light;
    --bg: #f4f6fa;
    --panel: #ffffff;
    --panel2: #f4f6fa;
    --border: #e2e7ef;
    --border2: #cfd6e2;
    --text: #10151d;
    --dim: #5c6779;
    --faint: #8a94a5;
    --good: #047857;
    --bad: #be123c;
    --warn: #a16207;
    --gold: #92600a;
    --shadow: 0 20px 50px -35px rgba(15, 25, 40, .35);
  }
  * { box-sizing: border-box; }
  html { scroll-behavior: smooth; }
  body {
    margin: 0; color: var(--text); background: var(--bg);
    font: 15px/1.55 ui-sans-serif, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
    padding: 0 20px 80px;
    transition: background .3s, color .3s;
    -webkit-font-smoothing: antialiased;
  }
  body::before {
    content: ''; position: fixed; inset: 0; z-index: -1; pointer-events: none;
    background:
      radial-gradient(900px 500px at 15% -5%, color-mix(in srgb, var(--accent) 9%, transparent), transparent 65%),
      radial-gradient(800px 500px at 90% 10%, color-mix(in srgb, var(--accent2) 7%, transparent), transparent 65%);
  }
  a { color: var(--accent); }
  h1, h2, h3 { font-weight: 750; letter-spacing: -.02em; }
  .hero { max-width: 1080px; margin: 0 auto; padding: 56px 0 8px; }
  .hero-top { display: flex; align-items: center; gap: 40px; justify-content: space-between; flex-wrap: wrap; }
  .eyebrow { font-size: 11px; text-transform: uppercase; letter-spacing: .18em; color: var(--faint); margin: 0 0 10px; }
  h1 { font-size: clamp(30px, 5vw, 46px); line-height: 1.05; margin: 0 0 12px; }
  h1 em {
    font-style: normal;
    background: linear-gradient(90deg, var(--accent), var(--accent2));
    -webkit-background-clip: text; background-clip: text; color: transparent;
  }
  .sub { color: var(--dim); margin: 0 0 16px; max-width: 560px; }
  .chips { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
  .chip {
    display: inline-flex; align-items: center; gap: 5px; border-radius: 999px;
    padding: 3px 11px; font-size: 12px; border: 1px solid var(--border);
    background: var(--panel); color: var(--dim); white-space: nowrap;
  }
  .chip.good { color: var(--good); border-color: color-mix(in srgb, var(--good) 35%, var(--border)); }
  .chip.bad { color: var(--bad); border-color: color-mix(in srgb, var(--bad) 35%, var(--border)); }
  .chip.warn { color: var(--warn); border-color: color-mix(in srgb, var(--warn) 35%, var(--border)); }
  .chip.acc { color: var(--text); }
  .donut {
    --pct: 0; width: 118px; height: 118px; border-radius: 50%; flex: none;
    display: grid; place-items: center; position: relative;
    background: conic-gradient(var(--accent) calc(var(--pct) * 1%), var(--border) 0);
    transition: background .4s;
  }
  .donut::before { content: ''; position: absolute; inset: 9px; border-radius: 50%; background: var(--bg); }
  .donut-inner { position: relative; text-align: center; }
  .donut-inner b { display: block; font-size: 26px; letter-spacing: -.03em; }
  .donut-inner span { font-size: 9.5px; text-transform: uppercase; letter-spacing: .14em; color: var(--dim); }
  .controls { display: flex; flex-wrap: wrap; gap: 14px; align-items: center; margin: 26px 0 0; font-size: 13px; color: var(--dim); }
  .controls label { cursor: pointer; user-select: none; display: inline-flex; gap: 6px; align-items: center; }
  .controls input { accent-color: var(--accent); }
  .controls button {
    font: inherit; font-size: 13px; color: var(--text); background: var(--panel);
    border: 1px solid var(--border); border-radius: 9px; padding: 5px 13px; cursor: pointer;
    transition: border-color .15s, transform .15s;
  }
  .controls button:hover { border-color: var(--accent); transform: translateY(-1px); }
  .controls .hint { margin-left: auto; color: var(--faint); font-size: 12px; }
  .controls .hint b { color: var(--dim); }
  .jump-nav {
    position: sticky; top: 0; z-index: 20; max-width: 1080px; margin: 22px auto 0;
    display: flex; gap: 8px; overflow-x: auto; padding: 10px 2px;
    background: color-mix(in srgb, var(--bg) 82%, transparent);
    backdrop-filter: blur(12px); -webkit-backdrop-filter: blur(12px);
    scrollbar-width: none;
  }
  .jump-nav::-webkit-scrollbar { display: none; }
  .jump-nav a {
    flex: none; display: inline-flex; align-items: center; gap: 7px;
    padding: 6px 13px; border-radius: 999px; border: 1px solid var(--border);
    background: var(--panel); color: var(--text); text-decoration: none;
    font-size: 12.5px; transition: border-color .15s, transform .15s;
  }
  .jump-nav a:hover { border-color: var(--c); transform: translateY(-1px); }
  .jump-nav .swatch { width: 9px; height: 9px; flex: none; background: var(--c); clip-path: var(--emblem-shape, circle(50%)); box-shadow: 0 0 8px var(--c); }
  main { max-width: 1080px; margin: 0 auto; }
  .major {
    position: relative; background: var(--panel); border: 1px solid var(--border);
    border-radius: var(--radius); margin: 26px 0; overflow: hidden;
    box-shadow: var(--shadow); animation: rise .55s cubic-bezier(.2, .8, .2, 1) both;
    scroll-margin-top: 70px;
  }
  .major::before { content: ''; display: block; height: 3px; background: linear-gradient(90deg, var(--accent), var(--accent2)); }
  @keyframes rise { from { opacity: 0; transform: translateY(16px); } to { opacity: 1; transform: none; } }
  .major-head { position: relative; padding: 22px 26px 8px; }
  .major-info { display: flex; align-items: center; gap: 16px; flex-wrap: wrap; margin-top: 16px; }
  /* viewer-pass ticket */
  .pass {
    position: relative; display: flex; min-height: 156px; overflow: hidden;
    border: 1px solid color-mix(in srgb, var(--accent) 50%, var(--border));
    border-radius: 4px;
    background:
      radial-gradient(130% 150% at 42% 130%, color-mix(in srgb, var(--accent) 14%, transparent), transparent 62%),
      linear-gradient(118deg, color-mix(in srgb, var(--accent) 15%, #06080d) 0%, color-mix(in srgb, var(--accent2) 8%, #06080d) 55%, #06080d 100%);
    box-shadow: 0 22px 44px -30px var(--accent), inset 0 0 70px color-mix(in srgb, var(--accent) 9%, transparent);
    animation: rise .55s cubic-bezier(.2, .8, .2, 1) both;
  }
  .pass::before {
    content: ''; position: absolute; inset: 7px; z-index: 3; pointer-events: none;
    border: 1px solid color-mix(in srgb, var(--accent) 32%, transparent); border-radius: 2px;
  }
  /* rayburst behind everything */
  .pass::after {
    content: ''; position: absolute; inset: 0; z-index: 0; pointer-events: none;
    background: repeating-conic-gradient(from -90deg at 42% 135%, color-mix(in srgb, var(--accent) 11%, transparent) 0deg 3.5deg, transparent 3.5deg 9deg);
    -webkit-mask-image: radial-gradient(130% 130% at 42% 135%, #000 25%, transparent 68%);
    mask-image: radial-gradient(130% 130% at 42% 135%, #000 25%, transparent 68%);
  }
  .pass-main {
    position: relative; z-index: 1; flex: 1; min-width: 0;
    display: flex; flex-direction: column; align-items: center; justify-content: space-between;
    padding: 13px 22px 14px;
  }
  /* per-Major pattern inside the pass */
  .pass-main::before {
    content: ''; position: absolute; inset: 0; z-index: -1; pointer-events: none;
    background-image: var(--pat); background-size: var(--pat-size, auto); opacity: .55;
    -webkit-mask-image: linear-gradient(100deg, transparent 2%, #000 45%, transparent 98%);
    mask-image: linear-gradient(100deg, transparent 2%, #000 45%, transparent 98%);
  }
  .pat-grid { --pat: linear-gradient(color-mix(in srgb, var(--accent) 26%, transparent) 1px, transparent 1px), linear-gradient(90deg, color-mix(in srgb, var(--accent) 26%, transparent) 1px, transparent 1px); --pat-size: 22px 22px; }
  .pat-stripes { --pat: repeating-linear-gradient(45deg, color-mix(in srgb, var(--accent) 22%, transparent) 0 2px, transparent 2px 13px); }
  .pat-dots { --pat: radial-gradient(color-mix(in srgb, var(--accent) 38%, transparent) 1.5px, transparent 1.7px); --pat-size: 16px 16px; }
  .pat-rings { --pat: repeating-radial-gradient(circle at 6% 120%, transparent 0 13px, color-mix(in srgb, var(--accent) 24%, transparent) 13px 14px); }
  .pat-chevrons { --pat: repeating-linear-gradient(135deg, transparent 0 13px, color-mix(in srgb, var(--accent) 22%, transparent) 13px 15px), repeating-linear-gradient(45deg, transparent 0 13px, color-mix(in srgb, var(--accent) 22%, transparent) 13px 15px); }
  .pat-scan { --pat: repeating-linear-gradient(0deg, color-mix(in srgb, var(--accent) 20%, transparent) 0 1px, transparent 1px 6px); }
  .pass-title {
    font: 500 13px/1 Georgia, 'Times New Roman', serif;
    letter-spacing: .42em; text-transform: uppercase;
    color: color-mix(in srgb, var(--text) 82%, var(--accent));
    text-shadow: 0 1px 0 rgba(0, 0, 0, .7);
  }
  .pass.modern .pass-title { font-family: inherit; font-weight: 800; letter-spacing: .3em; font-size: 12px; }
  .pass-center { display: flex; align-items: center; gap: 20px; margin: 8px 0 4px; }
  .pass-medal {
    width: 64px; height: 64px; flex: none; display: grid; place-items: center;
    background: linear-gradient(135deg, var(--coin-a, var(--accent)), var(--coin-b, var(--accent2)));
    clip-path: var(--emblem-shape, circle(50%));
    filter: drop-shadow(0 0 16px color-mix(in srgb, var(--accent) 45%, transparent));
    transition: transform .2s;
  }
  .major:hover .pass-medal { transform: rotate(-4deg) scale(1.06); }
  .pass-medal-inner {
    width: 54px; height: 54px; display: grid; place-items: center;
    clip-path: var(--emblem-shape, circle(50%));
    background: color-mix(in srgb, #06080d 80%, var(--accent));
    color: var(--accent); font-weight: 800; font-size: 14px; letter-spacing: .1em;
  }
  .sprig { width: 46px; height: 46px; flex: none; color: color-mix(in srgb, var(--accent) 65%, var(--dim)); opacity: .85; }
  .sprig.right { transform: scaleX(-1); }
  .pass-city {
    font: 600 20px/1.1 Georgia, 'Times New Roman', serif;
    letter-spacing: .2em; text-transform: uppercase; color: var(--text);
    text-shadow: 0 1px 0 rgba(0, 0, 0, .6);
  }
  .pass.modern .pass-city { font-family: inherit; font-weight: 800; letter-spacing: .05em; font-size: 21px; }
  .pass-city .year { color: var(--accent); }
  .pass-org { margin-top: 4px; font-size: 9.5px; letter-spacing: .3em; text-transform: uppercase; color: var(--dim); }
  .pass-stub {
    position: relative; z-index: 2; flex: none; width: 86px;
    display: flex; flex-direction: column; align-items: center; gap: 7px;
    padding: 11px 0 10px;
    border-left: 2px dashed color-mix(in srgb, var(--accent) 45%, transparent);
    background: color-mix(in srgb, #000 22%, transparent);
  }
  .pass-star {
    font-size: 26px; line-height: 1; color: color-mix(in srgb, var(--accent) 85%, var(--text));
    text-shadow: 0 0 16px var(--accent);
  }
  .pass-year {
    writing-mode: vertical-rl; font: 700 14px/1 Georgia, 'Times New Roman', serif;
    letter-spacing: .24em; color: var(--dim); flex: 1;
  }
  .pass.modern .pass-year { font-family: inherit; }
  .pass-coin {
    width: 38px; height: 38px; border-radius: 50%; flex: none;
    display: grid; place-items: center;
    font-weight: 800; font-size: 15px; color: #3b2b06;
    background: radial-gradient(circle at 35% 28%, var(--coin-a, #ffe9a8), var(--coin-b, #b8860b) 72%);
    box-shadow: 0 2px 0 -1px color-mix(in srgb, var(--coin-b, #b8860b) 70%, #000), 0 7px 14px -7px #000;
  }
  /* emblem: a per-Major coin medallion - silhouette + metal + monogram */
  .emblem {
    flex: none; width: 54px; height: 54px; display: grid; place-items: center;
    background: linear-gradient(135deg, var(--coin-a, var(--accent)), var(--coin-b, var(--accent2)));
    clip-path: var(--emblem-shape, circle(50%));
    filter: drop-shadow(0 0 12px color-mix(in srgb, var(--accent) 40%, transparent));
    transition: transform .2s;
  }
  .emblem-inner {
    width: 46px; height: 46px; display: grid; place-items: center;
    clip-path: var(--emblem-shape, circle(50%));
    background: color-mix(in srgb, var(--panel) 84%, var(--accent));
    color: var(--accent); font-weight: 800; font-size: 12px; letter-spacing: .08em;
  }
  .major:hover .emblem { transform: rotate(-4deg) scale(1.05); }
  .coin-bronze { --coin-a: #e0a96d; --coin-b: #8a5a2b; }
  .coin-silver { --coin-a: #eef2f7; --coin-b: #94a1af; }
  .coin-gold { --coin-a: #ffe9a8; --coin-b: #b8860b; }
  .coin-diamond { --coin-a: #bdf3fd; --coin-b: #818cf8; }
  .coin-tag { text-transform: capitalize; color: var(--gold); }
  .shape-circle { --emblem-shape: circle(50%); }
  .shape-hex { --emblem-shape: polygon(25% 4%, 75% 4%, 100% 50%, 75% 96%, 25% 96%, 0 50%); }
  .shape-diamond { --emblem-shape: polygon(50% 0, 100% 50%, 50% 100%, 0 50%); }
  .shape-octagon { --emblem-shape: polygon(30% 0, 70% 0, 100% 30%, 100% 70%, 70% 100%, 30% 100%, 0 70%, 0 30%); }
  .shape-shield { --emblem-shape: polygon(0 0, 100% 0, 100% 55%, 50% 100%, 0 55%); }
  .shape-squircle { --emblem-shape: inset(0 round 16px); }
  .major-title { min-width: 0; }
  .major-title h2 { margin: 0; font-size: 19px; line-height: 1.25; }
  .major-meta { display: flex; flex-wrap: wrap; gap: 7px; color: var(--dim); font-size: 12.5px; margin-top: 3px; }
  .major-meta .sep { opacity: .4; }
  .major-stats { margin-left: auto; display: flex; gap: 6px; flex-wrap: wrap; justify-content: flex-end; }
  .major-body { padding: 12px 26px 24px; }
  .major.plain { --accent: var(--dim); --accent2: var(--faint); }
  h3 { font-size: 11px; text-transform: uppercase; letter-spacing: .16em; color: var(--faint); margin: 24px 0 10px; font-weight: 700; }
  .dim { color: var(--dim); font-weight: 400; font-size: 12.5px; }
  .coin { display: flex; align-items: center; gap: 5px; margin: 6px 0 12px; flex-wrap: wrap; }
  .coin-cap { font-size: 10.5px; text-transform: uppercase; letter-spacing: .12em; color: var(--faint); margin-right: 8px; }
  .dot {
    width: 11px; height: 11px; border-radius: 50%;
    background: var(--panel2); border: 1px solid var(--border);
    transition: background .25s, box-shadow .25s;
  }
  .dot.on {
    background: radial-gradient(circle at 35% 30%, #ffe9a8, var(--gold) 60%);
    border-color: color-mix(in srgb, var(--gold) 70%, var(--border));
    box-shadow: 0 0 10px -1px var(--gold);
  }
  .quips { display: flex; flex-wrap: wrap; gap: 14px; margin: 0 0 12px; }
  .quip { font-size: 12.5px; color: var(--dim); }
  .quip.good { color: var(--gold); font-weight: 650; }
  .stage {
    border: 1px solid var(--border); border-radius: 12px; margin: 10px 0;
    background: var(--panel2); overflow: hidden; transition: border-color .2s;
  }
  .stage:hover { border-color: var(--border2); }
  .stage summary {
    position: relative; display: flex; align-items: center; gap: 10px;
    flex-wrap: wrap; padding: 13px 16px; cursor: pointer; list-style: none;
  }
  .stage summary::-webkit-details-marker { display: none; }
  .stage summary::before {
    content: '›'; color: var(--faint); font-size: 16px;
    transition: transform .2s; display: inline-block;
  }
  .stage[open] summary::before { transform: rotate(90deg); }
  .stage-name { font-weight: 650; font-size: 14px; }
  .stage .score { margin-left: auto; color: var(--good); font-weight: 650; font-size: 12.5px; font-variant-numeric: tabular-nums; }
  .bar { position: absolute; left: 0; right: 0; bottom: 0; height: 2px; }
  .bar i {
    display: block; height: 100%;
    background: linear-gradient(90deg, var(--accent), var(--accent2));
    transition: width .6s cubic-bezier(.2, .8, .2, 1);
  }
  .stage-body { padding: 0 16px 14px; animation: fade .3s ease; }
  @keyframes fade { from { opacity: 0; transform: translateY(-4px); } to { opacity: 1; transform: none; } }
  .picks { display: flex; flex-direction: column; }
  .pick {
    display: grid; grid-template-columns: 56px 1fr 24px; align-items: center; gap: 10px;
    padding: 6px 2px; border-top: 1px solid color-mix(in srgb, var(--border) 60%, transparent);
    font-size: 13.5px; transition: background .15s;
  }
  .pick:first-child { border-top: 0; }
  .pick:hover { background: color-mix(in srgb, var(--accent) 4%, transparent); }
  .pill {
    font-size: 9.5px; font-weight: 700; text-transform: uppercase; letter-spacing: .1em;
    text-align: center; padding: 1px 0; border-radius: 5px;
    border: 1px solid var(--border2); color: var(--dim);
  }
  .pill.k30 { color: var(--gold); border-color: color-mix(in srgb, var(--gold) 45%, var(--border)); }
  .pill.kadv { color: var(--accent); border-color: color-mix(in srgb, var(--accent) 45%, var(--border)); }
  .pill.k03 { color: var(--bad); border-color: color-mix(in srgb, var(--bad) 45%, var(--border)); }
  .mark { text-align: center; display: inline-block; transition: transform .15s; }
  .pick:hover .mark, .match:hover .mark { transform: scale(1.25); }
  .pick.hit .mark, .match.hit .mark { color: var(--good); }
  .pick.miss .mark, .match.miss .mark { color: var(--bad); }
  .pick.miss .team {
    color: var(--faint); text-decoration: line-through;
    text-decoration-color: color-mix(in srgb, var(--bad) 55%, transparent);
  }
  .pick.pending .mark, .match.pending .mark { color: var(--warn); }
  .record { color: var(--faint); font-size: 12px; margin: 10px 0 0; }
  .bracket { display: grid; grid-template-columns: repeat(3, 1fr); gap: 18px; }
  .round { display: flex; flex-direction: column; justify-content: center; gap: 9px; min-width: 0; }
  .round-title { font-size: 10px; text-transform: uppercase; letter-spacing: .14em; color: var(--faint); margin-bottom: 2px; }
  .match {
    display: flex; align-items: center; gap: 8px; min-width: 0;
    padding: 8px 11px; border-radius: 9px; background: var(--panel);
    border: 1px solid var(--border); border-left: 3px solid var(--border2);
    transition: transform .15s, border-color .15s;
  }
  .match:hover { transform: translateX(2px); border-color: var(--border2); }
  .match.hit { border-left-color: var(--good); }
  .match.miss { border-left-color: var(--bad); }
  .match.pending { border-left-color: var(--warn); }
  .match .label { font-size: 9.5px; letter-spacing: .1em; text-transform: uppercase; color: var(--faint); white-space: nowrap; }
  .match .pick-name { font-weight: 550; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .match .mark { margin-left: auto; }
  .match.miss .pick-name { color: var(--faint); text-decoration: line-through; }
  .board-box {
    margin-top: 18px; border: 1px solid var(--border); border-radius: 12px;
    padding: 14px 16px; background: var(--panel2);
  }
  .board-box summary { cursor: pointer; font-size: 12.5px; color: var(--dim); }
  .board-grid { display: flex; gap: 24px; align-items: center; flex-wrap: wrap; margin-top: 10px; }
  .spark { width: 150px; height: 38px; flex: none; }
  .board { border-collapse: collapse; font-size: 12.5px; }
  .board td { padding: 2px 10px 2px 0; }
  .board td:first-child { color: var(--dim); font-variant-numeric: tabular-nums; }
  .board td:last-child { color: var(--text); font-weight: 650; }
  .career-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 10px; }
  .career-stat { background: var(--panel2); border: 1px solid var(--border); border-radius: 10px; padding: 10px 14px; min-width: 0; }
  .career-stat b { display: block; font-size: 18px; letter-spacing: -.01em; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .career-stat span { color: var(--dim); font-size: 12px; }
  .nemesis-list { display: grid; gap: 6px; margin-top: 6px; }
  .nemesis-row {
    display: flex; align-items: baseline; gap: 10px; background: var(--panel2);
    border: 1px solid var(--border); border-radius: 8px; padding: 7px 12px; font-size: 13px;
  }
  .nemesis-row .rank { color: var(--bad); font-weight: 800; width: 16px; }
  .nemesis-row .dim { margin-left: auto; }
  .souvenirs {
    list-style: none; margin: 0; padding: 0; display: grid; gap: 8px;
    grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
  }
  .souvenirs li {
    display: flex; justify-content: space-between; gap: 10px;
    padding: 9px 12px; border: 1px solid var(--border); border-radius: 10px;
    background: var(--panel2); font-size: 13px;
  }
  .sov-id { color: var(--faint); font: 12px ui-monospace, SFMono-Regular, Menlo, monospace; }
  .sov-major { color: var(--accent); font-size: 11px; margin-left: auto; white-space: nowrap; }
  .guide ol { padding-left: 20px; margin: 6px 0; }
  .guide li { margin: 8px 0; }
  code {
    background: var(--panel2); border: 1px solid var(--border); border-radius: 6px;
    padding: 1px 6px; font: 12.5px ui-monospace, SFMono-Regular, Menlo, monospace;
  }
  pre {
    background: var(--panel2); border: 1px solid var(--border); border-radius: 10px;
    padding: 12px 14px; overflow-x: auto; margin: 8px 0;
    font: 12.5px/1.6 ui-monospace, SFMono-Regular, Menlo, monospace;
  }
  footer { max-width: 1080px; margin: 36px auto 0; color: var(--faint); font-size: 12px; text-align: center; }
  body.only-misses .pick.hit, body.only-misses .match.hit { display: none; }
  @media (max-width: 760px) {
    .bracket { grid-template-columns: 1fr; }
    .round { flex-direction: row; flex-wrap: wrap; }
    .round .match { flex: 1 1 44%; }
    .major-head { padding: 18px 18px 6px; }
    .major-body { padding: 10px 18px 20px; }
    .major-stats { margin-left: 0; justify-content: flex-start; }
    .hero { padding-top: 36px; }
    .controls .hint { margin-left: 0; flex-basis: 100%; }
  }
  @media (prefers-reduced-motion: reduce) {
    *, *::before, *::after { animation: none !important; transition: none !important; }
  }
  @media print {
    body { background: #fff; color: #000; padding: 0; }
    body::before, .jump-nav, .controls, .dot { display: none; }
    .major { break-inside: avoid; box-shadow: none; border-color: #ccc; }
  }
  .pass-replica { margin-top: 16px; border: 1px solid var(--border); border-radius: 12px; padding: 12px 16px; background: var(--panel2); }
  .pass-replica summary { cursor: pointer; color: var(--dim); font-size: 13px; }
  .replica {
    margin-top: 14px; position: relative; padding: 16px 18px; border-radius: 8px;
    border: 1px solid color-mix(in srgb, var(--accent) 40%, var(--border));
    background: linear-gradient(120deg, color-mix(in srgb, var(--accent) 10%, var(--panel)), var(--panel));
  }
  .replica::before { content: ''; position: absolute; inset: 6px; border: 1px dashed color-mix(in srgb, var(--accent) 30%, transparent); border-radius: 4px; pointer-events: none; }
  .replica-head { display: flex; align-items: baseline; gap: 12px; flex-wrap: wrap; margin-bottom: 12px; }
  .replica-title { font: 500 13px Georgia, 'Times New Roman', serif; letter-spacing: .42em; text-transform: uppercase; }
  .replica-major { color: var(--dim); font-size: 12px; letter-spacing: .18em; text-transform: uppercase; }
  .replica-org { margin-left: auto; color: var(--faint); font-size: 10px; letter-spacing: .3em; text-transform: uppercase; }
  .replica-stickers { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 12px; }
  .sticker {
    display: inline-flex; align-items: baseline; gap: 6px; padding: 4px 9px; border-radius: 5px; font-size: 11.5px;
    background: color-mix(in srgb, var(--accent) 8%, var(--panel2));
    border: 1px solid color-mix(in srgb, var(--accent) 25%, var(--border));
  }
  .sticker i { font-style: normal; color: var(--faint); font-size: 10px; }
  .replica-challenges { list-style: none; margin: 0 0 12px; padding: 0; display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 4px 16px; }
  .replica-challenges li { display: flex; gap: 8px; align-items: baseline; font-size: 12px; color: var(--dim); }
  .replica-challenges li span { width: 12px; color: var(--faint); }
  .replica-challenges li.ok { color: var(--text); }
  .replica-challenges li.ok span { color: var(--good); }
  .replica-coin { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
  .replica-medal { width: 26px; height: 26px; border-radius: 50%; background: radial-gradient(circle at 35% 30%, var(--coin-a, #ffe9a8), var(--coin-b, #b8860b) 72%); box-shadow: inset 0 0 0 2px rgba(0, 0, 0, .25); }
  .replica-tier { font-size: 11px; text-transform: capitalize; color: var(--dim); min-width: 70px; }
  .replica-bar { flex: 1; height: 5px; border-radius: 3px; background: var(--border); overflow: hidden; min-width: 80px; }
  .replica-bar i { display: block; height: 100%; background: linear-gradient(90deg, var(--gold), var(--accent)); }
  /* story mode */
  .story-btn {
    font: inherit; font-size: 12px; color: var(--text); background: var(--panel2);
    border: 1px solid var(--border); border-radius: 999px; padding: 3px 11px; cursor: pointer;
    transition: border-color .15s, transform .15s;
  }
  .story-btn:hover { border-color: var(--accent); transform: translateY(-1px); }
  #story { position: fixed; inset: 0; z-index: 100; display: none; background: #05070b; }
  #story.open { display: block; }
  #story-canvas { width: 100%; height: 100%; display: block; }
  .story-top {
    position: absolute; top: 0; left: 0; right: 0; display: flex; align-items: center;
    justify-content: space-between; padding: 14px 18px; pointer-events: none;
  }
  .story-top > * { pointer-events: auto; }
  .story-caption { color: var(--dim); font-size: 12px; letter-spacing: .12em; text-transform: uppercase; }
  .story-top-actions { display: flex; gap: 8px; }
  .story-top-actions button, .story-controls button {
    font: inherit; font-size: 12px; color: var(--text); background: rgba(255, 255, 255, .06);
    border: 1px solid rgba(255, 255, 255, .12); border-radius: 9px; padding: 6px 12px; cursor: pointer;
    transition: border-color .15s, background .15s;
  }
  .story-top-actions button:hover, .story-controls button:hover { border-color: var(--accent); background: rgba(255, 255, 255, .1); }
  .story-controls { position: absolute; bottom: 20px; left: 50%; transform: translateX(-50%); display: flex; gap: 8px; align-items: center; }
  .story-hint { color: var(--faint); font-size: 11.5px; margin-left: 8px; }
  .story-progress { position: absolute; left: 0; right: 0; bottom: 0; height: 3px; background: rgba(255, 255, 255, .08); }
  .story-progress i { display: block; height: 100%; width: 0; background: linear-gradient(90deg, var(--accent), var(--accent2)); }
</style>
</head>
<body>
<header class="hero">
  <div class="hero-top">
    <div class="hero-copy">
      <p class="eyebrow">Counter-Strike Major archive</p>
      <h1>Pick'Em <em>history</em></h1>
      <p class="sub">${data.events.length} Majors parsed from a Steam personal-data export · every pick judged against the real Major results</p>
      <div class="chips">
        <span class="chip good">${global.hit} correct</span>
        <span class="chip bad">${global.miss} wrong</span>
        ${global.pending ? `<span class="chip warn">${global.pending} pending</span>` : ''}
      </div>
    </div>
    <div class="donut" style="--pct:${globalAccuracy}" role="img" aria-label="${globalAccuracy}% accuracy">
      <div class="donut-inner"><b>${globalAccuracy}%</b><span>accuracy</span></div>
    </div>
  </div>
  <div class="controls">
    <label><input type="checkbox" id="onlyMisses"> only misses</label>
    <button id="theme" type="button" aria-label="toggle color theme">◐ theme</button>
    ${storyMajors.length ? '<button id="storyAll" type="button">▶ story mode</button>' : ''}
    <span class="hint">✔ correct · ✘ wrong · … pending · <b>adv</b> counts only for 3-1/3-2</span>
  </div>
</header>
${nav}
<main>
${careerSection}
${majorSections.join('\n')}
${souvenirSection}
<section class="major plain guide">
  <header class="major-head">
    <div class="major-info">
      <div class="emblem shape-circle"><span class="emblem-inner shape-circle">?</span></div>
      <div class="major-title">
        <h2>Use this for your own Pick'Em history</h2>
        <div class="major-meta"><span>one command, or double-click</span></div>
      </div>
    </div>
  </header>
  <div class="major-body">
    <ol>
      <li>Log in to Steam and open your personal CS2 game data:
        <a href="https://steamcommunity.com/my/gcpd/730/?tab=majors">steamcommunity.com/my/gcpd/730/?tab=majors</a>
        (the "Pick'Em Challenge" tab).</li>
      <li>Save the page as HTML: <code>Cmd+S</code> on macOS, <code>Ctrl+S</code> elsewhere.</li>
      <li>Install <a href="https://nodejs.org/">Node.js</a> 18 or newer.</li>
      <li>Run the app:
        <pre>node pickem.js "Dane osobiste.html"</pre>
        …or double-click <code>PickEm.app</code> (macOS) / <code>pickem-viewer.exe</code> (Windows) and drop the file in.</li>
    </ol>
    <p class="record">Results for every Major from 2019 to 2026 are bundled; Majors missing from the data are fetched from Wikipedia automatically. Picks that cannot be verified show as … / ?.</p>
  </div>
</section>
</main>
<footer>Built from a Steam personal-data export · Results from Wikipedia/Liquipedia · Layouts from Valve's Steam Web API</footer>
<div id="story" aria-hidden="true">
  <canvas id="story-canvas"></canvas>
  <div class="story-top">
    <div class="story-caption" id="storyCaption"></div>
    <div class="story-top-actions">
      <button id="storyRecord" type="button" title="record this story as a video">⏺ record</button>
      <button id="storyClose" type="button" title="close (Esc)">✕</button>
    </div>
  </div>
  <div class="story-controls">
    <button id="storyPrev" type="button" title="previous (←)">⏮</button>
    <button id="storyPlay" type="button" title="play / pause (space)">❚❚</button>
    <button id="storyNext" type="button" title="next (→)">⏭</button>
    <span class="story-hint" id="storyHint"></span>
  </div>
  <div class="story-progress"><i id="storyBar"></i></div>
</div>
<script id="story-data" type="application/json">${storyJson}</script>
<script>
  const only = document.getElementById('onlyMisses');
  only.addEventListener('change', () => document.body.classList.toggle('only-misses', only.checked));
  document.getElementById('theme').addEventListener('click', () => document.body.classList.toggle('light'));

  // ---- story mode -------------------------------------------------------
  const storyDoc = JSON.parse(document.getElementById('story-data').textContent);
  const storyData = storyDoc.majors || [];
  const storyTrivia = storyDoc.trivia || [];
  const storyEl = document.getElementById('story');
  const storyCanvas = document.getElementById('story-canvas');
  const storyCtx = storyCanvas.getContext('2d');
  const storyBar = document.getElementById('storyBar');
  const storyCaption = document.getElementById('storyCaption');
  const storyHint = document.getElementById('storyHint');
  const storyPlayBtn = document.getElementById('storyPlay');
  const storyRecordBtn = document.getElementById('storyRecord');
  const SANS = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
  const SERIF = 'Georgia, "Times New Roman", serif';
  const COIN = { bronze: ['#e0a96d', '#8a5a2b'], silver: ['#eef2f7', '#94a1af'], gold: ['#ffe9a8', '#b8860b'], diamond: ['#bdf3fd', '#818cf8'] };

  let sMajor = 0, sScene = 0, sT = 0, sPlaying = false, sLast = 0, sScenes = [];
  let sRecording = false, sMedia = null, sChunks = [], sRaf = 0;

  const probe = document.createElement('span');
  probe.style.cssText = 'position:absolute;left:-9999px;top:0';
  document.body.appendChild(probe);
  function rgb(c) {
    probe.style.color = '';
    probe.style.color = c;
    const m = getComputedStyle(probe).color.match(/[0-9.]+/g);
    return m ? [Number(m[0]), Number(m[1]), Number(m[2])] : [255, 255, 255];
  }
  function rgba(c, a) { const p = rgb(c); return 'rgba(' + p[0] + ',' + p[1] + ',' + p[2] + ',' + a + ')'; }
  function mix(c1, c2, k) {
    const a = rgb(c1), b = rgb(c2);
    return 'rgb(' + Math.round(a[0] + (b[0] - a[0]) * k) + ',' + Math.round(a[1] + (b[1] - a[1]) * k) + ',' + Math.round(a[2] + (b[2] - a[2]) * k) + ')';
  }
  function clamp01(x) { return Math.max(0, Math.min(1, x)); }
  function ease(x) { x = clamp01(x); return 1 - Math.pow(1 - x, 3); }
  function W() { return storyCanvas.clientWidth; }
  function H() { return storyCanvas.clientHeight; }
  function roundRect(x, y, w, h, r) {
    storyCtx.beginPath();
    storyCtx.moveTo(x + r, y);
    storyCtx.arcTo(x + w, y, x + w, y + h, r);
    storyCtx.arcTo(x + w, y + h, x, y + h, r);
    storyCtx.arcTo(x, y + h, x, y, r);
    storyCtx.arcTo(x, y, x + w, y, r);
    storyCtx.closePath();
  }
  function shapePath(shape, x, y, w, h) {
    const P = {
      hex: [[.25, .04], [.75, .04], [1, .5], [.75, .96], [.25, .96], [0, .5]],
      diamond: [[.5, 0], [1, .5], [.5, 1], [0, .5]],
      octagon: [[.3, 0], [.7, 0], [1, .3], [1, .7], [.7, 1], [.3, 1], [0, .7], [0, .3]],
      shield: [[0, 0], [1, 0], [1, .55], [.5, 1], [0, .55]],
    };
    storyCtx.beginPath();
    if (shape === 'circle') { storyCtx.arc(x + w / 2, y + h / 2, w / 2, 0, Math.PI * 2); return; }
    if (shape === 'squircle') { roundRect(x, y, w, h, Math.min(w, h) * .24); return; }
    const pts = P[shape] || P.hex;
    pts.forEach((pt, i) => {
      const X = x + pt[0] * w, Y = y + pt[1] * h;
      if (i) storyCtx.lineTo(X, Y); else storyCtx.moveTo(X, Y);
    });
    storyCtx.closePath();
  }
  function spaced(str, x, y, spacing, align) {
    const chars = String(str).split('');
    let total = 0;
    for (const ch of chars) total += storyCtx.measureText(ch).width + spacing;
    total -= spacing;
    let cx = align === 'center' ? x - total / 2 : align === 'right' ? x - total : x;
    for (const ch of chars) {
      storyCtx.fillText(ch, cx, y);
      cx += storyCtx.measureText(ch).width + spacing;
    }
  }
  function text(str, x, y, font, color, align, spacing) {
    storyCtx.font = font;
    storyCtx.fillStyle = color;
    storyCtx.textBaseline = 'middle';
    storyCtx.textAlign = 'left';
    if (spacing) spaced(str, x, y, spacing, align || 'left');
    else { storyCtx.textAlign = align || 'left'; storyCtx.fillText(str, x, y); }
  }
  function clipText(str, maxW) {
    let out = str;
    while (out.length > 1 && storyCtx.measureText(out).width > maxW) out = out.slice(0, -1);
    return out === str ? str : out + '…';
  }

  function buildScenes(m) {
    const list = [{ kind: 'title', dur: 3 }];
    m.stages.forEach((s, i) => {
      list.push({ kind: 'stage', data: s, dur: 2.8 + s.picks.length * .26 + 1.6 });
      if (s.matches && s.matches.length) {
        list.push({ kind: 'matches', data: s.matches, dur: 2.2 + s.matches.length * .5 + 1 });
      }
      (m.moments || []).filter((mo) => mo.afterStage === i).forEach((mo) => list.push({ kind: 'moment', data: mo, dur: 3.6 }));
    });
    if (m.playoffs.length) {
      list.push({ kind: 'playoffs', data: m.playoffs, dur: 2 + m.playoffs.length * .32 + 1.2 });
      (m.moments || []).filter((mo) => mo.afterStage === null || mo.afterStage === undefined).forEach((mo) => list.push({ kind: 'moment', data: mo, dur: 3.6 }));
    }
    list.push({ kind: 'summary', dur: 3.8 });
    if (sMajor === storyData.length - 1 && storyTrivia.length) list.push({ kind: 'epilogue', dur: 4.5 });
    return list;
  }

  function wrapText(str, x, y, maxW, lineH, font, color, align) {    storyCtx.font = font;
    storyCtx.fillStyle = color;
    storyCtx.textAlign = align || 'center';
    storyCtx.textBaseline = 'middle';
    const words = String(str).split(' ');
    let lineStr = '';
    const lines = [];
    for (const word of words) {
      const test = lineStr ? lineStr + ' ' + word : word;
      if (storyCtx.measureText(test).width > maxW && lineStr) {
        lines.push(lineStr);
        lineStr = word;
      } else lineStr = test;
    }
    if (lineStr) lines.push(lineStr);
    lines.forEach((l, i) => storyCtx.fillText(l, x, y + i * lineH));
  }

  // Documentary lower-third strip.
  function chyron(accent, label, line, t) {
    const w = W(), h = H();
    const a = ease((t - 2.6) / .5);
    if (a <= 0) return;
    storyCtx.save();
    storyCtx.globalAlpha = a;
    const bw = Math.min(560, w - 48);
    const x = 24;
    const y = h - 96;
    storyCtx.fillStyle = 'rgba(5,7,11,.78)';
    roundRect(x, y, bw, 38, 6);
    storyCtx.fill();
    storyCtx.fillStyle = accent;
    storyCtx.fillRect(x, y, 3, 38);
    text(label.toUpperCase(), x + 14, y + 12, '800 9px ' + SANS, accent, 'left', 2);
    text(line, x + 14, y + 26, '500 12px ' + SANS, '#c9d3e0', 'left');
    storyCtx.restore();
  }

  function drawBg(m) {
    const w = W(), h = H();
    storyCtx.globalAlpha = 1;
    storyCtx.fillStyle = '#05070b';
    storyCtx.fillRect(0, 0, w, h);
    const g = storyCtx.createRadialGradient(w / 2, h * 1.15, 40, w / 2, h * 1.15, h * 1.5);
    g.addColorStop(0, rgba(m.accent, .22));
    g.addColorStop(1, 'rgba(0,0,0,0)');
    storyCtx.fillStyle = g;
    storyCtx.fillRect(0, 0, w, h);
    storyCtx.save();
    storyCtx.translate(w / 2, h * 1.2);
    for (let i = 0; i < 60; i += 2) {
      storyCtx.beginPath();
      storyCtx.moveTo(0, 0);
      storyCtx.arc(0, 0, h * 1.8, (i / 60) * Math.PI * 2, ((i + 1) / 60) * Math.PI * 2);
      storyCtx.closePath();
      storyCtx.fillStyle = rgba(m.accent, .05);
      storyCtx.fill();
    }
    storyCtx.restore();
    const v = storyCtx.createRadialGradient(w / 2, h / 2, h * .3, w / 2, h / 2, h * .95);
    v.addColorStop(0, 'rgba(0,0,0,0)');
    v.addColorStop(1, 'rgba(0,0,0,.55)');
    storyCtx.fillStyle = v;
    storyCtx.fillRect(0, 0, w, h);
  }

  function drawMedal(m, x, y, size, scale) {
    const half = size / 2;
    storyCtx.save();
    storyCtx.translate(x, y);
    storyCtx.scale(scale, scale);
    const glow = storyCtx.createRadialGradient(0, 0, 6, 0, 0, size * 1.4);
    glow.addColorStop(0, rgba(m.accent, .4));
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    storyCtx.fillStyle = glow;
    storyCtx.beginPath(); storyCtx.arc(0, 0, size * 1.4, 0, Math.PI * 2); storyCtx.fill();
    const metal = m.coinTier ? COIN[m.coinTier] : [m.accent, m.accent2];
    const g = storyCtx.createLinearGradient(-half, -half, half, half);
    g.addColorStop(0, metal[0]);
    g.addColorStop(1, metal[1]);
    shapePath(m.shape, -half, -half, size, size);
    storyCtx.fillStyle = g;
    storyCtx.fill();
    const inset = size * .15;
    shapePath(m.shape, -half + inset, -half + inset, size - inset * 2, size - inset * 2);
    storyCtx.fillStyle = mix('#06080d', m.accent, .18);
    storyCtx.fill();
    storyCtx.fillStyle = m.accent;
    storyCtx.font = '800 ' + Math.round(size * .22) + 'px ' + SANS;
    storyCtx.textAlign = 'center';
    storyCtx.textBaseline = 'middle';
    storyCtx.fillText(m.mark || '', 0, 1);
    storyCtx.restore();
  }

  function drawTitle(m, t) {
    const w = W(), h = H();
    const a = ease(t / .7);
    drawMedal(m, w / 2, h * .32, 120, .6 + .4 * a);
    storyCtx.globalAlpha = a;
    text('VIEWER PASS', w / 2, h * .5, '500 12px ' + SERIF, rgba(m.accent, .9), 'center', 5);
    text((m.city + ' ' + m.year).toUpperCase(), w / 2, h * .58, '800 34px ' + SANS, '#e7ecf3', 'center');
    text("YOUR PICK'EM STORY", w / 2, h * .65, '700 12px ' + SANS, 'rgb(139,149,166)', 'center', 4);
  }

  function drawStage(m, stage, t) {
    const w = W(), h = H();
    storyCtx.globalAlpha = ease(t / .5);
    text(stage.name.toUpperCase() + '  ·  ' + stage.date, w / 2, h * .12, '600 12px ' + SANS, rgba(m.accent, .95), 'center', 3);
    storyCtx.globalAlpha = 1;

    const n = stage.picks.length;
    const cols = n > 8 ? 2 : 1;
    const rows = Math.ceil(n / cols);
    const cellW = Math.min(340, (w - 80) / cols - 14);
    const cellH = Math.min(38, (h * .56) / rows - 8);
    const gap = 10;
    const gridW = cols * cellW + (cols - 1) * gap;
    const x0 = (w - gridW) / 2;
    const y0 = h * .2;
    let correct = 0;

    stage.picks.forEach((p, i) => {
      const col = Math.floor(i / rows);
      const row = i % rows;
      const x = x0 + col * (cellW + gap);
      const y = y0 + row * (cellH + gap);
      const inT = ease((t - .5 - i * .1) / .45);
      if (inT <= 0) return;
      const stT = ease((t - 2.1 - i * .12) / .3); // hush before the verdict
      if (stT > 0 && p.status === 'hit') correct += stT;
      storyCtx.save();
      storyCtx.globalAlpha = inT;
      storyCtx.translate((1 - inT) * 24, 0);
      roundRect(x, y, cellW, cellH, 8);
      storyCtx.fillStyle = 'rgba(255,255,255,.035)';
      storyCtx.fill();
      storyCtx.strokeStyle = 'rgba(255,255,255,.06)';
      storyCtx.stroke();
      const kind = p.kind === 'advance' ? 'ADV' : p.kind === '3-0' ? '3:0' : p.kind === '0-3' ? '0:3' : String(p.kind).toUpperCase();
      text(kind, x + 12, y + cellH / 2, '700 10px ' + SANS, rgba(m.accent, .9), 'left', 1);
      storyCtx.font = '500 13px ' + SANS;
      text(clipText(p.team, cellW - 110), x + 52, y + cellH / 2, '500 13px ' + SANS, '#dbe4ef', 'left');
      if (stT > 0) {
        const hit = p.status === 'hit';
        const col2 = hit ? '#34d399' : p.status === 'pending' || p.status === 'unknown' ? '#fbbf24' : '#fb7185';
        storyCtx.globalAlpha = inT * stT;
        text(hit ? '✔' : p.status === 'pending' || p.status === 'unknown' ? '…' : '✘', x + cellW - 18, y + cellH / 2, '700 14px ' + SANS, col2, 'center');
      }
      storyCtx.restore();
    });

    storyCtx.globalAlpha = ease((t - 2) / .5);
    text(Math.round(correct) + " / " + n + " correct", w / 2, h * .785, '700 18px ' + SANS, '#e7ecf3', 'center');

    // you vs the field vs perfect
    const f = stage.field;
    if (f && t > 2.4) {
      const a2 = ease((t - 2.4) / .5);
      storyCtx.globalAlpha = a2;
      const rows = [
        ['YOU', stage.picks.filter((p) => p.status === 'hit').length, m.accent, f.pct !== null ? 'beat ' + f.pct + '%' : ''],
        ['FIELD', f.avg, 'rgba(255,255,255,.34)', 'random picks'],
        ['PERFECT', f.perfect, 'rgba(139,149,166,.4)', ''],
      ];
      const barW = Math.min(340, w * .34);
      const x = w / 2 - barW / 2 - 20;
      const y0 = h * .85;
      rows.forEach((r, i) => {
        const y = y0 + i * 17;
        roundRect(x, y, Math.max(4, barW * (r[1] / f.perfect)), 8, 4);
        storyCtx.fillStyle = r[2];
        storyCtx.fill();
        text(r[0], x - 12, y + 4, '700 9px ' + SANS, 'rgb(139,149,166)', 'right', 1);
        const val = Math.round(r[1] * 10) / 10;
        text(String(val) + (r[3] ? '  ·  ' + r[3] : ''), x + barW + 12, y + 4, '500 10px ' + SANS, 'rgb(139,149,166)', 'left');
      });
    }
    chyron(m.accent, stage.name + ' · ' + stage.date, stage.picks.filter((p) => p.status === 'hit').length + ' picks · beat ' + (f ? f.pct + '%' : '?') + ' of the field', t);
  }

  function drawPlayoffs(m, picks, t) {
    const w = W(), h = H();
    storyCtx.globalAlpha = ease(t / .5);
    text('PLAYOFFS', w / 2, h * .12, '800 12px ' + SANS, rgba(m.accent, .95), 'center', 5);
    storyCtx.globalAlpha = 1;
    const rowH = Math.min(44, (h * .62) / picks.length);
    const x = w / 2 - 260;
    const y0 = h * .18;
    picks.forEach((p, i) => {
      const inT = ease((t - .4 - i * .22) / .45);
      if (inT <= 0) return;
      const stT = ease((t - 2 - i * .22) / .3);
      storyCtx.save();
      storyCtx.globalAlpha = inT;
      storyCtx.translate((1 - inT) * 24, 0);
      roundRect(x, y0 + i * rowH, 520, rowH - 8, 8);
      storyCtx.fillStyle = 'rgba(255,255,255,.035)';
      storyCtx.fill();
      storyCtx.strokeStyle = 'rgba(255,255,255,.06)';
      storyCtx.stroke();
      text(p.label, x + 14, y0 + i * rowH + (rowH - 8) / 2, '700 10px ' + SANS, rgba(m.accent, .85), 'left', 1);
      text(p.team, x + 92, y0 + i * rowH + (rowH - 8) / 2, '600 14px ' + SANS, '#dbe4ef', 'left');
      if (stT > 0) {
        storyCtx.globalAlpha = inT * stT;
        const hit = p.status === 'hit';
        const col = hit ? '#34d399' : p.status === 'pending' ? '#fbbf24' : '#fb7185';
        text(hit ? '✔' : p.status === 'pending' ? '…' : '✘', x + 500, y0 + i * rowH + (rowH - 8) / 2, '700 15px ' + SANS, col, 'center');
      }
      storyCtx.restore();
    });
    chyron(m.accent, 'Playoffs', 'you called ' + picks.filter((p) => p.status === 'hit').length + ' of ' + picks.length, t);
  }

  function drawMatches(m, rows, t) {
    const w = W(), h = H();
    storyCtx.globalAlpha = ease(t / .5);
    text('THE MATCHES THAT MATTERED', w / 2, h * .14, '800 12px ' + SANS, rgba(m.accent, .95), 'center', 4);
    storyCtx.globalAlpha = 1;
    const rowH = Math.min(54, (h * .6) / rows.length);
    const x = w / 2 - 280;
    const y0 = h * .26;
    rows.forEach((r, i) => {
      const inT = ease((t - .4 - i * .3) / .45);
      if (inT <= 0) return;
      storyCtx.save();
      storyCtx.globalAlpha = inT;
      storyCtx.translate((1 - inT) * 24, 0);
      roundRect(x, y0 + i * rowH, 560, rowH - 8, 8);
      storyCtx.fillStyle = 'rgba(255,255,255,.035)';
      storyCtx.fill();
      storyCtx.strokeStyle = 'rgba(255,255,255,.06)';
      storyCtx.stroke();
      const mid = y0 + i * rowH + (rowH - 8) / 2;
      const tagCol = r.tag === 'qualified' ? '#34d399' : r.tag === 'eliminated' ? '#fb7185' : '#fbbf24';
      text(r.tag.toUpperCase(), x + 14, mid, '700 9px ' + SANS, tagCol, 'left', 1);
      storyCtx.font = '600 14px ' + SANS;
      text(clipText(r.line, r.mine ? 270 : 420), x + 112, mid, '600 14px ' + SANS, '#dbe4ef', 'left');
      if (r.mine) text(r.mine, x + 548, mid, '500 10px ' + SANS, 'rgb(139,149,166)', 'right');
      storyCtx.restore();
    });
  }

  function drawMoment(m, mo, t) {
    const w = W(), h = H();
    const a = ease(t / .6);
    storyCtx.globalAlpha = a;
    drawMedal(m, w / 2, h * .26, 78, .7 + .3 * a);
    text(mo.label, w / 2, h * .43, '800 12px ' + SANS, rgba(m.accent, .95), 'center', 5);
    wrapText(mo.text, w / 2, h * .55, Math.min(620, w * .72), 32, '600 22px ' + SANS, '#e7ecf3', 'center');
    if (mo.sub) text(mo.sub.toUpperCase(), w / 2, h * .7, '600 10px ' + SANS, 'rgb(139,149,166)', 'center', 3);
  }

  function drawEpilogue(m, t) {
    const w = W(), h = H();
    storyCtx.globalAlpha = ease(t / .6);
    text('ACROSS YOUR MAJORS', w / 2, h * .16, '800 12px ' + SANS, 'rgb(139,149,166)', 'center', 5);
    storyTrivia.forEach((line, i) => {
      const la = ease((t - .4 - i * .35) / .5);
      if (la <= 0) return;
      storyCtx.globalAlpha = la;
      text(line, w / 2, h * .3 + i * h * .1, '600 17px ' + SANS, '#dbe4ef', 'center');
    });
    storyCtx.globalAlpha = ease((t - 2.4) / .5);
    text('THE END', w / 2, h * .9, '700 12px ' + SANS, 'rgb(90,100,116)', 'center', 4);
  }

  function drawSummary(m, t) {
    const w = W(), h = H();
    const a = ease(t / .6);
    drawMedal(m, w / 2, h * .3, 120, .7 + .3 * a);
    storyCtx.globalAlpha = a;
    const reveal = ease((t - 1.2) / .9);
    if (reveal > 0) text(String(Math.round(m.hit * reveal)), w / 2, h * .5, '800 56px ' + SANS, '#e7ecf3', 'center');
    text('CORRECT PICKS', w / 2, h * .57, '700 12px ' + SANS, 'rgb(139,149,166)', 'center', 4);
    if (m.accuracy !== null) text(m.accuracy + '% accuracy' + (m.vsAvg !== null && m.vsAvg !== undefined ? '  ·  ' + (m.vsAvg >= 0 ? '+' : '') + m.vsAvg + ' vs your average' : ''), w / 2, h * .64, '600 15px ' + SANS, rgba(m.accent, .95), 'center');
    if (m.coinTier) text(m.coinTier.toUpperCase() + ' COIN', w / 2, h * .69, '700 12px ' + SANS, '#f5c542', 'center', 3);
    if (m.fieldTotal) {
      text('SWISS STAGES · YOU ' + m.fieldTotal.you + ' · FIELD ' + m.fieldTotal.avg + ' · PERFECT ' + m.fieldTotal.perfect, w / 2, h * .75, '600 11px ' + SANS, 'rgb(139,149,166)', 'center', 1);
    }
    const next = storyData[sMajor + 1];
    if (next) text('NEXT ▸ ' + next.city + ' ' + next.year, w / 2, h * .84, '600 12px ' + SANS, 'rgb(90,100,116)', 'center', 3);
    else if (!storyTrivia.length) text('THE END', w / 2, h * .84, '600 12px ' + SANS, 'rgb(90,100,116)', 'center', 3);
  }

  function draw() {
    const m = storyData[sMajor];
    if (!m || !sScenes.length) return;
    const sc = sScenes[sScene];
    if (!sc) return;
    drawBg(m);
    if (sc.kind === 'title') drawTitle(m, sT);
    else if (sc.kind === 'stage') drawStage(m, sc.data, sT);
    else if (sc.kind === 'playoffs') drawPlayoffs(m, sc.data, sT);
    else if (sc.kind === 'matches') drawMatches(m, sc.data, sT);
    else if (sc.kind === 'moment') drawMoment(m, sc.data, sT);
    else if (sc.kind === 'epilogue') drawEpilogue(m, sT);
    else drawSummary(m, sT);
    storyCtx.globalAlpha = 1;
    const total = sScenes.reduce((n, s) => n + s.dur, 0);
    const done = sScenes.slice(0, sScene).reduce((n, s) => n + s.dur, 0) + Math.min(sT, sc.dur);
    storyBar.style.width = (100 * done / total) + '%';
    const md = storyData[sMajor];
    storyCaption.textContent = '#' + (sMajor + 1) + '  ' + md.city + ' ' + md.year;
  }

  function resizeStory() {
    const dpr = window.devicePixelRatio || 1;
    storyCanvas.width = Math.round(storyEl.clientWidth * dpr);
    storyCanvas.height = Math.round(storyEl.clientHeight * dpr);
    storyCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function loadMajor() {
    sScenes = buildScenes(storyData[sMajor]);
    sScene = 0;
    sT = 0;
  }

  function openStory(index) {
    if (!storyData.length) return;
    sMajor = Math.max(0, Math.min(storyData.length - 1, index));
    loadMajor();
    storyEl.classList.add('open');
    storyEl.setAttribute('aria-hidden', 'false');
    resizeStory();
    sPlaying = true;
    storyPlayBtn.textContent = '❚❚';
    sLast = 0;
    cancelAnimationFrame(sRaf);
    sRaf = requestAnimationFrame(tick);
  }

  function closeStory() {
    storyEl.classList.remove('open');
    storyEl.setAttribute('aria-hidden', 'true');
    sPlaying = false;
    cancelAnimationFrame(sRaf);
    sRaf = 0;
    if (sRecording && sMedia) stopRecording();
  }

  function tick(ts) {
    if (!storyEl.classList.contains('open')) return;
    const dt = sLast ? Math.min((ts - sLast) / 1000, .05) : 0;
    sLast = ts;
    if (sPlaying) {
      sT += dt;
      const sc = sScenes[sScene];
      if (sc && sT >= sc.dur) {
        if (sScene < sScenes.length - 1) { sScene++; sT = 0; }
        else {
          sT = sc.dur;
          sPlaying = false;
          storyPlayBtn.textContent = '▶';
          if (sRecording) stopRecording();
        }
      }
    }
    draw();
    sRaf = requestAnimationFrame(tick);
  }

  function goScene(delta) {
    sPlaying = false;
    storyPlayBtn.textContent = '▶';
    if (delta < 0 && sScene === 0 && sMajor > 0) {
      sMajor--;
      loadMajor();
      sScene = sScenes.length - 1;
      sT = 0;
    } else if (delta > 0 && sScene === sScenes.length - 1 && sMajor < storyData.length - 1) {
      sMajor++;
      loadMajor();
    } else {
      sScene = Math.max(0, Math.min(sScenes.length - 1, sScene + delta));
      sT = 0;
    }
    draw();
  }

  function startRecording() {
    if (sRecording) return;
    if (!storyCanvas.captureStream || !window.MediaRecorder) {
      storyHint.textContent = 'recording is not supported in this browser';
      return;
    }
    const types = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm', 'video/mp4'];
    const mime = types.find((x) => MediaRecorder.isTypeSupported(x));
    if (!mime) { storyHint.textContent = 'recording is not supported in this browser'; return; }
    sChunks = [];
    sMedia = new MediaRecorder(storyCanvas.captureStream(30), { mimeType: mime, videoBitsPerSecond: 9000000 });
    sMedia.ondataavailable = (e) => { if (e.data.size) sChunks.push(e.data); };
    sMedia.onstop = () => {
      const blob = new Blob(sChunks, { type: mime });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      const md = storyData[sMajor];
      a.download = 'pickem-story-' + (md.city || 'major').toLowerCase() + '-' + md.year + (mime.indexOf('mp4') >= 0 ? '.mp4' : '.webm');
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 8000);
      storyRecordBtn.textContent = '⏺ record';
      storyHint.textContent = 'video saved';
    };
    sScene = 0;
    sT = 0;
    sPlaying = true;
    storyPlayBtn.textContent = '❚❚';
    sRecording = true;
    storyRecordBtn.textContent = '⏺ recording…';
    storyHint.textContent = 'recording the story…';
    sMedia.start(250);
  }

  function stopRecording() {
    if (!sRecording) return;
    sRecording = false;
    setTimeout(() => { if (sMedia && sMedia.state !== 'inactive') sMedia.stop(); }, 350);
  }

  document.querySelectorAll('.story-btn').forEach((b) => b.addEventListener('click', () => openStory(Number(b.dataset.story))));
  const storyAllBtn = document.getElementById('storyAll');
  if (storyAllBtn) storyAllBtn.addEventListener('click', () => openStory(0));
  document.getElementById('storyClose').addEventListener('click', closeStory);
  storyPlayBtn.addEventListener('click', () => {
    sPlaying = !sPlaying;
    storyPlayBtn.textContent = sPlaying ? '❚❚' : '▶';
  });
  document.getElementById('storyNext').addEventListener('click', () => goScene(1));
  document.getElementById('storyPrev').addEventListener('click', () => goScene(-1));
  storyRecordBtn.addEventListener('click', startRecording);
  window.addEventListener('resize', () => { if (storyEl.classList.contains('open')) resizeStory(); });
  document.addEventListener('keydown', (e) => {
    if (!storyEl.classList.contains('open')) return;
    if (e.key === 'Escape') closeStory();
    else if (e.key === ' ') {
      e.preventDefault();
      sPlaying = !sPlaying;
      storyPlayBtn.textContent = sPlaying ? '❚❚' : '▶';
    } else if (e.key === 'ArrowRight') goScene(1);
    else if (e.key === 'ArrowLeft') goScene(-1);
  });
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
