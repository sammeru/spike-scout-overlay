// Runs scout() against canned Riot API responses (shapes as the real endpoints return them).
const assert = require('assert');
const { scout } = require('../src/scout');

const ids = Array.from({ length: 10 }, (_, i) => 'puuid-' + i);
const SEASON = 'season-act';
const core = {
  MatchID: 'm-live', MapID: '/Game/Maps/Ascent/Ascent', ModeID: '/Game/GameModes/Bomb/BombGameMode.BombGameMode_C',
  Players: ids.map((s, i) => ({ Subject: s, TeamID: i < 5 ? 'Blue' : 'Red', CharacterID: 'agent-' + i,
    PlayerIdentity: { Incognito: i === 7, AccountLevel: i === 6 ? 20 : 150, HideAccountLevel: false } }))
};
function details(mid, who) {
  return {
    matchInfo: { matchId: mid, mapId: '/Game/Maps/Bonsai/Bonsai' },
    players: [{ subject: who, teamId: 'Blue', characterId: 'agent-1', stats: { kills: 20, deaths: 10, assists: 4, roundsPlayed: 20 } }],
    teams: [{ teamId: 'Blue', won: true, roundsWon: 13 }, { teamId: 'Red', won: false, roundsWon: 7 }],
    roundResults: [{ playerStats: [{ subject: who, damage: [{ damage: 3000, headshots: 30, bodyshots: 60, legshots: 10 }] }] }]
  };
}
let calls = 0;
const riot = {
  s: { puuid: 'puuid-0' },
  names: async l => l.map(s => ({ Subject: s, GameName: 'Name' + s.slice(-1), TagLine: 'EUW' })),
  content: async () => ({ Seasons: [{ ID: SEASON, Type: 'act', IsActive: true }] }),
  presences: async () => ['puuid-0', 'puuid-1', 'puuid-7'].map(p => ({ puuid: p, private: Buffer.from(JSON.stringify({ partyId: p === 'puuid-7' ? 'x' : 'party-A' })).toString('base64') })),
  mmr: async p => ({ LatestCompetitiveUpdate: { SeasonID: SEASON, TierAfterUpdate: 18 }, QueueSkills: { competitive: { SeasonalInfoBySeasonID: { [SEASON]: { CompetitiveTier: p === 'puuid-6' ? 21 : 18, RankedRating: 40, NumberOfGames: p === 'puuid-6' ? 15 : 80, NumberOfWins: p === 'puuid-6' ? 12 : 40, WinsByTier: { 18: 3, 19: 1 } } } } } }),
  compUpdates: async p => ({ Matches: [1, 2, 3, 4, 5, 6].map(n => ({ MatchID: `${p}-g${n}`, RankedRatingEarned: 20 })) }),
  matchDetails: async id => { calls++; return details(id, id.split('-g')[0]); }
};

(async () => {
  let updates = 0;
  const m = await scout(riot, 'ingame', core, () => updates++);
  assert.equal(m.ally.length, 5); assert.equal(m.enemy.length, 5);
  const me = m.ally[0];
  assert.equal(me.rank, 'Diamond 1'); assert.equal(me.kd, 2); assert.equal(me.hs, 30); assert.equal(me.adr, 150);
  assert.equal(me.recent.length, 5); assert.equal(me.recent[0].score, '13-7'); assert.equal(me.seasonWr, 50);
  assert.equal(me.peak, 'Diamond 2');
  assert.equal(m.ally[1].partyNo, 1, 'party detected'); assert.equal(m.ally[2].partyNo, null);
  const hidden = m.enemy.find(p => p.puuid === 'puuid-7');
  assert.ok(hidden.hidden && hidden.name == null, 'incognito enemy stays anonymous');
  const smurf = m.enemy.find(p => p.puuid === 'puuid-6');
  assert.ok(smurf.tags.some(t => t[0] === 'Smurf suspect'), 'smurf tag');
  assert.ok(m.ally[0].tags.some(t => t[0] === '5 win streak'));
  assert.equal(calls, 50); assert.equal(updates, 11);
  assert.ok(m.winChance > 0 && m.winChance < 100);

  // Team deathmatch: stats from TDM history; player 3 has none, so falls back to competitive.
  scout.cache = new Map();
  const tdmRiot = { ...riot,
    history: async (p, q) => { assert.equal(q, 'hurm'); return { History: p === 'puuid-3' ? [] : [1, 2, 3, 4, 5].map(n => ({ MatchID: `${p}-t${n}` })) }; },
    matchDetails: async id => { const d = details(id, id.split(/-[gt]\d/)[0]); if (id.includes('-t')) d.matchInfo.queueID = 'hurm'; return d; } };
  const tdm = await scout(tdmRiot, 'ingame', { ...core, MatchmakingData: { QueueID: 'hurm' } }, () => {});
  assert.equal(tdm.mode, 'Team Deathmatch'); assert.equal(tdm.winChance, null);
  assert.equal(tdm.ally[0].statsMode, 'Team Deathmatch'); assert.equal(tdm.ally[0].adr, null); assert.equal(tdm.ally[0].kpg, 20);
  assert.equal(tdm.ally[0].recent[0].score, ''); assert.equal(tdm.ally[0].wr, 100);
  const fb = tdm.ally.find(p => p.puuid === 'puuid-3');
  assert.equal(fb.statsMode, 'Competitive'); assert.equal(fb.adr, 150);

  // Deathmatch: one list, placement by kills, no win chance.
  scout.cache = new Map();
  const dmCore = { ...core, MatchmakingData: { QueueID: 'deathmatch' }, Players: core.Players.map(p => ({ ...p, TeamID: p.Subject })) };
  const dmRiot = { ...riot,
    history: async p => ({ History: [{ MatchID: `${p}-d1` }] }),
    matchDetails: async id => { const who = id.split('-d')[0]; const d = details(id, who);
      d.players.push({ subject: 'other-a', teamId: 'other-a', stats: { kills: 25 } }, { subject: 'other-b', teamId: 'other-b', stats: { kills: 5 } });
      d.players[0].teamId = who; d.teams = []; return d; } };
  const dm = await scout(dmRiot, 'ingame', dmCore, () => {});
  assert.equal(dm.ffa, true); assert.equal(dm.ally.length, 10); assert.equal(dm.enemy.length, 0);
  assert.equal(dm.ally[0].me, true); assert.equal(dm.winChance, null);
  assert.equal(dm.ally[0].recent[0].score, '#2 of 3'); assert.equal(dm.ally[0].recent[0].w, true); assert.ok(!dm.ally[0].tags.some(t => /streak/.test(t[0])));
  assert.ok(dm.threat && !dm.threat.me);

  console.log('ok', { winChance: m.winChance, map: m.map, mode: m.mode, threat: m.threat.name, smurfTags: smurf.tags.map(t => t[0]) });
})().catch(e => { console.error(e); process.exit(1); });
