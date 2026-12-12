#!/usr/bin/env node
// Normalizes the raw Pick'Em rows from pickem.json into readable stage tickets.
//
// Background (see NOTES.md): Steam stores picks as GC protobuf entries
// (CMsgGCCStrike15_v2_Predictions.GroupMatchTeamPick: groupid, index, teamid).
// A Swiss stage is one group with index "" + slots 1..9, in the order
// 2x 3-0, 6x advance, 2x 0-3 (CS2, 2024/2025/2026 Majors).
// The playoffs are 7 single-pick groups, ordered QF x4, SF x2, grand final.
// For CS:GO Majors since 2019 (Katowice first) the stage group has 9 slots:
// 1x 3-0, 7x advance, 1x 0-3.
//
// Ordering: lower group IDs are earlier. Steam creates the Swiss stage groups
// first (Stage 1 < Stage 2 < Stage 3) and the playoff groups after them.
//
// Usage: node group_picks.js [pickem.json]
const fs = require('fs');

const data = JSON.parse(fs.readFileSync(process.argv[2] || 'pickem.json', 'utf8'));

for (const ev of data.events) {
  console.log(`\n# ${ev.event}`);
  const stages = [];
  const playoffPicks = [];

  for (const g of ev.groups) {
    const indexed = g.picks.filter((p) => p.index !== null).sort((a, b) => a.index - b.index);
    const empty = g.picks.filter((p) => p.index === null);

    if (indexed.length >= 8) {
      // Stage ticket: Steam's "" slot first, then slots 1..n.
      // CS2 (10 slots): 2x 3-0, 6x advance, 2x 0-3.
      // CS:GO 2019-2023 (9 slots): 1x 3-0, 7x advance, 1x 0-3.
      const ordered = [...empty, ...indexed].map((p) => p.team);
      const isCsgo = ordered.length === 9;
      stages.push({
        groupId: g.groupId,
        submitted: g.picks[0].submitted,
        ...(isCsgo
          ? { threeZero: ordered.slice(0, 1), advance: ordered.slice(1, 8), zeroThree: ordered.slice(8, 9) }
          : {
              threeZero: ordered.slice(0, 2),
              advance: ordered.slice(2, 8),
              zeroThree: ordered.slice(8, 10),
            }),
      });
    } else if (empty.length === 1) {
      playoffPicks.push({ groupId: g.groupId, team: empty[0].team, submitted: empty[0].submitted });
    }
  }

  stages.forEach((s, i) => {
    const label = `stage${i > 0 ? ' ' + (i + 1) : ''}`;
    const base = `  ${label} (group ${s.groupId}, ${s.submitted}):`;
    console.log(`${base} 3-0=[${s.threeZero}] advance=[${s.advance}] 0-3=[${s.zeroThree}]`);
  });

  if (playoffPicks.length) {
    const labels = ['QF', 'QF', 'QF', 'QF', 'SF', 'SF', 'Final'];
    const parts = playoffPicks.map((p, i) => `${labels[i] || 'pick' + i}: ${p.team}`);
    console.log(`  playoffs: ${parts.join(', ')}`);
  }
}
