/** Koi made of small letters, swimming behind the sign-in.
 *
 *  A fish is a line of joints that follow its nose. Each letter's cell near it
 *  is asked where on the body it lies, along and across, and takes the colour
 *  the markings have there; fins and tail are thin and come out as strokes.
 *
 *  They mind each other: they follow, circle in pairs, race and nudge. And each
 *  has its own way with a pointer: curious, playful or shy; a quick one startles
 *  them, a tap drops food. The water lies still until it is tapped or a fish
 *  stirs it. `cast` says where a logo floats over it (left, top, width, height),
 *  asked at every picture: its shadow lies in the water. Returns the function that
 *  stops everything. */
function pond(canvas, { cell: wish = 6, count = 5, dark = () => false, length = 240, floor = 1, clear = 0, mark = 0, cast = null } = {}) {
  const pen = canvas.getContext("2d"), low = document.createElement("canvas"), paint = low.getContext("2d", { willReadFrequently: true });
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const JOINTS = 18, TAIL = 6, ALL = JOINTS + TAIL;
  const RED = [224, 62, 34], WHITE = [240, 236, 229], INK = [44, 46, 51], GOLD = [232, 168, 30], BLUE = [69, 188, 238], PINK = [238, 72, 149], ICE = [226, 240, 247];
  let wide = 0, tall = 0, cols = 0, rows = 0, scale = 1, wasDark = null;
  /** One letter's cell: in the page's pixels, and in the screen's own, whole ones. */
  let cell = wish, high = wish, cw = wish, ch = wish, gap = 1;
  let sheet = null, dots = null, plain = null, masks = {}, waves = [];
  /** The picture, a cell at a time, and how much of each cell is a fish's body. */
  let page = new Uint8ClampedArray(0), skin = new Float32Array(0), hush = null;
  let water = new Float32Array(0), before = water, stirred = 0;
  let clock = 0, last = 0, frame = 0, seen = true, food = [], finger = null;

  const between = (a, b) => a + Math.random() * (b - a), clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
  const turnTo = (from, to) => Math.atan2(Math.sin(to - from), Math.cos(to - from));
  const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
  /** Soft noise, for markings with edges like real ones. */
  const cloud = (x, y) => { const i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, u = a * a * (3 - 2 * a), v = b * b * (3 - 2 * b); return (hash(i, j) * (1 - u) + hash(i + 1, j) * u) * (1 - v) + (hash(i, j + 1) * (1 - u) + hash(i + 1, j + 1) * u) * v; };

  /* The markings: `u` from nose to tail, `v` from one flank to the other. A few
   * large patches with wavering edges, as on the real ones. */
  const patch = (u, v, cu, cv, ru, rv, seed) => Math.hypot((u - cu) / ru, (v - cv) / rv) < 0.8 + 0.42 * cloud(u * 11 + seed, v * 1.6 + seed);
  const KINDS = [
    { fin: WHITE, at: (u, v) => (patch(u, v, 0.13, 0, 0.075, 0.62, 3) || patch(u, v, 0.38, 0.15, 0.12, 1.05, 8) || patch(u, v, 0.67, -0.2, 0.1, 1.15, 5) || u > 0.9 ? RED : WHITE) },
    { fin: BLUE, at: (u, v) => (patch(u, v, 0.12, 0, 0.055, 0.5, 2) ? PINK : patch(u, v, 0.36, -0.1, 0.13, 1.1, 6) || patch(u, v, 0.68, 0.15, 0.14, 1.2, 9) || u > 0.88 ? BLUE : ICE) },
    { fin: GOLD, net: 0.07, at: (u) => (u < 0.17 ? [244, 190, 72] : GOLD) },
    { fin: INK, at: (u, v) => (patch(u, v, 0.13, 0.25, 0.07, 0.6, 4) || patch(u, v, 0.45, -0.45, 0.08, 0.7, 7) || patch(u, v, 0.72, 0.4, 0.07, 0.7, 1) ? RED : patch(u, v, 0.28, -0.3, 0.05, 1.1, 5) || patch(u, v, 0.58, 0.3, 0.055, 1.1, 2) || patch(u, v, 0.84, 0, 0.04, 1.2, 8) ? WHITE : INK) },
    { fin: WHITE, at: (u, v) => (patch(u, v, 0.3, 0.55, 0.028, 0.3, 6) || patch(u, v, 0.52, -0.45, 0.035, 0.36, 3) || patch(u, v, 0.76, 0.4, 0.028, 0.4, 9) ? INK : patch(u, v, 0.14, 0, 0.09, 0.8, 1) || patch(u, v, 0.45, 0, 0.15, 0.95, 4) || patch(u, v, 0.78, -0.1, 0.07, 1, 7) ? RED : WHITE) },
  ];
  const WAYS = ["curious", "playful", "calm", "shy", "curious"];
  const girth = (u) => (u < 0.34 ? Math.pow(Math.sin(Math.PI / 2 * Math.pow(Math.max(0, u) / 0.34, 0.72)), 0.85) : 1 - 0.84 * Math.pow((u - 0.34) / 0.66, 1.45));
  const HALF = 0.112;

  const school = Array.from({ length: count }, (_, i) => ({
    ...KINDS[i % 5], kind: WAYS[i % 5], size: length * [1, 0.9, 1.08, 0.94, 0.8][i % 5], x: 0, y: 0, way: 0, pace: between(34, 46), rush: 0, beat: between(0, 6), lean: between(0, 9),
    /** What it is doing with another: nothing, following it, or circling with it. */
    play: null, rest: between(1, 5), nibble: 0, back: [], line: [],
  }));

  function fit() {
    const old = [wide, tall]; scale = Math.min(2, devicePixelRatio || 1);
    wide = canvas.offsetWidth; tall = canvas.offsetHeight;
    if (!wide || !tall) return;
    canvas.width = Math.round(wide * scale); canvas.height = Math.round(tall * scale);
    cw = Math.max(4, Math.round(wish * scale)); ch = Math.max(5, Math.round(wish * 1.14 * scale)); cell = cw / scale; high = ch / scale; gap = Math.max(1, Math.round(scale));
    sheet = pen.createImageData(canvas.width, canvas.height); dots = new Uint32Array(sheet.data.buffer); wasDark = null;
    cols = low.width = Math.ceil(wide / cell); rows = low.height = Math.ceil(tall / high);
    page = new Uint8ClampedArray(cols * rows * 4); skin = new Float32Array(cols * rows);
    // Under a mark in the middle they go faint, so it can always be read.
    hush = mark ? Float32Array.from({ length: cols * rows }, (_, i) => clamp((Math.hypot(((i % cols) + 0.5) * cell - wide / 2, (Math.floor(i / cols) + 0.5) * high - tall * floor / 2) / mark - 0.72) * 2.2, 0.1, 1)) : null;
    water = new Float32Array(cols * rows); before = new Float32Array(cols * rows);
    school.forEach((f, i) => {
      if (old[0]) { f.x *= wide / old[0]; f.y *= tall / old[1]; }
      else { const a = (i / count) * 6.28 + 0.5; f.x = wide * (0.5 + 0.36 * Math.cos(a)); f.y = tall * floor * (0.5 + 0.34 * Math.sin(a)); f.way = a + 1.7; }
      f.back = Array.from({ length: ALL + 1 }, (_, j) => ({ x: f.x - Math.cos(f.way) * j * f.size / JOINTS, y: f.y - Math.sin(f.way) * j * f.size / JOINTS }));
    });
  }

  /* ── the water ── */

  /** Pushes it down round a point: `size` in pixels, soft at its edge. */
  function push(x, y, size, force) {
    const cx = x / cell, cy = y / high, n = Math.max(1.5, size / cell), from = Math.ceil(n * 2);
    for (let j = Math.max(1, Math.floor(cy - from)); j < Math.min(rows - 1, cy + from); j++)
      for (let i = Math.max(1, Math.floor(cx - from)); i < Math.min(cols - 1, cx + from); i++) water[j * cols + i] += force * Math.exp(-((i - cx) ** 2 + (j - cy) ** 2) / (n * n));
    stirred = clock;
  }

  /** One step of the waves; they come back from the edges and slowly die. */
  function flow() {
    if (clock - stirred > 6) return;
    for (let y = 1; y < rows - 1; y++) for (let i = y * cols + 1, end = i + cols - 2; i < end; i++) before[i] = ((water[i - 1] + water[i + 1] + water[i - cols] + water[i + cols]) / 2 - before[i]) * 0.962;
    for (let y = 1; y < rows - 1; y++) { before[y * cols] = before[y * cols + 1]; before[y * cols + cols - 1] = before[y * cols + cols - 2]; }
    for (let x = 0; x < cols; x++) { before[x] = before[x + cols]; before[(rows - 1) * cols + x] = before[(rows - 2) * cols + x]; }
    [water, before] = [before, water];
  }

  /* ── what a fish wants ── */

  const free = (f) => !f.play && f.rest <= 0 && f.rush < 0.3;
  function meet(f, o) {
    const how = Math.random(), until = clock + between(4.5, 8);
    if (how < 0.5) { const turn = Math.sign(Math.sin(Math.atan2(o.y - f.y, o.x - f.x) - f.way)) || 1; f.play = { with: o, how: "circle", until, turn }; o.play = { with: f, how: "circle", until, turn }; }
    else if (how < 0.85) f.play = { with: o, how: "follow", until };
    else { push((f.x + o.x) / 2, (f.y + o.y) / 2, 10, -0.7); f.rush = 0.55; o.rush = 0.7; f.flee = Math.atan2(f.y - o.y, f.x - o.x); o.flee = f.flee + Math.PI; f.rest = o.rest = between(4, 8); }
  }

  /** Which way to go now, how firmly it turns there, and how tight it may bend
   *  (the turn's radius, as a part of its own length). */
  function want(f) {
    const low2 = tall * floor, edge = f.size * 0.4;
    let way = f.way + Math.sin(f.lean * 1.7) * 0.5 + Math.sin(f.lean * 0.6 + 2) * 0.35, firm = 0.8, bend = 0.62;
    const to = (x, y) => Math.atan2(y - f.y, x - f.x);

    let grain = null, far = 1e9;
    for (const g of food) { const d = Math.hypot(g.x - f.x, g.y - f.y); if (d < far) { far = d; grain = g; } }
    if (grain && far < 620) {
      f.play = null; f.rush = Math.max(f.rush, far > 70 ? 0.6 : 0.25);
      if (far < 15) { food.splice(food.indexOf(grain), 1); push(grain.x, grain.y, 11, -1.3); f.rest = 3; }
      return [to(grain.x, grain.y), far < 100 ? 5.5 : 3.2, 0.2];
    }
    if (f.rush > 0.32 && f.flee !== undefined) return [f.flee, 5, 0.24];

    // The pointer: each in its own way.
    if (finger && clock - finger.on < 7) {
      const d = Math.hypot(finger.x - f.x, finger.y - f.y), at = to(finger.x, finger.y);
      if (finger.quick > 1100 && d < 230) { f.flee = at + Math.PI + between(-0.5, 0.5); f.rush = 0.85; f.play = null; return [f.flee, 5, 0.24]; }
      if (f.kind === "shy") { if (d < 210) { f.rush = Math.max(f.rush, d < 110 ? 0.4 : 0.12); return [at + Math.PI, 2.6, 0.36]; } }
      else if (f.kind === "playful" && d < 620 && d > 60) { f.rush = Math.max(f.rush, 0.2); return [at, 2.6, 0.38]; }
      else if (f.kind !== "calm" && d < 480 || d < 190) {
        // Comes near, goes round it, and now and then has a taste.
        if (d > 130) return [at, 2, 0.4];
        if (clock > f.nibble) { if (d < 17) { f.nibble = clock + between(2.5, 5); push(finger.x, finger.y, 7, -0.45); } return [at, 3.4, 0.26]; }
        return [at + 1.7, 2.8, 0.36];
      }
    }

    if (f.play) {
      const o = f.play.with, d = Math.hypot(o.x - f.x, o.y - f.y);
      if (clock > f.play.until || d > f.size * 2.6) { f.play = null; f.rest = between(3, 7); }
      else if (f.play.how === "circle") {
        // Nose to tail round the point between them.
        const cx = (f.x + o.x) / 2, cy = (f.y + o.y) / 2, out = Math.hypot(f.x - cx, f.y - cy), ring = (f.size + o.size) * 0.2;
        return [to(cx, cy) - f.play.turn * (Math.PI / 2 - clamp((out - ring) / ring, -0.9, 0.9)), 3, 0.32];
      } else {
        const tip = o.back[JOINTS + 1], near = Math.hypot(tip.x - f.x, tip.y - f.y);
        // It catches the tail: the one in front is off.
        if (near < 20) { o.flee = o.way + between(-0.7, 0.7); o.rush = 0.6; push(tip.x, tip.y, 9, -0.6); f.play = null; f.rest = between(3, 7); }
        else { f.rush = Math.max(f.rush, near > 90 ? 0.18 : 0.08); return [to(tip.x, tip.y), 2.2, 0.42]; }
      }
    }

    const mx = f.x - wide / 2, my = f.y - low2 / 2;
    if (clear && Math.hypot(mx, my) < clear) { way = Math.atan2(my, mx) + 0.7; firm = 2.2; }
    for (const o of school) {
      if (o === f) continue;
      const d = Math.hypot(o.x - f.x, o.y - f.y);
      if (d < f.size * 1.15 && free(f) && free(o)) { meet(f, o); break; }
      if (d < f.size * 0.6) { way = to(o.x, o.y) + Math.PI; firm = 1.6; bend = 0.4; }
      else if (d < f.size * 1.6) way += turnTo(way, o.way) * 0.25;   // a little company
    }
    if (f.x < edge || f.x > wide - edge || f.y < edge || f.y > low2 - edge) { way = to(wide / 2, low2 / 2); firm = 1.6; bend = 0.4; }
    return [way, firm, bend];
  }

  /** Turns aside before its head runs into another one's body. */
  function aside(f, way) {
    const mx = f.x - wide / 2, my = f.y - tall * floor / 2, m = clear ? Math.hypot(mx, my) / clear : 1;
    if (m < 1) way += turnTo(way, Math.atan2(my, mx)) * Math.min(1, (1 - m) * 2.5);
    const hx = f.x + Math.cos(f.way) * f.size * 0.12, hy = f.y + Math.sin(f.way) * f.size * 0.12;
    for (const o of school) if (o !== f) for (let j = 0; j <= JOINTS; j += 3) {
      const p = o.back[j], d = Math.hypot(p.x - hx, p.y - hy), room = (f.size + o.size) * 0.13;
      if (d < room) return way + turnTo(way, Math.atan2(hy - p.y, hx - p.x)) * (1 - d / room) * 1.1;
    }
    return way;
  }

  function swim(f, dt) {
    f.lean += dt * 0.35; f.rest -= dt;
    const [wish, firm, bend] = want(f), way = food.length ? wish : aside(f, wish); f.rush *= Math.exp(-dt * 1.3);
    // A few strokes, then a glide.
    const stroke = 0.62 + 0.38 * Math.sin(f.lean * 2.3), speed = f.pace * (0.55 + 0.75 * stroke + f.rush * 5.5), most = Math.min(firm, speed / (f.size * bend)) * dt;
    f.way += clamp(turnTo(f.way, way), -most, most);
    f.beat += dt * (1.6 + 1.9 * stroke + speed * 0.06);
    f.x = clamp(f.x + Math.cos(f.way) * speed * dt, -90, wide + 90); f.y = clamp(f.y + Math.sin(f.way) * speed * dt, -90, tall + 90);
    f.back[0].x = f.x; f.back[0].y = f.y;
    const step = f.size / JOINTS; let behind = f.way + Math.PI;
    for (let j = 1; j <= ALL; j++) {
      // Each follows the one before; a spine bends only so far, the head end least.
      const a = f.back[j - 1], b = f.back[j], most = j < 4 ? 0.09 : j < JOINTS ? 0.17 : 0.26;
      const now = Math.atan2(b.y - a.y, b.x - a.x), along = behind + clamp(turnTo(behind, now), -most, most);
      b.x = a.x + Math.cos(along) * step; b.y = a.y + Math.sin(along) * step; behind = along;
    }
    // Only a fish in a hurry stirs the water.
    if (cols && f.rush > 0.22) { push(f.x, f.y, f.size * 0.06, -0.05 * f.rush); const e = f.back[JOINTS]; push(e.x, e.y, f.size * 0.05, Math.sin(f.beat) * 0.16 * f.rush); }
    f.line = f.back.map((p, j) => {
      const a = f.back[Math.max(0, j - 1)], b = f.back[Math.min(ALL, j + 1)], along = Math.atan2(a.y - b.y, a.x - b.x);
      const sway = Math.sin(f.beat - j * 0.4) * f.size * (0.045 + f.rush * 0.03) * Math.pow(j / JOINTS, 1.5);
      return { x: p.x - Math.sin(along) * sway, y: p.y + Math.cos(along) * sway, way: along };
    });
  }

  /* ── drawing ── */

  const out = (p, side, far, along = 0) => [p.x - Math.sin(p.way) * side * far + Math.cos(p.way) * along, p.y + Math.cos(p.way) * side * far + Math.sin(p.way) * along];
  function shape(points) { paint.beginPath(); points.forEach(([x, y], i) => (i ? paint.lineTo(x, y) : paint.moveTo(x, y))); paint.closePath(); paint.fill(); }

  /** A fin like a petal: from its root outwards, widest near the end. */
  function petal([x, y], way, far, fat) {
    const c = Math.cos(way), s = Math.sin(way), at = (a, b) => [x + c * a * far - s * b * fat, y + s * a * far + c * b * fat];
    paint.beginPath(); paint.moveTo(x, y);
    paint.bezierCurveTo(...at(0.25, 0.35), ...at(0.7, 1.15), ...at(0.98, 0.42)); paint.quadraticCurveTo(...at(1.08, 0), ...at(0.94, -0.36));
    paint.bezierCurveTo(...at(0.68, -0.8), ...at(0.3, -0.3), x, y); paint.fill();
  }

  /** Shadow, tail and fins: painted small, one pixel for each letter, then laid
   *  over what is there already, so the fish on top covers the one below. */
  function fins(f, night) {
    const line = f.line, half = f.size * HALF, ink = f.fin === WHITE ? (night ? [214, 210, 204] : [186, 180, 172]) : f.fin === INK ? (night ? [128, 131, 138] : [84, 87, 94]) : f.fin;
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; const room = half * 2.6;
    for (const p of line) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); }
    x0 = Math.max(0, Math.floor((x0 - room) / cell)); y0 = Math.max(0, Math.floor((y0 - room) / high)); x1 = Math.min(cols, Math.ceil((x1 + room) / cell)); y1 = Math.min(rows, Math.ceil((y1 + room) / high));
    if (x1 <= x0 || y1 <= y0) return;
    paint.clearRect(x0 * cell, y0 * high, (x1 - x0) * cell, (y1 - y0) * high);

    paint.globalAlpha = night ? 0.55 : 0.17; paint.fillStyle = night ? "#000" : "#3f5a6c";
    const drop = (p) => [p[0] + f.size * 0.06, p[1] + f.size * 0.11];
    shape([...line.slice(0, JOINTS + 1).map((p, j) => drop(out(p, 1, half * girth(j / JOINTS)))), ...line.slice(0, JOINTS + 1).reverse().map((p, j) => drop(out(p, -1, half * girth(1 - j / JOINTS))))]);

    paint.fillStyle = `rgb(${ink})`;
    // The tail: one soft fan with a notch, waving a little after the body.
    const left = [], right = [], n = TAIL + 2;
    for (let j = 0; j <= n; j++) { const u = j / n, p = line[JOINTS - 2 + j], open = half * (0.17 + (0.95 + f.rush * -0.3) * Math.pow(u, 1.25)), curl = Math.sin(f.beat - j * 0.5) * half * 0.22 * u; left.push(out(p, 1, open + curl)); right.push(out(p, -1, open - curl)); }
    const notch = out(line[ALL - 2], 1, Math.sin(f.beat - 3) * half * 0.12);
    paint.globalAlpha = 0.62; paint.beginPath(); left.forEach(([x, y], i) => (i ? paint.lineTo(x, y) : paint.moveTo(x, y)));
    const [lx, ly] = left[n], [rx, ry] = right[n], back = line[ALL].way + Math.PI, tipX = Math.cos(back) * half * 0.35, tipY = Math.sin(back) * half * 0.35;
    paint.quadraticCurveTo((lx + notch[0]) / 2 + tipX, (ly + notch[1]) / 2 + tipY, ...notch); paint.quadraticCurveTo((rx + notch[0]) / 2 + tipX, (ry + notch[1]) / 2 + tipY, rx, ry);
    right.reverse().forEach(([x, y]) => paint.lineTo(x, y)); paint.closePath(); paint.fill();
    for (const side of [-1, 1]) {
      // Front fins row slowly and fold back when it hurries; the small pair sits behind.
      const p = line[5], q = line[11], row = Math.sin(f.beat * 0.45 + side * 0.7) * 0.2, fold = clamp(f.rush * 1.1, 0, 0.6);
      paint.globalAlpha = 0.6;
      petal(out(p, side, half * 0.72), p.way + Math.PI - side * (0.86 + row - fold), half * 2.05, half * 0.82 * -side);
      petal(out(q, side, half * 0.5), q.way + Math.PI - side * (0.62 + row * 0.5 - fold * 0.5), half * 1.2, half * 0.45 * -side);
    }
    paint.globalAlpha = 1;

    const W = x1 - x0, px = paint.getImageData(x0, y0, W, y1 - y0).data;
    for (let y = y0, k = 0; y < y1; y++) for (let x = x0; x < x1; x++, k += 4) {
      const a = px[k + 3] / 255; if (a < 0.03) continue;
      const at = y * cols + x, i = at * 4, under = skin[at] || page[i + 3] / 255, all = a + under * (1 - a);
      for (let c = 0; c < 3; c++) page[i + c] = (px[k + c] * a + page[i + c] * under * (1 - a)) / all;
      if (!skin[at]) page[i + 3] = all * 255;
    }
  }

  /** The body, cell by cell; at its edge a cell is only partly covered. */
  function body(f) {
    const line = f.line, half = f.size * HALF, reach = half + cell;
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (let j = 0; j <= JOINTS; j++) { const p = line[j]; x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); }
    const fx = Math.max(0, Math.floor((x0 - reach) / cell)), tx = Math.min(cols - 1, Math.ceil((x1 + reach) / cell)), fy = Math.max(0, Math.floor((y0 - reach) / high)), ty = Math.min(rows - 1, Math.ceil((y1 + reach) / high));
    for (let y = fy; y <= ty; y++) for (let x = fx; x <= tx; x++) {
      const X = (x + 0.5) * cell, Y = (y + 0.5) * high;
      let best = 1e9, u = 0, side = 0, way = 0;
      for (let j = 0; j < JOINTS; j++) {
        const a = line[j], b = line[j + 1], dx = b.x - a.x, dy = b.y - a.y, t = clamp(((X - a.x) * dx + (Y - a.y) * dy) / (dx * dx + dy * dy || 1), 0, 1), ex = X - a.x - dx * t, ey = Y - a.y - dy * t, d = ex * ex + ey * ey;
        if (d < best) { best = d; u = (j + t) / JOINTS; side = Math.sign(dx * ey - dy * ex); way = a.way; }
      }
      const w = half * girth(u), d = Math.sqrt(best), much = clamp((w - d) / cell + 0.5, 0, 1);
      if (much < 0.12) continue;
      const v = clamp(side * d / Math.max(w, 1), -1, 1), base = f.at(u, v);
      // Round: lit from the upper left, darker at the rim; rows of scales; a line where the back fin lies.
      const lit = Math.sin(way) * v * 0.59 - Math.cos(way) * v * 0.81;
      let tone = 1.04 + lit * 0.12 - Math.pow(Math.abs(v), 4) * (base[2] > 200 && base[0] > 200 ? 0.3 : 0.17);
      if (u > 0.2) tone += (Math.floor(u * 22) + Math.floor((v + 2) * 2.6)) & 1 ? f.net || 0.022 : -(f.net || 0.022);
      if (u > 0.36 && u < 0.68 && d < cell * 0.55) tone -= 0.13;
      const at = y * cols + x, i = at * 4, under = skin[at] || page[i + 3] / 255, all = much + under * (1 - much);
      for (let c = 0; c < 3; c++) page[i + c] = (clamp(base[c] * tone, 0, 255) * much + page[i + c] * under * (1 - much)) / all;
      skin[at] = all;
    }
    for (const s of [-1, 1]) {
      const [ex, ey] = out(line[1], s, half * 0.5, -f.size * 0.012), at = Math.floor(ey / high) * cols + Math.floor(ex / cell);
      if (ex > 0 && ey > 0 && ex < wide && ey < tall && skin[at] > 0.6) { const eye = f.fin === INK ? [214, 210, 200] : [26, 26, 30]; for (let c = 0; c < 3; c++) page[at * 4 + c] = eye[c]; }
    }
  }

  const HEAVY = "XZN%8#XK", LIGHT = ":;=:.:", WAVE = "\u00b7:-+=~", RAYS = "-\\|/", STEPS = 14, INKS = 8;

  /** Eight colours for one cell: its tint, and the letter over it from faint to full. */
  function inks(to, tr, tg, tb, ta, lr, lg, lb, la) {
    for (let m = 0; m < INKS; m++) {
      const over = la * m / (INKS - 1), rest = ta * (1 - over), a = over + rest || 1e-6;
      to[m] = ((Math.min(1, a) * 255) << 24 | ((lb * over + tb * rest) / a) << 16 | ((lg * over + tg * rest) / a) << 8 | (lr * over + tr * rest) / a) >>> 0;
    }
    return to;
  }

  /** What stays the same from picture to picture: the empty grid, the letters as
   *  masks, and the colours of the waves. */
  function prepare(night) {
    wasDark = night;
    const W = canvas.width, H = canvas.height, line = inks([], night ? 255 : 20, night ? 255 : 45, night ? 255 : 65, night ? 0.035 : 0.05, 0, 0, 0, 0)[0];
    plain = new Uint32Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (x % cw < gap || y % ch < gap) plain[y * W + x] = line;
    const one = document.createElement("canvas"); one.width = cw; one.height = ch;
    const g = one.getContext("2d", { willReadFrequently: true });
    g.font = `600 ${Math.round(cell * 0.86 * scale)}px ui-monospace, "SF Mono", Menlo, Consolas, monospace`; g.textAlign = "center"; g.textBaseline = "middle";
    masks = {};
    for (const c of new Set(HEAVY + LIGHT + WAVE + RAYS)) {
      g.clearRect(0, 0, cw, ch); g.fillText(c, (cw + gap) / 2, (ch + gap) / 2 + 0.5 * scale);
      const px = g.getImageData(0, 0, cw, ch).data; masks[c] = Uint8Array.from({ length: cw * ch }, (_, i) => Math.round(px[i * 4 + 3] / 255 * (INKS - 1)));
    }
    waves = Array.from({ length: STEPS * 2 }, (_, i) => {
      const k = ((i >> 1) + 0.5) / STEPS, down = i & 1, tint = !down ? [...BLUE, k * (night ? 0.36 : 0.42)] : night ? [255, 255, 255, k * 0.1] : [14, 110, 160, k * 0.2];
      return { tint, letter: masks[WAVE[Math.min(5, Math.floor(k * 7))]], inks: inks(new Uint32Array(INKS), ...tint, ...(night ? [170, 222, 245] : [8, 92, 138]), k > 0.13 ? 0.25 + k * 0.6 : 0) };
    });
  }

  function stamp(x, y, letter, colours, grout = 0) {
    const W = canvas.width, x0 = x * cw, y0 = y * ch, x1 = Math.min(cw, W - x0), y1 = Math.min(ch, canvas.height - y0);
    if (grout) for (let j = 0; j < y1; j++) for (let i = 0, to = (y0 + j) * W + x0, end = j < gap ? x1 : gap; i < end; i++) dots[to + i] = grout;
    for (let j = gap; j < y1; j++) for (let i = gap, to = (y0 + j) * W + x0 + gap, from = j * cw + gap; i < x1; i++, to++, from++) dots[to] = colours[letter[from]];
  }

  /** The stroke of a fin runs the way the fish does there. */
  function ray(X, Y) {
    let best = 1e9, way = 0;
    for (const f of school) for (const j of [2, 6, 10, JOINTS, JOINTS + 3, ALL]) { const p = f.line[j], d = (p.x - X) ** 2 + (p.y - Y) ** 2; if (d < best) { best = d; way = j < JOINTS ? p.way + 0.6 * Math.sign(Math.cos(p.way) * (Y - p.y) - Math.sin(p.way) * (X - p.x)) * -1 : p.way; } }
    return RAYS[((Math.round(way / (Math.PI / 4)) % 4) + 4) % 4];
  }

  /* ── the logo's shadow ── */

  /** The logo's outline, on a sheet 900 by 702: its letters, then the bars over and under them. */
  const A = "M164 362L199 254H246L279 362V449H244V396H198V449H164ZM201 362H242L221 297Z";
  const LETTERS = "M16 254H50V334H97V254H131V449H97V369H50V449H16Z" + A + "M302 254H337V274L377 320L417 274V254H452V449H417V326L377 371L337 326V449H302ZM480 254H559L598 288V414L559 449H480ZM514 288V414H546L564 398V303L547 288Z" + A.replace(/([MLH])(\d+)/g, (_, to, x) => to + (+x + 461)) + "M768 254H885V320L803 406V414H850V387H885V449H768V392L850 306V288H803V315H768Z";
  const BARS = [120, 196, 272, 598, 674, 751].map((x) => `M${x} 16h34v203h-34zM${x} 484h34v202h-34z`).join("");
  let fall = null, fallAt = "";

  /** Its shadow, soft, for a logo that stands at [left, top, width, height]: how
   *  much each point gets from the letters and from the bars. Made once for each place. */
  function outline(box) {
    const key = box.map(Math.round) + "/" + scale; if (key === fallAt) return fall;
    fallAt = key;
    const room = Math.ceil(box[2] * 0.14 * scale), W = Math.ceil(box[2] * scale) + room * 2, H = Math.ceil(box[3] * scale) + room * 2, c = document.createElement("canvas"); c.width = W; c.height = H;
    const g = c.getContext("2d", { willReadFrequently: true }), layer = (path) => {
      g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, W, H); g.setTransform(box[2] * scale / 900, 0, 0, box[3] * scale / 702, room, room); g.fill(new Path2D(path), "evenodd");
      const px = g.getImageData(0, 0, W, H).data, sharp = Float32Array.from({ length: W * H }, (_, i) => px[i * 4 + 3] / 255);
      const near = blur(sharp, W, H, box[2] * 0.012 * scale), wide = blur(sharp, W, H, box[2] * 0.034 * scale); return near.map((v, i) => v * 0.55 + wide[i] * 0.6);
    };
    // Down and to the right, as the fishes' own.
    return (fall = { x: Math.round((box[0] + box[2] * 0.042) * scale) - room, y: Math.round((box[1] + box[2] * 0.077) * scale) - room, W, H, blue: layer(LETTERS), pink: layer(BARS) });
  }
  function blur(from, W, H, size) {
    const n = Math.max(1, Math.round(size)), pass = (a, step, line, count, next) => { const b = new Float32Array(a.length); for (let l = 0; l < count; l++) { let sum = 0; const at = l * next; for (let i = -n; i < line; i++) { if (i + n < line) sum += a[at + (i + n) * step]; if (i - n - 1 >= 0) sum -= a[at + (i - n - 1) * step]; if (i >= 0) b[at + i * step] = sum / (n * 2 + 1); } } return b; };
    let a = from; for (let k = 0; k < 2; k++) a = pass(pass(a, 1, W, H, W), W, H, W, 1);
    return a;
  }
  /** Laid over the water and what swims there, a cell at a time: the lines between
   *  the cells stay clear, and each cell sees it a little moved, as the water bends it. */
  function shadow(night) {
    const box = cast && cast(wide, tall); if (!box || !box[2]) return;
    const { x: left, y: top, W, H, blue, pink } = outline(box), wideAll = canvas.width, sway = calm ? 0 : scale;
    for (let y = Math.max(0, Math.floor(top / ch)); y < Math.min(rows, Math.ceil((top + H) / ch)); y++) for (let x = Math.max(0, Math.floor(left / cw)); x < Math.min(cols, Math.ceil((left + W) / cw)); x++) {
      const at = y * cols + x, inside = x > 0 && y > 0 && x < cols - 1 && y < rows - 1;
      const bx = Math.round(Math.sin(clock * 1.1 + y * 0.5) * 0.8 * sway + (inside ? clamp((water[at + 1] - water[at - 1]) * 16, -7, 7) * scale : 0)), by = Math.round(Math.sin(clock * 0.8 + x * 0.4) * 0.6 * sway + (inside ? clamp((water[at + cols] - water[at - cols]) * 16, -7, 7) * scale : 0));
      for (let j = y * ch + gap; j < Math.min(canvas.height, (y + 1) * ch); j++) for (let i = x * cw + gap; i < Math.min(wideAll, (x + 1) * cw); i++) {
        const u = i - left + bx, v = j - top + by; if (u < 0 || v < 0 || u >= W || v >= H) continue;
        const b = blue[v * W + u], p = pink[v * W + u], much = Math.min(1, b + p); if (much < 0.01) continue;
        // By day grey, as the fishes'; on dark water, where grey would not show, the logo's own two colours, dim.
        const a = much * (night ? 0.42 : 0.29), t = b / (b + p), to = j * wideAll + i, was = dots[to], wa = (was >>> 24) / 255 * (1 - a), all = a + wa;
        const R = night ? (BLUE[0] * t + PINK[0] * (1 - t)) * 0.62 : 63, G = night ? (BLUE[1] * t + PINK[1] * (1 - t)) * 0.62 : 90, B = night ? (BLUE[2] * t + PINK[2] * (1 - t)) * 0.62 : 108;
        dots[to] = ((all * 255) << 24 | ((B * a + (was >> 16 & 255) * wa) / all) << 16 | ((G * a + (was >> 8 & 255) * wa) / all) << 8 | (R * a + (was & 255) * wa) / all) >>> 0;
      }
    }
  }

  const own = new Uint32Array(INKS), NONE = [0, 0, 0, 0];
  function show() {
    const night = dark();
    if (wasDark !== night) prepare(night);
    dots.set(plain);
    paint.setTransform(1, 0, 0, 1, 0, 0); paint.clearRect(0, 0, cols, rows); paint.setTransform(1 / cell, 0, 0, 1 / high, 0, 0);
    food = food.filter((g) => clock - g.at < 9);
    page.fill(0); skin.fill(0);
    for (const f of school) { fins(f, night); body(f); }
    const px = page, flick = Math.floor(clock * 2), moving = clock - stirred < 6;
    for (const g of food) { const at = Math.floor(g.y / high) * cols + Math.floor(g.x / cell); for (let c = 0; c < 3; c++) page[at * 4 + c] = PINK[c]; skin[at] = 1; }
    for (let y = 0, at = 0; y < rows; y++) for (let x = 0; x < cols; x++, at++) {
      let wave = null;
      if (moving && x && y && x < cols - 1 && y < rows - 1) {
        const tilt = water[at - 1] - water[at + 1] + water[at - cols] - water[at + cols], swell = Math.min(1, Math.abs(tilt) * 1.5);
        if (swell > 0.055) wave = waves[Math.min(STEPS - 1, Math.floor(swell * STEPS)) * 2 + (tilt > 0 ? 0 : 1)];
      }
      const i = at * 4, soft = hush ? hush[at] : 1, a = px[i + 3] / 255 * soft, k = skin[at] * soft;
      if (a < 0.05 && !k) { if (wave) stamp(x, y, wave.letter, wave.inks); continue; }
      const r = px[i], g = px[i + 1], b = px[i + 2], light = (r * 0.3 + g * 0.59 + b * 0.11) / 255;
      if (k) {
        const pick = (x * 73856093 ^ y * 19349663 ^ ((x * 7 + y * 13) % 17 === flick % 17 ? flick : 0)) >>> 0, letter = k > 0.55 ? k : 0;
        if (light < 0.3) { if (night) inks(own, r + 16, g + 17, b + 19, k, 255, 255, 255, letter * 0.4); else inks(own, r, g, b, k * 0.96, 255, 255, 255, letter * 0.42); }
        else inks(own, r, g, b, k * (night ? 0.94 : 0.97), r * 0.62, g * 0.62, b * 0.62, letter * (light > 0.8 ? 0.4 : 0.55));
        stamp(x, y, masks[HEAVY[pick % HEAVY.length]], own, k > 0.9 ? own[0] & 0xffffff | (night ? 0x9a : 0xa6) << 24 : 0);
      } else if (a < 0.25) {   // only its shadow
        inks(own, r, g, b, a * 0.75, 0, 0, 0, 0); stamp(x, y, masks["."], own);
      } else {
        const tint = [r, g, b, a * (night ? 0.4 : 0.46)];
        inks(own, ...tint, ...(night ? [230, 230, 230] : [r * 0.55, g * 0.55, b * 0.55]), 0.25 + a * 0.75);
        stamp(x, y, masks[a > 0.4 ? ray((x + 0.5) * cell, (y + 0.5) * high) : LIGHT[(x * 7 + y * 3) % LIGHT.length]], own);
      }
    }
    shadow(night);
    pen.putImageData(sheet, 0, 0);
  }

  function run(now) {
    frame = requestAnimationFrame(run);
    if (now - last < 31 || !seen || !wide) return;   // thirty pictures a second is plenty for letters
    const dt = Math.min(0.06, (now - last) / 1000); last = now; clock += dt;
    if (finger) finger.quick *= Math.exp(-dt * 6);
    for (const f of school) swim(f, dt);
    flow();
    show();
  }
  const place = (e) => { const b = canvas.getBoundingClientRect(); return { x: (e.clientX - b.left) * wide / b.width, y: (e.clientY - b.top) * tall / b.height, at: performance.now() }; };
  const outside = (p) => p.x < 0 || p.y < 0 || p.x > wide || p.y > tall;
  const near = (e) => {
    const p = place(e); if (outside(p)) { finger = null; return; }
    const quick = finger ? Math.hypot(p.x - finger.x, p.y - finger.y) / Math.max(8, p.at - finger.at) * 1000 : 0;
    finger = { ...p, on: clock, quick: finger ? Math.max(finger.quick * 0.8, quick * 0.5 + finger.quick * 0.4) : 0 };
  };
  const tap = (e) => {
    if (e.target instanceof Element && e.target.closest("button,a,input,label,[role=button]")) return;
    const p = place(e); if (outside(p)) return;
    push(p.x, p.y, 18, -3); if (finger) finger.quick = 0;
    // Three grains; a full pond gets no more.
    if (food.length < 9) for (let i = 0; i < 3; i++) food.push({ x: clamp(p.x + between(-22, 22), 20, wide - 20), y: clamp(p.y + between(-22, 22), 20, tall * floor - 20), at: clock });
  };
  const size = new ResizeObserver(() => { if (canvas.offsetWidth !== wide || canvas.offsetHeight !== tall) fit(); if (calm && wide) show(); });
  const eye = new IntersectionObserver(([e]) => { seen = e.isIntersecting; });
  fit(); for (let i = 0; i < 300; i++) for (const f of school) swim(f, 0.04);
  for (const f of school) f.play = null; water.fill(0); before.fill(0); stirred = -9;
  size.observe(canvas); eye.observe(canvas);
  if (calm) { if (wide) show(); }
  else { addEventListener("pointermove", near, { passive: true }); addEventListener("pointerdown", tap, { passive: true }); frame = requestAnimationFrame(run); }
  return () => { cancelAnimationFrame(frame); size.disconnect(); eye.disconnect(); removeEventListener("pointermove", near); removeEventListener("pointerdown", tap); };
}

export { pond };
