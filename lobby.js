'use strict';
// Gorlas lobby logic: player names, public rooms 1-9, private 4-digit rooms, map voting, the infection game, and
// relaying player positions. It knows nothing about the network library, so it can be tested with fake sockets.

const economy = require('./economy');
const CATALOG = require('./catalog.json');

const MAX_PLAYERS = 10;                       // per room
const PUBLIC_ROOMS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];
const ALL_MAPS = ['Forest', 'Caves', 'Monk.co', 'Canyon', 'Beach', 'Backrooms'];
const NAME_RE = /^[A-Z0-9]{3,12}$/;
const TOKEN_RE = /^[A-Za-z0-9_-]{16,64}$/;
const RESERVED = new Set(['GORLAS', 'ADMIN', 'MOD', 'MODERATOR', 'OWNER', 'STAFF', 'SYSTEM', 'GUEST']);
const MIN_STATE_GAP_MS = 40;                  // max ~25 position updates per second per player
const MAX_MSGS_PER_SEC = 60;                  // more than this and the connection is dropped
const CLAIMS_PER_HOUR = 20;                   // name attempts per IP address
const TAG_COOLDOWN_MS = 300;                  // one tag per infected player per 0.3 s
const TAG_MAX_DIST = 2.5;                     // meters between the tagger's hands and the target (generous for lag)

