// Slopcard's Taylor (the taylor.fyi walker). At the top he holds up Slopcard's own card ([data-hold]). At the foot
// ([data-scene]) he walks in, drops to all fours and eats out of a trough of slop, and little Clawds (Claude Code's guy,
// as the homepage draws him) keep it full: each walks in with a lump of slop over his head and tips it in. Drawn in his pixels: one sprite pixel is three CSS pixels (two on a phone). Reduced motion: he's
// already eating.
//
// Taylor is the walker from taylor.fyi, drawn the same way, by its own code (person() below, from the homepage's
// lab.js), with one addition: a rig can turn his body (rot) and his head (headTilt), so he can go down on all fours.
(() => {
  let c, ink = '#1c1c1c', bg = '#ffffff';
  const setCtx = (g) => { c = g; };
  const sprites = new Map(); // each pose of a stride, rasterized once
  // which of the pen and the page is the light one (so the face never turns into a negative by day)
  const orders = new Map();
  function tones(pen) {
    const k = pen + bg;
    if (!orders.has(k)) {
      const t = document.createElement("canvas"); t.width = 2; t.height = 1; const g = t.getContext("2d");
      g.fillStyle = pen; g.fillRect(0, 0, 1, 1); g.fillStyle = bg; g.fillRect(1, 0, 1, 1);
      const d = g.getImageData(0, 0, 2, 1).data;
      orders.set(k, d[0] + d[1] + d[2] >= d[4] + d[5] + d[6] ? [0, 1, 2] : [2, 1, 0]);
    }
    return orders.get(k);
  }
  // A walk that holds the floor: the stride comes from how far he has gone (or how far a belt has run
  // under him), so a foot that's down stays put while the body passes over it. In body units: a
  // step's length, the share of a stride a foot spends down, the hip's height, the lean, the arms'
  // swing, how high a foot lifts.
  const GAIT = {
    walk: { step: 15, down: 0.6, hip: 30.6, lean: 0.07, arm: 0.45, lift: 3 },
    run: { step: 28, down: 0.38, hip: 26.8, lean: 0.2, arm: 0.95, lift: 7 },
  };
  const THIGH = 14.5, SHIN = 14.5, UPPER = 9, FORE = 8.6;
  // a step in canvas units, whole, so a stride repeats exactly and each of its poses is drawn once
  const stepOf = (H, pose) => Math.max(4, Math.round(((GAIT[pose] || GAIT.walk).step * H) / 60));
  // a limb's middle joint, for a limb from p to q: knees bend forward (+1), elbows back (-1)
  function bend(p, q, a, b, way) {
    const dx = q[0] - p[0], dy = q[1] - p[1], d = Math.min(a + b - 0.01, Math.max(Math.abs(a - b) + 0.01, Math.hypot(dx, dy)));
    const t = Math.atan2(dy, dx) - way * Math.acos((a * a + d * d - b * b) / (2 * a * d));
    return [p[0] + Math.cos(t) * a, p[1] + Math.sin(t) * a];
  }

  // dist: canvas units he has walked (or the belt has run); wave: a hand up; pen: his colour
  function person(x0, floorY, H, face, pose, f, dist = 0, wave = false, pen = ink, armPose = null, dip = 0, rig = null) {
    const S = H / 60, gait = pose === "walk" || pose === "run", g = GAIT[pose] || GAIT.walk;
    // feet: each ankle (under the hip) and the foot's pitch, heel up positive; arms: a swing and an
    // elbow's bend, or a hand in a pocket
    let feet, arms, hipH = 30.3, lean = 0, tilt = 0, key = pose;
    if (gait) {
      const stride = 2 * stepOf(H, pose), at = ((Math.round(dist) % stride) + stride) % stride;
      const L2 = stride / S, s = at / S;
      hipH = g.hip; lean = g.lean; key += at;
      feet = [0.3, 0.8].map((o) => {
        const q = (s / L2 + o) % 1;
        if (q < g.down) {
          // down: the foot stays put; late in the step the heel peels up over the toe
          const fx = (g.down / 2 - q) * L2, ph = 0.6 * Math.max(0, (q / g.down - 0.72) / 0.28);
          return { a: [fx + 4.4 - 4.4 * Math.cos(ph) + 1.6 * Math.sin(ph), -0.4 - 4.4 * Math.sin(ph) - 1.6 * Math.cos(ph)], ph, down: true };
        }
        // up: it leaves pivoting on its toe, as it peeled, and comes down flat, never through the floor
        const u = (q - g.down) / (1 - g.down), e = u * u * (3 - 2 * u), ph = 0.6 * (1 - u) ** 2;
        return { a: [(-g.down / 2 + g.down * e) * L2 + 4.4 - 4.4 * Math.cos(ph) + 1.6 * Math.sin(ph), -0.4 - 4.4 * Math.sin(ph) - 1.6 * Math.cos(ph) - g.lift * Math.sin(Math.PI * u)], ph };
      });
      // the body rides over the leg that's down, as high as that leg reaches
      for (const ft of feet) if (ft.down) hipH = Math.min(hipH, -ft.a[1] + Math.sqrt(Math.max(0, ((THIGH + SHIN) * (pose === "run" ? 0.94 : 0.995)) ** 2 - ft.a[0] ** 2)));
      // the arms swing against the legs: the near foot forward, the near arm back
      const a = -g.arm * Math.max(-1, Math.min(1, feet[0].a[0] / ((g.down * L2) / 2)));
      arms = [a, -a].map((t) => ({ t, e: pose === "run" ? 1.7 : 0.18 + 0.3 * Math.max(0, t / g.arm) }));
    } else {
      // stopped: his weight on the back leg, the near foot a little forward, hands in his pockets
      feet = [{ a: [1.6, -2], ph: 0 }, { a: [-0.9, -2], ph: 0 }];
      arms = [{ pocket: true }, { pocket: true }];
      if (pose === "look") tilt = -0.16; // chin up, out the window
      if (dip) { hipH -= dip; key += "d" + dip.toFixed(1); } // bending at the knees to reach down
      // (or his feet, hip and lean given: a step up or down, see stepRig)
      if (rig) { ({ feet, lean } = rig); hipH = rig.hip; key += "r" + [rig.hip, lean, rig.rot || 0, rig.headTilt || 0, ...(rig.box || []), ...feet.flatMap((q) => [...q.a, q.ph])].map((v) => v.toFixed(2)).join(":"); }
    }
    if (wave) { arms[0] = { t: 1.05, e: 1.75 + 0.22 * Math.sin(f / 2.5) }; key += "w" + Math.round(arms[0].e * 20); }
    if (armPose) { arms[0] = armPose; key += "a" + armPose.t.toFixed(2) + "/" + armPose.e.toFixed(2); }
    if (rig && rig.arms) { arms = rig.arms; key += "A" + rig.arms.map((q) => (q.pocket ? "p" : q.t.toFixed(2) + "/" + q.e.toFixed(2))).join(":"); }

    let bx0 = rig && rig.box ? rig.box[0] : -16, bx1 = rig && rig.box ? rig.box[1] : 24, by1 = 2; const by0 = rig && rig.box ? rig.box[2] : -64;
    // (a foot out on a step gets a bigger box, by whole units, so the pose falls on the same grid)
    if (rig) for (const q of rig.feet) { bx0 = Math.min(bx0, Math.floor((q.a[0] - 5) * S) / S); bx1 = Math.max(bx1, Math.ceil((q.a[0] + 7) * S) / S); by1 = Math.max(by1, Math.ceil((q.a[1] + 4) * S) / S); }
    const pxW = Math.ceil((bx1 - bx0) * S) + 2, pxH = Math.ceil((by1 - by0) * S) + 2;
    const ox = Math.round(x0 - (face > 0 ? -bx0 : bx1) * S), oy = Math.round(floorY + by0 * S);
    // a pose always rasterizes the same, so each one is drawn once and kept
    key = [H, face, key, pen, bg].join();
    const kept = sprites.get(key), at = (w) => [x0 + face * w[0] * S, floorY + w[1] * S]; // its near hand, on the canvas
    if (kept) { c.drawImage(kept, ox, oy); return at(kept.hand); }

    // the skeleton, in the 60-unit space, facing right, feet on y = 0
    const add = (p, q) => [p[0] + q[0], p[1] + q[1]];
    const dir = (a, l) => [Math.sin(a) * l, Math.cos(a) * l]; // a: from straight down, forward is positive
    const hip = [0, -hipH];
    const RO = (rig && rig.rot) || 0, cR = Math.cos(RO), sR = Math.sin(RO);
    const up = (x, y) => { const X = x - lean * y; return [hip[0] + X * cR - y * sR, hip[1] + X * sR + y * cR]; }; // the torso's frame, leaning (and turned, rig.rot)
    const head = up(1.0, -23.4), r = tilt + lean * 0.4 + RO + ((rig && rig.headTilt) || 0), cr = Math.cos(r), sr = Math.sin(r);
    const hp = ([x, y]) => [head[0] + x * cr - y * sr, head[1] + x * sr + y * cr]; // the head's frame
    const inHead = (fn) => (x, y) => { const dx = x - head[0], dy = y - head[1]; return fn(dx * cr + dy * sr, -dx * sr + dy * cr); };
    const legs = feet.map((ft, i) => {
      const h = up(i ? -0.7 : 0.5, 0.4), an = [hip[0] + ft.a[0], ft.a[1]], kn = bend(h, an, THIGH, SHIN, 1);
      const rot = (x, y) => [an[0] + x * Math.cos(ft.ph) - y * Math.sin(ft.ph), an[1] + x * Math.sin(ft.ph) + y * Math.cos(ft.ph)];
      return { h, kn, an, heel: rot(-1.4, 1.3), toe: rot(4.4, 1.6) };
    });
    const limbs = arms.map((A, i) => {
      const s0 = up(i ? 0.1 : 0.9, -15.7);
      if (A.pocket) { const p = up(i ? 2.0 : 2.7, i ? -0.5 : -0.9), el = bend(s0, p, UPPER, FORE, -1); return { s0, el, wr: p, pocket: true }; }
      const el = add(s0, dir(A.t, UPPER));
      return { s0, el, wr: add(el, dir(A.t + A.e, FORE)) };
    });

    // shapes
    const capsule = (p, q, rr) => (x, y) => { const dx = q[0] - p[0], dy = q[1] - p[1], L2 = dx * dx + dy * dy || 1; let t = ((x - p[0]) * dx + (y - p[1]) * dy) / L2; t = Math.max(0, Math.min(1, t)); const ex = p[0] + t * dx - x, ey = p[1] + t * dy - y; return ex * ex + ey * ey <= rr * rr; };
    const ellipse = (c0, rx, ry) => (x, y) => ((x - c0[0]) / rx) ** 2 + ((y - c0[1]) / ry) ** 2 <= 1;
    const polyIn = (pts) => (x, y) => { let inside = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const [xi, yi] = pts[i], [xj, yj] = pts[j]; if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside; } return inside; };
    const any = (...fs) => (x, y) => fs.some((q) => q(x, y));
    // tone, dithered: v in 0..1 becomes dark / mid / light through a 4x4 Bayer matrix, so the whole
    // figure shares one texture, the way his horse does
    const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
    const T = tones(pen); // dark, mid, light as paint: the page, half pen, pen by night
    const dither = (v, ix, iy) => { const t = (BAYER[(iy & 3) * 4 + (ix & 3)] + 0.5) / 16, s2 = Math.max(0, Math.min(1, v)) * 2, b = Math.floor(s2); return T[Math.min(2, b + (s2 - b > t ? 1 : 0))]; };
    // a material is a tone lit from in front and above, about its part's centre
    const lit = (base, cx, cy, rx, ry, k = 0.22) => (x, y) => base + k * (((x - cx) / rx) * 0.6 - ((y - cy) / ry) * 0.5);
    const M = {
      jeans: lit(0.46, 0, -14, 6, 14, 0.26),
      shirt: lit(0.22, 0, -38, 6, 10, 0.3),
      skin: lit(0.84, head[0] + 1, head[1], 5, 5, 0.22),
      cap: lit(0.97, head[0], head[1] - 4, 6, 4, 0.08),
      shoe: () => 0.95,
    };
    const layers = [];
    const leg = (L, dim) => {
      layers.push([capsule(L.h, L.kn, 2.85), (x, y) => M.jeans(x, y) + dim]);
      layers.push([capsule(L.kn, L.an, 2.35), (x, y) => M.jeans(x, y) + dim]);
      layers.push([capsule(L.heel, L.toe, 1.45), M.shoe]);
    };
    const arm = (A, dim) => {
      const sleeve = (x, y) => (Math.hypot(x - A.s0[0], y - A.s0[1]) < 4.6 ? M.shirt(x, y) : M.skin(x, y)) + dim;
      layers.push([capsule(A.el, A.wr, 1.6), (x, y) => M.skin(x, y) + dim]);
      if (!A.pocket) layers.push([ellipse(add(A.wr, [0, 0.4]), 1.6, 1.75), (x, y) => M.skin(x, y) + dim + 0.05]);
      layers.push([capsule(A.s0, A.el, 2.0), sleeve]);
    };
    // the far arm and leg in shadow, then the body, then the near ones, the head, the cap
    arm(limbs[1], -0.14);
    leg(legs[1], -0.14);
    layers.push([polyIn([up(-3.9, -2.2), up(4.1, -2.2), up(3.9, 2.8), up(-3.6, 2.8)]), M.jeans]);
    // a boxy tee, down over his belt
    layers.push([polyIn([up(-3.8, -16.6), up(-4.4, -12.2), up(-3.9, -5), up(-4.1, 1.4), up(4.2, 1.4), up(4.0, -5), up(4.7, -11.6), up(3.9, -16.8), up(2.0, -17.7), up(-1.7, -17.6)]), M.shirt]);
    layers.push([capsule(up(0.7, -17.4), hp([-0.4, 3.0]), 1.55), M.skin]);
    leg(legs[0], 0);
    arm(limbs[0], 0);
    layers.push([inHead(any(ellipse([0, 0], 4.1, 4.6), ellipse([1.3, 2.9], 2.9, 1.9), ellipse([4.2, 0.8], 0.9, 0.8))), M.skin]);
    const crown = polyIn([[-4.5, -0.6], [-4.2, -3.5], [-2.4, -5.2], [0.4, -5.8], [3.1, -5.2], [4.4, -3.2], [4.6, -1.0]]);
    const brim = polyIn([[3.6, -1.6], [8.4, -1.1], [8.4, -0.3], [3.8, -0.2]]);
    layers.push([inHead(any(crown, brim)), M.cap]);

    // raster: each layer paints over the last; outlines where a layer ends
    const grid = new Int8Array(pxW * pxH).fill(-1);
    const toDesign = (ix, iy) => { const lx = (ix + 0.5) / S + (face > 0 ? bx0 : -bx1), ly = (iy + 0.5) / S + by0; return [face > 0 ? lx : -lx, ly]; };
    for (const [inside, mat] of layers) {
      const mask = new Uint8Array(pxW * pxH);
      for (let iy = 0; iy < pxH; iy++) for (let ix = 0; ix < pxW; ix++) { const [dx, dy] = toDesign(ix, iy); if (inside(dx, dy)) mask[iy * pxW + ix] = 1; }
      for (let iy = 0; iy < pxH; iy++) for (let ix = 0; ix < pxW; ix++) {
        const i = iy * pxW + ix; if (!mask[i]) continue;
        const edge = !mask[i - 1] || !mask[i + 1] || !mask[i - pxW] || !mask[i + pxW] || ix === 0 || iy === 0;
        const [dx, dy] = toDesign(ix, iy);
        grid[i] = edge ? 2 : dither(mat(dx, dy), ix, iy);
      }
    }
    const set = (dx, dy, v) => { const lx = face > 0 ? dx : -dx, ix = Math.floor((lx - (face > 0 ? bx0 : -bx1)) * S), iy = Math.floor((dy - by0) * S); if (ix >= 0 && iy >= 0 && ix < pxW && iy < pxH) grid[iy * pxW + ix] = v; };
    {
      const [D, Mi] = T, F = (x, y, v) => set(...hp([x, y]), v), step = 1 / Math.max(1, S * 1.6);
      // short dark hair at the back, under the cap
      for (let y = -0.8; y <= 2.0; y += step) for (let x = -4.0; x <= -2.5; x += step) F(x, y, (((x + 9) / step + (y + 9) / step) | 0) % 3 ? D : Mi);
      // the brim's shadow over his eyes, and the brim's edge
      for (let x = 1.2; x <= 4.9; x += step) { F(x, -0.1, D); F(x, 0.5, ((x / step) | 0) % 2 ? D : Mi); }
      for (let x = 3.9; x <= 8.3; x += step) F(x, -0.35, Mi);
      // the ear, the mouth
      for (let t = 0; t < 6.28; t += step / 1.2) F(-0.9 + Math.cos(t) * 0.9, 1.0 + Math.sin(t) * 1.2, D);
      for (let x = 2.6; x <= 3.7; x += step) F(x, 3.2, D);
      // the cap's seam and button
      for (let t = 0; t <= 1; t += step / 5) F(0.5 + t * 1.1, -5.6 + t * 4.4, Mi);
      F(0.4, -6.0, D);
      // the soles
      for (const L of legs) for (let t = 0; t <= 1; t += step / 6) { const [x, y] = [L.heel[0] + (L.toe[0] - L.heel[0]) * t, L.heel[1] + (L.toe[1] - L.heel[1]) * t]; set(x, y + 1.0, Mi); }
    }
    // paint it, once, into the pose's own little canvas
    const spr = document.createElement("canvas"); spr.width = pxW; spr.height = pxH;
    const gx = spr.getContext("2d"), groups = [[], [], []];
    for (let iy = 0; iy < pxH; iy++) for (let ix = 0; ix < pxW; ix++) { const v = grid[iy * pxW + ix]; if (v >= 0) groups[v].push(ix, iy); }
    gx.fillStyle = bg; for (const k of [0, 1]) for (let i = 0; i < groups[k].length; i += 2) gx.fillRect(groups[k][i], groups[k][i + 1], 1, 1);
    gx.fillStyle = pen; gx.globalAlpha = 0.5; for (let i = 0; i < groups[1].length; i += 2) gx.fillRect(groups[1][i], groups[1][i + 1], 1, 1);
    gx.globalAlpha = 1; for (let i = 0; i < groups[2].length; i += 2) gx.fillRect(groups[2][i], groups[2][i + 1], 1, 1);
    if (sprites.size > 500) sprites.clear();
    spr.hand = limbs[0].wr;
    sprites.set(key, spr);
    c.drawImage(spr, ox, oy);
    return at(spr.hand);
  }

// The poses between standing and eating, as rigs for person() (the taylor.fyi walker): 0 standing, 0.5 crouched with
// his feet still planted, 1 kneeling, 2 on all fours, 3 face down in the trough
const lerp = (a, b, t) => a + (b - a) * t;
const ease = (t) => t * t * (3 - 2 * t);
const P = (hip, rot, headTilt, feet, arms) => ({ hip, rot, headTilt, feet, arms });
const STAND = P(30.3, 0, 0, [[1.6, -2, 0], [-0.9, -2, 0]], [[0.05, 0.25], [-0.05, 0.25]]);
const CROUCH = P(22, 0.25, 0, [[1.6, -2, 0], [-0.9, -2, 0]], [[0.3, 0.5], [0.2, 0.5]]);
const KNEEL = P(16.5, 0.15, 0, [[-13, -1.6, 2.75], [-13.6, -1.6, 2.75]], [[0.15, 0.3], [0.05, 0.3]]);
const FOURS = P(16, 1.3, -0.45, [[-13, -1.6, 2.75], [-13.6, -1.6, 2.75]], [[0.0, 0.08], [-0.08, 0.08]]);
const EAT = P(16, 1.66, 0.3, [[-13, -1.6, 2.75], [-13.6, -1.6, 2.75]], [[-0.9, 2.0], [-0.98, 2.0]]); // (face down in the slop, the back of his head and cap showing over it; elbows bent, hands outside)
const mix = (A, B, t) => ({
  hip: lerp(A.hip, B.hip, t), rot: lerp(A.rot, B.rot, t), headTilt: lerp(A.headTilt, B.headTilt, t), lean: 0,
  feet: A.feet.map((f, i) => ({ a: [lerp(f[0], B.feet[i][0], t), lerp(f[1], B.feet[i][1], t)], ph: lerp(f[2], B.feet[i][2], t) })),
  arms: A.arms.map((a, i) => ({ t: lerp(a[0], B.arms[i][0], t), e: lerp(a[1], B.arms[i][1], t) })),
  box: [-24, 34, -64],
});
const KEYS = [STAND, CROUCH, KNEEL, KNEEL, FOURS, FOURS, EAT]; // at k = 0, 0.5, 1, 1.5, 2, 2.5, 3
// On all fours and eating, his hands stay planted on the floor just short of the trough (it starts 16 units ahead of
// his hip), elbows bending back as his shoulders go down: each arm reaches its hand from the shoulder person() gives it.
const HANDS = [[14, -2.2], [13, -2.2]]; // the near hand, the far one (the wrist, so the hand sits on the floor)
function plant(rig) {
  const cR = Math.cos(rig.rot), sR = Math.sin(rig.rot);
  rig.arms = HANDS.map(([wx, wy], i) => {
    const x = i ? 0.1 : 0.9, s0 = [x * cR + 15.7 * sR, -rig.hip + x * sR - 15.7 * cR]; // (up(x, -15.7), as person() has it)
    const dx = wx - s0[0], dy = wy - s0[1], d = Math.min(9 + 8.6 - 0.01, Math.hypot(dx, dy));
    const t = Math.atan2(dx, dy) - Math.acos(Math.max(-1, Math.min(1, (81 + d * d - 8.6 * 8.6) / (18 * d)))); // (the elbow back)
    const el = [s0[0] + 9 * Math.sin(t), s0[1] + 9 * Math.cos(t)];
    return { t, e: Math.atan2(wx - el[0], wy - el[1]) - t };
  });
  return rig;
}
FOURS.arms = plant(mix(FOURS, FOURS, 0)).arms.map((a) => [a.t, a.e]); // (so kneeling forward, his hands land where they then stay)
function rigAt(k) {
  const q = Math.max(0, Math.min(3, Math.round(k * 20) / 20)) * 2, i = Math.min(5, Math.floor(q));
  const rig = mix(KEYS[i], KEYS[i + 1], ease(q - i));
  return q >= 4 ? Object.assign(plant(rig), { planted: true }) : rig;
}
// Every third time he comes up, he sits back on his heels, wipes his mouth with the back of his hand, takes a breath
// and goes back in. Sitting back, his hips go 11 units back (dx) and his ankles come 11 forward under them, so his
// knees and feet stay where they were on the floor.
const q20 = (v) => Math.round(v * 20) / 20; // (every pose in twentieths: each one is rasterized once and kept)
const blend = (A, B, t) => {
  t = q20(t);
  return {
    hip: lerp(A.hip, B.hip, t), rot: lerp(A.rot, B.rot, t), headTilt: lerp(A.headTilt, B.headTilt, t), lean: 0, box: A.box, dx: lerp(A.dx || 0, B.dx || 0, t),
    feet: A.feet.map((f, i) => ({ a: [lerp(f.a[0], B.feet[i].a[0], t), lerp(f.a[1], B.feet[i].a[1], t)], ph: lerp(f.ph, B.feet[i].ph, t) })),
    arms: A.arms.map((a, i) => ({ t: lerp(a.t, B.arms[i].t, t), e: lerp(a.e, B.arms[i].e, t) })),
  };
};
const SIT = { ...mix(...Array(2).fill(P(9, 0.08, 0.1, [[-2, -1.6, 2.75], [-2.6, -1.6, 2.75]], [[0.3, 0.15], [0.2, 0.15]])), 0), dx: -11 };
const BREATH = { ...SIT, rot: -0.1, headTilt: -0.4 }; // (chin up, chest out)
const WIPE = { t: 1.2, e: 2.43 }; // (his near forearm across his mouth)
const DOWN = rigAt(2.9), UP = rigAt(2.15);
const REST_S = 3.9; // how long the rest takes, from his head coming up to it going back in
function restAt(v) {
  if (v < 0.6) return blend(DOWN, SIT, ease(v / 0.6)); // up and back onto his heels
  if (v < 1.8) { // the back of his hand across his mouth, twice
    const w = v - 0.6, on = w < 0.2 ? w / 0.2 : w < 1.0 ? 1 : 1 - (w - 1.0) / 0.2, swipe = w > 0.2 && w < 1.0 ? 0.24 * Math.sin(((w - 0.2) / 0.8) * 4 * Math.PI) : 0;
    const r = blend(SIT, SIT, 0), a = SIT.arms[0];
    r.arms[0] = { t: q20(lerp(a.t, WIPE.t + swipe, on)), e: q20(lerp(a.e, WIPE.e, Math.min(1, on * 3))) }; // (the elbow bends first, so the hand comes up to his face and goes down by his side, never out in front)
    r.headTilt = q20(r.headTilt + 0.15 * on);
    return r;
  }
  if (v < 3.0) { const b = (v - 1.8) / 1.2; return blend(SIT, BREATH, b < 0.45 ? ease(b / 0.45) : b < 0.6 ? 1 : 1 - ease((b - 0.6) / 0.4)); } // in, hold, out
  if (v < 3.6) return blend(SIT, UP, ease((v - 3.0) / 0.6)); // forward onto his hands
  return rigAt(2.15 + 0.75 * ((v - 3.6) / 0.3)); // and back in
}
// which time down (n) he's on, and how far into it (u, s): every third one (from the first) ends in a rest
const C = 5.2, REST = (n) => n % 3 === 0, LEN = (n) => C + (REST(n) ? REST_S - 1.2 : 0), CYCLE3 = LEN(0) + LEN(1) + LEN(2);
function cycleAt(e) {
  let n = Math.floor(e / CYCLE3) * 3, u = e % CYCLE3;
  while (u >= LEN(n)) { u -= LEN(n); n++; }
  return [n, u];
}

  // the top: Taylor standing, his near arm up, the card's bottom corner in his hand (the card is the page's own,
  // laid over the canvas, and his hand is drawn over the card)
  const hold = document.querySelector('[data-hold]');
  function drawHold() {
    const cv2 = hold.querySelector('canvas'), held = hold.querySelector('.held'), g2 = cv2.getContext('2d');
    const S = hold.clientWidth >= 250 ? 3 : 2, w = 48, h = 70;
    cv2.width = w; cv2.height = h; cv2.style.width = w * S + 'px'; cv2.style.height = h * S + 'px';
    g2.imageSmoothingEnabled = false; setCtx(g2);
    const [hx, hy] = person(16, h - 1, 60, 1, 'stand', 0, 0, false, '#1c1c1c', { t: 2.5, e: 0.12 });
    held.style.left = Math.round(hx * S - 6) + 'px';
    held.style.bottom = Math.round((h - hy) * S - 10) + 'px';
  }
  if (hold) { drawHold(); addEventListener('resize', drawHold); }

  const el = document.querySelector('[data-scene]');
  if (!el) return;
  const cv = el.querySelector('canvas'), g = cv.getContext('2d');
  const PEN = '#1c1c1c', PAGE = '#ffffff', SLOP = '#f2a27e', SLOP_DK = '#d97757', CLAWD = '#d97757', H = 60; // (the slop is Claude's orange, a shade lighter than the Clawds who bring it)
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let W = 0, HT = 0, FLOOR = 6, last = 0, trough = 0, stop = 0, start = 0, guys = [], lastBite = -1, served = -1, raf = 0, eaten = [];
  const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
  function size() {
    const S = +el.dataset.scale || (el.clientWidth >= 600 ? 3 : 2); // CSS pixels per sprite pixel (data-scale sets it, data-at where the trough's middle is)
    W = Math.round(el.clientWidth / S); HT = Math.round(el.clientHeight / S); FLOOR = Math.round(12 / S); // (the floor: 12 CSS px up, where the card stands)
    cv.width = W; cv.height = HT; g.imageSmoothingEnabled = false; setCtx(g);
    trough = +el.dataset.at ? Math.round(W * +el.dataset.at - 25) : W - TW - 40; stop = trough - 16; // (the page draws it mirrored: the trough at the left, 40 px in, room for a Clawd)
  }
  const floorY = () => HT - FLOOR;
  // the trough, in his pixels: dithered planks, an outline, two legs; the slop is drawn after him, so his face goes in
  const TW = 50, RIM = 11; // the trough's width, and its rim's height off the floor
  function drawTrough() {
    const y = floorY(), x = trough, top = y - RIM;
    g.fillStyle = PAGE; g.fillRect(x, top, TW, y - 3 - top); // (the wall is solid: what's behind it doesn't show through)
    g.fillStyle = PEN;
    for (const lx of [x + 3, x + TW - 6]) g.fillRect(lx, y - 3, 3, 3);
    for (let iy = top; iy < y - 3; iy++) for (let ix = x; ix < x + TW; ix++) {
      const edge = iy === top || iy === y - 4 || ix === x || ix === x + TW - 1, plank = (iy - top) % 4 === 2;
      if (edge || plank || BAYER[(iy & 3) * 4 + (ix & 3)] < 5) g.fillRect(ix, iy, 1, 1);
    }
  }
  // the slop: soft mounds over the rim in his art's ink, dithered, that slowly heave. Drawn before him, so his arms
  // and shoulders stay on top; then again only round his head, up to his mouth, so his face goes in and his cap
  // always shows, however high a fresh heap is.
  function drawSlop(t, face) {
    const y = floorY(), x = trough, top = y - RIM;
    for (let ix = x + 1; ix < x + TW - 1; ix++) {
      const h = Math.max(0, 3 + Math.round(1.8 * Math.sin((ix - x) * 0.32 + t * 0.0015) + 0.8 * Math.sin((ix - x) * 0.71) - (eaten[ix - x] || 0)));
      const surf = face ? Math.max(top - h, Math.round(face[1]) - 1) : top - h;
      for (let iy = surf; iy < top; iy++) {
        if (face && Math.hypot(ix - face[0], iy - face[1]) > 5.5) continue;
        g.fillStyle = iy === surf || ix === x + 1 || ix === x + TW - 2 ? PEN : BAYER[(iy & 3) * 4 + (ix & 3)] < 3 ? SLOP_DK : SLOP;
        g.fillRect(ix, iy, 1, 1);
      }
    }
  }
  // a little Clawd, as the homepage draws him (a block body, nubs for arms, four legs, his eyes the gaps), standing on
  // y; look: -1 left, 1 right; arms up when he's carrying
  function clawd(x, y, step = 0, arms = 0, look = 0) {
    const bw = 10, bh = 6, l = x - (bw >> 1), tp = y - 2 - bh;
    g.fillStyle = CLAWD;
    g.fillRect(l, tp, bw, bh);
    if (arms) { g.fillRect(l - 1, tp - 3, 1, 5); g.fillRect(l + bw, tp - 3, 1, 5); } else { g.fillRect(l - 2, tp + 2, 2, 2); g.fillRect(l + bw, tp + 2, 2, 2); }
    (step % 2 ? [-5, -3, 2, 4] : [-4, -2, 1, 3]).forEach((dx) => g.fillRect(x + dx, tp + bh, 1, 2));
    g.fillStyle = PAGE;
    g.fillRect(x - 3 + look, tp + 1, 1, 2); g.fillRect(x + 2 + look, tp + 1, 1, 2);
    return tp;
  }
  // a lump of slop, its middle at (x, y)
  function lump(x, y) {
    [[-2, 2], [-4, 4], [-4, 4], [-3, 3]].forEach(([a, b], i) => {
      for (let ix = a; ix <= b; ix++) { g.fillStyle = i === 0 || ix === a || ix === b ? PEN : (ix + i) % 3 ? SLOP : SLOP_DK; g.fillRect(Math.round(x) + ix, Math.round(y) - 2 + i, 1, 1); }
    });
  }
  // the Clawds that keep it full: in from the right with a lump over his head, up on the trough's far end to tip it
  // in, and back off the way he came. A new one every few seconds while Taylor eats.
  function drawGuys(k) {
    const end = trough + TW + 7;
    guys = guys.filter((c) => !(c.phase === 'out' && c.x > W + 12));
    for (const c of guys) {
      if (c.phase === 'in') { c.x -= 0.55 * k; if (c.x <= end) { c.x = end; c.phase = 'tip'; c.t = 0; } }
      else if (c.phase === 'tip') {
        c.t += k;
        if (c.t >= 22 && !c.plop) { // (in: the trough fills back up, and heaps where it landed)
          c.plop = true;
          for (let i = 0; i < TW; i++) eaten[i] = Math.max(0, (eaten[i] || 0) - 1.5);
          for (let i = -5; i <= 5; i++) eaten[14 + i] = Math.min(eaten[14 + i] || 0, -2.5 + Math.abs(i) * 0.4); // (a heap, right where he eats)
        }
        if (c.t >= 34) c.phase = 'out';
      } else c.x += 0.7 * k;
      // a hop as he throws it up and over
      const hop = c.phase === 'tip' && c.t < 12 ? Math.round(3 * Math.sin((Math.PI * c.t) / 12)) : 0;
      const walking = c.phase !== 'tip', top = clawd(Math.round(c.x), floorY() - hop, walking ? Math.floor(c.x / 3) : 0, c.phase === 'in' || (c.phase === 'tip' && c.t < 14), c.phase === 'out' ? 1 : -1);
      if (c.phase === 'in') lump(c.x, top - 5);
      if (c.phase === 'tip' && c.t < 22) {
        const u = c.t / 22, x0 = c.x, y0 = top - 5, x1 = trough + 14, y1 = floorY() - RIM - 3;
        lump(x0 + (x1 - x0) * u, y0 + (y1 - y0) * u - 16 * Math.sin(Math.PI * u));
      }
    }
  }
  function serve() {
    if (guys.length < 3) guys.push({ x: W + 10, phase: 'in', t: 0 });
  }
  // a mouthful: the slop under his face goes down (and creeps back while he chews)
  function bite(fx) {
    for (let i = -4; i <= 4; i++) { const c = Math.round(fx - trough) + i; if (c >= 0 && c < TW) eaten[c] = Math.min(5, (eaten[c] || 0) + (Math.abs(i) < 3 ? 0.5 : 0.25)); }
  }
  // where he is at time t (ms since he started): walking, going down, or eating
  const WALK_V = 0.075; // sprite px per ms
  function frame(now) {
    const k60 = last ? Math.min(3, (now - last) / 16.7) : 1; last = now;
    if (!start) start = now;
    const t = now - start, from = -20, walkMs = (stop - from) / WALK_V;
    g.clearRect(0, 0, W, HT);
    g.fillStyle = PEN; g.fillRect(0, floorY(), W, 1);
    drawTrough();
    drawSlop(now);
    let face = null;
    let x = stop, k = 3, shake = 0, rig = null;
    if (!still && t < walkMs) {
      x = from + t * WALK_V;
      person(Math.round(x), floorY(), H, 1, 'walk', 0, x - from, false, PEN);
    } else {
      const s = (t - walkMs) / 1000;
      if (still) k = 2.9;
      else if (s < 1.0) k = (s / 1.0) * 2; // down onto all fours
      else {
        // eating: his head goes in and stays in, rooting about (a quick shake); every 5.2 s he comes up to chew, just as
        // a Clawd gets there with more, and goes back in (every third time, after a rest: restAt)
        const e = s - 1.0, [n, u] = cycleAt(e), walkT = (W + 10 - (trough + TW + 7)) / 0.55 / 60;
        if (u >= Math.max(0, 4.0 - walkT) && served !== n) { served = n; serve(); }
        if (e < 0.4) k = 2 + 0.9 * (e / 0.4);
        else if (u < 4.0) { k = 2.9; shake = Math.sin(e * 40) > 0 ? 1 : -1; const b = Math.floor(e / 0.45); if (b !== lastBite) { lastBite = b; bite(stop + 24); } }
        else if (REST(n)) rig = restAt(u - 4.0);
        else if (u < 4.3) k = 2.9 - 0.75 * ((u - 4.0) / 0.3);
        else if (u < 4.9) k = 2.15 + (Math.floor((u - 4.3) / 0.14) % 2 ? 0.08 : 0);
        else k = 2.15 + 0.75 * ((u - 4.9) / 0.3);
      }
      rig = rig || rigAt(k);
      if (shake) { rig.headTilt += 0.16 * shake; rig.rot += 0.03 * shake; plant(rig); } // (rooting about, his hands stay put)
      const cR = Math.cos(rig.rot), sR = Math.sin(rig.rot), x0 = stop + Math.round(rig.dx || 0);
      person(x0, floorY(), H, 1, 'stand', 0, 0, false, PEN, null, 0, rig);
      // (his head's middle, as person() places it: up(1.0, -23.4) in the turned torso's frame)
      face = [x0 + cR + 23.4 * sR, floorY() - rig.hip + sR - 23.4 * cR];
    }
    if (face) { drawTrough(); drawSlop(now, face); } // (the trough's side over him: his head goes in, behind it)
    if (still) { const tp = clawd(trough + TW + 7, floorY(), 0, 1, -1); lump(trough + TW + 7, tp - 5); }
    for (let i = 0; i < TW; i++) if (eaten[i]) eaten[i] = eaten[i] > 0 ? Math.max(0, eaten[i] - 0.004 * k60) : Math.min(0, eaten[i] + 0.01 * k60); // (dents creep back, heaps settle)
    drawGuys(k60);
    if (!still) raf = requestAnimationFrame(frame);
  }
  size();
  addEventListener('resize', () => { size(); });
  // he starts walking when the scene comes into view, and stops drawing when it's out of view
  new IntersectionObserver(([e]) => {
    cancelAnimationFrame(raf);
    if (e.isIntersecting) raf = requestAnimationFrame(frame);
  }).observe(el);
})();
