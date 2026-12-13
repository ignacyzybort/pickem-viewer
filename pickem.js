#!/usr/bin/env node
// One command from a Steam export to a browsable Pick'Em history.
//
//   node pickem.js [export.html] [--refresh] [--no-open]
//
// - without a path, uses the newest saved personal-data page in Downloads
//   or the current folder (any HTML containing the Pick'Em table)
// - parses it into pickem.json
// - fetches stage standings + playoff brackets for any Major in the export
//   that is not covered yet (searches Wikipedia, verifies by team overlap)
// - builds viewer.html and opens it
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync, spawnSync } = require('child_process');
const { parseExportHtml } = require('./lib/parse_export');
const { findMajor, slug } = require('./majors');
const playoffs = require('./playoffs');
const { searchTitles, fetchWikitext, parseStageStandings, parsePlayoffBracket } = require('./lib/wiki');

const args = process.argv.slice(2);
const explicit = args.find((a) => !a.startsWith('--'));
const refresh = args.includes('--refresh');
const noOpen = args.includes('--no-open');

// --- locate the export ------------------------------------------------------
function findExport() {
  if (explicit) return explicit;
  const dirs = [path.join(os.homedir(), 'Downloads'), process.cwd()];
  const found = [];
  for (const dir of dirs) {
    if (!fs.existsSync(dir)) continue;
    for (const f of fs.readdirSync(dir)) {
      if (!/\.html?$/i.test(f)) continue;
      const full = path.join(dir, f);
      try {
        const head = fs.readFileSync(full, 'utf8').slice(0, 500000);
        if (head.includes('Predictions Group ID')) found.push({ full, mtime: fs.statSync(full).mtimeMs });
      } catch {
        /* unreadable file - skip */
      }
    }
  }
  if (!found.length) return null;
  found.sort((a, b) => b.mtime - a.mtime);
  if (found.length > 1) {
    console.log("Several Pick'Em exports found, using the newest:");
    for (const f of found.slice(0, 5)) console.log(`  ${f.full}`);
  }
  return found[0].full;
}

// --- wikipedia lookup -------------------------------------------------------
const NOISE = /\b(PGL|IEM|BLAST\.tv|StarLadder|ESL|ELEAGUE|MLG|DreamHack|Perfect World|CS2|CS:GO|Major|Championship)\b/gi;

function searchQuery(eventName) {
  const tokens = eventName.replace(NOISE, ' ').replace(/\s+/g, ' ').trim();
  return `${tokens} Counter-Strike Major`;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function autoFetch(ev, resultsPath, playoffsPath, needPlayoffs) {
  const titles = searchTitles(searchQuery(ev.event));
  const myTeams = ev.groups.flatMap((g) => g.picks.map((p) => p.team)).map((t) => t.toLowerCase());
  const myPlayoff = ev.groups
    .filter((g) => g.picks.length === 1)
    .map((g) => g.picks[0].team.toLowerCase());

  let best = null;
  for (const title of titles) {
    await sleep(300);
    const wikitext = fetchWikitext(title);
    if (!wikitext) continue;
    const stages = parseStageStandings(wikitext);
    const overlap = stages
      .flatMap((s) => s.teams.map((t) => t.team.toLowerCase()))
      .filter((t) => myTeams.some((mine) => mine === t || mine.startsWith(t) || t.startsWith(mine))).length;
    if (!best || overlap > best.overlap) best = { title, wikitext, stages, overlap };
  }

  if (!best || best.overlap < 4) {
    console.warn(`  ! no matching Wikipedia article found for ${ev.event}`);
    return false;
  }
  console.log(`  using Wikipedia: ${best.title} (${best.overlap} team matches)`);
  fs.mkdirSync(path.dirname(resultsPath), { recursive: true });
  fs.writeFileSync(resultsPath, JSON.stringify({ title: best.title, stages: best.stages }, null, 2));

  const bracket = needPlayoffs ? parsePlayoffBracket(best.wikitext) : null;
  if (bracket) {
    const hits = [...(bracket.qf || []), ...(bracket.sf || []), bracket.final].filter(
      (t) => t && myPlayoff.some((mine) => mine === t.toLowerCase())
    ).length;
    if (hits >= 1) {
      fs.mkdirSync(path.dirname(playoffsPath), { recursive: true });
      fs.writeFileSync(playoffsPath, JSON.stringify(bracket, null, 2));
      console.log(`  playoff bracket: QF ${bracket.qf.length}, SF ${bracket.sf.length}, final ${bracket.final || '?'}`);
    }
  }
  return true;
}

// --- open the viewer --------------------------------------------------------
function openFile(file) {
  const abs = path.resolve(file);
  if (process.platform === 'darwin') execFileSync('open', [abs], { stdio: 'ignore' });
  else if (process.platform === 'win32') execFileSync('cmd', ['/c', 'start', '', abs], { stdio: 'ignore' });
  else execFileSync('xdg-open', [abs], { stdio: 'ignore' });
}

// --- main -------------------------------------------------------------------
async function main() {
  const htmlPath = findExport();
  if (!htmlPath) {
    console.error(
      "No Pick'Em export found. Open https://steamcommunity.com/my/gcpd/730/?tab=majors in a browser,\n" +
        'save it as HTML (Ctrl/Cmd+S), then run: node pickem.js "your-file.html"'
    );
    process.exit(1);
  }
  console.log(`Using ${htmlPath}`);
  const parsed = parseExportHtml(fs.readFileSync(htmlPath, 'utf8'));
  if (!parsed.events.length) {
    console.error('No Pick\'Em picks found in that file - is it the "Pick\'Em Challenge" tab of your personal data page?');
    process.exit(1);
  }
  fs.writeFileSync('pickem.json', JSON.stringify(parsed, null, 2));
  console.log(`Parsed ${parsed.events.length} Majors -> pickem.json`);

  for (const ev of parsed.events) {
    const major = findMajor(ev.event);
    const resultsPath = major ? major.results : `data/results/results_${slug(ev.event)}.json`;
    const playoffsPath = `data/playoffs/playoffs_${slug(ev.event)}.json`;
    const needPlayoffs = !(major && playoffs[major.id]);
    if (!refresh && fs.existsSync(resultsPath)) continue;
    console.log(`Fetching results for ${ev.event} ...`);
    await autoFetch(ev, resultsPath, playoffsPath, needPlayoffs);
  }

  const r = spawnSync(process.execPath, ['build_viewer.js', 'pickem.json', 'viewer.html'], { stdio: 'inherit' });
  if (r.status !== 0) process.exit(r.status || 1);
  if (!noOpen) openFile('viewer.html');
}

main().catch((e) => {
  console.error(e.message || e);
  process.exit(1);
});
