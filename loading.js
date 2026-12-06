import * as THREE from 'three';

// The gorilla on the loading screen (see index.html): the real player model, as a head-and-shoulders portrait.
// It is drawn small and enlarged with hard pixel edges, to match the pixel look of the logo and the bar.
// It swings its head a little while you wait, and goes away when you press PLAY.

export function startPortrait({ canvas, createGorilla, updateGorilla, setGorillaColor }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: true });
  renderer.setPixelRatio(1); renderer.setSize(canvas.width, canvas.height, false); renderer.setClearColor(0xffffff, 0);

  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xffffff, 0x9bb59f, 1.25));
  const sun = new THREE.DirectionalLight(0xffffff, 1.5); sun.position.set(-1.5, 2, 3); scene.add(sun);
  const camera = new THREE.PerspectiveCamera(32, canvas.width / canvas.height, 0.1, 10);
  camera.position.set(0, -0.1, 1.45); camera.lookAt(0, -0.1, 0);

  const gorilla = createGorilla(new THREE.Color(0x2f7a45));
  const away = new THREE.Vector3(0, -3, 0);                                   // arms are not shown in a portrait
  updateGorilla(gorilla, new THREE.Vector3(0, 0, 0), Math.PI, 0, 0, away, away);
  for (const m of [...gorilla.arms, ...gorilla.fists, ...gorilla.shoulders]) m.visible = false;

  // the mascot's extras, from the drawing: a beanie, a black band across the face, big eyes and a gray muzzle
  const mat = (color, rough = 0.8) => new THREE.MeshStandardMaterial({ color, roughness: rough });
  const add = (geo, m, x, y, z, sx = 1, sy = 1, sz = 1) => { const mesh = new THREE.Mesh(geo, m); mesh.position.set(x, y, z); mesh.scale.set(sx, sy, sz); gorilla.head.add(mesh); return mesh; };
  const ball = new THREE.SphereGeometry(1, 16, 12), cube = new THREE.BoxGeometry(1, 1, 1), tube = new THREE.CylinderGeometry(1, 1, 1, 20);
  const green = mat(0x256b3a), white = mat(0xffffff, 0.4), black = mat(0x0a0a0a, 0.4), gray = mat(0x777777, 0.9);
  add(ball, green, 0, 0.1, 0.01, 0.185, 0.13, 0.195);                         // beanie
  add(tube, green, 0, 0.075, 0.01, 0.19, 0.04, 0.2);                          // its folded rim
  add(cube, black, 0, 0.058, -0.158, 0.56, 0.05, 0.05);                       // the black band
  for (const s of [-1, 1]) {
    add(ball, white, s * 0.066, -0.01, -0.118, 0.052, 0.056, 0.05);            // eye whites
    add(ball, black, s * 0.066, -0.012, -0.158, 0.034, 0.036, 0.03);           // pupils
    add(ball, white, s * 0.056, 0.004, -0.186, 0.011, 0.011, 0.011);           // shine
    add(ball, black, s * 0.032, -0.078, -0.205, 0.012, 0.014, 0.012);          // nostrils
  }
  add(ball, gray, 0, -0.06, -0.13, 0.1, 0.082, 0.085);                        // muzzle

  scene.add(gorilla.all);
  let running = true, frame = 0;
  function loop(t) {
    if (!running) return;
    gorilla.root.rotation.y = Math.PI + Math.sin(t / 900) * 0.18;             // a slow head sway
    gorilla.head.rotation.x = Math.sin(t / 1300) * 0.05;
    renderer.render(scene, camera);
    frame = requestAnimationFrame(loop);
  }
  loop(0);
  return {
    stop() { running = false; cancelAnimationFrame(frame); renderer.dispose(); if (renderer.forceContextLoss) renderer.forceContextLoss(); },
  };
}
