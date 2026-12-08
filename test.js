'use strict';
// Run with: node test.js   (no install needed; uses fake sockets)
const assert = require('assert');
const { createLobby, MAX_PLAYERS } = require('./lobby');

function memStore() {
  const names = {}, tokens = {};
  const wallets = {};
  return { nameOfToken: (t) => tokens[t] || null, ownerOfName: (n) => names[n] || null, claim(n, t) { names[n] = t; tokens[t] = n; },
    walletOf: (t) => wallets[t] || null, saveWallet(t, w) { wallets[t] = JSON.parse(JSON.stringify(w)); } };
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

// ---------- the infection game ----------
{
  const named = (n, tok) => { const p = player(T(tok), '5.5.' + tok + '.1'); p.say({ t: 'claim', name: n }); return p; };
  const p1 = named('ALPHA', 500), p2 = named('BRAVO', 501), p3 = named('CHARLIE', 502);
  p1.say({ t: 'private', code: '7777' });
  assert.strictEqual(p1.last('joined').phase, 'lobby');
  assert.strictEqual(p1.last('joined').lobby.secs, null, 'one player: no countdown yet');
  p2.say({ t: 'private', code: '7777' });
  assert.strictEqual(p2.last('lobby').secs, 30, 'countdown starts with two players');
  p1.say({ t: 'vote', slot: 1 }); p2.say({ t: 'vote', slot: 1 });
  assert.deepStrictEqual(p1.last('lobby').counts, [0, 2, 0]);
  const offered = p1.last('lobby').offered;

  clock += 31000; lobby.tick();
  const start = p1.last('start');
  assert.strictEqual(start.map, offered[1], 'the voted map is played');
  assert.strictEqual(start.infected.length, 1);
  assert.deepStrictEqual([...start.players].sort(), [p1.c.id, p2.c.id].sort());
  assert.strictEqual(start.secs, 300);
  assert.strictEqual(start.countdown, 5, 'the game starts with a 5 second black screen');
  const [tagger, victim] = start.infected[0] === p1.c.id ? [p1, p2] : [p2, p1];

  // nobody can tag during the black-screen countdown
  const closeBy = [0, 0, 0, 0, 0.2, 1, 0, -0.2, 1, 0];
  tagger.say({ t: 'state', s: closeBy }); victim.say({ t: 'state', s: closeBy });
  tagger.say({ t: 'tag', target: victim.c.id });
  assert.strictEqual(victim.last('infected'), undefined, 'tags are ignored while the screen is black');
  clock += 5100; // the countdown ends

  // tagging needs both players to be close together
  const near = [0, 0, 0, 0, 0.2, 1, 0, -0.2, 1, 0], far = [50, 0, 50, 0, 50, 1, 50, 50, 1, 50];
  tagger.say({ t: 'state', s: near }); victim.say({ t: 'state', s: far });
  tagger.say({ t: 'tag', target: victim.c.id });
  assert.strictEqual(victim.last('infected'), undefined, 'too far away to tag');
  victim.say({ t: 'state', s: near });
  victim.say({ t: 'tag', target: tagger.c.id });
  assert.strictEqual(tagger.last('infected'), undefined, 'healthy players cannot tag');

  // a late joiner waits in the lobby while the game is running
  p3.say({ t: 'private', code: '7777' });
  assert.strictEqual(p3.last('joined').phase, 'playing');
  assert.deepStrictEqual(p3.last('joined').game.infected, start.infected);
  p3.say({ t: 'state', s: near }); p3.say({ t: 'tag', target: victim.c.id });
  assert.strictEqual(victim.last('infected'), undefined, 'spectators cannot tag');

  clock += 400;
  tagger.say({ t: 'tag', target: victim.c.id });
  const inf = victim.last('infected');
  assert.strictEqual(inf.id, victim.c.id); assert.strictEqual(inf.healthy, 0);
  assert.strictEqual(tagger.last('end').reason, 'everyone infected');
  assert.strictEqual(tagger.last('end').winner, 'infected');

  // after the result screen, everyone returns to the lobby with fresh choices and no votes
  clock += 6100; lobby.tick();
  const back = p1.last('lobby');
  assert.strictEqual(back.reset, true); assert.deepStrictEqual(back.counts, [0, 0, 0]);
  assert.ok(back.secs !== null, 'countdown restarts because 3 players are in the room');

  // a game that nobody wins ends after 5 minutes
  clock += 31000; lobby.tick();
  assert.ok(p1.last('start'));
  clock += 299000; lobby.tick();
  assert.strictEqual(p1.inbox.filter((m) => m.t === 'end').length, 1, 'not over yet at 4:59');
  clock += 8000; lobby.tick(); // 5 minutes of play, which start after the 5 second black screen
  const lastEnd = [...p1.inbox].reverse().find((m) => m.t === 'end');
  assert.strictEqual(lastEnd.reason, 'time'); assert.strictEqual(lastEnd.winner, 'survivors');

  // when the only infected player leaves, someone else is infected so the game can continue
  clock += 6100; lobby.tick(); clock += 31000; lobby.tick();
  const s2 = p1.last('start');
  const bad = [p1, p2, p3].find((p) => s2.infected.includes(p.c.id));
  lobby.disconnect(bad.c);
  const survivors = [p1, p2, p3].filter((p) => p !== bad);
  assert.ok(survivors.some((p) => p.last('infected')), 'a replacement infected player was chosen');
}

// disconnecting empties rooms
lobby.disconnect(c3.c);

// ----- a majority vote starts the game quickly (even for a solo player) -----
{
  clock += 1000;
  const solo = player(T(900), '5.5.5.1'); solo.say({ t: 'claim', name: 'SOLOMAJ' }); solo.say({ t: 'private', code: '7001' });
  assert.strictEqual(solo.last('joined').phase, 'lobby');
  assert.strictEqual(solo.last('lobby').secs, null, 'one player alone: no automatic countdown');
  solo.say({ t: 'vote', slot: 2 });
  assert.strictEqual(solo.last('lobby').secs, 5, 'a majority of one starts a 5 second countdown');
  const offered = solo.last('lobby').offered;
  clock += 5100; lobby.tick();
  assert.strictEqual(solo.last('start').map, offered[2], 'the map with the majority is played');
  assert.strictEqual(solo.last('start').infected.length, 0, 'a solo game is practice: nobody infected');

  const x = player(T(901), '5.5.5.2'), y = player(T(902), '5.5.5.3');
  x.say({ t: 'claim', name: 'MAJX' }); y.say({ t: 'claim', name: 'MAJY' });
  x.say({ t: 'private', code: '7002' }); y.say({ t: 'private', code: '7002' });
  assert.strictEqual(y.last('lobby').secs, 30);
  x.say({ t: 'vote', slot: 0 });
  assert.strictEqual(x.last('lobby').secs, 30, 'one vote out of two is not a majority');
  y.say({ t: 'vote', slot: 0 });
  assert.strictEqual(x.last('lobby').secs, 5, 'both agree, so it starts in 5 seconds');
  y.say({ t: 'vote', slot: 1 });
  assert.ok(x.last('lobby').secs >= 29, 'a vote change that loses the majority goes back to the normal countdown');
}

// ----- Shiny Pebbles, the shop, bundles, and what players wear -----
{
  const fs = require('fs'), path = require('path');
  const CAT = require('./catalog.json'), eco = require('./economy');
  assert.strictEqual(CAT.items.length, 20, 'twenty cosmetics');
  assert.ok(CAT.bundles.length >= 1 && CAT.bundles.every((b) => b.items.length > 1 && b.price < b.items.reduce((s, id) => s + eco.itemOf(CAT, id).price, 0)), 'bundles hold several items and cost less than buying separately');
  // the game's copies of these files must match the server's
  const clientCat = path.join(__dirname, '..', 'catalog.js'), clientEco = path.join(__dirname, '..', 'economy.js');
  if (fs.existsSync(clientCat)) {
    const parsed = JSON.parse(fs.readFileSync(clientCat, 'utf8').replace(/^[\s\S]*?export const CATALOG = /, '').replace(/;\s*$/, ''));
    assert.deepStrictEqual(parsed, CAT, 'catalog.js (game) must match server/catalog.json');
    const gen = fs.readFileSync(path.join(__dirname, 'economy.js'), 'utf8').replace("'use strict';\n", '').replace(/module\.exports = \{([^}]*)\};/, 'export {$1};');
    const strip = (x) => x.split('\n').filter((l) => !l.startsWith('//')).join('\n');
    assert.strictEqual(strip(fs.readFileSync(clientEco, 'utf8')), strip(gen), 'economy.js (game) must match server/economy.js');
  }

  // daily reward: 10 Shiny Pebbles, once per 24 hours
  const w = eco.emptyWallet(), T0 = 1700000000000;
  assert.strictEqual(eco.claimDaily(w, CAT, T0).gained, 10);
  assert.strictEqual(eco.claimDaily(w, CAT, T0 + 3600e3).error, 'not ready');
  assert.strictEqual(eco.nextClaimAt(w, CAT), T0 + 24 * 3600e3);
  assert.ok(eco.claimDaily(w, CAT, T0 + 24 * 3600e3).ok && w.pebbles === 20);

  // buying subtracts the right amount and cannot overspend
  assert.strictEqual(eco.buyItem(w, CAT, 'crown').error, 'not enough Shiny Pebbles');
  assert.strictEqual(w.pebbles, 20, 'a failed purchase costs nothing');
  assert.ok(eco.buyItem(w, CAT, 'party_hat').ok && w.pebbles === 10);
  assert.strictEqual(eco.buyItem(w, CAT, 'party_hat').error, 'already owned');
  assert.strictEqual(eco.buyItem(w, CAT, 'nope').error, 'unknown item');
  assert.ok(eco.buyItem(w, CAT, 'beanie').ok && w.pebbles === 0);

  // equipping: only owned items, one per slot
  assert.ok(eco.setEquipped(w, CAT, ['party_hat']).ok);
  assert.strictEqual(eco.setEquipped(w, CAT, ['crown']).error, 'you do not own that');
  assert.deepStrictEqual(eco.toggledEquipped(w, CAT, 'beanie'), ['party_hat', 'beanie']);
  eco.setEquipped(w, CAT, eco.toggledEquipped(w, CAT, 'beanie'));
  assert.deepStrictEqual(w.equipped, ['beanie'], 'a second hat replaces the first');
  assert.deepStrictEqual(eco.toggledEquipped(w, CAT, 'beanie'), [], 'toggling a worn item takes it off');

  // bundles
  const rich = eco.emptyWallet(); rich.pebbles = 100;
  const starter = CAT.bundles.find((b) => b.id === 'starter');
  assert.ok(eco.buyBundle(rich, CAT, 'starter').ok && rich.pebbles === 100 - starter.price && starter.items.every((i) => rich.owned.includes(i)));
  assert.strictEqual(eco.buyBundle(rich, CAT, 'starter').error, 'you own all of it');
  assert.strictEqual(eco.buyBundle(rich, CAT, 'royal').error, 'not enough Shiny Pebbles');

  // through the lobby: wallets follow the player's token, and the server decides prices
  clock += 1000;
  const shopper = player(T(1200), '6.6.6.1');
  assert.strictEqual(shopper.last('welcome').wallet.pebbles, 0);
  shopper.say({ t: 'claim_daily' });
  assert.strictEqual(shopper.last('wallet').wallet.pebbles, 10);
  shopper.say({ t: 'claim_daily' });
  assert.strictEqual(shopper.last('wallet').error, 'not ready');
  assert.strictEqual(shopper.last('wallet').wallet.pebbles, 10, 'a second claim gives nothing');
  shopper.say({ t: 'buy', item: 'crown' });
  assert.strictEqual(shopper.last('wallet').error, 'not enough Shiny Pebbles');
  shopper.say({ t: 'buy', item: 'beanie' });
  assert.strictEqual(shopper.last('wallet').wallet.pebbles, 0);
  shopper.say({ t: 'buy', item: 'party_hat' });
  assert.strictEqual(shopper.last('wallet').error, 'not enough Shiny Pebbles');
  shopper.say({ t: 'equip', items: ['crown'] });
  assert.strictEqual(shopper.last('wallet').error, 'you do not own that');

  // others in the room see what you wear, including people who join later
  shopper.say({ t: 'claim', name: 'SHOPPER' }); shopper.say({ t: 'private', code: '8123' });
  const watcher = player(T(1201), '6.6.6.2'); watcher.say({ t: 'claim', name: 'WATCHER' }); watcher.say({ t: 'private', code: '8123' });
  shopper.say({ t: 'equip', items: ['beanie'] });
  assert.deepStrictEqual(watcher.last('outfit'), { t: 'outfit', id: shopper.c.id, items: ['beanie'] });
  const latecomer = player(T(1202), '6.6.6.3'); latecomer.say({ t: 'claim', name: 'LATECOMER' }); latecomer.say({ t: 'private', code: '8123' });
  assert.deepStrictEqual(latecomer.last('joined').players.find((p) => p.name === 'SHOPPER').outfit, ['beanie']);

  // leaving and coming back (same token) keeps everything
  shopper.say({ t: 'leave' });
  const back = player(T(1200), '6.6.6.1');
  const kept = back.last('welcome').wallet;
  assert.deepStrictEqual([kept.pebbles, kept.owned, kept.equipped], [0, ['beanie'], ['beanie']]);
  back.say({ t: 'claim_daily' });
  assert.strictEqual(back.last('wallet').error, 'not ready', 'reconnecting does not reset the daily timer');
  clock += 25 * 3600e3;
  back.say({ t: 'claim_daily' });
  assert.strictEqual(back.last('wallet').wallet.pebbles, 10, 'a day later the next reward can be claimed');
}

