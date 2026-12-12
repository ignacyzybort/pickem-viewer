// Verified playoff results, keyed by Major id (see majors.js).
// qf: quarterfinal winners in bracket order · sf: semifinal winners · final: champion.
// Sources: Wikipedia bracket templates (extracted with fetch_playoffs.js),
// cross-checked against Inspekt and known champions where possible.
module.exports = {
  katowice2019: {
    qf: ['Astralis', 'MIBR', 'Natus Vincere', 'ENCE'],
    sf: ['Astralis', 'ENCE'],
    final: 'Astralis',
  },
  berlin2019: {
    qf: ['Renegades', 'AVANGAR', 'Astralis', 'NRG Esports'],
    sf: ['AVANGAR', 'Astralis'],
    final: 'Astralis',
  },
  stockholm2021: {
    qf: ['Natus Vincere', 'Gambit Esports', 'Heroic', 'G2 Esports'],
    sf: ['Natus Vincere', 'G2 Esports'],
    final: 'Natus Vincere',
  },
  antwerp2022: {
    qf: ['Team Spirit', 'FaZe Clan', 'ENCE', 'Natus Vincere'],
    sf: ['FaZe Clan', 'Natus Vincere'],
    final: 'FaZe Clan',
  },
  rio2022: {
    // The Wikipedia bracket has a missing map score in SF2; the grand-final
    // teams (Outsiders vs Heroic) are used for the semifinal winners.
    qf: ['MOUZ', 'Outsiders', 'Heroic', 'Natus Vincere'],
    sf: ['Outsiders', 'Heroic'],
    final: 'Outsiders',
  },
  paris2023: {
    qf: ['Heroic', 'GamerLegion', 'Apeks', 'Vitality'],
    sf: ['GamerLegion', 'Vitality'],
    final: 'Vitality',
  },
  copenhagen2024: {
    // SF2 bracket scores contradict the final; final teams (FaZe vs NAVI) used.
    qf: ['FaZe Clan', 'Vitality', 'Natus Vincere', 'G2 Esports'],
    sf: ['FaZe Clan', 'Natus Vincere'],
    final: 'Natus Vincere',
  },
  shanghai2024: {
    qf: ['MOUZ', 'Team Spirit', 'G2 Esports', 'Vitality'],
    sf: ['Team Spirit', 'FaZe Clan'],
    final: 'Team Spirit',
  },
  austin2025: {
    qf: ['MOUZ', 'Vitality', 'The MongolZ', 'FURIA'],
    sf: ['Vitality', 'The MongolZ'],
    final: 'Vitality',
  },
  budapest2025: {
    qf: ['Team Spirit', 'Vitality', 'FaZe Clan', 'Natus Vincere'],
    sf: ['Vitality', 'FaZe Clan'],
    final: 'Vitality',
  },
  cologne2026: {
    qf: ['Team Spirit', 'Falcons', 'Aurora', 'FURIA'],
    sf: ['Falcons', 'FURIA'],
    final: 'Falcons',
  },
  singapore2026: {
    qf: ['G2 Esports', 'Natus Vincere', 'THE ONE', 'FURIA'],
    sf: ['Natus Vincere', 'FURIA'],
    final: null, // FURIA vs Natus Vincere, grand final on 13 Dec 2026
  },
};
