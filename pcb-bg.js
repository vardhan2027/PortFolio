/**
 * pcb-bg.js — Animated PCB Trace Background
 *
 * Design rules implemented:
 *   45° routing  — No 90° bends; all corners are 45-degree chamfers
 *   3W rule      — Trace clearance ≥ 3× trace width (auto-satisfied by grid pitch G)
 *   IPC-2221     — Trace widths: signal ≈ 1px, power ≈ 2.8px (1 A internal trace equiv.)
 *
 * Visual layers (back → front):
 *   1. Static PCB traces (very dim green/copper)
 *   2. Annular via pads
 *   3. Signal particles  — small, fast, green  (#3FBF6B)
 *   4. Power-flow glows  — larger, slow, copper (#C8875A)
 */
(function () {
  'use strict';

  /* ══════════════════════════════════════════════════════════════
     CONFIG
  ══════════════════════════════════════════════════════════════ */
  const G  = 78;           // grid pitch (px) — 3W clearance auto-satisfied at this pitch
  const SW = 1.1;          // IPC-2221 signal trace width (px)
  const PW = 2.8;          // IPC-2221 power  trace width (px)

  // Colours  [R, G, B]
  const C_SIG = [63, 191, 107];   // --trace green
  const C_PWR = [200, 135, 90];   // --copper

  // Opacity of static geometry
  const O_SIG_TRACE = 0.095;
  const O_PWR_TRACE = 0.080;
  const O_VIA       = 0.22;

  /* ══════════════════════════════════════════════════════════════
     STATE
  ══════════════════════════════════════════════════════════════ */
  let cvs, ctx, W, H;
  let staticCvs, sCtx;     // off-screen cache for traces + vias
  let traces    = [];
  let vias      = [];
  let particles = [];

  /* ══════════════════════════════════════════════════════════════
     BOOT
  ══════════════════════════════════════════════════════════════ */
  function init() {
    cvs = document.createElement('canvas');
    Object.assign(cvs.style, {
      position     : 'fixed',
      inset        : '0',
      zIndex       : '0',
      pointerEvents: 'none',
    });

    // Insert behind the existing .board-bg grid div
    const bg = document.querySelector('.board-bg');
    if (bg) bg.parentNode.insertBefore(cvs, bg);
    else    document.body.prepend(cvs);

    ctx = cvs.getContext('2d');
    rebuild();
    requestAnimationFrame(loop);

    let rt;
    window.addEventListener('resize', () => {
      clearTimeout(rt);
      rt = setTimeout(rebuild, 180);
    });
  }

  function rebuild() {
    W = cvs.width  = window.innerWidth;
    H = cvs.height = window.innerHeight;
    generate();
    bakeStatic();
    populate();
  }

  /* ══════════════════════════════════════════════════════════════
     45° ROUTER
     Implements the 45-degree angle rule: straight segment → 45° chamfer
     Two styles: [diagFirst] routes the diagonal segment first.
  ══════════════════════════════════════════════════════════════ */
  function route45(x1, y1, x2, y2, diagFirst) {
    const dx = x2 - x1, dy = y2 - y1;
    const ax = Math.abs(dx), ay = Math.abs(dy);
    const sx = Math.sign(dx) || 0, sy = Math.sign(dy) || 0;

    // Degenerate / purely straight cases
    if (ax < 1 && ay < 1)          return [{ x: x1, y: y1 }];
    if (ax < 1 || ay < 1)          return [{ x: x1, y: y1 }, { x: x2, y: y2 }];
    if (Math.abs(ax - ay) < 1)     return [{ x: x1, y: y1 }, { x: x2, y: y2 }]; // pure 45°

    const d = Math.min(ax, ay);    // diagonal leg length

    if (diagFirst) {
      // 45° diagonal → then straight
      return [{ x: x1, y: y1 }, { x: x1 + sx * d, y: y1 + sy * d }, { x: x2, y: y2 }];
    } else if (ax > ay) {
      // Horizontal → 45° diagonal  (3W: clearance ≥ 3×SW auto-satisfied by grid G)
      return [{ x: x1, y: y1 }, { x: x1 + sx * (ax - d), y: y1 }, { x: x2, y: y2 }];
    } else {
      // Vertical → 45° diagonal
      return [{ x: x1, y: y1 }, { x: x1, y: y1 + sy * (ay - d) }, { x: x2, y: y2 }];
    }
  }

  /* ══════════════════════════════════════════════════════════════
     PATH UTILITIES
  ══════════════════════════════════════════════════════════════ */
  function pLen(pts) {
    let l = 0;
    for (let i = 1; i < pts.length; i++)
      l += Math.hypot(pts[i].x - pts[i-1].x, pts[i].y - pts[i-1].y);
    return l;
  }

  /** Linear interpolation along a polyline at normalised t ∈ [0, 1] */
  function posAt(pts, t, len) {
    let tgt = Math.max(0, Math.min(1, t)) * len, acc = 0;
    for (let i = 1; i < pts.length; i++) {
      const dx = pts[i].x - pts[i-1].x, dy = pts[i].y - pts[i-1].y;
      const seg = Math.hypot(dx, dy);
      if (acc + seg >= tgt) {
        const u = seg > 0 ? (tgt - acc) / seg : 0;
        return { x: pts[i-1].x + dx * u, y: pts[i-1].y + dy * u };
      }
      acc += seg;
    }
    return { ...pts[pts.length - 1] };
  }

  /* ══════════════════════════════════════════════════════════════
     LAYOUT GENERATION
  ══════════════════════════════════════════════════════════════ */
  const rnd = () => Math.random();

  function generate() {
    traces = []; vias = [];

    const cols = Math.ceil(W / G) + 2;
    const rows = Math.ceil(H / G) + 2;
    const ox   = -G, oy = -G;
    const gx   = c  => ox + c * G;
    const gy   = ri => oy + ri * G;

    /* ── Signal traces between adjacent grid nodes ── */
    for (let ri = 0; ri <= rows; ri++) {
      for (let ci = 0; ci <= cols; ci++) {
        const x1 = gx(ci), y1 = gy(ri);

        // Horizontal
        if (ci + 1 <= cols && rnd() < 0.54) addT(x1, y1, gx(ci+1), y1, 'sig');
        // Vertical
        if (ri + 1 <= rows && rnd() < 0.54) addT(x1, y1, x1, gy(ri+1), 'sig');
        // Diagonal ↘  (45° direct segment — exactly 45°)
        if (ci+1<=cols && ri+1<=rows && rnd() < 0.22)
          addT(x1, y1, gx(ci+1), gy(ri+1), rnd() < 0.18 ? 'pwr' : 'sig');
        // Diagonal ↗
        if (ci+1<=cols && ri-1>=0 && rnd() < 0.17)
          addT(x1, y1, gx(ci+1), gy(ri-1), 'sig');

        /* Longer routes (2-pitch): straight + 45° bend */
        if (ci+2<=cols && ri+1<=rows && rnd() < 0.14)
          addT(x1, y1, gx(ci+2), gy(ri+1), 'sig', rnd() < 0.5);
        if (ci+1<=cols && ri+2<=rows && rnd() < 0.14)
          addT(x1, y1, gx(ci+1), gy(ri+2), 'sig', rnd() < 0.5);
        if (ci+3<=cols && ri+1<=rows && rnd() < 0.08)
          addT(x1, y1, gx(ci+3), gy(ri+1), 'sig', rnd() < 0.5);

        /* Via pads — annular rings at grid nodes */
        if (rnd() < 0.11)
          vias.push({ x: x1, y: y1, r: 2.5 + rnd() * 3.0, pow: rnd() < 0.18 });
      }
    }

    /* ── Power rails (IPC-2221 wider traces) ──
       3W rule: clearance = 3 × 2.8 = 8.4 px. Grid pitch G=78 >> 8.4 ✓
    */
    [0.18, 0.50, 0.80].forEach(frac => {
      const ry = oy + Math.round(frac * rows) * G;
      for (let ci = 0; ci < cols; ci++) {
        if (rnd() < 0.74) addT(gx(ci), ry, gx(ci+1), ry, 'pwr');
        if (rnd() < 0.15) vias.push({ x: gx(ci), y: ry, r: 3.5 + rnd()*2.5, pow: true });
      }
    });
    [0.28, 0.66].forEach(frac => {
      const cx = ox + Math.round(frac * cols) * G;
      for (let ri = 0; ri < rows; ri++) {
        if (rnd() < 0.74) addT(cx, gy(ri), cx, gy(ri+1), 'pwr');
      }
    });
  }

  function addT(x1, y1, x2, y2, type, df = rnd() < 0.5) {
    const pts = route45(x1, y1, x2, y2, df);
    const len = pLen(pts);
    if (len < 10) return;
    traces.push({ pts, type, len });
  }

  /* ══════════════════════════════════════════════════════════════
     STATIC CACHE  (traces + vias baked to off-screen canvas)
  ══════════════════════════════════════════════════════════════ */
  function bakeStatic() {
    staticCvs        = document.createElement('canvas');
    staticCvs.width  = W;
    staticCvs.height = H;
    sCtx             = staticCvs.getContext('2d');

    /* Traces */
    traces.forEach(({ pts, type }) => {
      const isPow = type === 'pwr';
      sCtx.beginPath();
      sCtx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) sCtx.lineTo(pts[i].x, pts[i].y);
      sCtx.lineWidth   = isPow ? PW : SW;
      sCtx.strokeStyle = isPow
        ? `rgba(${C_PWR}, ${O_PWR_TRACE})`
        : `rgba(${C_SIG}, ${O_SIG_TRACE})`;
      sCtx.lineCap     = 'round';
      sCtx.lineJoin    = 'round';
      sCtx.stroke();
    });

    /* Vias — annular ring + drill hole */
    vias.forEach(({ x, y, r, pow }) => {
      const c = pow ? C_PWR : C_SIG;
      // Annular ring
      sCtx.beginPath();
      sCtx.arc(x, y, r, 0, Math.PI * 2);
      sCtx.strokeStyle = `rgba(${c}, ${O_VIA})`;
      sCtx.lineWidth   = 1.2;
      sCtx.stroke();
      // Drill hole (centre fill)
      sCtx.beginPath();
      sCtx.arc(x, y, r * 0.38, 0, Math.PI * 2);
      sCtx.fillStyle = `rgba(${c}, 0.09)`;
      sCtx.fill();
    });
  }

  /* ══════════════════════════════════════════════════════════════
     PARTICLE POOL
  ══════════════════════════════════════════════════════════════ */
  function populate() {
    particles = [];
    const MAX = 20; // Very few particles

    // Shuffle traces to ensure particles are evenly distributed across the whole screen
    const shuffledTraces = [...traces].sort(() => rnd() - 0.5);

    shuffledTraces.forEach(tr => {
      if (particles.length >= MAX) return;
      if (rnd() > 0.05)           return;   // Only 5% of traces carry a particle
      const pow = tr.type === 'pwr';
      // Power buses get more particles proportional to trace length
      const n = pow ? Math.max(1, Math.ceil(tr.len / 200)) : 1;
      for (let i = 0; i < n && particles.length < MAX; i++) {
        particles.push({
          tr,
          t   : rnd(),
          spd : pow ? 3e-5 + rnd() * 4e-5 : 8e-5 + rnd() * 6e-5, // Slower
          sz  : pow ? 2.0  + rnd() * 1.5   : 1.1   + rnd() * 1.0,
          al  : 0.25 + rnd() * 0.35, // Lower opacity
          pow,
          hist: [],
          hl  : pow ? 14 : 8,   // Shorter trail history length
        });
      }
    });
  }

  /* ══════════════════════════════════════════════════════════════
     RENDER LOOP
  ══════════════════════════════════════════════════════════════ */
  let lt = 0;

  function loop(ts) {
    requestAnimationFrame(loop);
    const dt = Math.min(ts - lt, 40);   // cap Δt to avoid large jumps
    lt = ts;

    ctx.clearRect(0, 0, W, H);
    // Stamp cached static layer (fast GPU blit)
    ctx.drawImage(staticCvs, 0, 0);
    drawParticles(dt);
  }

  function drawParticles(dt) {
    particles.forEach(p => {
      // Advance along trace
      p.t = (p.t + p.spd * dt) % 1;
      const pos = posAt(p.tr.pts, p.t, p.tr.len);

      // Record position history for trail
      p.hist.push({ ...pos });
      if (p.hist.length > p.hl) p.hist.shift();

      const c = p.pow ? C_PWR : C_SIG;

      /* ── Trail (fading line segments) ── */
      for (let i = 1; i < p.hist.length; i++) {
        const frac = i / p.hist.length;
        ctx.beginPath();
        ctx.moveTo(p.hist[i-1].x, p.hist[i-1].y);
        ctx.lineTo(p.hist[i].x,   p.hist[i].y);
        ctx.strokeStyle = `rgba(${c}, ${p.al * frac * 0.42})`;
        ctx.lineWidth   = p.sz * (0.28 + frac * 0.72);
        ctx.lineCap     = 'round';
        ctx.stroke();
      }

      /* ── Outer glow halo ── */
      const glowR = p.sz * (p.pow ? 7.5 : 5.5);
      const grd   = ctx.createRadialGradient(pos.x, pos.y, 0, pos.x, pos.y, glowR);
      grd.addColorStop(0,   `rgba(${c}, ${p.al * 0.60})`);
      grd.addColorStop(0.35,`rgba(${c}, ${p.al * 0.14})`);
      grd.addColorStop(1,   `rgba(${c}, 0)`);
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, glowR, 0, Math.PI * 2);
      ctx.fillStyle = grd;
      ctx.fill();

      /* ── Bright core dot ── */
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, p.sz, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(${c}, ${p.al})`;
      ctx.fill();
    });
  }

  /* ══════════════════════════════════════════════════════════════
     KICK OFF
  ══════════════════════════════════════════════════════════════ */
  if (document.readyState === 'loading')
    document.addEventListener('DOMContentLoaded', init);
  else
    init();
})();
