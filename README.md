# pickem-viewer

Browse your **CS2 / CS:GO Major Pick'Em history** from a Steam personal-data export:
every Major, every Swiss stage, every pick marked ✔ or ✘, your playoff bracket,
your board snapshots and your souvenirs.

Demo output: `viewer.sample.html` (open it locally: `open viewer.sample.html`)

## Features

- Parses the Pick'Em tables out of Steam's personal-data HTML (`parse_pickem.js`)
- Scores picks against real Major standings and playoff results
- Marks "wasted" picks (a 3-0 team picked to *advance* doesn't count)
- Official stage names and point values via Valve's `GetTournamentLayout` (optional)
- Self-contained HTML output: dark/light theme, "only misses" filter, animated bracket

## Try it with the demo data

`pickem.sample.json` is an anonymized, synthetic dataset (no personal data), so you
can preview the app without exporting anything:

```sh
node build_viewer.js pickem.sample.json viewer.sample.html
open viewer.sample.html
```

## Use your own history

1. Log in to Steam and open <https://steamcommunity.com/my/gcpd/730/?tab=majors>.
2. Save the page as HTML (`Cmd+S` / `Ctrl+S`).
3. Run:

```sh
node parse_pickem.js "Dane osobiste.html" pickem.json
node build_viewer.js pickem.json viewer.html
open viewer.html
```

Full walkthrough (including adding results for a new Major and fetching layouts
with a Steam Web API key) is in [GUIDE.md](GUIDE.md).

## Files

| File | Role |
|---|---|
| `parse_pickem.js` | Steam HTML export → `pickem.json` |
| `group_picks.js` | Stage groups → readable tickets (CLI) |
| `fetch_results.js` | Wikipedia standings → `results_*.json` |
| `majors.js` | Event → results file map + bucket helper |
| `playoffs.js` | Verified playoff (QF/SF/final) winners |
| `build_viewer.js` | Joins everything → `viewer.html` |
| `make_sample.js` | Real export → anonymized demo dataset |
| `layout_*.json` | Valve tournament layouts (optional, official names/points) |
| `results_*.json` | Swiss-stage standings per Major |

## Prefetched Majors

Standings and playoff results are already included for:
Stockholm 2021, Antwerp 2022, Rio 2022, Shanghai 2024, Budapest 2025,
Cologne 2026 and Singapore 2026. Events are matched by city + year, so
different Steam name spellings still resolve.

Not covered: 2014-2018 Majors (per-match Pick'Em formats the viewer doesn't
score) and Majors whose Wikipedia tables are not machine-readable
(e.g. Katowice/Berlin 2019, Paris 2023, Copenhagen 2024).

## Data sources

- Stage standings: Wikipedia / Liquipedia
- Tournament layouts: Valve's Steam Web API (`ICSGOTournaments_730`)
- Souvenir and board data: your own Steam export

## Privacy

Your export (`pickem.json`, `viewer.html`) is gitignored and stays local.
Only the synthetic `pickem.sample.json` and public tournament data are committed.

## Notes

- Pick'Em history exists only for Majors you played; the CS:GO 2021 stage format
  (1x 3-0, 7x advance, 1x 0-3) is handled separately.
- The board `Score` is the number of completed coin challenges (0–11), not the raw
  count of correct picks.
- The ✔ counts are computed from published results; Valve has no public per-user
  scoring endpoint.
