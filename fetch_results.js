#!/usr/bin/env node
// Fetches a Wikipedia Major page and writes its Swiss-stage standings to JSON.
//
// Usage: node fetch_results.js <Wikipedia page title> [out.json]
//   e.g. node fetch_results.js PGL_Major_Singapore_2026 data/results/results_singapore2026.json
const fs = require('fs');
const { fetchWikitext, parseStageStandings } = require('./lib/wiki');

const title = process.argv[2];
const out = process.argv[3];
if (!title) {
  console.error('usage: node fetch_results.js <Wikipedia page title> [out.json]');
  process.exit(1);
}

const wikitext = fetchWikitext(title);
if (!wikitext) {
  console.error(`page not found: ${title}`);
  process.exit(1);
}
const stages = parseStageStandings(wikitext);
if (out) fs.writeFileSync(out, JSON.stringify({ title, stages }, null, 2));

for (const s of stages) {
  console.log(`\n## ${s.section}  (${s.teams.length} teams)`);
  const byRecord = {};
  for (const t of s.teams) (byRecord[`${t.wins}-${t.losses}`] ||= []).push(t.team);
  for (const [rec, list] of Object.entries(byRecord).sort().reverse()) console.log(`  ${rec}: ${list.join(', ')}`);
}
