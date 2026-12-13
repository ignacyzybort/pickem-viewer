// Parses the CS2 "Personal Data" page exported from Steam Community
// (community.steamcommunity.com/my/gcpd/730/?tab=majors) into structured data.

const strip = (s) =>
  s
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#0*39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .trim();

// Take the table whose header row contains all of the given labels.
function tableWithHeaders(html, headers) {
  const tables = [...html.matchAll(/<table[^>]*>([\s\S]*?)<\/table>/g)].map((m) => m[1]);
  for (const t of tables) {
    const ths = [...t.matchAll(/<th[^>]*>([\s\S]*?)<\/th>/g)].map((m) => strip(m[1]));
    if (headers.every((h) => ths.includes(h))) return { table: t, headers: ths };
  }
  return null;
}

function rows(table) {
  return [...table.matchAll(/<tr>([\s\S]*?)<\/tr>/g)]
    .map((m) => [...m[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((c) => strip(c[1])))
    .filter((cells) => cells.length > 0);
}

// Steam mixes straight and curly apostrophes depending on locale/encoding.
const norm = (s) => s.replace(/\u2019/g, "'").replace(/\s+/g, ' ').trim();
const headerIs = (h, want) => norm(h).toLowerCase() === norm(want).toLowerCase();
const findCol = (headers, want) => headers.findIndex((h) => headerIs(h, want));

// html -> { events, leaderboard, souvenirs }
function parseExportHtml(html) {
  // --- Pick'Em predictions ---------------------------------------------
  const picksFound = tableWithHeaders(html, ['Tournament Event', 'Predictions Group ID']);
  let events = [];
  if (picksFound) {
    const { headers } = picksFound;
    const idx = {
      event: findCol(headers, 'Tournament Event'),
      group: findCol(headers, 'Predictions Group ID'),
      index: findCol(headers, 'Predictions Group Index'),
      team: findCol(headers, "Pick'Em Prediction"),
      submitted: findCol(headers, 'Submitted'),
      itemId: findCol(headers, 'Item ID'),
    };
    const rowsAll = rows(picksFound.table);

    const byEvent = new Map();
    for (const r of rowsAll) {
      const ev = r[idx.event];
      if (!byEvent.has(ev)) byEvent.set(ev, new Map());
      const groups = byEvent.get(ev);
      const gid = r[idx.group];
      if (!groups.has(gid)) groups.set(gid, []);
      const rawIndex = r[idx.index];
      groups.get(gid).push({
        index: rawIndex && rawIndex.trim() !== '' ? Number(rawIndex) : null,
        team: r[idx.team],
        submitted: r[idx.submitted],
        itemId: r[idx.itemId],
      });
    }

    events = [...byEvent.entries()].map(([name, groups]) => ({
      event: name,
      groups: [...groups.entries()]
        .sort((a, b) => Number(a[0]) - Number(b[0]))
        .map(([groupId, picks]) => ({ groupId: Number(groupId), picks })),
    }));
  }

  // --- Leaderboard (personal pickem points) ------------------------------
  const lbFound = tableWithHeaders(html, ['Leaderboard', 'Updated', 'Score']);
  const leaderboard = lbFound
    ? rows(lbFound.table).map((r) => ({ board: r[0], updated: r[1], score: Number(r[2]) }))
    : [];

  // --- Souvenirs ---------------------------------------------------------
  const svFound = tableWithHeaders(html, ['Souvenir Drop Earned', 'Item ID']);
  const souvenirs = svFound ? rows(svFound.table).map((r) => ({ item: r[0], itemId: r[1] })) : [];

  return { events, leaderboard, souvenirs };
}

module.exports = { parseExportHtml };
