'use strict';
// Run with: node test.js   (no install needed; uses fake sockets)
const assert = require('assert');
const { createLobby, MAX_PLAYERS } = require('./lobby');

function memStore() {
  const names = {}, tokens = {};
  return { nameOfToken: (t) => tokens[t] || null, ownerOfName: (n) => names[n] || null, claim(n, t) { names[n] = t; tokens[t] = n; } };
}
let clock = 1000;
const lobby = createLobby(memStore(), () => clock);
function player(token, ip = '1.1.1.1') {
  const inbox = [];
  const sock = { send: (s) => inbox.push(JSON.parse(s)), close() { this.closed = true; } };
  const c = lobby.connect(sock, ip);
  const say = (o) => { clock += 100; lobby.handle(c, JSON.stringify(o)); };
  const last = (t) => [...inbox].reverse().find((m) => m.t === t);
  say({ t: 'hello', token });
  return { c, inbox, say, last, sock };
}
const T = (n) => 'token-number-' + String(n).padStart(4, '0');

// names are unique and locked
const a = player(T(1)), b = player(T(2));
assert.strictEqual(a.last('welcome').name, null);
a.say({ t: 'claim', name: 'monkey1' });
assert.deepStrictEqual(a.last('claimed'), { t: 'claimed', ok: true, name: 'MONKEY1' });
b.say({ t: 'claim', name: 'MONKEY1' });
assert.strictEqual(b.last('claimed').error, 'name is taken');
a.say({ t: 'claim', name: 'OTHER' });
assert.strictEqual(a.last('claimed').error, 'name is already locked');
b.say({ t: 'claim', name: 'ADMIN' });
assert.strictEqual(b.last('claimed').error, 'that name is reserved');
b.say({ t: 'claim', name: 'a!' });
assert.ok(b.last('claimed').error.includes('3-12'));
b.say({ t: 'claim', name: 'BANANA' });
assert.strictEqual(b.last('claimed').ok, true);

// the same account reconnecting keeps its name, and the old connection is kicked
const a2 = player(T(1));
assert.strictEqual(a2.last('welcome').name, 'MONKEY1');
assert.ok(a.last('kicked') && a.sock.closed);

// need a name to join
const anon = player(T(3));
anon.say({ t: 'public' });
assert.strictEqual(anon.last('error').error, 'set your name first');

// public rooms: first player gets room 1, the next player joins the same busy room
a2.say({ t: 'public' });
assert.strictEqual(a2.last('joined').room, '1');
b.say({ t: 'public' });
assert.strictEqual(b.last('joined').room, '1');
assert.deepStrictEqual(b.last('joined').players.map((p) => p.name), ['MONKEY1']);
assert.strictEqual(a2.last('peer_join').name, 'BANANA');

// positions are relayed to others, not back to the sender, and bad data is ignored
const pose = [0, 1.6, 0, 0.5, 0.2, 1, 0, -0.2, 1, 0];
const before = a2.inbox.length;
b.say({ t: 'state', s: pose });
assert.deepStrictEqual(a2.last('state').s, pose);
assert.strictEqual(b.inbox.filter((m) => m.t === 'state').length, 0);
const n = a2.inbox.length;
b.say({ t: 'state', s: [1, 2, 3] });
b.say({ t: 'state', s: pose.map(() => 'x') });
assert.strictEqual(a2.inbox.length, n);

// private rooms
const c3 = player(T(4)); c3.say({ t: 'claim', name: 'CARL' });
c3.say({ t: 'private', code: '12' });
assert.strictEqual(c3.last('error').error, 'code must be 4 digits');
c3.say({ t: 'private', code: '4821' });
assert.strictEqual(c3.last('joined').room, '4821');
assert.strictEqual(c3.last('joined').public, false);

// leaving tells the others
b.say({ t: 'leave' });
assert.strictEqual(a2.last('peer_leave').id, b.c.id);

// rooms fill up at MAX_PLAYERS and public overflow goes to the next room
const crowd = [];
for (let i = 0; i < MAX_PLAYERS; i++) { const p = player(T(100 + i), '9.9.' + i + '.1'); p.say({ t: 'claim', name: 'BOT' + i }); p.say({ t: 'private', code: '0000' }); crowd.push(p); }
assert.strictEqual(crowd[MAX_PLAYERS - 1].last('joined').room, '0000');
const extra = player(T(200), '8.8.8.8'); extra.say({ t: 'claim', name: 'EXTRA' }); extra.say({ t: 'private', code: '0000' });
assert.strictEqual(extra.last('error').error, 'room is full');
const fill = [];
for (let i = 0; i < MAX_PLAYERS; i++) { const p = player(T(300 + i), '7.7.' + i + '.1'); p.say({ t: 'claim', name: 'FILL' + i }); p.say({ t: 'public' }); fill.push(p); }
assert.strictEqual(fill[MAX_PLAYERS - 2].last('joined').room, '1');   // room 1 already had a2, so it takes 9 more
assert.strictEqual(fill[MAX_PLAYERS - 1].last('joined').room, '2');   // the 10th newcomer overflows into room 2
extra.say({ t: 'public' });
assert.strictEqual(extra.last('joined').room, '2');                   // room 1 is full, so the busiest room with space is 2

// flooding gets the connection closed
const spam = player(T(400));
for (let i = 0; i < 70; i++) lobby.handle(spam.c, JSON.stringify({ t: 'leave' }));
assert.ok(spam.sock.closed);

// disconnecting empties rooms
lobby.disconnect(c3.c);
console.log('all tests passed', lobby.stats());
