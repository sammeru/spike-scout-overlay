// Talks to the Riot Client running on this PC (local API) and to Riot's
// game services with the tokens the client hands out. Read-only: nothing
// here changes game state or touches the game process.
const fs = require('fs');
const path = require('path');
const https = require('https');

// Standard client-platform header the Riot Client itself sends.
const CLIENT_PLATFORM = Buffer.from(JSON.stringify({
  platformType: 'PC', platformOS: 'Windows',
  platformOSVersion: '10.0.19042.1.256.64bit', platformChipset: 'Unknown'
})).toString('base64');

const LOCALAPPDATA = process.env.LOCALAPPDATA || '';
const LOCKFILE = path.join(LOCALAPPDATA, 'Riot Games', 'Riot Client', 'Config', 'lockfile');
const SHOOTER_LOG = path.join(LOCALAPPDATA, 'VALORANT', 'Saved', 'Logs', 'ShooterGame.log');

const sleep = ms => new Promise(r => setTimeout(r, ms));

// The local client uses a self-signed certificate on 127.0.0.1 only.
const localAgent = new https.Agent({ rejectUnauthorized: false });

function readLockfile() {
  try {
    const [name, pid, port, password, protocol] = fs.readFileSync(LOCKFILE, 'utf8').split(':');
    return { name, pid, port, password, protocol };
  } catch { return null; }
}

function localGet(lock, p) {
  return new Promise((resolve, reject) => {
    const req = https.request({
      host: '127.0.0.1', port: lock.port, path: p, method: 'GET', agent: localAgent,
      headers: { Authorization: 'Basic ' + Buffer.from('riot:' + lock.password).toString('base64') },
      timeout: 5000
    }, res => {
      let body = '';
      res.on('data', d => body += d);
      res.on('end', () => {
        if (res.statusCode >= 400) return reject(new Error(`local ${p} -> ${res.statusCode}`));
        try { resolve(JSON.parse(body)); } catch { resolve(null); }
      });
    });
    req.on('timeout', () => req.destroy(new Error('local timeout')));
    req.on('error', reject);
    req.end();
  });
}

function versionFromLog() {
  try {
    const m = fs.readFileSync(SHOOTER_LOG, 'utf8').match(/CI server version: (\S+)/);
    return m && m[1];
  } catch { return null; }
}

// deployment from launch args -> [glz region, shard]
const REGIONS = { na: ['na', 'na'], latam: ['latam', 'na'], br: ['br', 'na'], eu: ['eu', 'eu'], ap: ['ap', 'ap'], kr: ['kr', 'kr'], pbe: ['na', 'pbe'] };

class Riot {
  constructor() { this.s = null; }

  // Returns null while the Riot Client / VALORANT isn't running.
  async connect() {
    const lock = readLockfile();
    if (!lock) return null;
    const ent = await localGet(lock, '/entitlements/v1/token');
    const sessions = await localGet(lock, '/product-session/v1/external-sessions');
    const val = Object.values(sessions || {}).find(x => x.productId === 'valorant');
    if (!val) return null;
    const args = val.launchConfiguration?.arguments || [];
    const dep = (args.find(a => a.startsWith('-ares-deployment=')) || '').split('=')[1] || 'na';
    const [region, shard] = REGIONS[dep] || REGIONS.na;
    this.s = {
      lock, puuid: ent.subject, region, shard,
      headers: {
        Authorization: 'Bearer ' + ent.accessToken,
        'X-Riot-Entitlements-JWT': ent.token,
        'X-Riot-ClientPlatform': CLIENT_PLATFORM,
        'X-Riot-ClientVersion': versionFromLog() || val.version || ''
      }
    };
    return this.s;
  }

  get glz() { return `https://glz-${this.s.region}-1.${this.s.shard}.a.pvp.net`; }
  get pd() { return `https://pd.${this.s.shard}.a.pvp.net`; }
  get shared() { return `https://shared.${this.s.shard}.a.pvp.net`; }

  // Remote call with 429 back-off and one token refresh on 400/401.
  async req(url, opts = {}, tries = 4) {
    const res = await fetch(url, { ...opts, headers: { ...this.s.headers, ...(opts.headers || {}) } });
    if (res.status === 429 && tries > 0) {
      await sleep((+res.headers.get('retry-after') || 3) * 1000);
      return this.req(url, opts, tries - 1);
    }
    if ((res.status === 400 || res.status === 401) && tries > 0) {
      const body = await res.text();
      if (/token|auth|expired/i.test(body)) { await this.connect(); return this.req(url, opts, tries - 1); }
      throw Object.assign(new Error(`${res.status} ${url}`), { status: res.status });
    }
    if (!res.ok) throw Object.assign(new Error(`${res.status} ${url}`), { status: res.status });
    return res.status === 204 ? null : res.json();
  }

  local(p) { return localGet(this.s.lock, p); }

  async pregameMatch() {
    const { MatchID } = await this.req(`${this.glz}/pregame/v1/players/${this.s.puuid}`);
    return this.req(`${this.glz}/pregame/v1/matches/${MatchID}`);
  }
  async coreMatch() {
    const { MatchID } = await this.req(`${this.glz}/core-game/v1/players/${this.s.puuid}`);
    return this.req(`${this.glz}/core-game/v1/matches/${MatchID}`);
  }
  names(puuids) {
    return this.req(`${this.pd}/name-service/v2/players`, {
      method: 'PUT', body: JSON.stringify(puuids), headers: { 'Content-Type': 'application/json' }
    });
  }
  mmr(puuid) { return this.req(`${this.pd}/mmr/v1/players/${puuid}`); }
  compUpdates(puuid, n = 10) {
    return this.req(`${this.pd}/mmr/v1/players/${puuid}/competitiveupdates?startIndex=0&endIndex=${n}&queue=competitive`);
  }
  history(puuid, queue, n = 10) {
    return this.req(`${this.pd}/match-history/v1/history/${puuid}?startIndex=0&endIndex=${n}&queue=${queue}`);
  }
  matchDetails(id) { return this.req(`${this.pd}/match-details/v1/matches/${id}`); }
  content() { return this.req(`${this.shared}/content-service/v3/content`); }
  async presences() {
    try { return (await this.local('/chat/v4/presences')).presences || []; } catch { return []; }
  }
}

module.exports = { Riot, readLockfile };
