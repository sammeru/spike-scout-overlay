// Sample lobby for `npm run mock`, so the overlay can be checked without the game.
const { tierName, tagsFor } = require('./scout');
const AG = [['Jett', '#9ad7f0'], ['Omen', '#8c7cff'], ['Sova', '#7fb0ff'], ['Killjoy', '#ffe066'], ['Skye', '#8fe3a0'],
  ['Reyna', '#c78cf2'], ['Viper', '#7ee08a'], ['Fade', '#8b8fa8'], ['Cypher', '#cfd3dc'], ['Raze', '#ffa35c']];
const MAPS = ['Ascent', 'Bind', 'Haven', 'Lotus', 'Sunset'];
const NAMES = ['Nova', 'Kairo', 'sleepyfox', 'Vexx', 'Juno', 'drift', 'Halcyon', 'Rook', 'Sable', 'Kestrel'];
function mockLobby() {
  let seed = 7; const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const ps = AG.map((a, i) => {
    const tier = 17 + Math.floor(r() * 6), kd = +(0.8 + r() * 0.7).toFixed(2);
    const recent = Array.from({ length: 5 }, () => { const w = r() < .55; return { w, agent: a[0], map: MAPS[Math.floor(r() * 5)], score: w ? '13-' + Math.floor(r() * 12) : Math.floor(r() * 12) + '-13', k: Math.round(10 + r() * 14), d: Math.round(10 + r() * 8), a: Math.round(r() * 9), rr: w ? 18 : -16 }; });
    const p = {
      puuid: 'p' + i, me: i === 0, ally: i < 5, name: i === 7 ? null : NAMES[i], tag: i === 7 ? null : 'EUW', hidden: i === 7,
      agent: { name: a[0], color: a[1] }, locked: true, level: i === 6 ? 22 : 80 + Math.floor(r() * 300),
      tier, rank: tierName(tier), rr: Math.floor(r() * 100), peak: tierName(tier + 1),
      seasonGames: i === 6 ? 18 : 60 + Math.floor(r() * 90), seasonWr: i === 6 ? 72 : 45 + Math.floor(r() * 15),
      kd: i === 6 ? 1.52 : kd, hs: i === 6 ? 31 : 16 + Math.floor(r() * 12), adr: Math.round(110 + kd * 40),
      recent, pool: [{ name: a[0], color: a[1], n: 4, pct: 80 }, { name: AG[(i + 3) % 10][0], color: AG[(i + 3) % 10][1], n: 1, pct: 20 }],
      partyNo: i === 1 || i === 2 ? 1 : i === 8 || i === 9 ? 2 : null, loading: false, tags: []
    };
    return p;
  });
  for (const p of ps) p.tags = tagsFor(p, 19);
  const ally = ps.slice(0, 5), enemy = ps.slice(5);
  return { state: 'ingame', map: 'Ascent', mode: 'Competitive', lobbyAvg: tierName(19), winChance: 46, threat: enemy[1], ally, enemy, sample: true };
}
module.exports = { mockLobby };
