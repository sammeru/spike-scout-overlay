// Turns raw Riot data into the lobby the overlay shows: ranks, recent form,
// K/D, headshot %, agent pool, tags and an estimated win chance.

const TIERS = ['Unranked', 'Unused', 'Unused', 'Iron 1', 'Iron 2', 'Iron 3', 'Bronze 1', 'Bronze 2', 'Bronze 3',
  'Silver 1', 'Silver 2', 'Silver 3', 'Gold 1', 'Gold 2', 'Gold 3', 'Platinum 1', 'Platinum 2', 'Platinum 3',
  'Diamond 1', 'Diamond 2', 'Diamond 3', 'Ascendant 1', 'Ascendant 2', 'Ascendant 3',
  'Immortal 1', 'Immortal 2', 'Immortal 3', 'Radiant'];
const tierName = t => TIERS[t] || 'Unranked';

const RECENT = 5;          // match details fetched per player (keeps us under rate limits)
const CONCURRENCY = 3;

// Agent / map names. Falls back to ids if the public asset API is unreachable.
let STATIC = null;
async function loadStatic() {
  if (STATIC) return STATIC;
  STATIC = { agents: {}, maps: {} };
  try {
    const [a, m] = await Promise.all([
      fetch('https://valorant-api.com/v1/agents?isPlayableCharacter=true').then(r => r.json()),
      fetch('https://valorant-api.com/v1/maps').then(r => r.json())
    ]);
    for (const x of a.data) STATIC.agents[x.uuid.toLowerCase()] = { name: x.displayName, color: '#' + (x.backgroundGradientColors?.[0] || '8b8fa8ff').slice(0, 6) };
    for (const x of m.data) STATIC.maps[x.mapUrl] = x.displayName;
  } catch { /* names fall back below */ }
  return STATIC;
}
const agentOf = id => (id && STATIC.agents[id.toLowerCase()]) || { name: id ? 'Agent' : 'Picking…', color: '#8b8fa8' };
const mapOf = url => STATIC.maps[url] || (url || '').split('/').pop() || 'Unknown';

// How each queue is scouted.
//   rounds: round-based, so ADR and round scores make sense (else kills per game)
//   odds:   show a win chance
//   ffa:    everyone against everyone
//   ranked: the act rank and win rate describe this mode
const MODES = {
  competitive: { label: 'Competitive', rounds: true, odds: true, ranked: true },
  premier: { label: 'Premier', rounds: true, odds: true },
  unrated: { label: 'Unrated', rounds: true, odds: true },
  swiftplay: { label: 'Swiftplay', rounds: true, odds: true },
  spikerush: { label: 'Spike Rush', rounds: true, odds: true },
  newmap: { label: 'New map', rounds: true, odds: true },
  hurm: { label: 'Team Deathmatch' },
  ggteam: { label: 'Escalation' },
  deathmatch: { label: 'Deathmatch', ffa: true }
};
function modeOf(q, modeId) {
  if (q && MODES[q]) return { queue: q, ...MODES[q] };
  if (q) return { queue: q, label: q, rounds: true };
  const custom = /Bomb/.test(modeId || '');
  return { queue: null, label: custom ? 'Custom' : (modeId || '').split('/').slice(-2, -1)[0] || 'Match', rounds: custom, odds: custom };
}

async function pool(items, n, fn) {
  const q = [...items];
  await Promise.all(Array.from({ length: n }, async () => { while (q.length) await fn(q.shift()); }));
}

function parseParty(presences) {
  const out = {};
  for (const p of presences) {
    try {
      const priv = JSON.parse(Buffer.from(p.private || '', 'base64').toString('utf8'));
      const id = priv.partyId || priv.partyPresenceData?.partyId;
      if (id) out[p.puuid] = id;
    } catch { /* not a valorant presence */ }
  }
  return out;
}

