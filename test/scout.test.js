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
  console.log('ok', { winChance: m.winChance, map: m.map, mode: m.mode, threat: m.threat.name, smurfTags: smurf.tags.map(t => t[0]) });
})().catch(e => { console.error(e); process.exit(1); });
