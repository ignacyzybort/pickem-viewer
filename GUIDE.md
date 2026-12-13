# Check your CS2 Major Pick'Em history

This tool takes a Pick'Em export from Steam and turns it into a browsable page:
every Major, every stage, every pick marked as correct or wrong, plus your
playoff bracket and your official board snapshots.

## 1. Get your Pick'Em data from Steam

1. Log in to Steam in a browser.
2. Open <https://steamcommunity.com/my/gcpd/730/?tab=majors> – your personal
   Counter-Strike 2 game data, "Pick'Em Challenge" tab.
3. Save the page: `Cmd+S` on macOS, `Ctrl+S` on Windows/Linux. Choose
   "Webpage, HTML only" (or "Page source"). You get a `.html` file.

On Windows the browser may rename the file because `:` is not allowed in file
names (e.g. `Społeczność Steam _ Counter-Strike 2 _ Dane osobiste.html`) –
use whatever name it actually saved, in quotes.

This file contains your stage picks, playoff picks and your personal
leaderboard rows – nothing else from your account.

## 2. Install Node.js

Node 18 or newer: <https://nodejs.org/> (or `brew install node` on macOS,
`winget install OpenJS.NodeJS.LTS` on Windows).

## 3. Parse the export

Open PowerShell (or Terminal) in the project folder – on Windows, Shift +
right-click inside the folder → "Open PowerShell window here", or:

```powershell
cd "$HOME\Downloads\pickem-viewer-main"
```

Then run everything with one command:

```sh
node pickem.js "Dane osobiste.html"
```

...or skip the terminal: double-click `PickEm.command` (macOS) or `pickem.cmd`
(Windows). A page opens in your browser with a drop zone – drag the saved HTML
onto it. (On macOS, the first launch may need right-click → Open.)

Any file name works; quotes are only needed for spaces. If you leave out the
file, `pickem.js` uses the newest saved Pick'Em page in Downloads. It:

1. finds the Pick'Em tables by their headers (English and Polish exports work),
2. writes `pickem.json` with the events, picks, leaderboard and souvenirs,
3. fetches standings + playoff brackets for Majors that are not covered yet
   (matches the Wikipedia article by team overlap with your own picks),
4. builds `viewer.html` and opens it.

Flags: `--refresh` re-fetches results, `--no-open` just builds.

## 4. Open the viewer

`pickem.js` opens it automatically; otherwise:

- Windows: `start viewer.html`
- macOS: `open viewer.html`
- Linux: `xdg-open viewer.html`

`viewer.html` is self-contained (no server, no assets). Toggle "only misses",
switch themes, expand stages.

## 4b. Manual steps (advanced)

The steps below are what `pickem.js` automates:

```sh
node parse_pickem.js "Dane osobiste.html" pickem.json
node build_viewer.js pickem.json viewer.html
```

## 5. (Optional) Add results for a Major that is not covered yet

Stage standings come from Wikipedia. Fetch the page's standings table:

```sh
node fetch_results.js PGL_Major_Singapore_2026 data/results/results_singapore2026.json
```

Then add an entry to the registry in `majors.js` (city + year tokens, results
file). Playoff winners can be extracted from the bracket template:

```sh
node fetch_playoffs.js PGL_Major_Singapore_2026
```

and pasted into `playoffs.js` under the same Major id. Unmapped Majors still
render – their picks just show as `?` instead of ✔/✘.

## 6. (Optional) Official stage names and points

Valve's tournament layout gives the official group → stage mapping and the
`points_per_pick` values. You need a Steam Web API key
(<https://steamcommunity.com/dev/apikey>):

```sh
curl "https://api.steampowered.com/ICSGOTournaments_730/GetTournamentLayout/v1/?key=KEY&event=27" -o data/layouts/layout_27.json
```

Every `layout_<id>.json` in `data/layouts/` is picked up automatically and matched
by event name. Only recent events are served by the API.

## Notes and limits

- Pick'Em history exists only for Majors you played; older Majors from the
  CS:GO era may use a different slot layout (Stockholm 2021: 1x 3-0,
  7x advance, 1x 0-3).
- The board `Score` is the number of completed coin challenges (0–11), not the
  raw number of correct picks.
- The ✔ counts are computed from published results; Valve has no public
  per-user scoring endpoint.
