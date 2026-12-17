{
const $ = i => document.getElementById(i);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const PARTY = ['', '#ffc94a', '#7aa7ff', '#ff9ed8', '#b6f06a'];
let lobby = null, sel = null;

const STATES = { offline: 'Waiting for VALORANT', idle: 'In menus', pregame: 'Agent select', ingame: 'In match', error: 'Reconnecting…' };

function card(p) {
  const name = p.hidden ? `<span class="hid">Hidden name</span>` : `${esc(p.name || '…')}<em>#${esc(p.tag || '')}</em>`;
  const party = p.partyNo ? `<span class="pt" style="background:${PARTY[p.partyNo] || '#ccc'}">Party ${p.partyNo}</span>` : '';
  const stats = p.loading ? `<span class="load">Loading stats…</span>`
    : p.error && p.kd == null ? `<span class="load">Stats unavailable</span>`
    : [(p.wr ?? p.seasonWr) != null && `<span><b>${p.wr ?? p.seasonWr}%</b> ${p.statsMode === 'Deathmatch' ? 'top 3' : 'WR'}</span>`,
       p.kd != null && `<span><b>${p.kd}</b> K/D</span>`,
       p.hs != null && `<span><b>${p.hs}%</b> HS</span>`,
       p.kpg != null && `<span><b>${p.kpg}</b> kills/game</span>`,
       p.level != null && `<span>Lvl ${p.level}</span>`].filter(Boolean).join('');
  const form = p.recent.slice().reverse().map(r => `<i class="${r.w ? 'W' : 'L'}"></i>`).join('');
  return `<div class="p${p.me ? ' me' : ''}${sel === p.puuid ? ' sel' : ''}" data-id="${esc(p.puuid)}">
   <div class="ag${p.locked ? '' : ' pick'}" style="background:${esc(p.agent.color)}">${esc(p.agent.name[0])}</div>
   <div><div class="nm">${name}${party}</div>
    <div class="st">${stats}<span>${esc(p.agent.name)}</span></div>
    <div class="tags">${p.tags.map(t => `<span class="tag ${esc(t[1])}">${esc(t[0])}</span>`).join('')}</div></div>
   <div class="rk"><b>${esc(p.rank)}</b><span>${p.rr != null ? p.rr + ' RR' : ''}</span><div class="form">${form}</div></div></div>`;
}

function detail(p) {
  if (!p) return '';
  const rrCol = p.recent.some(r => r.rr != null), ffa = p.statsMode === 'Deathmatch';
  const who = p.hidden ? `Hidden player (${esc(p.agent.name)})` : `${esc(p.name)}#${esc(p.tag)}`;
  return `<h3>${who}</h3>
   <div class="st">${esc(p.rank)}${p.rr != null ? ' · ' + p.rr + ' RR' : ''}${p.peak ? ' · peak ' + esc(p.peak) : ''}${p.seasonGames != null ? ' · ' + p.seasonGames + ' games this act' : ''}${p.adr != null ? ' · ' + p.adr + ' ADR' : ''}${p.kpg != null ? ' · ' + p.kpg + ' kills per game' : ''}</div>
   ${p.statsMode && lobby.mode !== p.statsMode ? `<div class="st">Stats are from their recent ${esc(p.statsMode)} games${lobby.mode === 'Custom' ? '' : `, since they have no recent ${esc(lobby.mode)} games`}.</div>` : ''}
   <div class="dg"><div><div class="st" style="margin-bottom:6px">Agent pool (last ${p.recent.length}${p.statsMode ? ' ' + esc(p.statsMode) : ''} games)</div>
    <div class="pool">${p.pool.map(x => `<div><span>${esc(x.name)}</span><div class="bar"><i style="width:${x.pct}%;background:${esc(x.color)}"></i></div><span>${x.pct}%</span></div>`).join('') || '<span class="load">No recent competitive games</span>'}</div></div>
   <div><table><thead><tr><th>Result</th><th>Agent</th><th>Map</th><th>KDA</th>${rrCol ? '<th>RR</th>' : ''}</tr></thead><tbody>
    ${p.recent.map(r => `<tr><td class="${r.w ? 'w' : 'l'}">${ffa ? '' : r.w ? 'Win ' : 'Loss '}${esc(r.score)}</td><td>${esc(r.agent)}</td><td>${esc(r.map)}</td><td>${r.k}/${r.d}/${r.a}</td>${rrCol ? `<td class="${r.rr > 0 ? 'w' : 'l'}">${r.rr == null ? '' : (r.rr > 0 ? '+' : '') + r.rr}</td>` : ''}</tr>`).join('')}
   </tbody></table></div></div>`;
}

function render() {
  if (!lobby) return;
  $('msg').hidden = true; $('lobby').hidden = false;
  $('state').textContent = (lobby.sample ? 'Sample lobby · ' : '') + STATES[lobby.state];
  $('meta').innerHTML = [`Map <b>${esc(lobby.map)}</b>`, `Mode <b>${esc(lobby.mode)}</b>`, lobby.lobbyAvg && `Lobby avg <b>${esc(lobby.lobbyAvg)}</b>`,
    lobby.threat && `Biggest threat <b>${esc(lobby.threat.hidden ? lobby.threat.agent.name : lobby.threat.name)}</b> (${lobby.threat.kd} K/D)`]
    .filter(Boolean).map(x => `<span>${x}</span>`).join('');
  const hasEnemy = lobby.enemy.length > 0;
  $('sb').hidden = !hasEnemy;
  $('ha').textContent = lobby.ffa ? 'Players' : 'Your team';
  document.querySelector('.teams').classList.toggle('ffa', !!lobby.ffa);
  $('odds').hidden = lobby.winChance == null;
  if (lobby.winChance != null) {
    $('oa').textContent = lobby.winChance + '% win'; $('ob').textContent = (100 - lobby.winChance) + '%';
    $('ba').style.width = lobby.winChance + '%';
  }
  $('ta').innerHTML = lobby.ally.map(card).join('');
  $('tb').innerHTML = hasEnemy ? lobby.enemy.map(card).join('') : '';
  const all = [...lobby.ally, ...lobby.enemy];
  $('det').innerHTML = detail(all.find(p => p.puuid === sel));
}

document.addEventListener('click', e => {
  const c = e.target.closest('.p'); if (!c) return;
  sel = sel === c.dataset.id ? null : c.dataset.id; render();
});
$('x').addEventListener('click', () => window.scout.hide());
$('ct').addEventListener('click', () => window.scout.clickThrough(true));

window.scout.on('lobby', m => {
  if (!lobby || lobby.matchId !== m.matchId || lobby.state !== m.state) sel = null;
  lobby = m; render();
});
window.scout.on('status', s => {
  $('state').textContent = STATES[s.state] || s.state;
  if (s.state !== 'error') { lobby = null; $('lobby').hidden = true; $('msg').hidden = false;
    $('msg').textContent = s.state === 'offline' ? 'Waiting for VALORANT… Start the game and this fills in at agent select.' : 'In menus. The lobby appears at agent select.'; }
});
window.scout.on('clickthrough', on => {
  $('ct').classList.toggle('on', on);
  $('ct').textContent = on ? 'Locked (Ctrl+Shift+X)' : 'Lock';
});
window.scout.ready();
}
