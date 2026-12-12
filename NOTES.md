# Pick'Em – what your file contains and what a viewer can show

Source: Steam personal data export, CS2 → "Wyzwanie Pick'Em" tab
(`Społeczność Steam : Counter-Strike 2 : Dane osobiste.html`).

Pipeline: `parse_pickem.js` (HTML → JSON) → `fetch_results.js` (Wikipedia
standings per Major) → `build_viewer.js` (join + render `viewer.html`).
A user-facing walkthrough lives in `GUIDE.md`.

## Per-event data

| Event | Groups | Stage picks | Playoff picks |
|---|---|---|---|
| PGL Singapore 2026 CS2 Major | 281–290 | 3 Swiss stages (10 picks each) | 7 |
| IEM Cologne 2026 CS2 Major | 271–280 | 3 Swiss stages (10 picks each) | 7 |
| StarLadder Budapest 2025 CS2 Major | 261–270 | 3 Swiss stages (10 picks each) | 7 |
| PGL Stockholm 2021 CS:GO Major | 197–205 | 1 stage (9 picks) | 7 |

**Ordering:** lower group ID = earlier. The three Swiss stage groups come first
(Stage 1 < Stage 2 < Stage 3 – confirmed by submission timestamps and by the
team sets in each group), then 7 playoff groups in QF ×4, SF ×2, Final order
(confirmed by the internal bracket consistency of the picks).

Each Swiss stage group holds 10 slots: the empty-index row plus indices 1–9.
Slots 1–2 are 3-0 picks, 3–8 "advance" picks, 9–10 are 0-3 picks
(Stockholm 2021: 9 slots – 1x 3-0, 7x advance, 1x 0-3; TYLOO is the 0-3 pick).
Playoff groups are 7 single picks: 4 quarterfinal winners, 2 semifinal
winners, 1 grand-final winner.

## The board `Score` column

`Score` is the number of completed Pick'Em challenges (coin progress, 0–11),
not the raw count of correct picks: activate the coin, per stage place all
picks + get 5 right, playoffs place all 7 + 2 QF + 1 SF + final. The viewer
shows the snapshots verbatim and labels the ✔ counts as unofficial.

Playoff picks are scored by membership in the round's winners set (the export
has no bracket layout, so QF/SF positions cannot be verified); the grand-final
pick is exact.

## Official data from the Steam Web API

`ICSGOTournaments_730/GetTournamentLayout` (needs a Steam Web API key) was
fetched for Singapore 2026 (event 27) and Cologne 2026 (event 26) →
`layout_27.json`, `layout_26.json`. It confirms:

- Group mapping: 281–283 Stage I–III, 284–287 QFs, 288–289 SFs, 290 Final
  (same pattern for 271–280 at Cologne).
- Slot semantics: indices 0–1 = 3-0, 2–7 = advance (3-1/3-2 only), 8–9 = 0-3.
- Valve's correct-answer sets match the Wikipedia standings exactly.
- `points_per_pick`: Stage I/II/III = 1/2/3, QF = 12, SF = 10, Final = 7.

Older events (Budapest 2025, Stockholm 2021) return an empty result from the
API now, so those keep the Wikipedia-based data.

## What is missing for a complete "past pickem viewer"

- No per-pick correctness: the export has no match results, so hits/misses are
  computed from Wikipedia standings + playoff results (`playoffs.js`).
- The file has no Viewer Pass / coin level / token history.
- Only 4 events are present; earlier Majors are not in this export.
- Group IDs are only names/numbers; the official mapping comes from
  `ICSGOTournaments_730/GetTournamentLayout` (needs a Steam Web API key, not
  included).
- The Stockholm 2021 slot layout (3-0 / 7x advance / 0-3) is confirmed by the
  exporter of that data, not documented by Valve.

## How Valve stores this (from format research)

- Picks are GC account data, not game files: protobuf
  `CMsgGCCStrike15_v2_Predictions { event_id, group_match_team_picks[] }` with
  `GroupMatchTeamPick { sectionid, groupid, index, teamid, itemid }`
  (`cstrike15_gcmessages.proto`). The key-by-key export view is derived from
  this socache.
- `groupid` is resolved per event via the Steam Web API
  `ICSGOTournaments_730/GetTournamentLayout/v1?event=N` (sections → groups →
  team `pickid`s); there is no static public table of group IDs.
- `GetTournamentPredictions` needs the player's Major auth code, so there is
  no public per-user picks API besides the personal-data page.
- Coins are `pickem_trophy` collectibles with only a `tournament_event_id`
  attribute – no per-pick data in inventories.

## Feasible viewer design

1. Parse the export into JSON (`parse_pickem.js` → `pickem.json`).
2. Normalize each group into a stage ticket (`group_picks.js`).
3. Match each stage against results (`fetch_results.js` + `playoffs.js`).
4. Render a timeline per Major with hit/miss per pick and the board
   snapshots (`build_viewer.js` → `viewer.html`).

