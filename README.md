# pickem-viewer

Browse your **CS2 / CS:GO Major Pick'Em history** from a Steam personal-data export:
every Major, every Swiss stage, every pick marked ✔ or ✘, your playoff bracket,
board snapshots and souvenirs.

## Features

- Every Major renders as its own viewer-pass ticket: accent colors, emblem silhouette
  (hex, diamond, shield...), ticket pattern, souvenir coin
  (bronze/silver/gold/diamond when known), organizer tag and year watermark
- Animated story mode: a full-screen canvas story per Major - stage-by-stage reveals, story "moments" (the wasted pick, the bold call, the one that got away), you vs a simulated field vs perfect, a cross-Major epilogue, and one-click video export (WebM/MP4)
- Self-contained HTML output: dark/light theme, "only misses" filter,
  animated stage bars, playoff brackets and board-score sparklines
- Scores picks against real Major standings: 3-0, advance (only 3-1/3-2 count),
  0-3, and "wasted" picks are distinguished
- Official stage names and point values via Valve's `GetTournamentLayout`
- One command (or a double-click app) from export to viewer


## Demo

`sample/` contains an anonymized, synthetic dataset (no personal data), so you can
preview the app without exporting anything:

```sh
node build_viewer.js sample/pickem.sample.json sample/viewer.sample.html
open sample/viewer.sample.html
```

## Use your own history

1. Log in to Steam and open <https://steamcommunity.com/my/gcpd/730/?tab=majors>.
2. Save the page as HTML (`Cmd+S` / `Ctrl+S`).
3. Open the app:
   - **macOS:** double-click `PickEm.app` (first launch: right-click → Open).
   - **Windows:** download `pickem-viewer.exe` from the latest
     [Actions build](../../actions/workflows/build.yml) artifact (or build it
     yourself with the workflow), then double-click it.
   - **No bundle / terminal:** `node pickem.js "Dane osobiste.html"`, or
     double-click `PickEm.command` (macOS) / `pickem.cmd` (Windows).

Then drag the saved HTML into the page that opens. Either way the app parses
your picks, fetches results for any Major not covered yet, builds `viewer.html`
and opens it. `--refresh` re-fetches, `--no-open` skips opening.

Results and playoff brackets are already included for every Major from 2019 to 2026,
matched by city + year. The manual steps (adding a new Major, fetching official
layouts with a Steam Web API key) are in [GUIDE.md](GUIDE.md).

## Repository layout

```
PickEm.app          double-click app bundle (macOS)
PickEm.command      double-click launcher (macOS, terminal window)
pickem.cmd          double-click launcher (Windows)
.github/workflows/  builds pickem-viewer.exe on a Windows runner
ui.js               local drag-and-drop web UI
pickem.js           one command: export -> results -> viewer.html (auto-detect)
parse_pickem.js     Steam HTML export -> pickem.json
group_picks.js      stage groups -> readable tickets (CLI)
fetch_results.js    Wikipedia standings -> data/results/*.json
fetch_playoffs.js   Wikipedia bracket -> QF/SF/final winners
lib/                shared parsing (Steam export, Wikipedia)
majors.js           Major registry (city + year matching) + bucket helper
playoffs.js         verified playoff winners per Major
build_viewer.js     joins everything -> viewer.html
make_sample.js      real export -> anonymized demo dataset
data/results/       Swiss-stage standings, 12 Majors (2019-2026)
data/layouts/       Valve tournament layouts (official names + point values)
sample/             anonymized demo input + generated demo viewer
assets/             app icon source (icon.html) + rendered PNG
GUIDE.md            step-by-step instructions
NOTES.md            format findings and limitations
```

## Prefetched Majors

Katowice 2019, Berlin 2019, Stockholm 2021, Antwerp 2022, Rio 2022, Paris 2023,
Copenhagen 2024, Shanghai 2024, Austin 2025, Budapest 2025, Cologne 2026,
Singapore 2026.

Not covered: 2014-2018 Majors, which used per-match Pick'Em formats this viewer
does not score.

## Data sources

- Stage standings: Wikipedia / Liquipedia
- Playoff brackets: Wikipedia (extracted, cross-checked where possible)
- Tournament layouts: Valve's Steam Web API (`ICSGOTournaments_730`)
- Souvenir and board data: your own Steam export

## Privacy

Your export (`pickem.json`, `viewer.html`) is gitignored and stays local.
Only the synthetic sample and public tournament data are committed.

## Notes

- The CS:GO stage format used since Katowice 2019 (1x 3-0, 7x advance, 1x 0-3) and the CS2
  format (2x 3-0, 6x advance, 2x 0-3) are both handled.
- The board `Score` is the number of completed coin challenges (0-11), not the
  raw count of correct picks.
- The ✔ counts are computed from published results; Valve has no public
  per-user scoring endpoint.
