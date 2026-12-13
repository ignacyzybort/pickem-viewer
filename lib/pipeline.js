// Shared pipeline: Steam export HTML -> pickem.json (+ fetched results) -> viewer.html
const fs = require('fs');
const path = require('path');
const { execFileSync, spawnSync } = require('child_process');
const { parseExportHtml } = require('./parse_export');
const { findMajor, slug } = require('../majors');
const playoffs = require('../playoffs');
const { searchTitles, fetchWikitext, parseStageStandings, parsePlayoffBracket } = require('./wiki');

const NOISE = /\b(PGL|IEM|BLAST\.tv|StarLadder|ESL|ELEAGUE|MLG|DreamHack|Perfect World|CS2|CS:GO|Major|Championship)\b/gi;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function searchQuery(eventName) {
  const tokens = eventName.replace(NOISE, ' ').replace(/\s+/g, ' ').trim();
  return `${tokens} Counter-Strike Major`;
}

// Search Wikipedia for the Major, verify by team overlap with the user's
// own picks, then write standings (+ playoff bracket if needed).
async function autoFetch(ev, resultsPath, playoffsPath, needPlayoffs, log) {
  const titles = searchTitles(searchQuery(ev.event));
  const myTeams = ev.groups.flatMap((g) => g.picks.map((p) => p.team)).map((t) => t.toLowerCase());
  const myPlayoff = ev.groups.filter((g) => g.picks.length === 1).map((g) => g.picks[0].team.toLowerCase());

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
    log(`  ! no matching Wikipedia article found for ${ev.event}`);
    return false;
  }
  log(`  using Wikipedia: ${best.title} (${best.overlap} team matches)`);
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
      log(`  playoff bracket: QF ${bracket.qf.length}, SF ${bracket.sf.length}, final ${bracket.final || '?'}`);
    }
  }
  return true;
}

// Parse the export and make sure every Major has results.
// Callers must run with the repository root as working directory.
async function prepare(htmlText, { refresh = false, log = console.log } = {}) {
  const parsed = parseExportHtml(htmlText);
  if (!parsed.events.length) {
    throw new Error("No Pick'Em picks found in that file - is it the \"Pick'Em Challenge\" tab of your personal data page?");
  }
  fs.writeFileSync('pickem.json', JSON.stringify(parsed, null, 2));
  log(`Parsed ${parsed.events.length} Majors -> pickem.json`);

  for (const ev of parsed.events) {
    const major = findMajor(ev.event);
    const resultsPath = major ? major.results : `data/results/results_${slug(ev.event)}.json`;
    const playoffsPath = `data/playoffs/playoffs_${slug(ev.event)}.json`;
    const needPlayoffs = !(major && playoffs[major.id]);
    if (!refresh && fs.existsSync(resultsPath)) continue;
    log(`Fetching results for ${ev.event} ...`);
    await autoFetch(ev, resultsPath, playoffsPath, needPlayoffs, log);
  }
  return parsed;
}

function buildViewer(log = console.log) {
  const root = path.join(__dirname, '..');
  const r = spawnSync(process.execPath, [path.join(root, 'build_viewer.js'), 'pickem.json', 'viewer.html'], {
    cwd: root,
    encoding: 'utf8',
  });
  for (const line of `${r.stdout || ''}${r.stderr || ''}`.split('\n')) if (line.trim()) log(line.trim());
  return r.status === 0;
}

function openUrl(target) {
  if (process.platform === 'darwin') execFileSync('open', [target], { stdio: 'ignore' });
  else if (process.platform === 'win32') execFileSync('cmd', ['/c', 'start', '', target], { stdio: 'ignore' });
  else execFileSync('xdg-open', [target], { stdio: 'ignore' });
}

module.exports = { prepare, buildViewer, openUrl };
