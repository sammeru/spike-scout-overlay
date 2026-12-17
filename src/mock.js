// Sample lobbies for `npm run mock` (also mock:tdm, mock:dm), so the overlay
// can be checked without the game.
const { tierName, tagsFor, modeOf } = require('./scout');
const AG = [['Jett', '#9ad7f0'], ['Omen', '#8c7cff'], ['Sova', '#7fb0ff'], ['Killjoy', '#ffe066'], ['Skye', '#8fe3a0'],
  ['Reyna', '#c78cf2'], ['Viper', '#7ee08a'], ['Fade', '#8b8fa8'], ['Cypher', '#cfd3dc'], ['Raze', '#ffa35c'],
  ['Neon', '#6fb7ff'], ['Phoenix', '#ff8a5c'], ['Clove', '#ff9ed8'], ['Gekko', '#b6f06a']];
const MAPS = ['Ascent', 'Bind', 'Haven', 'Lotus', 'Sunset'];
const NAMES = ['Nova', 'Kairo', 'sleepyfox', 'Vexx', 'Juno', 'drift', 'Halcyon', 'Rook', 'Sable', 'Kestrel', 'Tempo', 'Orrin', 'Lumi', 'Quill'];

function mockLobby(q = 'competitive') {
  const mode = modeOf(q === 'tdm' ? 'hurm' : q === 'dm' ? 'deathmatch' : q);
  const n = mode.ffa ? 14 : 10;
  let seed = 7; const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const ps = AG.slice(0, n).map((a, i) => {
    const tier = 17 + Math.floor(r() * 6), kd = +(0.8 + r() * 0.7).toFixed(2), smurf = i === 6;
    const recent = Array.from({ length: 5 }, () => {
      const w = r() < .55, k = Math.round(mode.ffa ? 18 + r() * 22 : mode.rounds ? 10 + r() * 14 : 20 + r() * 25);
      const score = mode.ffa ? `#${1 + Math.floor(r() * 14)} of 14` : mode.rounds ? (w ? '13-' + Math.floor(r() * 12) : Math.floor(r() * 12) + '-13') : '';
      return { w: mode.ffa ? +score.slice(1).split(' ')[0] <= 3 : w, agent: a[0], map: MAPS[Math.floor(r() * 5)], score, k, d: Math.round(k / kd), a: Math.round(r() * 9), rr: mode.ranked ? (w ? 18 : -16) : null };
    });
    const p = {
      puuid: 'p' + i, me: i === 0, ally: mode.ffa || i < 5, name: i === 7 ? null : NAMES[i], tag: i === 7 ? null : 'EUW', hidden: i === 7,
      agent: { name: a[0], color: a[1] }, locked: true, level: smurf ? 22 : 80 + Math.floor(r() * 300),
      tier, rank: tierName(tier), rr: Math.floor(r() * 100), peak: tierName(tier + 1),
      seasonGames: smurf ? 18 : 60 + Math.floor(r() * 90), seasonWr: smurf ? 72 : 45 + Math.floor(r() * 15),
      kd: smurf ? 1.52 : kd, hs: smurf ? 31 : 16 + Math.floor(r() * 12),
      adr: mode.rounds ? Math.round(110 + kd * 40) : null,
      kpg: mode.rounds ? null : Math.round(recent.reduce((s, x) => s + x.k, 0) / 5),
      recent, statsMode: mode.label,
      pool: [{ name: a[0], color: a[1], n: 4, pct: 80 }, { name: AG[(i + 3) % n][0], color: AG[(i + 3) % n][1], n: 1, pct: 20 }],
      partyNo: mode.ffa ? null : i === 1 || i === 2 ? 1 : i === 8 || i === 9 ? 2 : null, loading: false, tags: []
    };
    p.wr = mode.ranked ? p.seasonWr : Math.round(100 * recent.filter(x => x.w).length / 5);
    return p;
  });
  for (const p of ps) p.tags = tagsFor(p, 19);
  const ally = ps.filter(p => p.ally), enemy = ps.filter(p => !p.ally);
  if (mode.ffa) ally.sort((a, b) => b.me - a.me || b.kd - a.kd);
  const threat = (mode.ffa ? ps.filter(p => !p.me) : enemy).slice().sort((a, b) => b.kd - a.kd)[0];
  return { state: 'ingame', matchId: 'mock-' + q, map: 'Ascent', mode: mode.label, ffa: !!mode.ffa, lobbyAvg: tierName(19),
    winChance: mode.odds ? 46 : null, threat, ally, enemy, sample: true };
}
module.exports = { mockLobby };
