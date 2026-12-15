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

  // --- build one major ------------------------------------------------------
  const majorSections = [];
  const navItems = [];
  const global = { hit: 0, miss: 0, pending: 0 };

  for (const ev of data.events) {
    const resultsFile = findResultsFile(ev.event);
    const results = resultsFile ? JSON.parse(fs.readFileSync(resultsFile, 'utf8')) : null;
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
    navItems.push({ id: majorId, label: navLabel, color: theme.accent, shape });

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
          </div>
        </div>
      </header>
      <div class="major-body">
        ${coin}
        ${quip ? `<div class="quips">${quip}</div>` : ''}
        <div class="stages">${stageCards.join('\n')}</div>
        ${poData.length ? `<h3>Playoffs</h3>${bracket}` : ''}
        ${boardHtml}
      </div>
    </section>`);
  }

  const globalDecided = global.hit + global.miss;
  const globalAccuracy = globalDecided ? Math.round((100 * global.hit) / globalDecided) : 0;

  const souvenirs = data.souvenirs
    .map(
      (s) =>
        `<li><span class="sov-name">${htmlEscape(s.item)}</span><span class="sov-id">#${htmlEscape(s.itemId)}</span></li>`
    )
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
    <span class="hint">✔ correct · ✘ wrong · … pending · <b>adv</b> counts only for 3-1/3-2</span>
  </div>
</header>
${nav}
<main>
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