function statsFrom(puuid, matches, mode = { rounds: true }) {
  let k = 0, d = 0, a = 0, dmg = 0, rounds = 0, hs = 0, shots = 0, wins = 0;
  const recent = [], agents = {};
  for (const { det, upd } of matches) {
    const me = det.players.find(p => p.subject === puuid);
    if (!me) continue;
    // Free-for-all: place by kills; a top-3 finish counts as a good game.
    const place = mode.ffa ? 1 + det.players.filter(p => (p.stats?.kills || 0) > (me.stats?.kills || 0)).length : null;
    const won = mode.ffa ? place <= 3 : !!det.teams?.find(t => t.teamId === me.teamId)?.won;
    const s = me.stats || {};
    k += s.kills || 0; d += s.deaths || 0; a += s.assists || 0; rounds += s.roundsPlayed || 0;
    wins += won;
    for (const r of det.roundResults || []) for (const ps of r.playerStats || []) {
      if (ps.subject !== puuid) continue;
      for (const x of ps.damage || []) {
        dmg += x.damage || 0; hs += x.headshots || 0;
        shots += (x.headshots || 0) + (x.bodyshots || 0) + (x.legshots || 0);
      }
    }
    const ag = agentOf(me.characterId);
    agents[ag.name] = agents[ag.name] || { name: ag.name, color: ag.color, n: 0 };
    agents[ag.name].n++;
    const mine = det.teams?.find(t => t.teamId === me.teamId), them = det.teams?.find(t => t.teamId !== me.teamId);
    recent.push({
      w: won, agent: ag.name, map: mapOf(det.matchInfo?.mapId),
      score: mode.ffa ? `#${place} of ${det.players.length}` : mode.rounds && mine && them ? `${mine.roundsWon}-${them.roundsWon}` : '',
      k: s.kills || 0, d: s.deaths || 0, a: s.assists || 0, rr: upd?.RankedRatingEarned ?? null
    });
  }
  const n = recent.length;
  return {
    games: n, kd: n ? +(k / Math.max(1, d)).toFixed(2) : null,
    hs: shots ? Math.round(100 * hs / shots) : null,
    adr: mode.rounds && rounds ? Math.round(dmg / rounds) : null,
    kpg: !mode.rounds && n ? Math.round(k / n) : null,
    recentWr: n ? Math.round(100 * wins / n) : null,
    recent,
    pool: Object.values(agents).sort((x, y) => y.n - x.n).map(x => ({ ...x, pct: Math.round(100 * x.n / n) }))
  };
}

function tagsFor(p, lobbyAvg) {
  const t = [];
  const lowLevel = p.level != null && p.level < 40;
  if ((lowLevel && (p.kd >= 1.3 || p.hs >= 27)) || (p.seasonGames && p.seasonGames < 25 && p.seasonWr >= 65 && p.kd >= 1.2))
    t.push(['Smurf suspect', 'warn']);
  let streak = 0;
  const ffa = p.statsMode === 'Deathmatch';
  for (const r of p.recent) { if (r.w === p.recent[0]?.w) streak++; else break; }
  if (!ffa && p.recent[0]?.w && streak >= 3) t.push([`${streak} win streak`, 'hot']);
  if (!ffa && p.recent[0] && !p.recent[0].w && streak >= 3) t.push([`${streak} loss streak, tilt risk`, 'cold']);
  if (p.pool[0]?.pct >= 80 && p.recent.length >= 4) t.push([`One-trick ${p.pool[0].name}`, '']);
  if (p.hs >= 28) t.push(['Headshot machine', 'hot']);
  if (p.tier && lobbyAvg && p.tier >= lobbyAvg + 3) t.push(['Above lobby rank', '']);
  if (p.level >= 300) t.push(['Veteran', '']);
  return t;
}

const power = T => T.reduce((s, p) => s + (p.tier || 12) * 1.2 + ((p.seasonWr ?? 50) - 50) * .25 + ((p.kd ?? 1) - 1) * 6 + (p.tags.some(t => t[0] === 'Smurf suspect') ? 3 : 0), 0);

