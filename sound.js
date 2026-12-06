// Game sound effects: footsteps, being tagged, tagging someone, and the end of a round.
// The files are in the sounds/ folder. They are loaded once and played through the browser's audio system.
// Browsers only allow sound after the player has clicked something, so nothing plays before that (unlock() is called on clicks).

export class Sound {
  constructor(files, volume = 1) {
    this.files = files;                 // { name: 'url' }
    this.buffers = {};                  // name -> decoded sound
    this.last = {};                     // when each sound key last played (to stop machine-gun repeats)
    this.ctx = null; this.master = null;
    const AC = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
    if (AC) {
      this.ctx = new AC(); this.master = this.ctx.createGain(); this.master.gain.value = volume; this.master.connect(this.ctx.destination);
      this.ready = this.load(); // resolves when every sound has been loaded (or failed)
    } else this.ready = Promise.resolve();
  }
  async load() {
    for (const [name, url] of Object.entries(this.files)) {
      try { this.buffers[name] = await this.ctx.decodeAudioData(await (await fetch(url)).arrayBuffer()); }
      catch (e) { /* a missing or broken file just means that sound stays silent */ }
    }
  }
  unlock() { if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume().catch(() => {}); }
  // play('grass', { volume, rate, key, minGap }): key + minGap stop the same sound from retriggering too fast
  play(name, { volume = 1, rate = 1, key = name, minGap = 0 } = {}) {
    const buf = this.buffers[name];
    if (!buf || !this.ctx || this.ctx.state !== 'running') return;
    const t = performance.now();
    if (minGap && t - (this.last[key] || 0) < minGap) return;
    this.last[key] = t;
    const src = this.ctx.createBufferSource(), gain = this.ctx.createGain();
    src.buffer = buf; src.playbackRate.value = rate; gain.gain.value = volume;
    src.connect(gain); gain.connect(this.master); src.start();
  }
}
