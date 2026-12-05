// In-game voice chat. Players in the same room hear each other, and voices come from where the gorilla is
// (louder when close, quieter when far). Voices go straight between players (WebRTC); the game server only
// helps them find each other. Nothing is recorded.

const ICE = [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' }];
export const MIC_MODES = ['OFF', 'OPEN', 'PUSH']; // off, always on, or only while you hold the talk button
const MODE_KEY = 'gorlas.micMode';

// Waits until the connection has found its network addresses, so the whole offer/answer travels in one message.
function iceDone(pc) {
  return new Promise((resolve) => {
    if (pc.iceGatheringState === 'complete') return resolve();
    const t = setTimeout(resolve, 2500);
    pc.addEventListener('icegatheringstatechange', () => { if (pc.iceGatheringState === 'complete') { clearTimeout(t); resolve(); } });
  });
}

export class Voice {
  constructor(sendSignal) {
    this.sendSignal = sendSignal;     // (playerId, data) => void, goes through the game server
    this.selfId = null;
    this.peers = new Map();           // player id -> { pc, sender, panner, analyser, ... }
    this.stream = null; this.track = null;
    this.muted = false; this.ptt = false; this.blocked = false;
    this.ctx = null; this.master = null; this._lastLevel = 0;
    let saved = 'OFF'; try { saved = localStorage.getItem(MODE_KEY) || 'OFF'; } catch (e) { /* storage blocked */ }
    this.mode = MIC_MODES.includes(saved) ? saved : 'OFF';
  }

  get supported() { return typeof navigator !== 'undefined' && !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia) && typeof RTCPeerConnection !== 'undefined'; }
  get wantsToTalk() { return this.mode !== 'OFF' && !this.muted && (this.mode === 'OPEN' || this.ptt); }
  get transmitting() { return !!this.track && this.wantsToTalk; }

  // ----- your microphone -----
  async startMic() {
    if (this.stream) return true;
    if (!this.supported) return false;
    try { this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }); }
    catch (e) { this.blocked = true; return false; }
    this.blocked = false; this.track = this.stream.getAudioTracks()[0] || null;
    this._pushTrack(); return !!this.track;
  }
  stopMic() { // fully release the microphone (the browser's mic light goes off)
    if (this.stream) this.stream.getTracks().forEach((t) => t.stop());
    this.stream = null; this.track = null; this._pushTrack();
  }
  _pushTrack() {
    for (const p of this.peers.values()) if (p.sender) p.sender.replaceTrack(this.track).catch(() => {});
    this._sync();
  }
  _sync() { if (this.track) this.track.enabled = this.wantsToTalk; }
  // If you already allowed the microphone before, start it without asking again.
  async autoStart() {
    if (this.mode === 'OFF' || !this.supported) return;
    try { const p = await navigator.permissions.query({ name: 'microphone' }); if (p.state === 'granted') await this.startMic(); } catch (e) { /* not supported: wait for a click */ }
  }
  async setMode(mode) {
    this.mode = mode; try { localStorage.setItem(MODE_KEY, mode); } catch (e) { /* storage blocked */ }
    if (mode === 'OFF') { this.stopMic(); return true; }
    const ok = await this.startMic(); this._sync(); return ok;
  }
  cycleMode() { return this.setMode(MIC_MODES[(MIC_MODES.indexOf(this.mode) + 1) % MIC_MODES.length]); }
  toggleMute() { this.muted = !this.muted; this._sync(); }
  setPtt(held) { if (held !== this.ptt) { this.ptt = held; this._sync(); } }

  // ----- hearing others -----
  _ensureAudio() {
    if (this.ctx) return this.ctx;
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
    this.ctx = new AC(); this.master = this.ctx.createGain(); this.master.gain.value = 1; this.master.connect(this.ctx.destination);
    return this.ctx;
  }
  unlock() { const c = this._ensureAudio(); if (c && c.state === 'suspended') c.resume().catch(() => {}); } // browsers only allow sound after a click

  _makePeer(id) {
    const pc = new RTCPeerConnection({ iceServers: ICE });
    const peer = { pc, sender: null, panner: null, analyser: null, buf: null, el: null, offering: false, speaking: false, lastLoud: 0 };
    pc.ontrack = (e) => this._attach(peer, e.streams[0] || new MediaStream([e.track]));
    this.peers.set(id, peer);
    return peer;
  }
  _attach(peer, stream) { // route their voice through a 3D "panner" so it comes from their gorilla
    const ctx = this._ensureAudio(); if (!ctx) return;
    peer.el = new Audio(); peer.el.srcObject = stream; peer.el.muted = true; peer.el.play().catch(() => {}); // Chrome needs this to start the stream
    const src = ctx.createMediaStreamSource(stream), panner = ctx.createPanner(), analyser = ctx.createAnalyser();
    panner.panningModel = 'HRTF'; panner.distanceModel = 'inverse'; panner.refDistance = 1.5; panner.maxDistance = 40; panner.rolloffFactor = 0.9;
    analyser.fftSize = 256;
    src.connect(analyser); src.connect(panner); panner.connect(this.master);
    peer.src = src; peer.panner = panner; peer.analyser = analyser; peer.buf = new Uint8Array(analyser.fftSize);
  }

  // We offer to the players who were already in the room when we joined; they answer.
  async connectTo(id) {
    if (!this.supported || this.peers.has(id)) return;
    const peer = this._makePeer(id); peer.offering = true;
    const tr = peer.pc.addTransceiver('audio', { direction: 'sendrecv' }); peer.sender = tr.sender;
    if (this.track) tr.sender.replaceTrack(this.track).catch(() => {});
    try {
      await peer.pc.setLocalDescription(await peer.pc.createOffer()); await iceDone(peer.pc);
      const d = peer.pc.localDescription; this.sendSignal(id, { type: d.type, sdp: d.sdp });
    } catch (e) { this.drop(id); }
  }
  async handle(from, data) { // an offer or answer from another player
    if (!this.supported || !data) return;
    try {
      if (data.type === 'offer') {
        const mine = this.peers.get(from);
        if (mine && mine.offering && Number(this.selfId) < Number(from)) return; // we both offered at once: the lower id wins
        this.drop(from);
        const peer = this._makePeer(from);
        await peer.pc.setRemoteDescription({ type: 'offer', sdp: data.sdp });
        const tr = peer.pc.getTransceivers().find((t) => t.receiver && t.receiver.track && t.receiver.track.kind === 'audio');
        if (tr) { tr.direction = 'sendrecv'; peer.sender = tr.sender; if (this.track) tr.sender.replaceTrack(this.track).catch(() => {}); }
        await peer.pc.setLocalDescription(await peer.pc.createAnswer()); await iceDone(peer.pc);
        const d = peer.pc.localDescription; this.sendSignal(from, { type: d.type, sdp: d.sdp });
      } else if (data.type === 'answer') {
        const peer = this.peers.get(from);
        if (peer && peer.offering) { peer.offering = false; await peer.pc.setRemoteDescription({ type: 'answer', sdp: data.sdp }); }
      }
    } catch (e) { this.drop(from); }
  }
  drop(id) {
    const p = this.peers.get(id); if (!p) return;
    try { p.pc.close(); } catch (e) { /* already closed */ }
    try { if (p.src) p.src.disconnect(); if (p.panner) p.panner.disconnect(); } catch (e) { /* ignore */ }
    if (p.el) p.el.srcObject = null;
    this.peers.delete(id);
  }
  closeAll() { [...this.peers.keys()].forEach((id) => this.drop(id)); }

  // ----- where everyone is (called every frame) -----
  setListener(pos, fwd, up) { // where your head is and which way it faces
    if (!this.ctx) return;
    const L = this.ctx.listener;
    if (L.positionX) { L.positionX.value = pos.x; L.positionY.value = pos.y; L.positionZ.value = pos.z; L.forwardX.value = fwd.x; L.forwardY.value = fwd.y; L.forwardZ.value = fwd.z; L.upX.value = up.x; L.upY.value = up.y; L.upZ.value = up.z; }
    else { L.setPosition(pos.x, pos.y, pos.z); L.setOrientation(fwd.x, fwd.y, fwd.z, up.x, up.y, up.z); }
  }
  setPos(id, v) { // where another player's voice comes from
    const p = this.peers.get(id); if (!p || !p.panner) return;
    const n = p.panner;
    if (n.positionX) { n.positionX.value = v.x; n.positionY.value = v.y; n.positionZ.value = v.z; } else n.setPosition(v.x, v.y, v.z);
  }
  isSpeaking(id) { const p = this.peers.get(id); return !!p && p.speaking; }
  update(nowMs) { // works out who is talking, about 15 times a second
    if (nowMs - this._lastLevel < 66) return;
    this._lastLevel = nowMs;
    for (const p of this.peers.values()) {
      if (!p.analyser) continue;
      p.analyser.getByteTimeDomainData(p.buf);
      let loud = 0; for (let i = 0; i < p.buf.length; i++) loud = Math.max(loud, Math.abs(p.buf[i] - 128));
      if (loud > 10) p.lastLoud = nowMs;
      p.speaking = nowMs - p.lastLoud < 300;
    }
  }
}
