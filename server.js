'use strict';
// Gorlas game server: a small WebSocket server that hosts rooms and checks player names.
const fs = require('fs');
const http = require('http');
const path = require('path');
const { WebSocketServer } = require('ws');
const { createLobby } = require('./lobby');

const PORT = process.env.PORT || 8080;
const ALLOWED_ORIGIN = process.env.ALLOWED_ORIGIN || ''; // e.g. https://yourname.github.io  (empty = allow any site)
const DATA_FILE = process.env.DATA_FILE || path.join(__dirname, 'names.json');

// Names are remembered in a JSON file. NOTE: on free hosting this file can be wiped when the server restarts.
function fileStore(file) {
  let data = { names: {}, tokens: {}, wallets: {} };
  try { data = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { /* first run */ }
  data.names = data.names || {}; data.tokens = data.tokens || {}; data.wallets = data.wallets || {};
  const save = () => { try { fs.writeFileSync(file, JSON.stringify(data)); } catch (e) { console.error('could not save names:', e.message); } };
  return {
    nameOfToken: (t) => data.tokens[t] || null,
    ownerOfName: (n) => data.names[n] || null,
    claim(n, t) { data.names[n] = t; data.tokens[t] = n; save(); },
    walletOf: (t) => data.wallets[t] || null,
    saveWallet(t, w) { data.wallets[t] = w; save(); },
  };
}

// MIN_PLAYERS: how many players a room needs before the start countdown runs (default 2).
// Set it to 1 on the server to test the game alone: you get a practice round where nobody is infected.
const lobby = createLobby(fileStore(DATA_FILE), Date.now, { minPlayers: Number(process.env.MIN_PLAYERS) || 2 });
setInterval(() => lobby.tick(), 500); // advances countdowns, the 5-minute game timer, and the return to the lobby

const server = http.createServer((req, res) => { // health check for the hosting service
  res.writeHead(200, { 'Content-Type': 'text/plain' });
  res.end('Gorlas server is running\n');
});
const wss = new WebSocketServer({
  server,
  maxPayload: 16384, // voice chat offers are a few KB
  verifyClient: ({ origin }) => !ALLOWED_ORIGIN || origin === ALLOWED_ORIGIN,
});

wss.on('connection', (ws, req) => {
  const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
  const client = lobby.connect(ws, ip);
  ws.isAlive = true;
  ws.on('pong', () => { ws.isAlive = true; });
  ws.on('message', (data, isBinary) => { if (!isBinary) lobby.handle(client, data); });
  ws.on('close', () => lobby.disconnect(client));
  ws.on('error', () => {});
});

setInterval(() => { // drop dead connections, tidy old records
  for (const ws of wss.clients) { if (!ws.isAlive) { ws.terminate(); continue; } ws.isAlive = false; ws.ping(); }
  lobby.sweep();
}, 30000);

server.listen(PORT, () => console.log(`Gorlas server listening on port ${PORT}`));
