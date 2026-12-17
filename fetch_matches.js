#!/usr/bin/env node
// Fetches the full match list of a Major from Wikipedia and writes it as JSON:
//   [{ stage, round, team1, score1, team2, score2 }]
//
// Usage: node fetch_matches.js <Wikipedia page title> <out.json>
const fs = require('fs');
const { fetchWikitext, parseParams } = require('./lib/wiki');

const title = process.argv[2];
const out = process.argv[3];
if (!title || !out) {
  console.error('usage: node fetch_matches.js <Wikipedia page title> <out.json>');
  process.exit(1);
}

const wikitext = fetchWikitext(title);
if (!wikitext) {
  console.error(`page not found: ${title}`);
  process.exit(1);
}

const lines = wikitext.split('\n');
let stage = null;
let round = null;
const matches = [];
for (let i = 0; i < lines.length; i++) {
  const line = lines[i];
  const h = line.match(/^(==+) *(.*?) *==+\s*$/);
  if (h) {
    const level = h[1].length;
    const name = h[2].replace(/\[\[|\]\]/g, '');
    if (level <= 2) { stage = name; round = null; }
    else if (level === 4) round = name;
    continue;
  }
  if (!line.includes('{{Esports match')) continue;

  // collect the template body
  let depth = 0;
  let j = i;
  let block = '';
  for (; j < lines.length; j++) {
    const l = lines[j];
    depth += (l.match(/\{\{/g) || []).length;
    depth -= (l.match(/\}\}/g) || []).length;
    block += l + '\n';
    if (depth <= 0) break;
  }
  i = j;

  const p = parseParams(block);
  const team1 = String(p.team1 || '').replace(/\[\[([^\]|]*)\|([^\]]*)\]\]/g, '$2').replace(/\[\[([^\]]*)\]\]/g, '$1').trim();
  const team2 = String(p.team2 || '').replace(/\[\[([^\]|]*)\|([^\]]*)\]\]/g, '$2').replace(/\[\[([^\]]*)\]\]/g, '$1').trim();
  const score1 = Number(p.team1score);
  const score2 = Number(p.team2score);
  if (!team1 || !team2 || Number.isNaN(score1) || Number.isNaN(score2)) continue;
  matches.push({ stage: stage || 'Playoffs', round: round || '', team1, score1, team2, score2 });
}

fs.mkdirSync(require('path').dirname(out), { recursive: true });
fs.writeFileSync(out, JSON.stringify(matches, null, 2));
console.log(`wrote ${out}: ${matches.length} matches`);
const byStage = {};
for (const m of matches) byStage[m.stage] = (byStage[m.stage] || 0) + 1;
for (const [k, v] of Object.entries(byStage)) console.log(`  ${v}  ${k}`);
