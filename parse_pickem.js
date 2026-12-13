#!/usr/bin/env node
// Parses the CS2 "Personal Data" page exported from Steam Community
// (tab=majors) into structured JSON: picks per event / group / slot.
//
// Usage: node parse_pickem.js <personal-data.html> [out.json]
const fs = require('fs');
const { parseExportHtml } = require('./lib/parse_export');

const file = process.argv[2];
const out = process.argv[3] || 'pickem.json';
if (!file) {
  console.error('usage: node parse_pickem.js <personal-data.html> [out.json]');
  process.exit(1);
}

const data = parseExportHtml(fs.readFileSync(file, 'utf8'));
fs.writeFileSync(out, JSON.stringify(data, null, 2));

console.log(`wrote ${out}`);
console.log(`events: ${data.events.length}`);
for (const e of data.events) {
  const picks = e.groups.reduce((n, g) => n + g.picks.length, 0);
  console.log(`  - ${e.event}: ${e.groups.length} groups, ${picks} picks`);
}
const pickemBoards = data.leaderboard.filter((l) => l.board.startsWith('pickem_'));
console.log(`leaderboard: ${data.leaderboard.length} rows (${pickemBoards.length} pickem_ rows)`);
console.log(`souvenirs: ${data.souvenirs.length}`);