// store = { nameOfToken(token), ownerOfName(name), claim(name, token), walletOf(token), saveWallet(token, wallet) }
// options = { minPlayers, lobbyMs, gameMs, resultMs, random }
function createLobby(store, now = () => Date.now(), options = {}) {
  const O = { minPlayers: 2, lobbyMs: 30000, fastMs: 5000, countdownMs: 5000, gameMs: 300000, resultMs: 6000, random: Math.random, ...options };
  const rooms = new Map();     // room code -> room
  const byToken = new Map();   // token -> connected client
  const claimLog = new Map();  // ip -> timestamps of recent name attempts
  let nextId = 1;

  const send = (c, obj) => { try { c.sock.send(JSON.stringify(obj)); } catch (e) { /* socket already gone */ } };
  const fail = (c, error) => send(c, { t: 'error', error });
  const broadcast = (room, obj) => { const msg = JSON.stringify(obj); for (const o of room.members.values()) { try { o.sock.send(msg); } catch (e) { /* ignore */ } } };

  // ----- rooms -----
  function pickMaps() {
    const pool = [...ALL_MAPS], out = [];
    while (out.length < 3) out.push(pool.splice(Math.floor(O.random() * pool.length), 1)[0]);
    return out;
  }
  const newRoom = (code) => ({ code, members: new Map(), phase: 'lobby', offered: pickMaps(), votes: new Map(), countdownEnd: null, fast: false, lastBroadcast: 0, game: null, resultEnd: 0 });
  function counts(room) { const c = [0, 0, 0]; for (const s of room.votes.values()) c[s]++; return c; }
  const secsLeft = (room) => (room.countdownEnd == null ? null : Math.max(0, Math.ceil((room.countdownEnd - now()) / 1000)));
  const lobbyInfo = (room, extra = {}) => ({
    t: 'lobby', offered: room.offered, counts: counts(room), secs: secsLeft(room),
    total: Math.round(O.lobbyMs / 1000), players: room.members.size, min: O.minPlayers, ...extra,
  });

  // A map has a majority when more than half of the players in the room voted for it.
  function hasMajority(room) { return Math.max(...counts(room)) * 2 > room.members.size; }

  // The countdown to the next game runs while enough players are in the lobby.
  // When a majority picks a map, it jumps to a short countdown and that map is played.
  function updateCountdown(room) {
    if (room.phase !== 'lobby') return;
    const t = now();
    if (hasMajority(room)) {
      room.fast = true;
      if (room.countdownEnd == null || room.countdownEnd > t + O.fastMs) room.countdownEnd = t + O.fastMs;
    } else {
      if (room.fast) { room.fast = false; room.countdownEnd = null; }
      if (room.members.size >= O.minPlayers) { if (room.countdownEnd == null) room.countdownEnd = t + O.lobbyMs; }
      else room.countdownEnd = null;
    }
    room.lastBroadcast = t; broadcast(room, lobbyInfo(room));
  }

  // ----- the infection game -----
  function startGame(room) {
    const ids = [...room.members.keys()], n = ids.length;
    const cnt = counts(room), top = Math.max(...cnt);
    const winners = room.offered.filter((_, i) => cnt[i] === top);        // most votes wins, ties picked at random
    const map = winners[Math.floor(O.random() * winners.length)];
    const infected = new Set();
    if (n >= 2) { // with one player it is just practice: nobody is infected
      const pool = [...ids], k = Math.max(1, Math.round(n / 6));
      while (infected.size < k) infected.add(pool.splice(Math.floor(O.random() * pool.length), 1)[0]);
    }
    room.phase = 'playing'; room.countdownEnd = null;
    // everyone starts with a black screen and cannot move or tag until startsAt; the game clock starts then
    const startsAt = now() + O.countdownMs;
    room.game = { map, infected, inGame: new Set(ids), startsAt, endsAt: startsAt + O.gameMs, startedWith: n, lastTag: new Map() };
    broadcast(room, { t: 'start', map, infected: [...infected], players: ids, secs: Math.round(O.gameMs / 1000), countdown: Math.round(O.countdownMs / 1000) });
  }
  function endGame(room, reason) {
    if (room.phase !== 'playing') return;
    room.phase = 'ended'; room.resultEnd = now() + O.resultMs;
    const winner = reason === 'time' ? 'survivors' : reason === 'everyone infected' ? 'infected' : 'none';
    broadcast(room, { t: 'end', reason, winner });
  }
  function backToLobby(room) { // everyone returns to the lobby with fresh map choices
    room.phase = 'lobby'; room.offered = pickMaps(); room.votes.clear(); room.game = null; room.countdownEnd = null; room.fast = false;
    if (room.members.size >= O.minPlayers) room.countdownEnd = now() + O.lobbyMs;
    room.lastBroadcast = now(); broadcast(room, lobbyInfo(room, { reset: true }));
  }
  function infect(room, target, by) {
    const g = room.game; g.infected.add(target.id);
    const healthy = [...g.inGame].filter((id) => !g.infected.has(id)).length;
    broadcast(room, { t: 'infected', id: target.id, by: by ? by.id : null, healthy, infected: g.infected.size });
    if (healthy === 0) endGame(room, 'everyone infected');
  }
  function afterPlayerLeft(room, id) {
    const g = room.game; g.inGame.delete(id); g.infected.delete(id);
    if (g.startedWith < 2) return;
    if (g.inGame.size < 2) return endGame(room, 'not enough players');
    if (g.infected.size === 0) { // the last infected player left, so someone healthy is infected instead
      const healthy = [...g.inGame];
      return infect(room, room.members.get(healthy[Math.floor(O.random() * healthy.length)]), null);
    }
    if ([...g.inGame].every((i) => g.infected.has(i))) endGame(room, 'everyone infected');
  }
  function tooFar(a, b) { // a = tagger's last position, b = target's last position
    const handsA = [[a[4], a[5], a[6]], [a[7], a[8], a[9]]];
    const partsB = [[b[0], b[1], b[2]], [b[4], b[5], b[6]], [b[7], b[8], b[9]]];
    let best = Infinity;
    for (const p of handsA) for (const q of partsB) best = Math.min(best, Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]));
    return best > TAG_MAX_DIST;
  }

  // ----- Shiny Pebbles wallets (kept per player token, so they follow the player) -----
  const walletOf = (c) => economy.normalizeWallet(store.walletOf(c.token), CATALOG);
  function setOutfit(c, items) { // tell the room what this player is wearing
    c.outfit = items;
    if (c.room && rooms.has(c.room)) for (const o of rooms.get(c.room).members.values()) if (o !== c) send(o, { t: 'outfit', id: c.id, items });
  }

  // ----- connections -----
  function connect(sock, ip = '') {
    return { sock, ip, id: String(nextId++), token: null, name: null, outfit: [], color: null, room: null, state: null, lastState: 0, winStart: 0, winCount: 0 };
  }

  function leaveRoom(c) {
    if (!c.room) return;
    const room = rooms.get(c.room);
    c.room = null; c.state = null;
    if (!room) return;
    room.members.delete(c.id);
    for (const o of room.members.values()) send(o, { t: 'peer_leave', id: c.id });
    if (room.members.size === 0) { rooms.delete(room.code); return; }
    if (room.phase === 'lobby') { room.votes.delete(c.id); updateCountdown(room); }
    else if (room.phase === 'playing') afterPlayerLeft(room, c.id);
  }

  function disconnect(c) {
    leaveRoom(c);
    if (c.token && byToken.get(c.token) === c) byToken.delete(c.token);
  }

  function join(c, code, isPublic) {
    const existing = rooms.get(code);
    if (c.room !== code && existing && existing.members.size >= MAX_PLAYERS) return fail(c, 'room is full');
    leaveRoom(c);
    let room = rooms.get(code);
    if (!room) { room = newRoom(code); rooms.set(code, room); }
    const players = [...room.members.values()].map((o) => ({ id: o.id, name: o.name, outfit: o.outfit, color: o.color }));
    for (const o of room.members.values()) send(o, { t: 'peer_join', id: c.id, name: c.name, outfit: c.outfit, color: c.color });
    room.members.set(c.id, c); c.room = code;
    const extra = room.phase === 'lobby' ? { lobby: lobbyInfo(room) }
      : room.phase === 'playing' ? { game: { map: room.game.map, infected: [...room.game.infected], secs: Math.max(0, Math.ceil((room.game.endsAt - now()) / 1000)) } } : {};
    send(c, { t: 'joined', room: code, public: isPublic, id: c.id, phase: room.phase, players, ...extra });
    updateCountdown(room);
  }

  // The fullest public room that still has space, so players end up together. Ties go to the lowest number.
  function pickPublic() {
    let best = null, bestCount = -1;
    for (const code of PUBLIC_ROOMS) {
      const n = rooms.has(code) ? rooms.get(code).members.size : 0;
      if (n < MAX_PLAYERS && n > bestCount) { best = code; bestCount = n; }
    }
    return best;
  }

  function handle(c, raw) {
    const t = now();
    if (t - c.winStart > 1000) { c.winStart = t; c.winCount = 0; }
    if (++c.winCount > MAX_MSGS_PER_SEC) { try { c.sock.close(); } catch (e) { /* ignore */ } return; }

    let m;
    try { m = JSON.parse(String(raw)); } catch (e) { return; }
    if (!m || typeof m.t !== 'string') return;

    if (m.t === 'hello') {
      if (typeof m.token !== 'string' || !TOKEN_RE.test(m.token)) return fail(c, 'bad token');
      const old = byToken.get(m.token);
      if (old && old !== c) { send(old, { t: 'kicked' }); disconnect(old); try { old.sock.close(); } catch (e) { /* ignore */ } }
      c.token = m.token; byToken.set(m.token, c);
      c.name = store.nameOfToken(m.token) || null;
      const wallet = walletOf(c); c.outfit = wallet.equipped;
      return send(c, { t: 'welcome', id: c.id, name: c.name, wallet });
    }
    if (!c.token) return fail(c, 'say hello first');

    switch (m.t) {
      case 'claim': {
        if (c.name) return send(c, { t: 'claimed', ok: false, error: 'name is already locked', name: c.name });
        const name = String(m.name || '').toUpperCase();
        if (!NAME_RE.test(name)) return send(c, { t: 'claimed', ok: false, error: '3-12 letters or numbers' });
        if (RESERVED.has(name)) return send(c, { t: 'claimed', ok: false, error: 'that name is reserved' });
        if (c.ip) {
          const log = (claimLog.get(c.ip) || []).filter((x) => t - x < 3600000);
          if (log.length >= CLAIMS_PER_HOUR) return send(c, { t: 'claimed', ok: false, error: 'too many tries, wait a while' });
          log.push(t); claimLog.set(c.ip, log);
        }
        if (store.ownerOfName(name)) return send(c, { t: 'claimed', ok: false, error: 'name is taken' });
        store.claim(name, c.token); c.name = name;
        return send(c, { t: 'claimed', ok: true, name });
      }
      case 'public': {
        if (!c.name) return fail(c, 'set your name first');
        const code = pickPublic();
        if (!code) return fail(c, 'all public rooms are full');
        return join(c, code, true);
      }
      case 'private': {
        if (!c.name) return fail(c, 'set your name first');
        if (typeof m.code !== 'string' || !/^\d{4}$/.test(m.code)) return fail(c, 'code must be 4 digits');
        return join(c, m.code, false);
      }
      case 'leave': return leaveRoom(c);
      case 'rtc': { // voice chat set-up: pass an offer or answer to one other player in the same room
        const room = c.room && rooms.get(c.room);
        const target = room && room.members.get(String(m.to)), d = m.data;
        if (!target || target === c || !d || (d.type !== 'offer' && d.type !== 'answer') || typeof d.sdp !== 'string' || d.sdp.length > 12000) return;
        return send(target, { t: 'rtc', from: c.id, data: { type: d.type, sdp: d.sdp } });
      }
      case 'color': { // the color code a player picked, shown to everyone in the room
        if (typeof m.hex !== 'string' || !/^#[0-9A-Fa-f]{6}$/.test(m.hex)) return;
        c.color = m.hex.toUpperCase();
        if (c.room && rooms.has(c.room)) for (const o of rooms.get(c.room).members.values()) if (o !== c) send(o, { t: 'color', id: c.id, hex: c.color });
        return;
      }
      case 'wallet': return send(c, { t: 'wallet', ok: true, wallet: walletOf(c) });
      case 'claim_daily': { // 10 Shiny Pebbles, once every 24 hours
        const w = walletOf(c), r = economy.claimDaily(w, CATALOG, t);
        if (r.ok) store.saveWallet(c.token, w);
        return send(c, { t: 'wallet', ...r, wallet: w });
      }
      case 'buy': { // the server checks the price, so the game cannot give itself free things
        const w = walletOf(c);
        const r = typeof m.item === 'string' ? economy.buyItem(w, CATALOG, m.item)
          : typeof m.bundle === 'string' ? economy.buyBundle(w, CATALOG, m.bundle) : { ok: false, error: 'nothing to buy' };
        if (r.ok) store.saveWallet(c.token, w);
        return send(c, { t: 'wallet', ...r, wallet: w });
      }
      case 'equip': {
        const w = walletOf(c), r = economy.setEquipped(w, CATALOG, m.items);
        if (r.ok) { store.saveWallet(c.token, w); setOutfit(c, w.equipped); }
        return send(c, { t: 'wallet', ...r, wallet: w });
      }
      case 'vote': {
        const room = c.room && rooms.get(c.room);
        if (!room || room.phase !== 'lobby' || !Number.isInteger(m.slot) || m.slot < 0 || m.slot > 2) return;
        room.votes.set(c.id, m.slot);
        updateCountdown(room); // also tells everyone the new counts
        return;
      }
      case 'tag': {
        const room = c.room && rooms.get(c.room);
        if (!room || room.phase !== 'playing') return;
        const g = room.game, target = room.members.get(String(m.target));
        if (!target || target === c || !g.inGame.has(c.id) || !g.inGame.has(target.id)) return;
        if (t < g.startsAt) return; // nobody can tag during the black-screen countdown
        if (!g.infected.has(c.id) || g.infected.has(target.id)) return;
        if (t - (g.lastTag.get(c.id) || -Infinity) < TAG_COOLDOWN_MS) return;
        if (!c.state || !target.state || tooFar(c.state, target.state)) return;
        g.lastTag.set(c.id, t);
        return infect(room, target, c);
      }
      case 'state': {
        if (!c.room || t - c.lastState < MIN_STATE_GAP_MS) return;
        const s = m.s;
        if (!Array.isArray(s) || s.length !== 10 || !s.every(Number.isFinite)) return;
        c.lastState = t; c.state = s;
        const msg = JSON.stringify({ t: 'state', id: c.id, s });
        for (const o of rooms.get(c.room).members.values()) if (o !== c) { try { o.sock.send(msg); } catch (e) { /* ignore */ } }
        return;
      }
      default: return;
    }
  }

  // Call a few times per second: runs the countdown, the 5 minute game clock, and the return to the lobby.
  function tick() {
    const t = now();
    for (const room of rooms.values()) {
      if (room.phase === 'lobby') {
        if (room.countdownEnd != null && t >= room.countdownEnd) startGame(room);
        else if (room.countdownEnd != null && t - room.lastBroadcast >= 1000) { room.lastBroadcast = t; broadcast(room, lobbyInfo(room)); }
      } else if (room.phase === 'playing') { if (t >= room.game.endsAt) endGame(room, 'time'); }
      else if (room.phase === 'ended' && t >= room.resultEnd) backToLobby(room);
    }
  }

  function sweep() { // forget old name-attempt records
    const t = now();
    for (const [ip, log] of claimLog) { const keep = log.filter((x) => t - x < 3600000); if (keep.length) claimLog.set(ip, keep); else claimLog.delete(ip); }
  }
  const stats = () => ({ rooms: rooms.size, players: [...rooms.values()].reduce((n, r) => n + r.members.size, 0) });

  return { connect, handle, disconnect, tick, sweep, stats };
}

module.exports = { createLobby, MAX_PLAYERS, PUBLIC_ROOMS, ALL_MAPS };
