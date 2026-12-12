// Shared Major metadata and standings helpers.

// Event name -> file with Swiss-stage standings (fetched from Wikipedia by
// fetch_results.js). Unmapped events still render, just without ✔/✘ marks.
const resultsFor = {
  'PGL Singapore 2026 CS2 Major Championship': 'results_singapore2026.json',
  'IEM Cologne 2026 CS2 Major Championship': 'results_IEM_Cologne_Major_2026.json',
  'StarLadder Budapest 2025 CS2 Major Championship': 'results_StarLadder_Budapest_Major_2025.json',
  'PGL 2021 Stockholm CS:GO Major Championship': 'results_PGL_Major_Stockholm_2021.json',
};

// Turn one stage's final standings into the Pick'Em answer buckets:
// 3-0 teams, 3-1/3-2 teams ("advance") and 0-3 teams.
function bucketsOfStage(stage) {
  const threeZero = stage.teams.filter((t) => t.wins === 3 && t.losses === 0).map((t) => t.team);
  const zeroThree = stage.teams.filter((t) => t.wins === 0 && t.losses === 3).map((t) => t.team);
  const advance = stage.teams.filter((t) => t.wins === 3 && t.losses > 0).map((t) => t.team);
  return { threeZero, advance, zeroThree };
}

module.exports = { resultsFor, bucketsOfStage };