// ----- voice chat set-up messages only travel between players in the same room -----
{
  clock += 1000;
  const a1 = player(T(1300), '4.4.4.1'), b1 = player(T(1301), '4.4.4.2'), c1 = player(T(1302), '4.4.4.3');
  for (const [p, n] of [[a1, 'VOICEA'], [b1, 'VOICEB'], [c1, 'VOICEC']]) p.say({ t: 'claim', name: n });
  a1.say({ t: 'private', code: '6001' }); b1.say({ t: 'private', code: '6001' }); c1.say({ t: 'private', code: '6002' });
  const offer = { type: 'offer', sdp: 'v=0 fake offer' };
  b1.say({ t: 'rtc', to: a1.c.id, data: offer });
  assert.deepStrictEqual(a1.last('rtc'), { t: 'rtc', from: b1.c.id, data: offer }, 'offers reach the other player in the room');
  c1.say({ t: 'rtc', to: a1.c.id, data: offer });
  assert.strictEqual(a1.inbox.filter((m) => m.t === 'rtc').length, 1, 'players in other rooms cannot send voice set-up messages');
  b1.say({ t: 'rtc', to: a1.c.id, data: { type: 'offer', sdp: 'x'.repeat(13000) } });
  b1.say({ t: 'rtc', to: a1.c.id, data: { type: 'evil', sdp: 'y' } });
  b1.say({ t: 'rtc', to: '99999', data: offer });
  assert.strictEqual(a1.inbox.filter((m) => m.t === 'rtc').length, 1, 'oversized, malformed or misaddressed messages are dropped');
}

// ----- color codes are shared with the room -----
{
  clock += 1000;
  const p1 = player(T(1400), '3.3.3.1'), p2 = player(T(1401), '3.3.3.2');
  p1.say({ t: 'claim', name: 'COLORA' }); p2.say({ t: 'claim', name: 'COLORB' });
  p1.say({ t: 'private', code: '5001' }); p2.say({ t: 'private', code: '5001' });
  p1.say({ t: 'color', hex: '#1e88e5' });
  assert.deepStrictEqual(p2.last('color'), { t: 'color', id: p1.c.id, hex: '#1E88E5' });
  p1.say({ t: 'color', hex: 'red' }); p1.say({ t: 'color', hex: '#12345' });
  assert.strictEqual(p2.inbox.filter((m) => m.t === 'color').length, 1, 'bad color codes are ignored');
  const p3 = player(T(1402), '3.3.3.3'); p3.say({ t: 'claim', name: 'COLORC' }); p3.say({ t: 'private', code: '5001' });
  assert.strictEqual(p3.last('joined').players.find((p) => p.name === 'COLORA').color, '#1E88E5', 'people who join later see it too');
}
console.log('all tests passed', lobby.stats());
