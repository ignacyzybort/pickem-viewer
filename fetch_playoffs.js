#!/usr/bin/env node
// Extracts playoff winners from a Wikipedia Major page's bracket template.
//
// Usage: node fetch_playoffs.js <Wikipedia page title>
// Prints one line per playoff match: QF/SF/F teamA vs teamB -> winner.
const fs = require('fs');
const { execFileSync } = require('child_process');

const title = process.argv[2];
if (!title) {
  console.error('usage: node fetch_playoffs.js <Wikipedia page title>');
  process.exit(1);
}

function cleanName(s) {
  return String(s || '')
    .replace(/\{\{[^{}]*\}\}/g, '')
    .replace(/\[\[([^\]|]*)\|([^\]]*)\]\]/g, '$2')
    .replace(/\[\[([^\]]*)\]\]/g, '$1')
    .replace(/'''?/g, '')
    .trim();
}

// split template params on top-level "|"
function parseParams(block) {
  const params = {};
  let chunk = '';
  let sq = 0;
  let cu = 0;
  const chunks = [];
  for (let k = 1; k < block.length; k++) {
    const two = block.slice(k, k + 2);
    if (two === '[[') { sq++; chunk += two; k++; continue; }
    if (two === ']]') { sq--; chunk += two; k++; continue; }
    if (two === '{{') { cu++; chunk += two; k++; continue; }
    if (two === '}}') { cu--; chunk += two; k++; continue; }
    if (block[k] === '|' && sq === 0 && cu === 0) { chunks.push(chunk); chunk = ''; continue; }
    chunk += block[k];
  }
  chunks.push(chunk);
  for (const c of chunks) {
    const eq = c.indexOf('=');
    if (eq === -1) continue;
    params[c.slice(0, eq).trim()] = c.slice(eq + 1).trim();
  }
  return params;
}

const url = `https://en.wikipedia.org/w/api.php?action=parse&page=${encodeURIComponent(
  title
)}&prop=wikitext&format=json&formatversion=2`;
const raw = execFileSync('curl', ['-s', '-A', 'pickem-viewer/1.0', url], { maxBuffer: 64 * 1024 * 1024 });
const wikitext = JSON.parse(raw.toString()).parse.wikitext;
fs.writeFileSync(`.cache_${title.replace(/[^\w.-]+/g, '_')}.wikitext`, wikitext);

// find the first bracket template in a playoffs/champions section
const sectionMatch = wikitext.match(/==+\s*(?:[^=\n]*(?:Playoff|Champions)[^=\n]*)==+/i);
const from = sectionMatch ? sectionMatch.index : 0;
const bracketStart = wikitext.slice(from).search(/\{\{(?:\d+)?TeamBracket|\{\{Bracket/);
if (bracketStart === -1) {
  console.log('NO BRACKET FOUND');
  process.exit(0);
}
let i = from + bracketStart;
let depth = 0;
let j = i;
for (; j < wikitext.length; j++) {
  if (wikitext.startsWith('{{', j)) { depth++; j++; }
  else if (wikitext.startsWith('}}', j)) { depth--; j++; if (depth === 0) break; }
}
const params = parseParams(wikitext.slice(i, j));

const rounds = [
  ['RD1', 'QF', 8],
  ['RD2', 'SF', 4],
  ['RD3', 'F', 2],
];
for (const [prefix, label, nTeams] of rounds) {
  for (let a = 1; a < nTeams; a += 2) {
    const raw1 = params[`${prefix}-team${a}`] || '';
    const raw2 = params[`${prefix}-team${a + 1}`] || '';
    const t1 = cleanName(raw1);
    const t2 = cleanName(raw2);
    if (!t1 || !t2) continue;
    const bold1 = /'{2,3}/.test(raw1);
    const bold2 = /'{2,3}/.test(raw2);
    let w1 = 0;
    let w2 = 0;
    const score = (v) => {
      const n = parseInt(String(v || '').replace(/[^0-9]/g, ''), 10);
      return Number.isNaN(n) ? null : n;
    };
    for (let m = 1; m <= 5; m++) {
      const n1 = score(params[`${prefix}-score${a}-${m}`]);
      const n2 = score(params[`${prefix}-score${a + 1}-${m}`]);
      if (n1 === null || n2 === null) continue;
      if (n1 > n2) w1++;
      else if (n2 > n1) w2++;
    }
    if (w1 === w2) {
      // aggregate/series score fallback
      const a1 = score(params[`${prefix}-score${a}-agg`]);
      const a2 = score(params[`${prefix}-score${a + 1}-agg`]);
      if (a1 !== null && a2 !== null) {
        w1 = a1;
        w2 = a2;
      }
    }
    const winner = bold1 && !bold2 ? t1 : bold2 && !bold1 ? t2 : w1 > w2 ? t1 : w2 > w1 ? t2 : '?';
    console.log(`${label}: ${t1} vs ${t2} -> ${winner} (maps ${w1}-${w2})`);
  }
}
