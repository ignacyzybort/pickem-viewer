// Registry of Counter-Strike Majors with pre-fetched data.
//
// Steam names events differently across exports ("PGL 2021 Stockholm CS:GO
// Major Championship", "PGL Major Stockholm 2021", ...), so events are
// matched on lowercase tokens: every token in `match` must appear in the
// event name.
//
// Only Majors whose Wikipedia stage tables are machine-readable are listed.
// Older Majors (2014-2018) used per-match Pick'Em formats anyway, which this
// viewer does not score.
const majors = [
  { id: 'katowice2019', label: 'IEM Katowice 2019', match: ['katowice', '2019'], results: 'data/results/results_katowice2019.json' },
  { id: 'berlin2019', label: 'StarLadder Berlin 2019', match: ['berlin', '2019'], results: 'data/results/results_berlin2019.json' },
  {
    id: 'stockholm2021',
    label: 'PGL Stockholm 2021',
    match: ['stockholm', '2021'],
    results: 'data/results/results_PGL_Major_Stockholm_2021.json',
  },
  { id: 'antwerp2022', label: 'PGL Antwerp 2022', match: ['antwerp', '2022'], results: 'data/results/results_antwerp2022.json' },
  { id: 'rio2022', label: 'IEM Rio 2022', match: ['rio', '2022'], results: 'data/results/results_rio2022.json' },
  { id: 'paris2023', label: 'BLAST.tv Paris 2023', match: ['paris', '2023'], results: 'data/results/results_paris2023.json' },
  { id: 'copenhagen2024', label: 'PGL Copenhagen 2024', match: ['copenhagen', '2024'], results: 'data/results/results_copenhagen2024.json' },
  { id: 'shanghai2024', label: 'Perfect World Shanghai 2024', match: ['shanghai', '2024'], results: 'data/results/results_shanghai2024.json' },
  { id: 'austin2025', label: 'BLAST.tv Austin 2025', match: ['austin', '2025'], results: 'data/results/results_austin2025.json' },
  {
    id: 'budapest2025',
    label: 'StarLadder Budapest 2025',
    match: ['budapest', '2025'],
    results: 'data/results/results_StarLadder_Budapest_Major_2025.json',
    matches: 'data/matches/budapest2025.json',
  },
  { id: 'cologne2026', label: 'IEM Cologne 2026', match: ['cologne', '2026'], results: 'data/results/results_IEM_Cologne_Major_2026.json', matches: 'data/matches/cologne2026.json' },
  { id: 'singapore2026', label: 'PGL Singapore 2026', match: ['singapore', '2026'], results: 'data/results/results_singapore2026.json', matches: 'data/matches/singapore2026.json' },
];

function findMajor(eventName) {
  const haystack = String(eventName).toLowerCase();
  return majors.find((m) => m.match.every((t) => haystack.includes(t))) || null;
}

function slug(s) {
  return String(s)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

// Turn one stage's final standings into the Pick'Em answer buckets:
// 3-0 teams, 3-1/3-2 teams ("advance") and 0-3 teams.
function bucketsOfStage(stage) {
  const threeZero = stage.teams.filter((t) => t.wins === 3 && t.losses === 0).map((t) => t.team);
  const zeroThree = stage.teams.filter((t) => t.wins === 0 && t.losses === 3).map((t) => t.team);
  const advance = stage.teams.filter((t) => t.wins === 3 && t.losses > 0).map((t) => t.team);
  return { threeZero, advance, zeroThree };
}

module.exports = { majors, findMajor, bucketsOfStage, slug };
