// Wikipedia helpers: fetch wikitext, parse Major stage standings and playoff
// brackets, and search for a Major's article.
const fs = require('fs');
const { execFileSync } = require('child_process');

const UA = 'pickem-viewer/1.0 (local Pick-Em history tool)';

// [[A|B]] -> B, [[A]] -> A, drop templates like {{efn|...}} and {{N/a}}.
function cleanWikiName(s) {
  return String(s || '')
    .replace(/\{\{[^{}]*\}\}/g, '')
    .replace(/\[\[([^\]|]*)\|([^\]]*)\]\]/g, '$2')
    .replace(/\[\[([^\]]*)\]\]/g, '$1')
    .replace(/'''?/g, '')
    .trim();
}

// Node's fetch can fail TLS verification behind system proxies / corporate
// roots, so requests go through curl.
function api(params) {
  const qs = Object.entries(params)
    .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
    .join('&');
  const url = `https://en.wikipedia.org/w/api.php?${qs}`;
  const raw = execFileSync('curl', ['-s', '-A', UA, url], { maxBuffer: 64 * 1024 * 1024 });
  return JSON.parse(raw.toString());
}

function searchTitles(query, limit = 6) {
  const json = api({ action: 'query', list: 'search', srsearch: query, srlimit: String(limit), format: 'json' });
  return ((json.query || {}).search || []).map((r) => r.title);
}

function fetchWikitext(title) {
  const json = api({ action: 'parse', page: title, prop: 'wikitext', format: 'json', formatversion: '2' });
  if (json.error || !json.parse) return null;
  const wikitext = json.parse.wikitext;
  fs.mkdirSync('.cache', { recursive: true });
  fs.writeFileSync(`.cache/${title.replace(/[^\w.-]+/g, '_')}.wikitext`, wikitext);
  return wikitext;
}

// --- template helpers -----------------------------------------------------
// Split template params on "|" at the top level only (outside [[...]]/{{...}}).
function parseParams(block) {
  const params = {};
  // strip the outer braces so they don't leak into the last value
  const inner = block.replace(/^\{\{/, '').replace(/\}\}$/, '');
  let chunk = '';
  let sq = 0;
  let cu = 0;
  const chunks = [];
  for (let k = 0; k < inner.length; k++) {
    const two = inner.slice(k, k + 2);
    if (two === '[[') { sq++; chunk += two; k++; continue; }
    if (two === ']]') { sq--; chunk += two; k++; continue; }
    if (two === '{{') { cu++; chunk += two; k++; continue; }
    if (two === '}}') { cu--; chunk += two; k++; continue; }
    if (inner[k] === '|' && sq === 0 && cu === 0) { chunks.push(chunk); chunk = ''; continue; }
    chunk += inner[k];
  }
  chunks.push(chunk);
  for (const c of chunks) {
    const eq = c.indexOf('=');
    if (eq === -1) continue;
    params[c.slice(0, eq).trim()] = c.slice(eq + 1).trim();
  }
  return params;
}

// Full {{...}} template starting at `start`.
function templateAt(wikitext, start) {
  let depth = 0;
  let j = start;
  for (; j < wikitext.length; j++) {
    if (wikitext.startsWith('{{', j)) { depth++; j++; }
    else if (wikitext.startsWith('}}', j)) {
      depth--;
      if (depth === 0) return wikitext.slice(start, j + 2);
      j++;
    }
  }
  return wikitext.slice(start, j);
}

// Section heading ("== X ==") that precedes a position in the page.
function sectionAt(wikitext, pos) {
  const before = wikitext.slice(0, pos);
  const m = [...before.matchAll(/^==+ *(.*?) *==+$/gm)].pop();
  return m ? m[1].replace(/\[\[|\]\]/g, '') : null;
}

// --- stage standings ------------------------------------------------------
// Fallback for pages without {{#invoke:Sports table}}: standings written as
// plain wikitables with a "Record" column (Team row, then "3–0" etc.).
function parseRecordTables(wikitext) {
  const lines = wikitext.split('\n');
  const stages = [];
  let current = null;
  const push = () => {
    if (current && current.teams.length >= 8) stages.push(current);
    current = null;
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const h = line.match(/^==+ *(.*?) *==+$/);
    if (h) {
      push();
      const name = h[1].replace(/\[\[|\]\]/g, '');
      if (/stage/i.test(name) && !/final|playoff|champion/i.test(name)) current = { section: name, teams: [] };
      continue;
    }
    if (!current) continue;
    const m = line.match(/^\|\s*(\d+)\s*[–-]\s*(\d+)\s*$/);
    if (!m) continue;
    const team = cleanWikiName((lines[i - 1] || '').replace(/^\|\s*/, ''));
    if (team && !/^\d+\s*[–-]\s*\d+$/.test(team)) {
      current.teams.push({ team, wins: Number(m[1]), losses: Number(m[2]) });
    }
  }
  push();
  return stages;
}

// All Swiss-stage standings of a Major page: [{section, teams:[{team,wins,losses}]}]
function parseStageStandings(wikitext) {
  const stages = [];
  let i = 0;
  while ((i = wikitext.indexOf('{{#invoke:Sports table', i)) !== -1) {
    const block = templateAt(wikitext, i);
    i += block.length;
    const params = parseParams(block);
    const teams = [];
    for (let n = 1; params[`team${n}`]; n++) {
      const key = params[`team${n}`];
      teams.push({
        team: cleanWikiName(params[`name_${key}`] || key),
        wins: Number(params[`win_${key}`]),
        losses: Number(params[`loss_${key}`]),
      });
    }
    if (teams.length) stages.push({ section: sectionAt(wikitext, i - block.length), teams });
  }
  if (!stages.length) stages.push(...parseRecordTables(wikitext));
  return stages;
}

// --- playoff bracket ------------------------------------------------------
// Winners from the first bracket template in the playoffs/champions section.
// Returns {qf:[], sf:[], final} or null.
function parsePlayoffBracket(wikitext) {
  const sectionMatch = wikitext.match(/==+\s*(?:[^=\n]*(?:Playoff|Champions)[^=\n]*)==+/i);
  const from = sectionMatch ? sectionMatch.index : 0;
  const bracketStart = wikitext.slice(from).search(/\{\{(?:\d+)?TeamBracket|\{\{Bracket/);
  if (bracketStart === -1) return null;
  const params = parseParams(templateAt(wikitext, from + bracketStart));

  const score = (v) => {
    const n = parseInt(String(v || '').replace(/[^0-9]/g, ''), 10);
    return Number.isNaN(n) ? null : n;
  };

  const winners = (prefix, nTeams) => {
    const out = [];
    for (let a = 1; a < nTeams; a += 2) {
      const raw1 = params[`${prefix}-team${a}`] || '';
      const raw2 = params[`${prefix}-team${a + 1}`] || '';
      const t1 = cleanWikiName(raw1);
      const t2 = cleanWikiName(raw2);
      if (!t1 || !t2) continue;
      const bold1 = /'{2,3}/.test(raw1);
      const bold2 = /'{2,3}/.test(raw2);
      let w1 = 0;
      let w2 = 0;
      for (let m = 1; m <= 5; m++) {
        const n1 = score(params[`${prefix}-score${a}-${m}`]);
        const n2 = score(params[`${prefix}-score${a + 1}-${m}`]);
        if (n1 === null || n2 === null) continue;
        if (n1 > n2) w1++;
        else if (n2 > n1) w2++;
      }
      if (w1 === w2) {
        const a1 = score(params[`${prefix}-score${a}-agg`]);
        const a2 = score(params[`${prefix}-score${a + 1}-agg`]);
        if (a1 !== null && a2 !== null) { w1 = a1; w2 = a2; }
      }
      out.push(bold1 && !bold2 ? t1 : bold2 && !bold1 ? t2 : w1 > w2 ? t1 : w2 > w1 ? t2 : null);
    }
    return out;
  };

  const qf = winners('RD1', 8);
  const sf = winners('RD2', 4);
  const fin = winners('RD3', 2);
  if (!qf.length) return null;
  return { qf, sf, final: fin[0] || null };
}

module.exports = {
  cleanWikiName,
  searchTitles,
  fetchWikitext,
  parseParams,
  parseStageStandings,
  parsePlayoffBracket,
};
