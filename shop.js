import * as THREE from 'three';

// The shop area, built onto the back of the lobby:
//
//                 SHOP      GAMEMODES        (two wings, angled like the design drawing)
//                     \       /
//                      \ HUB /               the hub has the BUNDLE stand in the middle
//                       |   |
//                       |ATM|                the corridor has the ATM on its right wall
//                      LOBBY
//
// Everything is built from the pieces main.js hands in, so it matches the rest of Gorlas.
// Walls are checked with "OBB" colliders: boxes that can be turned, so the angled wings stay solid.

const H = 4;              // ceiling height (same as the lobby)
const WALL_T = 0.2;       // wall thickness you see
const COL_T = 0.6;        // wall thickness for collisions (thicker, so fast hands cannot slip through)
const PI = Math.PI;
const W = 3.5;            // corridor width
const L = W / Math.SQRT2; // how much the hub's top corners are cut to make room for a wing

const fmtDuration = (ms) => {
  const m = Math.max(1, Math.ceil(ms / 60000));
  return m >= 60 ? `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m` : `${m}m`;
};
function pebble(g, x, y, s) { // the little Shiny Pebble icon
  g.fillStyle = '#8ee4d0'; g.beginPath(); g.ellipse(x, y, s, s * 0.75, -0.4, 0, 6.3); g.fill();
  g.strokeStyle = '#2f8f7c'; g.lineWidth = Math.max(2, s * 0.12); g.stroke();
  g.fillStyle = 'rgba(255,255,255,0.6)'; g.beginPath(); g.ellipse(x - s * 0.3, y - s * 0.3, s * 0.25, s * 0.12, -0.6, 0, 6.3); g.fill();
}