// Builds a lobby and calls onUpdate as each player's stats arrive.
async function scout(riot, state, raw, onUpdate) {
  await loadStatic();
  const me = riot.s.puuid;
  const list = state === 'pregame'
    ? raw.AllyTeam.Players.map(p => ({ ...p, TeamID: raw.AllyTeam.TeamID }))
    : raw.Players;
  const myTeam = list.find(p => p.Subject === me)?.TeamID;
  const mode = modeOf(raw.MatchmakingData?.QueueID || raw.QueueID, raw.ModeID);

  const [names, content, presences] = await Promise.all([
    riot.names(list.map(p => p.Subject)).catch(() => []),
    riot.content().catch(() => null),
    riot.presences()
  ]);
  const season = content?.Seasons?.find(s => s.Type === 'act' && s.IsActive)?.ID;
  const parties = parseParty(presences);
  const myParty = parties[me];

  const players = list.map(p => {
    const n = names.find(x => x.Subject === p.Subject) || {};
    const id = p.PlayerIdentity || {};
    const inMyParty = p.Subject === me || (myParty && parties[p.Subject] === myParty);
    // Respect "hide my name": incognito players outside your party stay anonymous.
    const hidden = !!id.Incognito && !inMyParty;
    return {
      puuid: p.Subject, me: p.Subject === me, ally: mode.ffa || p.TeamID === myTeam,
      name: hidden ? null : n.GameName, tag: hidden ? null : n.TagLine, hidden,
      agent: agentOf(p.CharacterID), locked: state !== 'pregame' || p.CharacterSelectionState === 'locked',
      level: id.HideAccountLevel ? null : id.AccountLevel ?? null,
      party: parties[p.Subject] || null,
      tier: null, rank: '…', rr: null, peak: null, seasonWr: null, seasonGames: null,
      kd: null, hs: null, adr: null, kpg: null, wr: null, statsMode: null, recent: [], pool: [], tags: [], loading: true
    };
  });

  // Party labels: only groups of 2+ inside this lobby.
  const counts = {};
  for (const p of players) if (p.party) counts[p.party] = (counts[p.party] || 0) + 1;
  const partyIds = Object.keys(counts).filter(k => counts[k] > 1);
  for (const p of players) p.partyNo = partyIds.includes(p.party) ? partyIds.indexOf(p.party) + 1 : null;

  const model = {
    state, matchId: raw.ID || raw.MatchID, map: mapOf(raw.MapID),
    mode: mode.label, ffa: !!mode.ffa,
    ally: players.filter(p => p.ally), enemy: players.filter(p => !p.ally)
  };
  const finish = () => {
    const ranked = players.filter(p => p.tier);
    const avg = ranked.length ? Math.round(ranked.reduce((s, p) => s + p.tier, 0) / ranked.length) : null;
    model.lobbyAvg = avg ? tierName(avg) : null;
    for (const p of players) if (!p.loading) p.tags = tagsFor(p, avg);
    model.winChance = mode.odds && model.enemy.length
      ? Math.round(100 / (1 + Math.exp(-(power(model.ally) - power(model.enemy)) / 14))) : null;
    const done = players.filter(p => (mode.ffa ? !p.me : !p.ally) && p.kd != null);
    if (mode.ffa) model.ally.sort((a, b) => b.me - a.me || (b.kd ?? -1) - (a.kd ?? -1));
    model.threat = done.sort((a, b) => b.kd - a.kd)[0] || null;
    onUpdate(JSON.parse(JSON.stringify(model)));
  };
  finish();

  const cache = scout.cache || (scout.cache = new Map());
  const detail = id => {
    if (!cache.has(id)) cache.set(id, riot.matchDetails(id).catch(e => { cache.delete(id); throw e; }));
    return cache.get(id);
  };

  await pool(players, CONCURRENCY, async p => {
    try {
      const mmr = await riot.mmr(p.puuid).catch(() => null);
      const latest = mmr?.LatestCompetitiveUpdate;
      const seasons = mmr?.QueueSkills?.competitive?.SeasonalInfoBySeasonID || {};
      const cur = season && seasons[season];
      p.tier = cur?.CompetitiveTier ?? (latest?.SeasonID === season ? latest?.TierAfterUpdate : 0) ?? 0;
      p.rr = cur?.RankedRating ?? latest?.RankedRatingAfterUpdate ?? null;
      p.rank = tierName(p.tier);
      p.seasonGames = cur?.NumberOfGames ?? null;
      p.seasonWr = cur?.NumberOfGames ? Math.round(100 * cur.NumberOfWins / cur.NumberOfGames) : null;
      const peak = Math.max(0, ...Object.values(seasons).flatMap(s => Object.keys(s.WinsByTier || {}).map(Number)));
      p.peak = peak ? tierName(peak) : null;

      // Recent games in this match's mode; competitive for custom games, or
      // when the player has none in this mode.
      const comp = async () => ((await riot.compUpdates(p.puuid, 10).catch(() => null))?.Matches || []).map(u => ({ id: u.MatchID, upd: u }));
      let games = [], from = MODES.competitive, fromQ = 'competitive';
      if (mode.queue && mode.queue !== 'competitive') {
        games = ((await riot.history(p.puuid, mode.queue, 10).catch(() => null))?.History || []).map(h => ({ id: h.MatchID }));
        if (games.length) { from = mode; fromQ = mode.queue; }
      }
      if (!games.length) games = await comp();
      const mats = [];
      for (const g of games.slice(0, RECENT)) {
        try { mats.push({ det: await detail(g.id), upd: g.upd }); } catch { /* skip one bad match */ }
      }
      Object.assign(p, statsFrom(p.puuid, mats, from));
      p.statsMode = from.label;
      p.wr = from.ranked && fromQ === mode.queue ? p.seasonWr : p.recentWr;
    } catch (e) { p.error = String(e.message || e); }
    p.loading = false;
    finish();
  });
  return model;
}

module.exports = { scout, agentOf, modeOf, tierName, statsFrom, tagsFor, parseParty };
