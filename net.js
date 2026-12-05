// Browser side of Gorlas online play. Talks to the server in /server.

function loadToken() { // a private ID that proves "this is the same player" so a name stays yours
  const make = () => (self.crypto && crypto.randomUUID) ? crypto.randomUUID()
    : Array.from({ length: 32 }, () => Math.floor(Math.random() * 16).toString(16)).join('');
  try {
    let t = localStorage.getItem('gorlas.token');
    if (!t) { t = make(); localStorage.setItem('gorlas.token', t); }
    return t;
  } catch (e) { return make(); }
}
const joinResult = (r) => (r.t === 'joined' ? { ok: true, room: r.room, public: r.public, players: r.players, phase: r.phase, lobby: r.lobby, game: r.game } : { ok: false, error: r.error });

export class Net {
  constructor(url, onEvent) {
    this.url = url || '';
    this.onEvent = onEvent || (() => {});
    this.ws = null; this.ready = false; this.name = null; this.id = null; this.pending = null; this._connecting = null;
    this.token = loadToken();
  }
  get configured() { return /^wss?:\/\//.test(this.url) && !this.url.includes('YOUR-SERVER'); }
  get connected() { return !!this.ws && this.ws.readyState === 1 && this.ready; }

  connect() {
    if (this.connected) return Promise.resolve();
    if (this._connecting) return this._connecting;
    this._connecting = new Promise((resolve, reject) => {
      let ws;
      try { ws = new WebSocket(this.url); } catch (e) { reject(e); return; }
      this.ws = ws; this.ready = false;
      // free hosting can take up to a minute to wake up the first time
      const timer = setTimeout(() => { try { ws.close(); } catch (e) {} reject(new Error('timeout')); }, 60000);
      ws.onopen = () => ws.send(JSON.stringify({ t: 'hello', token: this.token }));
      ws.onmessage = (e) => {
        let m; try { m = JSON.parse(e.data); } catch (err) { return; }
        if (m.t === 'welcome') { clearTimeout(timer); this.ready = true; this.name = m.name; this.id = m.id; this.wallet = m.wallet || null; resolve(); }
        else this._dispatch(m);
      };
      ws.onclose = () => {
        clearTimeout(timer); this.ready = false; reject(new Error('closed'));
        if (this.pending) this.pending.resolve({ t: 'error', error: 'disconnected' });
        this.onEvent({ t: 'closed' });
      };
      ws.onerror = () => {};
    }).finally(() => { this._connecting = null; });
    return this._connecting;
  }

  _dispatch(m) {
    if (this.pending && (m.t === this.pending.ok || m.t === 'error')) this.pending.resolve(m);
    else this.onEvent(m);
  }
  request(msg, okType) { // send something and wait for its answer
    return new Promise((resolve) => {
      if (!this.connected) { resolve({ t: 'error', error: 'not connected' }); return; }
      const timer = setTimeout(() => { this.pending = null; resolve({ t: 'error', error: 'server did not answer' }); }, 10000);
      this.pending = { ok: okType, resolve: (m) => { clearTimeout(timer); this.pending = null; resolve(m); } };
      this.ws.send(JSON.stringify(msg));
    });
  }
  send(o) { if (this.connected) this.ws.send(JSON.stringify(o)); }

  // Shiny Pebbles: claim_daily, buy, equip. The server answers with your updated wallet.
  async walletRequest(msg) {
    const r = await this.request(msg, 'wallet');
    if (r.t === 'wallet') return { ok: r.ok !== false, error: r.error, wallet: r.wallet, gained: r.gained };
    return { ok: false, error: r.error || 'the server did not answer' };
  }

  async claimName(name) {
    const r = await this.request({ t: 'claim', name }, 'claimed');
    if (r.t === 'claimed' && r.ok) this.name = r.name;
    return { ok: r.t === 'claimed' && !!r.ok, error: r.error, name: r.name };
  }
  async joinPublic() { return joinResult(await this.request({ t: 'public' }, 'joined')); }
  async joinPrivate(code) { return joinResult(await this.request({ t: 'private', code }, 'joined')); }
  leave() { this.send({ t: 'leave' }); }
  sendState(s) { this.send({ t: 'state', s }); }
}