export function buildShopArea(deps) {
  const { scene, std, makePanel, uiPanels, wallMat, CATALOG, economy, getWallet, actions, getCosmetic, createGorilla, updateGorilla, setGorillaOutfit, setGorillaColor, getSkinColor, enableHole = false } = deps; // enableHole: the Gamemodes room's hole to the Backrooms (not switched on yet)
  const colliders = [];
  const root = new THREE.Group(); scene.add(root);
  const redraws = [];       // everything that needs redrawing when the wallet changes
  const spinners = [];      // floating items that slowly turn
  const flashers = [];      // panels that show a short message

  // ----- frames: a place with its own turn, so the wings can be built straight and then angled -----
  function frame(ox, oz, angle) {
    const g = new THREE.Group(); g.position.set(ox, 0, oz); g.rotation.y = angle; root.add(g);
    return { g, ox, oz, cos: Math.cos(angle), sin: Math.sin(angle) };
  }
  const solid = (f, x0, y0, z0, x1, y1, z1) => colliders.push({ x: f.ox, z: f.oz, cos: f.cos, sin: f.sin, box: new THREE.Box3(new THREE.Vector3(x0, y0, z0), new THREE.Vector3(x1, y1, z1)) });
  const tileUVs = (geo, sx, sy) => { const uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * sx, uv.getY(i) * sy); };
  const box = (f, w, h, d, mat, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); f.g.add(m); return m; };

  function wallX(f, x0, x1, z, mat = wallMat) { // a wall running along x
    const geo = new THREE.BoxGeometry(x1 - x0, H, WALL_T); tileUVs(geo, (x1 - x0) / 12, 1);
    const m = new THREE.Mesh(geo, mat); m.position.set((x0 + x1) / 2, H / 2, z); f.g.add(m);
    solid(f, x0 - 0.1, 0, z - COL_T / 2, x1 + 0.1, H, z + COL_T / 2);
  }
  function wallZ(f, z0, z1, x, mat = wallMat) { // a wall running along z
    const geo = new THREE.BoxGeometry(WALL_T, H, z1 - z0); tileUVs(geo, (z1 - z0) / 12, 1);
    const m = new THREE.Mesh(geo, mat); m.position.set(x, H / 2, (z0 + z1) / 2); f.g.add(m);
    solid(f, x - COL_T / 2, 0, z0 - 0.1, x + COL_T / 2, H, z1 + 0.1);
  }

  // ----- floors and ceilings from outlines (corners as [x, z]); one 1 m tile per meter -----
  const tileTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
    g.fillStyle = '#d5dde1'; g.fillRect(0, 0, 64, 64); g.strokeStyle = '#9fb0b9'; g.lineWidth = 3; g.strokeRect(0, 0, 64, 64);
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
  })();
  const floorMat = (color) => new THREE.MeshStandardMaterial({ map: tileTex, color, roughness: 0.4, metalness: 0.15, side: THREE.DoubleSide });
  const ceilMat = new THREE.MeshStandardMaterial({ color: 0xe6ebee, roughness: 0.9, side: THREE.DoubleSide });
  const lightMat = new THREE.MeshBasicMaterial({ color: 0xf4fffa });
  function flat(f, pts, y, mat) {
    const geo = new THREE.ShapeGeometry(new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, -z)))); geo.rotateX(-PI / 2);
    const m = new THREE.Mesh(geo, mat); m.position.y = y; f.g.add(m);
  }
  const room = (f, pts, floorColor) => { flat(f, pts, 0.002, floorMat(floorColor)); flat(f, pts, H, ceilMat); };
  const lamps = (f, spots) => spots.forEach(([x, z]) => box(f, 1.4, 0.05, 0.45, lightMat, x, H - 0.03, z));

  // ----- interactive panels (point and pull the trigger, like the computer) -----
  function addUi(panel, ui, getButtons, onPress) {
    uiPanels.push({
      mesh: panel.mesh,
      buttonAt(uv) {
        const x = uv.x * panel.w, y = (1 - uv.y) * panel.h;
        const b = getButtons().find((r) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h);
        return b ? b.id : '';
      },
      press: onPress,
      setHover(id) { if (id !== ui.hover) { ui.hover = id; panel.redraw(); } },
    });
  }
  function flash(ui, panel, text) { ui.msg = text; ui.msgUntil = performance.now() + 2200; panel.redraw(); if (!flashers.includes(ui)) flashers.push({ ui, panel }); }
  const button = (g, b, label, color, hover, px = 36) => {
    g.fillStyle = hover ? '#ffffff22' : 'transparent'; g.fillStyle = color; g.fillRect(b.x, b.y, b.w, b.h);
    if (hover) { g.fillStyle = 'rgba(255,255,255,0.22)'; g.fillRect(b.x, b.y, b.w, b.h); }
    g.strokeStyle = hover ? '#ffffff' : 'rgba(255,255,255,0.45)'; g.lineWidth = 4; g.strokeRect(b.x + 2, b.y + 2, b.w - 4, b.h - 4);
    g.fillStyle = '#fff'; g.font = `bold ${px}px sans-serif`; g.textAlign = 'center'; g.fillText(label, b.x + b.w / 2, b.y + b.h / 2 + px * 0.35);
  };
  const frameBox = (f, w, h, x, y, z) => box(f, w + 0.1, h + 0.1, 0.05, std(0x263238), x, y, z - 0.035);

  // =====================================================================
  // Corridor and hub (world frame)
  // =====================================================================
  const f0 = frame(0, 0, 0);
  room(f0, [[-W / 2, -6], [W / 2, -6], [W / 2, -13], [-W / 2, -13]], 0xdfe9ee);                       // corridor
  wallZ(f0, -13, -6, -W / 2); wallZ(f0, -13, -6, W / 2);
  lamps(f0, [[0, -8], [0, -11.5]]);

  const hubPts = [[-5, -13], [5, -13], [5, -21 + L], [5 - L, -21], [-5 + L, -21], [-5, -21 + L]];  // the top corners are cut for the wings
  room(f0, hubPts, 0xd9e4ea);
  wallX(f0, -5, -W / 2, -13); wallX(f0, W / 2, 5, -13);                                              // south wall, with the corridor opening
  wallZ(f0, -21 + L, -13, -5); wallZ(f0, -21 + L, -13, 5);
  wallX(f0, -(5 - L), 5 - L, -21);                                                                   // north wall
  lamps(f0, [[-2.5, -15], [2.5, -15], [-2.5, -19], [2.5, -19]]);

  // signs on the hub's north wall
  const arrowSign = (label, dir) => makePanel(2.1, 0.7, 640, (g, w, h) => {
    g.fillStyle = '#0b1218'; g.fillRect(0, 0, w, h); g.strokeStyle = '#44ffaa'; g.lineWidth = 6; g.strokeRect(6, 6, w - 12, h - 12);
    g.fillStyle = '#44ffaa'; g.font = 'bold 74px sans-serif'; g.textAlign = 'center'; g.fillText(label, w / 2, h / 2 + 26);
    const ax = dir < 0 ? 60 : w - 60; g.beginPath(); g.moveTo(ax - dir * 28, h / 2); g.lineTo(ax + dir * 28, h / 2 - 34); g.lineTo(ax + dir * 28, h / 2 + 34); g.closePath(); g.fill();
  });
  const signL = arrowSign('SHOP', -1), signR = arrowSign('GAMEMODES', 1);
  signL.mesh.position.set(-1.25, 2.7, -20.88); signR.mesh.position.set(1.25, 2.7, -20.88);
  signL.mesh.scale.setScalar(0.55); signR.mesh.scale.setScalar(0.55);
  f0.g.add(signL.mesh, signR.mesh);
  signR.mesh.scale.set(0.58, 0.55, 1);

  // =====================================================================
  // ATM (right wall of the corridor)
  // =====================================================================
  const atm = new THREE.Group(); atm.position.set(1.4, 0, -9); atm.rotation.y = -PI / 2; f0.g.add(atm);
  const atmBody = std(0x2f3b45, { metalness: 0.4, roughness: 0.5 });
  const put = (parent, geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); parent.add(m); return m; };
  put(atm, new THREE.BoxGeometry(0.9, 1.9, 0.45), atmBody, 0, 0.95, 0);
  put(atm, new THREE.BoxGeometry(0.92, 0.05, 0.47), std(0x44ffaa, { metalness: 0.2, roughness: 0.4 }), 0, 1.92, 0);
  put(atm, new THREE.BoxGeometry(0.3, 0.03, 0.03), std(0x0b0b0b), 0, 0.98, 0.235);   // card slot
  put(atm, new THREE.BoxGeometry(0.5, 0.07, 0.04), std(0x0b0b0b), 0, 0.5, 0.235);    // cash slot
  const keypad = makePanel(0.46, 0.26, 256, (g, w, h) => {
    g.fillStyle = '#1b252d'; g.fillRect(0, 0, w, h);
    for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) { g.fillStyle = '#44525c'; g.fillRect(14 + c * 60, 12 + r * 78, 50, 62); }
  });
  keypad.mesh.position.set(0, 0.78, 0.235); atm.add(keypad.mesh);
  solid(f0, 1.15, 0, -9.5, W / 2 + 0.3, 2.1, -8.5);

  const atmUi = { hover: '', msg: '', msgUntil: 0, page: 'menu' };
  const atmButtons = () => (atmUi.page === 'balance' ? [{ id: 'back', x: 138, y: 330, w: 300, h: 72 }]
    : [{ id: 'balance', x: 40, y: 92, w: 496, h: 84 }, { id: 'claim', x: 40, y: 196, w: 496, h: 84 }]);
  const atmPanel = makePanel(0.72, 0.54, 576, (g, w, h) => {
    const wal = getWallet(), nextAt = economy.nextClaimAt(wal, CATALOG), ready = Date.now() >= nextAt;
    g.fillStyle = '#071a14'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#44ffaa'; g.font = 'bold 40px monospace'; g.textAlign = 'left'; g.fillText('GORLAS ATM', 30, 52);
    g.fillRect(30, 64, w - 60, 3);
    g.textAlign = 'center';
    if (atmUi.page === 'balance') {
      pebble(g, w / 2 - 20 - String(wal.pebbles).length * 22, 160, 30);
      g.fillStyle = '#fff'; g.font = 'bold 88px sans-serif'; g.textAlign = 'center'; g.fillText(String(wal.pebbles), w / 2 + 30, 185);
      g.fillStyle = '#a8d8c0'; g.font = '32px sans-serif'; g.fillText('Shiny Pebbles', w / 2, 235);
      g.fillStyle = ready ? '#ffe082' : '#9fb0b9'; g.font = '30px sans-serif'; g.fillText(ready ? 'Daily reward is ready!' : `Next reward in ${fmtDuration(nextAt - Date.now())}`, w / 2, 292);
    }
    for (const b of atmButtons()) {
      const hov = atmUi.hover === b.id;
      if (b.id === 'balance') button(g, b, 'CHECK BALANCE', '#1c6b4c', hov, 34);
      else if (b.id === 'claim') button(g, b, ready ? `CLAIM +${CATALOG.dailyAmount} DAILY` : 'NOT READY YET', ready ? '#2e7d32' : '#4a4f55', hov, 34);
      else button(g, b, 'BACK', '#1c6b4c', hov, 32);
    }
    if (atmUi.page === 'menu') {
      g.fillStyle = ready ? '#ffe082' : '#9fb0b9'; g.font = '30px sans-serif';
      g.fillText(ready ? 'Your daily reward is ready!' : `Next reward in ${fmtDuration(nextAt - Date.now())}`, w / 2, 336);
      g.fillStyle = '#5c8a74'; g.font = '24px sans-serif'; g.fillText(`${wal.pebbles} Shiny Pebbles saved`, w / 2, 372);
    }
    if (atmUi.msg && performance.now() < atmUi.msgUntil) { g.fillStyle = '#ffe082'; g.font = 'bold 34px sans-serif'; g.fillText(atmUi.msg, w / 2, 418); }
  });
  atmPanel.mesh.position.set(0, 1.45, 0.235); atm.add(atmPanel.mesh);
  addUi(atmPanel, atmUi, atmButtons, async (id) => {
    if (id === 'balance') { atmUi.page = 'balance'; atmPanel.redraw(); }
    else if (id === 'back') { atmUi.page = 'menu'; atmPanel.redraw(); }
    else if (id === 'claim') {
      const res = await actions.claimDaily();
      flash(atmUi, atmPanel, res.ok ? `+${res.gained} Shiny Pebbles!` : res.error === 'not ready' ? 'Come back later!' : res.error);
    }
  });
  redraws.push(atmPanel);
  const atmSign = makePanel(0.7, 0.2, 256, (g, w, h) => { g.fillStyle = '#0b1218'; g.fillRect(0, 0, w, h); g.fillStyle = '#44ffaa'; g.font = 'bold 72px sans-serif'; g.textAlign = 'center'; g.fillText('ATM', w / 2, h / 2 + 24); });
  atmSign.mesh.position.set(0, 2.1, 0.235); atm.add(atmSign.mesh);

  // =====================================================================
  // Bundle stand (middle of the hub)
  // =====================================================================
  const kiosk = new THREE.Group(); kiosk.position.set(0, 0, -17); f0.g.add(kiosk);
  put(kiosk, new THREE.CylinderGeometry(1.1, 1.2, 0.3, 32), std(0x1b262d, { metalness: 0.5, roughness: 0.4 }), 0, 0.15, 0);
  put(kiosk, new THREE.TorusGeometry(1.0, 0.025, 8, 48), new THREE.MeshBasicMaterial({ color: 0x44ffaa }), 0, 0.31, 0).rotation.x = PI / 2;
  const bundleLabel = makePanel(1.2, 0.3, 384, (g, w, h) => { g.fillStyle = '#0b1218'; g.fillRect(0, 0, w, h); g.strokeStyle = '#44ffaa'; g.lineWidth = 5; g.strokeRect(4, 4, w - 8, h - 8); g.fillStyle = '#44ffaa'; g.font = 'bold 84px sans-serif'; g.textAlign = 'center'; g.fillText('BUNDLE', w / 2, h / 2 + 28); });
  bundleLabel.mesh.position.set(0, 0.16, 1.215); bundleLabel.mesh.rotation.x = -0.1; kiosk.add(bundleLabel.mesh);
  solid(f0, -0.78, 0, -17.78, 0.78, 0.3, -16.22);
  const bundleSpin = new THREE.Group(); bundleSpin.position.set(0, 1.45, 0); kiosk.add(bundleSpin); spinners.push(bundleSpin);
  // the board behind the stand
  box(f0, 2.8, 1.6, 0.08, std(0x263238), 0, 1.7, -18.8);
  box(f0, 0.1, 1.0, 0.1, std(0x263238), -1.2, 0.5, -18.75); box(f0, 0.1, 1.0, 0.1, std(0x263238), 1.2, 0.5, -18.75);
  solid(f0, -1.4, 0, -19.1, 1.4, 2.6, -18.5);
  let bundleIdx = 0;
  const bundleUi = { hover: '', msg: '', msgUntil: 0 };
  const bundleButtons = () => [{ id: 'prev', x: 40, y: 480, w: 230, h: 90 }, { id: 'buy', x: 300, y: 480, w: 424, h: 90 }, { id: 'next', x: 754, y: 480, w: 230, h: 90 }];
  const bundleSums = (b) => b.items.reduce((t, id) => t + economy.itemOf(CATALOG, id).price, 0);
  const bundlePanel = makePanel(2.6, 1.5, 1024, (g, w, h) => {
    const wal = getWallet(), b = CATALOG.bundles[bundleIdx], sum = bundleSums(b);
    const allOwned = b.items.every((id) => wal.owned.includes(id)), afford = wal.pebbles >= b.price;
    g.fillStyle = '#0f1c24'; g.fillRect(0, 0, w, h); g.strokeStyle = '#44ffaa'; g.lineWidth = 8; g.strokeRect(8, 8, w - 16, h - 16);
    g.textAlign = 'left'; g.fillStyle = '#44ffaa'; g.font = 'bold 52px sans-serif'; g.fillText('BUNDLES', 44, 84);
    g.textAlign = 'right'; g.fillStyle = '#fff'; g.font = 'bold 44px sans-serif'; g.fillText(String(wal.pebbles), w - 60, 80); pebble(g, w - 60 - String(wal.pebbles).length * 25 - 40, 66, 22);
    g.textAlign = 'center'; g.fillStyle = '#ffe082'; g.font = 'bold 68px sans-serif'; g.fillText(b.name, w / 2, 170);
    g.fillStyle = '#5c8a74'; g.font = '28px sans-serif'; g.fillText(`${bundleIdx + 1} of ${CATALOG.bundles.length}`, w / 2, 208);
    g.textAlign = 'left'; g.font = '36px sans-serif';
    b.items.forEach((id, i) => {
      const it = economy.itemOf(CATALOG, id), own = wal.owned.includes(id);
      g.fillStyle = own ? '#9fe8c0' : '#fff'; g.fillText(`${own ? '✓' : '•'} ${it.name}`, 60, 262 + i * 46);
      g.fillStyle = own ? '#5c8a74' : '#a8d8c0'; g.textAlign = 'right'; g.fillText(own ? 'owned' : String(it.price), 560, 262 + i * 46); g.textAlign = 'left';
    });
    g.textAlign = 'center'; g.fillStyle = '#a8d8c0'; g.font = '30px sans-serif'; g.fillText('BUNDLE PRICE', 790, 262);
    pebble(g, 700, 322, 26); g.fillStyle = '#fff'; g.font = 'bold 76px sans-serif'; g.textAlign = 'left'; g.fillText(String(b.price), 740, 348);
    g.textAlign = 'center'; g.fillStyle = '#a8d8c0'; g.font = '28px sans-serif'; g.fillText(`${sum} if bought separately`, 790, 392);
    g.fillStyle = '#9fe8c0'; g.font = 'bold 32px sans-serif'; g.fillText(`you save ${sum - b.price}`, 790, 432);
    const bs = bundleButtons();
    button(g, bs[0], 'PREV', '#1c6b4c', bundleUi.hover === 'prev', 36);
    button(g, bs[1], allOwned ? 'YOU OWN IT ALL' : afford ? `BUY FOR ${b.price}` : `NEED ${b.price - wal.pebbles} MORE`, allOwned ? '#4a4f55' : afford ? '#2e7d32' : '#4a4f55', bundleUi.hover === 'buy', 38);
    button(g, bs[2], 'NEXT', '#1c6b4c', bundleUi.hover === 'next', 36);
    if (bundleUi.msg && performance.now() < bundleUi.msgUntil) { g.fillStyle = '#ffe082'; g.font = 'bold 34px sans-serif'; g.textAlign = 'center'; g.fillText(bundleUi.msg, w / 2, 468); }
  });
  bundlePanel.mesh.position.set(0, 1.7, -18.74); f0.g.add(bundlePanel.mesh);
  function showBundle() { // the bundle's items float above the stand
    bundleSpin.clear();
    const b = CATALOG.bundles[bundleIdx], n = b.items.length;
    b.items.forEach((id, i) => {
      const c = getCosmetic(id), a = (i / n) * PI * 2, holder = new THREE.Group(), sc = c.attach === 'body' ? 1.0 : 1.6;
      const m = new THREE.Mesh(c.geometry, c.material); m.scale.setScalar(sc); m.position.copy(c.center).multiplyScalar(-sc);
      holder.position.set(Math.cos(a) * 0.7, Math.sin(i * 1.7) * 0.08, Math.sin(a) * 0.7); holder.add(m); bundleSpin.add(holder);
    });
  }
  addUi(bundlePanel, bundleUi, bundleButtons, async (id) => {
    const n = CATALOG.bundles.length;
    if (id === 'prev') bundleIdx = (bundleIdx + n - 1) % n;
    else if (id === 'next') bundleIdx = (bundleIdx + 1) % n;
    if (id === 'prev' || id === 'next') { showBundle(); bundlePanel.redraw(); return; }
    const b = CATALOG.bundles[bundleIdx], wal = getWallet();
    if (b.items.every((i) => wal.owned.includes(i))) return flash(bundleUi, bundlePanel, 'You already own all of these');
    if (wal.pebbles < b.price) return flash(bundleUi, bundlePanel, 'Not enough Shiny Pebbles');
    const res = await actions.buyBundle(b.id);
    flash(bundleUi, bundlePanel, res.ok ? `Bought ${b.name}!` : res.error);
  });
  redraws.push(bundlePanel); showBundle();

  // =====================================================================
  // Wings (angled like the drawing): corridor, then a big room
  // =====================================================================
  // withHole: a ragged hole in the right-hand wall, with a small dim yellow passage behind it. Walking in sends you to the Backrooms.
  const HOLE = { z: -14, w: 1.8, h: 2.4 };
  function wing(ox, oz, angle, floorColor, withHole = false) {
    const f = frame(ox, oz, angle);
    room(f, [[-W / 2, 0], [W / 2, 0], [W / 2, -8], [-W / 2, -8]], 0xdfe9ee);
    room(f, [[-6, -8], [6, -8], [6, -20], [-6, -20]], floorColor);
    wallZ(f, -8, 0, -W / 2); wallZ(f, -8, 0, W / 2);
    wallX(f, -6, -W / 2, -8); wallX(f, W / 2, 6, -8);
    wallZ(f, -20, -8, -6); wallX(f, -6, 6, -20);
    if (!withHole) wallZ(f, -20, -8, 6);
    else {
      const z0 = HOLE.z - HOLE.w / 2, z1 = HOLE.z + HOLE.w / 2;
      wallZ(f, -20, z0, 6); wallZ(f, z1, -8, 6);                                         // the wall, with a gap in it
      const lintel = new THREE.Mesh(new THREE.BoxGeometry(WALL_T, H - HOLE.h, HOLE.w), wallMat); lintel.position.set(6, HOLE.h + (H - HOLE.h) / 2, HOLE.z); f.g.add(lintel);
      solid(f, 6 - COL_T / 2, HOLE.h, z0, 6 + COL_T / 2, H, z1);                         // the wall above the hole
      const dirty = wallMat.clone(); dirty.color.set(0xe6cf7a);                           // yellow wallpaper inside
      room(f, [[6, z0 - 0.3], [8.2, z0 - 0.3], [8.2, z1 + 0.3], [6, z1 + 0.3]], 0xcdb04a); // the passage: a small room behind the wall
      wallX(f, 6, 8.2, z0 - 0.3, dirty); wallX(f, 6, 8.2, z1 + 0.3, dirty); wallZ(f, z0 - 0.3, z1 + 0.3, 8.2, dirty);
      box(f, 1.0, 0.05, 0.4, new THREE.MeshBasicMaterial({ color: 0xfff1b5 }), 7.1, H - 0.03, HOLE.z); // one harsh light
      for (const [rx, rz, rs, ry] of [[5.3, z0 - 0.5, 0.3, 0.4], [5.1, z1 + 0.6, 0.25, 1.2], [5.7, z0 + 0.1, 0.18, 2.1], [5.4, z1 - 0.2, 0.22, 0.2]]) { // rubble from the broken wall
        const piece = box(f, rs, rs * 0.6, rs * 0.8, std(0x8a8d90), rx, rs * 0.3, rz); piece.rotation.y = ry;
      }
    }
    lamps(f, [[0, -3], [0, -6.5], [-3, -11], [3, -11], [-3, -16], [3, -16]]);
    return f;
  }
  const mouthR = [5 - L / 2, -21 + L / 2];
  const fShop = wing(-mouthR[0], mouthR[1], PI / 4, 0xe9dcc4);
  const fModes = wing(mouthR[0], mouthR[1], -PI / 4, 0x59616b, !!enableHole);

  // ----- GAMEMODES: an empty room with one sign -----
  const soon = makePanel(6, 1.4, 1024, (g, w, h) => {
    g.fillStyle = '#10161c'; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; g.font = 'bold 150px sans-serif'; g.textAlign = 'center'; g.fillText('coming soon :)', w / 2, h / 2 + 52);
  });
  soon.mesh.position.set(0, 2.0, -19.88); fModes.g.add(soon.mesh);

  // ----- SHOP -----
  const f = fShop;
  const pedestals = new THREE.InstancedMesh(new THREE.BoxGeometry(0.9, 1.0, 0.5), std(0x2b3640, { metalness: 0.3, roughness: 0.5 }), CATALOG.items.length);
  f.g.add(pedestals);
  const spots = [];                                                              // [x, z, turn] for each of the 20 stations
  for (const x of [-5, -3, -1, 1, 3, 5]) spots.push([x, -19.6, 0]);              // far wall
  for (const z of [-17.6, -15.7, -13.8, -11.9, -10.0]) spots.push([-5.55, z, PI / 2]); // left wall
  for (const x of [-4.8, -2.8]) spots.push([x, -8.45, PI]);                      // near wall, left of the door
  for (const x of [2.8, 4.8]) spots.push([x, -8.45, PI]);                        // near wall, right of the door
  for (const z of [-10.0, -11.9, -13.8, -15.7, -17.6]) spots.push([5.55, z, -PI / 2]); // right wall
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);

  CATALOG.items.forEach((item, i) => {
    const [x, z, turn] = spots[i];
    m4.compose(new THREE.Vector3(x, 0.5, z), q.setFromAxisAngle(up, turn), new THREE.Vector3(1, 1, 1)); pedestals.setMatrixAt(i, m4);
    solid(f, x - 0.5, 0, z - 0.5, x + 0.5, 1.0, z + 0.5);
    const sg = new THREE.Group(); sg.position.set(x, 0, z); sg.rotation.y = turn; f.g.add(sg);
    const ui = { hover: '', msg: '', msgUntil: 0 };
    const panel = makePanel(0.8, 0.5, 320, (g, w, h) => {
      const wal = getWallet(), own = wal.owned.includes(item.id), eq = wal.equipped.includes(item.id), afford = wal.pebbles >= item.price;
      g.fillStyle = '#0f1c24'; g.fillRect(0, 0, w, h); g.strokeStyle = eq ? '#ffd54f' : '#44ffaa'; g.lineWidth = 5; g.strokeRect(3, 3, w - 6, h - 6);
      g.textAlign = 'center'; g.fillStyle = '#fff'; g.font = `bold ${item.name.length > 11 ? 27 : 31}px sans-serif`; g.fillText(item.name, w / 2, 42);
      if (ui.msg && performance.now() < ui.msgUntil) { g.fillStyle = '#ffab91'; g.font = 'bold 24px sans-serif'; g.fillText(ui.msg, w / 2, 86); }
      else if (own) { g.fillStyle = eq ? '#ffd54f' : '#9fe8c0'; g.font = 'bold 28px sans-serif'; g.fillText(eq ? 'EQUIPPED' : 'OWNED', w / 2, 86); }
      else { pebble(g, w / 2 - 40, 76, 16); g.fillStyle = '#fff'; g.font = 'bold 36px sans-serif'; g.textAlign = 'left'; g.fillText(String(item.price), w / 2 - 14, 88); g.textAlign = 'center'; }
      const label = eq ? 'UNEQUIP' : own ? 'EQUIP' : afford ? 'BUY' : `NEED ${item.price - wal.pebbles} MORE`;
      button(g, { x: 20, y: 112, w: 280, h: 76 }, label, eq ? '#8a5a1c' : own ? '#1c6b4c' : afford ? '#2e7d32' : '#4a4f55', ui.hover === 'act', label.length > 8 ? 26 : 36);
    });
    panel.mesh.position.set(0, 0.6, 0.265); sg.add(panel.mesh);
    addUi(panel, ui, () => [{ id: 'act', x: 20, y: 112, w: 280, h: 76 }], async () => {
      const wal = getWallet(), own = wal.owned.includes(item.id);
      if (!own && wal.pebbles < item.price) return flash(ui, panel, 'Not enough Shiny Pebbles');
      const res = own ? await actions.toggleEquip(item.id) : await actions.buyItem(item.id);
      if (!res.ok) flash(ui, panel, res.error);
    });
    redraws.push(panel);
    const c = getCosmetic(item.id), pivot = new THREE.Group(), sc = c.attach === 'body' ? 1.0 : 2.1;
    pivot.position.set(0, 1.6, 0); sg.add(pivot); spinners.push(pivot);
    const mesh = new THREE.Mesh(c.geometry, c.material); mesh.scale.setScalar(sc); mesh.position.copy(c.center).multiplyScalar(-sc); pivot.add(mesh);
  });

  // your gorilla, wearing whatever you have equipped, on a platform in the middle
  put(f.g, new THREE.CylinderGeometry(1.15, 1.25, 0.3, 32), std(0x1b262d, { metalness: 0.5, roughness: 0.4 }), 0, 0.15, -14);
  put(f.g, new THREE.TorusGeometry(1.05, 0.025, 8, 48), new THREE.MeshBasicMaterial({ color: 0xffd54f }), 0, 0.31, -14).rotation.x = PI / 2;
  solid(f, -0.8, 0, -14.8, 0.8, 0.3, -13.2);
  const preview = createGorilla(getSkinColor());
  f.g.add(preview.all);
  const headY = preview.glb ? 0.8 : 1.3;                                         // the rigged model has a shorter body than the simple gorilla
  const _a = new THREE.Vector3(0, headY, -14), _b = new THREE.Vector3(-0.38, headY - 0.58, -14.06), _c = new THREE.Vector3(0.38, headY - 0.58, -14.06);
  updateGorilla(preview, _a, PI, 0, 0, _b, _c);                                  // arms hang down, facing the entrance
  const youLabel = makePanel(1.3, 0.26, 512, (g, w, h) => { g.fillStyle = '#0b1218'; g.fillRect(0, 0, w, h); g.fillStyle = '#ffd54f'; g.font = 'bold 70px sans-serif'; g.textAlign = 'center'; g.fillText('YOUR GORILLA', w / 2, h / 2 + 24); });
  youLabel.mesh.position.set(0, headY + 1.3, -14); youLabel.mesh.rotation.y = 0; f.g.add(youLabel.mesh);
  // ...and a big Shiny Pebbles balance on the far wall
  const bank = makePanel(3.6, 0.85, 1024, (g, w, h) => {
    const wal = getWallet(), s = String(wal.pebbles);
    g.fillStyle = '#10202a'; g.fillRect(0, 0, w, h); g.strokeStyle = '#44ffaa'; g.lineWidth = 7; g.strokeRect(7, 7, w - 14, h - 14);
    g.textAlign = 'left'; g.fillStyle = '#44ffaa'; g.font = 'bold 74px sans-serif'; g.fillText('SHOP', 44, 100);
    g.textAlign = 'right'; g.fillStyle = '#a8d8c0'; g.font = '34px sans-serif'; g.fillText('Shiny Pebbles', w - 52, 62);
    g.fillStyle = '#fff'; g.font = 'bold 84px sans-serif'; g.fillText(s, w - 52, 146); pebble(g, w - 52 - s.length * 48 - 74, 118, 34);
    g.fillStyle = '#5c8a74'; g.font = '30px sans-serif'; g.textAlign = 'left'; g.fillText(`claim ${CATALOG.dailyAmount} free every day at the ATM`, 44, 170);
  });
  bank.mesh.position.set(0, 3.0, -19.87); f.g.add(bank.mesh);
  const bankFrame = box(f, 3.7, 0.95, 0.05, std(0x263238), 0, 3.0, -19.91); void bankFrame;
  redraws.push(bank);

  // =====================================================================
  function refresh() {
    redraws.forEach((p) => p.redraw());
    const wal = getWallet();
    setGorillaOutfit(preview, wal.equipped); setGorillaColor(preview, getSkinColor());
  }
  let lastSecond = -1;
  function tick(dt, nowMs) {
    for (const s of spinners) s.rotation.y += dt * 0.8;
    for (let i = flashers.length - 1; i >= 0; i--) { const fl = flashers[i]; if (performance.now() > fl.ui.msgUntil) { fl.ui.msg = ''; fl.panel.redraw(); flashers.splice(i, 1); } }
    const sec = Math.floor(nowMs / 1000);
    if (sec !== lastSecond) { lastSecond = sec; atmPanel.redraw(); } // keeps the "next reward in..." countdown fresh
  }
  refresh();
  // is a point (a player's head) at the far end of the passage behind the hole in the Gamemodes room?
  function inHole(x, y, z) {
    const dx = x - fModes.ox, dz = z - fModes.oz, lx = dx * fModes.cos - dz * fModes.sin, lz = dx * fModes.sin + dz * fModes.cos;
    return lx > 7.3 && lx < 8.2 && Math.abs(lz - HOLE.z) < HOLE.w / 2 + 0.3 && y < 3.2;
  }
  return { colliders, refresh, tick, inHole };
}
