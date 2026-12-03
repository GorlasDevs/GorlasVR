'use strict';
// Gorlas lobby logic: player names, public rooms 1-9, private 4-digit rooms, and relaying player positions.
// It knows nothing about the network library, so it can be tested with fake sockets (see test.js).

const MAX_PLAYERS = 10;                       // per room
const PUBLIC_ROOMS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];
const NAME_RE = /^[A-Z0-9]{3,12}$/;
const TOKEN_RE = /^[A-Za-z0-9_-]{16,64}$/;
const RESERVED = new Set(['GORLAS', 'ADMIN', 'MOD', 'MODERATOR', 'OWNER', 'STAFF', 'SYSTEM', 'GUEST']);
const MIN_STATE_GAP_MS = 40;                  // max ~25 position updates per second per player
const MAX_MSGS_PER_SEC = 60;                  // more than this and the connection is dropped
const CLAIMS_PER_HOUR = 20;                   // name attempts per IP address

// store = { nameOfToken(token), ownerOfName(name), claim(name, token) }
function createLobby(store, now = () => Date.now()) {
  const rooms = new Map();     // room code -> Map(client id -> client)
  const byToken = new Map();   // token -> connected client
  const claimLog = new Map();  // ip -> timestamps of recent name attempts
  let nextId = 1;

  const send = (c, obj) => { try { c.sock.send(JSON.stringify(obj)); } catch (e) { /* socket already gone */ } };
  const fail = (c, error) => send(c, { t: 'error', error });

  function connect(sock, ip = '') {
    return { sock, ip, id: String(nextId++), token: null, name: null, room: null, lastState: 0, winStart: 0, winCount: 0 };
  }

  function leaveRoom(c) {
    if (!c.room) return;
    const room = rooms.get(c.room);
    if (room) {
      room.delete(c.id);
      for (const o of room.values()) send(o, { t: 'peer_leave', id: c.id });
      if (room.size === 0) rooms.delete(c.room);
    }
    c.room = null;
  }

  function disconnect(c) {
    leaveRoom(c);
    if (c.token && byToken.get(c.token) === c) byToken.delete(c.token);
  }

  function join(c, code, isPublic) {
    const existing = rooms.get(code);
    if (c.room !== code && existing && existing.size >= MAX_PLAYERS) return fail(c, 'room is full');
    leaveRoom(c);
    let room = rooms.get(code);
    if (!room) { room = new Map(); rooms.set(code, room); }
    const players = [...room.values()].map((o) => ({ id: o.id, name: o.name }));
    for (const o of room.values()) send(o, { t: 'peer_join', id: c.id, name: c.name });
    room.set(c.id, c); c.room = code;
    send(c, { t: 'joined', room: code, public: isPublic, id: c.id, players });
  }

  // The fullest public room that still has space, so players end up together. Ties go to the lowest number.
  function pickPublic() {
    let best = null, bestCount = -1;
    for (const code of PUBLIC_ROOMS) {
      const n = rooms.has(code) ? rooms.get(code).size : 0;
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
      return send(c, { t: 'welcome', id: c.id, name: c.name });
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
      case 'state': {
        if (!c.room || t - c.lastState < MIN_STATE_GAP_MS) return;
        const s = m.s;
        if (!Array.isArray(s) || s.length !== 10 || !s.every(Number.isFinite)) return;
        c.lastState = t;
        const msg = JSON.stringify({ t: 'state', id: c.id, s });
        for (const o of rooms.get(c.room).values()) if (o !== c) { try { o.sock.send(msg); } catch (e) { /* ignore */ } }
        return;
      }
      default: return;
    }
  }

  function sweep() { // forget old name-attempt records
    const t = now();
    for (const [ip, log] of claimLog) { const keep = log.filter((x) => t - x < 3600000); if (keep.length) claimLog.set(ip, keep); else claimLog.delete(ip); }
  }
  const stats = () => ({ rooms: rooms.size, players: [...rooms.values()].reduce((n, r) => n + r.size, 0) });

  return { connect, handle, disconnect, sweep, stats };
}

module.exports = { createLobby, MAX_PLAYERS, PUBLIC_ROOMS };
