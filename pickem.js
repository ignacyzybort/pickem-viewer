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
const { prepare, buildViewer, openUrl } = require('./lib/pipeline');

const args = process.argv.slice(2);
let explicit = args.find((a) => !a.startsWith('--'));
const refresh = args.includes('--refresh');
const noOpen = args.includes('--no-open');

// Resolve the export path before switching to the repository root.
if (explicit) explicit = path.resolve(explicit);
const startDir = process.cwd();
process.chdir(__dirname);

function findExport() {
  const dirs = [path.join(os.homedir(), 'Downloads'), startDir];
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

async function main() {
  const htmlPath = explicit || findExport();
  if (!htmlPath) {
    console.error(
      "No Pick'Em export found. Open https://steamcommunity.com/my/gcpd/730/?tab=majors in a browser,\n" +
        'save it as HTML (Ctrl/Cmd+S), then run: node pickem.js "your-file.html"'
    );
    process.exit(1);
  }
  console.log(`Using ${htmlPath}`);
  await prepare(fs.readFileSync(htmlPath, 'utf8'), { refresh });
  if (!buildViewer()) process.exit(1);
  if (!noOpen) openUrl(path.resolve('viewer.html'));
}

main().catch((e) => {
  console.error(e.message || e);
  process.exit(1);
});
