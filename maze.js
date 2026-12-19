// Plans the Backrooms: a grid of cells with walls between them, carved into winding hallways,
// loops, and bigger open rooms. It uses no 3D library, so it is easy to test.
// wallE[x][y] = true when there is a wall between cell (x,y) and (x+1,y)
// wallS[x][y] = true when there is a wall between cell (x,y) and (x,y+1)

export function makeRng(seed) { // same seed = same plan for every player
  return () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export function generateLayout(N, rand, spawn) {
  const grid = () => Array.from({ length: N }, () => Array(N).fill(true));
  const wallE = grid(), wallS = grid();
  const between = (x, y, nx, ny) => { // knock down the wall between two neighboring cells
    if (nx === x + 1) wallE[x][y] = false; else if (nx === x - 1) wallE[nx][y] = false;
    else if (ny === y + 1) wallS[x][y] = false; else if (ny === y - 1) wallS[x][ny] = false;
  };

  // 1) a maze where every cell can be reached (long winding hallways and dead ends)
  const seen = Array.from({ length: N }, () => Array(N).fill(false)), stack = [[0, 0]]; seen[0][0] = true;
  while (stack.length) {
    const [x, y] = stack[stack.length - 1], next = [];
    if (x > 0 && !seen[x - 1][y]) next.push([x - 1, y]); if (x < N - 1 && !seen[x + 1][y]) next.push([x + 1, y]);
    if (y > 0 && !seen[x][y - 1]) next.push([x, y - 1]); if (y < N - 1 && !seen[x][y + 1]) next.push([x, y + 1]);
    if (!next.length) { stack.pop(); continue; }
    const [nx, ny] = next[Math.floor(rand() * next.length)];
    between(x, y, nx, ny); seen[nx][ny] = true; stack.push([nx, ny]);
  }
  // 2) extra doorways, so there are loops and "which way did I come from?" confusion
  for (let x = 0; x < N; x++) for (let y = 0; y < N; y++) {
    if (x < N - 1 && wallE[x][y] && rand() < 0.1) wallE[x][y] = false;
    if (y < N - 1 && wallS[x][y] && rand() < 0.1) wallS[x][y] = false;
  }
  // 3) open rooms: remove every wall inside a block of cells
  const openBlock = (x0, y0, w, h) => {
    for (let x = x0; x < x0 + w; x++) for (let y = y0; y < y0 + h; y++) {
      if (x < x0 + w - 1 && x < N - 1) wallE[x][y] = false;
      if (y < y0 + h - 1 && y < N - 1) wallS[x][y] = false;
    }
  };
  for (let i = 0; i < 14; i++) {
    const w = 2 + Math.floor(rand() * 2), h = 2 + Math.floor(rand() * 2);
    openBlock(Math.floor(rand() * (N - w + 1)), Math.floor(rand() * (N - h + 1)), w, h);
  }
  // 4) long straight hallways you can see all the way down
  for (let i = 0; i < 4; i++) {
    const len = 8 + Math.floor(rand() * 3), a = Math.floor(rand() * (N - len)), b = Math.floor(rand() * N);
    if (i % 2 === 0) for (let x = a; x < a + len - 1; x++) wallE[x][b] = false;
    else for (let y = a; y < a + len - 1; y++) wallS[b][y] = false;
  }
  // 5) the starting room is always fully open
  openBlock(spawn.x, spawn.y, spawn.w, spawn.h);
  return { wallE, wallS };
}

// How many cells can be walked to from cell (0,0).
export function reachableCells(N, wallE, wallS) {
  const seen = Array.from({ length: N }, () => Array(N).fill(false)), queue = [[0, 0]]; seen[0][0] = true; let count = 0;
  while (queue.length) {
    const [x, y] = queue.pop(); count++;
    const go = (nx, ny) => { if (!seen[nx][ny]) { seen[nx][ny] = true; queue.push([nx, ny]); } };
    if (x < N - 1 && !wallE[x][y]) go(x + 1, y); if (x > 0 && !wallE[x - 1][y]) go(x - 1, y);
    if (y < N - 1 && !wallS[x][y]) go(x, y + 1); if (y > 0 && !wallS[x][y - 1]) go(x, y - 1);
  }
  return count;
}

// All cells, sorted from the farthest (by walking distance) from `from` to the nearest. The exit goes in the farthest one.
export function cellsByDistance(N, wallE, wallS, from) {
  const dist = Array.from({ length: N }, () => Array(N).fill(-1)), queue = [[from.x, from.y]]; dist[from.x][from.y] = 0;
  const cells = [];
  for (let i = 0; i < queue.length; i++) {
    const [x, y] = queue[i]; cells.push({ x, y, dist: dist[x][y] });
    const go = (nx, ny) => { if (dist[nx][ny] < 0) { dist[nx][ny] = dist[x][y] + 1; queue.push([nx, ny]); } };
    if (x < N - 1 && !wallE[x][y]) go(x + 1, y); if (x > 0 && !wallE[x - 1][y]) go(x - 1, y);
    if (y < N - 1 && !wallS[x][y]) go(x, y + 1); if (y > 0 && !wallS[x][y - 1]) go(x, y - 1);
  }
  return cells.sort((a, b) => b.dist - a.dist);
}
