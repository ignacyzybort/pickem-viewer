#!/usr/bin/env node
// Aggregates the 10 juror grade tables into one consensus ranking.
// Usage: node aggregate_jury.js
const fs = require('fs');
const path = require('path');

const dir = __dirname;
const files = fs.readdirSync(dir).filter((f) => f.startsWith('juror-') && f.endsWith('.md'));

const grades = new Map(); // key -> { name, scores: [] }

function normalize(raw) {
  let s = raw.trim();
  s = s.replace(/\(([^)]*)\)/g, ' '); // drop parentheticals like (S04)
  s = s.replace(/^(?:[SABCD]\d+|W2-\d+|U-\d+)\s+/i, ' '); // drop leading IDs
  s = s.replace(/^upgrade[:\s-]+/i, ' ');
  s = s.replace(/^(?:[SABCD]\d+|W2-\d+|U-\d+)\s+/i, ' '); // again after upgrade
  s = s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  return s;
}

for (const f of files) {
  const lines = fs.readFileSync(path.join(dir, f), 'utf8').split('\n');
  for (const line of lines) {
    const m = line.match(/^\s*(?:\d+\.\s*)?(.+?):\s*(\d{1,2})\b/);
    if (!m) continue;
    const key = normalize(m[1]);
    if (!key || key.length < 4) continue;
    const score = Number(m[2]);
    if (score > 10) continue;
    if (!grades.has(key)) grades.set(key, { name: m[1].trim(), scores: [] });
    grades.get(key).scores.push(score);
  }
}

const rows = [...grades.values()]
  .filter((g) => g.scores.length >= 3)
  .map((g) => {
    const n = g.scores.length;
    const mean = g.scores.reduce((a, b) => a + b, 0) / n;
    const sd = Math.sqrt(g.scores.reduce((a, b) => a + (b - mean) ** 2, 0) / n);
    return { name: g.name, n, mean, sd };
  })
  .sort((a, b) => b.mean - a.mean || b.n - a.n);

const tier = (m) => (m >= 8.6 ? 'S' : m >= 7.2 ? 'A' : m >= 5.6 ? 'B' : m >= 4 ? 'C' : 'D');
const fmt = (r) => `${tier(r.mean)}  ${r.mean.toFixed(1)}  (n=${r.n}, sd=${r.sd.toFixed(1)})  ${r.name}`;

let out = '# Jury Consensus\n\n10 jurors, mean grade per idea (ideas with at least 3 grades).\n\n';
out += '## Top 40\n\n';
out += rows.slice(0, 40).map(fmt).join('\n');
out += '\n\n## Bottom 15\n\n';
out += rows.slice(-15).map(fmt).join('\n');
out += '\n\n## Most divisive (sd, n>=6)\n\n';
out += [...rows]
  .filter((r) => r.n >= 6)
  .sort((a, b) => b.sd - a.sd)
  .slice(0, 10)
  .map(fmt)
  .join('\n');
const counts = {};
for (const r of rows) counts[tier(r.mean)] = (counts[tier(r.mean)] || 0) + 1;
out += `\n\n## Tier counts\n\n${Object.entries(counts).map(([k, v]) => `${k}: ${v}`).join(' · ')} across ${rows.length} ideas\n`;
fs.writeFileSync(path.join(dir, 'consensus.md'), out);
console.log(out);
