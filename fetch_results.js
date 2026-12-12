#!/usr/bin/env node
// Fetches the wikitext of a Wikipedia article and extracts the Swiss standings
// tables ({{#invoke:Sports table}}) into JSON: per stage, each team's wins/losses.
//
// Usage: node fetch_results.js <Wikipedia page title> [out.json]
//   e.g. node fetch_results.js PGL_Major_Singapore_2026
const fs = require('fs');

// [[A|B]] -> B, [[A]] -> A, drop templates like {{efn|...}} and {{N/a}}.
function cleanWikiName(s) {
  return s
    .replace(/\{\{[^{}]*\}\}/g, '')
    .replace(/\[\[([^\]|]*)\|([^\]]*)\]\]/g, '$2')
    .replace(/\[\[([^\]]*)\]\]/g, '$1')
    .replace(/'''?/g, '')
    .trim();
}

const title = process.argv[2];
const out = process.argv[3];
if (!title) {
  console.error('usage: node fetch_results.js <Wikipedia page title> [out.json]');
  process.exit(1);
}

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

async function main() {
  // Fetch through curl: Node's fetch can fail TLS verification behind
  // system proxies / corporate roots on macOS.
  const url = `https://en.wikipedia.org/w/api.php?action=parse&page=${encodeURIComponent(
    title
  )}&prop=wikitext&format=json&formatversion=2`;
  const { execFileSync } = require('child_process');
  const raw = execFileSync('curl', ['-s', '-A', 'pickem-viewer/1.0', url], { maxBuffer: 64 * 1024 * 1024 });
  const json = JSON.parse(raw.toString());
  const wikitext = json.parse.wikitext;
  fs.writeFileSync(`.cache_${title.replace(/[^\w.-]+/g, '_')}.wikitext`, wikitext);

  // The standings blocks are {{#invoke:Sports table|main|...}} templates.
  const blocks = [];
  let i = 0;
  while ((i = wikitext.indexOf('{{#invoke:Sports table', i)) !== -1) {
    let depth = 0;
    let j = i;
    for (; j < wikitext.length; j++) {
      if (wikitext.startsWith('{{', j)) { depth++; j++; }
      else if (wikitext.startsWith('}}', j)) { depth--; j++; if (depth === 0) break; }
    }
    blocks.push(wikitext.slice(i, j));
    i = j;
  }

  // Section name = the "== Stage N ==" heading preceding each block.
  const stageForPos = (pos) => {
    const before = wikitext.slice(0, pos);
    const m = [...before.matchAll(/^==+ *(.*?) *==+$/gm)].pop();
    return m ? m[1].replace(/\[\[|\]\]/g, '') : null;
  };

  const stages = [];
  let pos = 0;
  for (const block of blocks) {
    pos = wikitext.indexOf(block, pos);
    const params = {};
    // Split on "|" only at top level (outside [[...]] and {{...}}), since
    // values like [[FaZe Clan|FaZe]] contain pipes.
    let depthSquare = 0;
    let depthCurly = 0;
    let chunk = '';
    const chunks = [];
    for (let k = 1; k < block.length; k++) {
      const two = block.slice(k, k + 2);
      if (two === '[[') { depthSquare++; chunk += two; k++; continue; }
      if (two === ']]') { depthSquare--; chunk += two; k++; continue; }
      if (two === '{{') { depthCurly++; chunk += two; k++; continue; }
      if (two === '}}') { depthCurly--; chunk += two; k++; continue; }
      if (block[k] === '|' && depthSquare === 0 && depthCurly === 0) {
        chunks.push(chunk);
        chunk = '';
        continue;
      }
      chunk += block[k];
    }
    for (const c of chunks) {
      const eq = c.indexOf('=');
      if (eq === -1) continue;
      params[c.slice(0, eq).trim()] = c.slice(eq + 1).trim();
    }
    const teams = [];
    for (let n = 1; params[`team${n}`]; n++) {
      const key = params[`team${n}`];
      const label = cleanWikiName(params[`name_${key}`] || key);
      teams.push({ team: label, wins: Number(params[`win_${key}`]), losses: Number(params[`loss_${key}`]) });
    }
    stages.push({ section: stageForPos(pos), teams });
  }

  if (!stages.length) stages.push(...parseRecordTables(wikitext));

  const result = { title, stages };
  if (out) fs.writeFileSync(out, JSON.stringify(result, null, 2));

  for (const s of stages) {
    console.log(`\n## ${s.section}  (${s.teams.length} teams)`);
    const byRecord = {};
    for (const t of s.teams) (byRecord[`${t.wins}-${t.losses}`] ||= []).push(t.team);
    for (const [rec, list] of Object.entries(byRecord).sort().reverse()) console.log(`  ${rec}: ${list.join(', ')}`);
  }
}

main().catch((e) => {
  console.error(e.message || e);
  process.exit(1);
});
