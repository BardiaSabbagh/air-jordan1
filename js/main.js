/* AIR JORDAN 1 — interactive archive
   Vanilla JS. No dependencies. */
(() => {
  'use strict';

  const $  = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const map   = (v, a, b) => clamp((v - a) / (b - a));
  const lerp  = (a, b, t) => a + (b - a) * t;
  const easeIO  = t => (t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const easeOut = t => 1 - Math.pow(1 - t, 3);
  const smooth  = t => t * t * (3 - 2 * t);
  const reduce  = matchMedia('(prefers-reduced-motion: reduce)').matches;
  // frame-rate independent damping
  const damp = (rate, dt) => 1 - Math.pow(1 - rate, dt * 60);

  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
  window.scrollTo(0, 0);

  /* ------------------------------------------------------------------ *
   * 1 · Preload the 360° frame sequence
   *     img01–img36 are a full 10° turn. We start on frame 04
   *     (a three-quarter view) and loop round to frame 03.
   * ------------------------------------------------------------------ */
  const N = 36, START = 4;
  const order = Array.from({ length: N }, (_, i) => ((START - 1 + i) % N) + 1);
  // The turn is split into five equal parts, one colourway each. This order is the one where
  // every shoe has all of its own photos (plus the overlap it shares with its neighbours while
  // the colours change over): none of the missing frames ever falls inside a shoe's part.
  const SPIN = ['palomino', 'black-toe', 'washed-black', 'hyper-royal', 'yellow-ochre'];
  const SPIN_NAMES = ['Palomino', 'Black Toe Reimagined', 'Washed Black', 'Hyper Royal Smoke Grey', 'Yellow Ochre'];
  const SEG = (N - 1) / SPIN.length;                   // 7 frames per colourway
  const XF = 1;                                        // the change-over spans ±1 frame around each boundary
  const frames = SPIN.map(() => new Array(N).fill(null));
  const jobs = [];
  SPIN.forEach((key, k) => {
    const lo = Math.max(0, Math.floor(k * SEG - XF)), hi = Math.min(N - 1, Math.ceil((k + 1) * SEG + XF) + 1);
    for (let i = lo; i <= hi; i++) jobs.push({ k, i, src: `assets/shoe/${key}/img${String(order[i]).padStart(2, '0')}.jpg` });
  });
  jobs.sort((a, b) => a.i - b.i);                      // load in the order the spin shows them
  const TOTAL = jobs.length;
  let loaded = 0;
  const loadbar = $('#loadbar');

  // Silhouette of every frame: the shoe's left/right edge on each of PR rows (0–1 of the width).
  // The achievements read this to curve around the shoe as it actually turns.
  const PR = 96, profiles = [];
  const pc = document.createElement('canvas'); pc.width = 160; pc.height = PR;
  const pctx = pc.getContext('2d', { willReadFrequently: true });
  function profile(img) {
    try {
      pctx.fillStyle = '#fff'; pctx.fillRect(0, 0, 160, PR);
      pctx.drawImage(img, 0, 0, 160, PR);
      const d = pctx.getImageData(0, 0, 160, PR).data;
      const L = new Float32Array(PR).fill(NaN), R = new Float32Array(PR).fill(NaN);
      for (let y = 0; y < PR; y++) {
        // 738 ≈ 246 per channel: catches the sail/white leather, not the white backdrop
        for (let x = 0; x < 160; x++) { const o = (y * 160 + x) * 4; if (d[o] + d[o + 1] + d[o + 2] < 738) { L[y] = x / 160; break; } }
        for (let x = 159; x >= 0; x--) { const o = (y * 160 + x) * 4; if (d[o] + d[o + 1] + d[o + 2] < 738) { R[y] = (x + 1) / 160; break; } }
      }
      return { L, R };
    } catch (e) { return null; }                      // e.g. opened from file:// (tainted canvas)
  }
  // Outer envelope of the shoe over the whole turn: the achievements orbit outside it,
  // so they never sit on the shoe at any angle.
  // The same envelope, measured ahead of time (per mille of the width, blank = no shoe on that row).
  // Used when the photos cannot be read back, e.g. when the page is opened straight from disk (file://).
  const BAKED = {
    L: ',,,,,,,,,,,,,,,,,,,,,394,356,313,294,225,150,131,125,119,119,113,113,113,106,106,106,106,106,106,100,100,100,100,94,88,88,81,81,81,81,81,75,75,75,75,75,75,75,69,69,69,69,69,63,63,63,63,63,63,63,63,63,63,63,56,56,56,56,56,56,56,56,56,56,56,69,81,106,144,206,281,,,,',
    R: ',,,,,,,,,,,,,,,,,,,,,600,638,681,706,794,856,869,869,875,875,881,881,881,888,888,888,888,888,894,894,894,894,894,906,906,913,913,913,913,919,919,919,919,919,919,925,925,925,925,925,925,931,931,931,931,931,931,931,931,938,938,944,950,950,944,944,938,938,938,938,938,938,944,938,931,919,894,869,825,775,706,,,,',
  };
  const bake = s => Float32Array.from(s.split(','), v => (v === '' ? NaN : +v / 1000));
  const union = { L: new Float32Array(PR), R: new Float32Array(PR), ready: true };
  function buildUnion() {
    union.L.set(bake(BAKED.L)); union.R.set(bake(BAKED.R));
    for (const p of profiles) {
      if (!p) continue;
      for (let y = 0; y < PR; y++) {
        if (!Number.isNaN(p.L[y])) union.L[y] = Number.isNaN(union.L[y]) ? p.L[y] : Math.min(union.L[y], p.L[y]);
        if (!Number.isNaN(p.R[y])) union.R[y] = Number.isNaN(union.R[y]) ? p.R[y] : Math.max(union.R[y], p.R[y]);
      }
    }
    if (typeof measureAch === 'function' && ach) measureAch();
  }

  jobs.forEach(({ k, i, src }) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = img.onerror = () => {
      loaded++;
      loadbar.style.transform = `scaleX(${loaded / TOTAL})`;
      frames[k][i] = img.naturalWidth ? img : null;
      if (frames[k][i]) { const p = profile(img); if (p) profiles.push(p); }
      buildUnion();
      if (loaded === TOTAL) loadbar.style.opacity = 0;
    };
    img.src = src;
  });

  /* ------------------------------------------------------------------ *
   * 2 · Opening: draw the swoosh with a stroke animation
   * ------------------------------------------------------------------ */
  const swoosh = $('#swoosh'), pen = $('#pen'), hint = $('#hint');
  let introDone = false;
  // Lock scrolling during the intro by blocking input, not with overflow:hidden on <html>
  // (toggling that on iOS Safari can leave <body> as the scroller and freeze scrollY at 0).
  const lockKeys = new Set([' ', 'PageDown', 'PageUp', 'ArrowDown', 'ArrowUp', 'Home', 'End']);
  const block = e => { if (!introDone) e.preventDefault(); };
  const blockKeys = e => { if (!introDone && lockKeys.has(e.key)) e.preventDefault(); };
  addEventListener('wheel', block, { passive: false });
  addEventListener('touchmove', block, { passive: false });
  addEventListener('keydown', blockKeys);
  // once the intro is over the blockers come off: a non-passive touch listener left on the
  // window would make phone browsers wait for the script before every scroll
  const unlock = () => {
    removeEventListener('wheel', block, { passive: false });
    removeEventListener('touchmove', block, { passive: false });
    removeEventListener('keydown', blockKeys);
  };

  // Dashes use each path's real length (not pathLength="1", which older iOS Safari ignores)
  const swooshLen = swoosh.getTotalLength();
  swoosh.style.strokeDasharray = `${swooshLen} ${swooshLen}`;
  const DRAW_MS = reduce ? 1 : 3600;
  const t0 = performance.now() + 1900;   // let the credit pop in first

  function drawSwoosh(now) {
    const k = clamp((now - t0) / DRAW_MS);
    const e = easeIO(k);
    swoosh.style.strokeDashoffset = swooshLen * (1 - e);
    const pt = swoosh.getPointAtLength(e * swooshLen);
    pen.setAttribute('cx', pt.x); pen.setAttribute('cy', pt.y);
    pen.style.opacity = k > 0 && k < 1 ? 1 : 0;
    if (k < 1) return requestAnimationFrame(drawSwoosh);
    // Finished: drop the dash so the closed outline renders as one clean shape
    swoosh.style.strokeDasharray = 'none';
    swoosh.style.strokeDashoffset = '0';
    introDone = true;
    unlock();
    document.documentElement.classList.add('rail-on');
    if (!noHover.matches) document.documentElement.classList.add('rail-intro');
    setTimeout(() => document.documentElement.classList.remove('rail-intro'), 3200);
    window.scrollTo(0, 0);
    hint.style.opacity = 1;
  }
  requestAnimationFrame(drawSwoosh);

  /* ------------------------------------------------------------------ *
   * 3 · Geometry
   * ------------------------------------------------------------------ */
  const secs = { intro: $('#intro'), wall: $('#wall'), shoe: $('#shoe'), above: $('#above'), colours: $('#colours'), archive: $('#archive') };
  const geo = {};
  // Document position from layout offsets: independent of which element is scrolling
  const docTop = el => { let t = 0; for (; el; el = el.offsetParent) t += el.offsetTop; return t; };
  // Read scroll from whichever element actually scrolls (window, <html> or <body>)
  const getY = () => window.pageYOffset || document.documentElement.scrollTop || document.body.scrollTop || 0;
  function measure() {
    for (const k in secs) {
      const el = secs[k];
      geo[k] = { top: docTop(el), h: el.offsetHeight };
    }
    placeCallouts();
    measureAch();
  }
  // Guard against a zero-height viewport (0/0 → NaN would poison the damped state for good)
  const prog = (k, y) => {
    const span = geo[k].h - innerHeight;
    return span > 0 ? clamp((y - geo[k].top) / span) : 0;
  };

  /* --- intro: logo coordination -------------------------------------- */
  const nike = $('#nike'), jordan = $('#jordan');
  const jumpman = $('#jumpman'), jText = $('#jtext'), credit = $('#credit');
  const TEXT_DASH = 1200;
  const jumpLen = jumpman.getTotalLength();
  const revealOn = { jordan: false, above: 0, cross: 0 };

  // hints: each one leaves once the visitor has tried what it describes
  const cues = {};
  $$('.cue').forEach(el => { cues[el.dataset.cue] = el; });
  function tried(k) { const el = cues[k]; if (el && !el.classList.contains('done')) el.classList.add('done'); }

  function updateIntro(p) {
    // swoosh climbs out of frame first (0 → .22)
    const n = easeIO(map(p, 0, .22));
    nike.style.transform = `translate(-50%, calc(-50% - ${n * 85}vh))`;
    nike.style.visibility = p > .235 ? 'hidden' : 'visible';
    credit.style.transform = `translate(-50%, ${-n * 85}vh)`;
    credit.style.visibility = p > .235 ? 'hidden' : 'visible';

    // Air Jordan only begins once the swoosh has fully left (.26+)
    const jVis = p > .255 && p < .93;
    jordan.style.visibility = jVis ? 'visible' : 'hidden';
    const q = map(p, .26, .56);
    // While drawing, use a dash; once complete, drop it so the closing edge
    // (ball → left side of the arm) is included and the outline is one joined line.
    const jo = 1 - easeOut(map(q, 0, .8));
    jumpman.style.strokeDasharray = jo <= .0005 ? 'none' : `${jumpLen} ${jumpLen}`;
    jumpman.style.strokeDashoffset = jo * jumpLen;
    jText.style.strokeDashoffset = TEXT_DASH * (1 - easeOut(map(q, .62, 1)));

    // then it exits upward (.66 → .9)
    const j = easeIO(map(p, .66, .9));
    jordan.style.transform = `translate(-50%, calc(-50% - ${j * 95}vh))`;
    // the photo reveal opens only once the figure is drawn, and not while it leaves
    revealOn.jordan = jVis && q > .55 && j < .15;
    cues.jordan.style.opacity = jVis ? smooth(map(q, .6, .9)) * (1 - map(j, 0, .05)) : 0;

    hint.style.opacity = introDone && p < .02 ? 1 : 0;
  }

  /* --- 360 shoe ------------------------------------------------------- */
  const canvas = $('#canvas'), ctx = canvas.getContext('2d');
  const chaps = $$('#shoe .chap').map(el => ({ el, a: +el.dataset.a }));
  const degEl = $('#deg');
  let cw = 0, ch = 0, lastKey = '';

  function sizeCanvas() {
    // never draw at more pixels than the photos have (800 × 600): sharper isn't possible, only slower
    const dpr = Math.min(devicePixelRatio || 1, 2, 800 / Math.max(1, canvas.offsetWidth));
    // use layout size (getBoundingClientRect would include the entrance scale)
    cw = Math.round(canvas.offsetWidth * dpr); ch = Math.round(canvas.offsetHeight * dpr);
    if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
    lastKey = '';
  }

  function nearestFrame(k, i) {
    const fr = frames[k];
    if (fr[i]) return fr[i];
    for (let d = 1; d < N; d++) {
      if (i + d < N && fr[i + d]) return fr[i + d];
      if (i - d >= 0 && fr[i - d]) return fr[i - d];
    }
    return null;
  }

  // one colourway at this point of the turn, into a 2D context
  function drawLayer(c, k, i0, i1, b) {
    const A = nearestFrame(k, i0), B = nearestFrame(k, i1);
    c.globalAlpha = 1;
    c.fillStyle = '#fff';
    c.fillRect(0, 0, cw, ch);
    if (A) c.drawImage(A, 0, 0, cw, ch);
    if (B && b > .01 && i1 !== i0) { c.globalAlpha = b; c.drawImage(B, 0, 0, cw, ch); c.globalAlpha = 1; }
  }

  // Which colourway(s) show at frame position f: the current one, and while the turn is
  // within XF frames of a boundary, the next one with how far the change-over has got (0–1).
  function colourAt(f) {
    const m = Math.round(f / SEG);
    if (m > 0 && m < SPIN.length && Math.abs(f - m * SEG) < XF) return { a: m - 1, b: m, w: smooth(map(f, m * SEG - XF, m * SEG + XF)) };
    return { a: clamp(Math.floor(f / SEG), 0, SPIN.length - 1), b: -1, w: 0 };
  }

  // the incoming colourway is painted on a second canvas, then wiped across the old one
  const off = document.createElement('canvas'), octx = off.getContext('2d');
  const cwEl = $('#cw'), cwHero = $('#cwHero');
  let cwShown = -1;

  // Short eased cross-dissolve between neighbouring photographs. The window is narrow
  // (30–70% of each step) so the shoe stays crisp but never pops.
  function drawShoe(rot) {
    const f = clamp(rot, 0, 1) * (N - 1);
    const i0 = Math.min(Math.floor(f), N - 1), i1 = Math.min(i0 + 1, N - 1);
    const b = smooth(map(f - i0, .3, .7));
    const col = colourAt(f);
    const now = col.w > .5 ? col.b : col.a;
    if (now !== cwShown) {
      cwShown = now;
      if (cwEl) cwEl.textContent = SPIN_NAMES[now];
      if (cwHero) cwHero.textContent = SPIN_NAMES[now];
    }
    const key = i0 + ':' + b.toFixed(2) + ':' + col.a + ':' + col.w.toFixed(3) + ':' + loaded + ':' + cw;
    if (key === lastKey) return;
    lastKey = key;
    drawLayer(ctx, col.a, i0, i1, b);
    if (col.w > .001) {
      if (off.width !== cw || off.height !== ch) { off.width = cw; off.height = ch; }
      drawLayer(octx, col.b, i0, i1, b);
      // soft vertical edge travelling left → right: new colour on the left, old on the right
      const S = .12, e = lerp(-S, 1 + S, col.w);
      const g = octx.createLinearGradient((e - S) * cw, 0, (e + S) * cw, 0);
      g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(1, 'rgba(0,0,0,0)');
      octx.globalCompositeOperation = 'destination-in';
      octx.fillStyle = g; octx.fillRect(0, 0, cw, ch);
      octx.globalCompositeOperation = 'source-over';
      ctx.drawImage(off, 0, 0);
    }
    // lift the photo's off-white backdrop to the page white (replaces a CSS filter, which would
    // re-filter the whole canvas on every frame on phones)
    ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = 'rgb(3,3,3)'; ctx.fillRect(0, 0, cw, ch);
    ctx.globalCompositeOperation = 'source-over';
  }

  function updateShoe(rot, rawTop) {
    drawShoe(rot);
    const deg = String(Math.round(rot * 360)).padStart(3, '0');
    if (degEl.textContent !== deg) degEl.textContent = deg;

    // fade/scale in as the section enters
    const enter = easeOut(clamp((innerHeight - rawTop) / (innerHeight * .7)));
    canvas.style.opacity = enter;
    canvas.style.transform = `translate(-50%, -50%) scale(${lerp(.9, 1, enter)})`;

    // Chapters stay on screen until the NEXT one starts to arrive.
    // The last chapter never fades — it leaves with the stage, together with the shoe.
    chaps.forEach((c, i) => {
      const next = chaps[i + 1];
      const inn = easeOut(map(rot, c.a, c.a + .04));
      const out = next ? easeOut(map(rot, next.a, next.a + .04)) : 0;
      c.el.style.opacity = inn * (1 - out);
      c.el.style.transform = `translateY(${(1 - inn) * 28 - out * 18}px)`;
    });
    updateAch(rot, enter);
  }

  /* --- achievements: flowing up an ellipse around the shoe ------------- */
  const achL = $$('#achL li'), achR = $$('#achR li');
  const achWrapL = $('#achL'), achWrapR = $('#achR');
  let achMerged = [];
  const ach = { narrow: false, hL: [], hR: [] };
  function measureAch() {
    ach.narrow = innerWidth <= 900;
    const W = innerWidth;
    // widest the shoe gets over the turn (half-width, as a share of the canvas)
    let half = .45;
    if (union.ready) { half = 0; for (let y = 0; y < PR; y++) { if (!Number.isNaN(union.L[y])) half = Math.max(half, .5 - union.L[y]); if (!Number.isNaN(union.R[y])) half = Math.max(half, union.R[y] - .5); } }
    ach.gap = clamp(W * .05, 56, 110);                     // clear air between the shoe and the lists
    // Side view needs room on both sides: if the lists would not fit beside the widest
    // frame, the shoe gets a little smaller rather than letting text sit on it.
    if (!ach.narrow) {
      const ACH_MIN = 190, EDGE = 24;
      const maxCw = (W / 2 - ach.gap - EDGE - ACH_MIN) / Math.max(half, .2);
      const want = Math.min(W * .8, innerHeight);           // the CSS size: min(80vw, 100vh)
      const cwT = Math.max(280, Math.min(want, maxCw));
      if (Math.abs(canvas.offsetWidth - cwT) > 1) { canvas.style.width = cwT + 'px'; sizeCanvas(); }
    } else if (canvas.style.width) { canvas.style.width = ''; sizeCanvas(); }
    const cwCss = canvas.offsetWidth;
    ach.a = cwCss * .41;                                   // ellipse half-width around the shoe
    const w = ach.narrow ? Math.min(W * .86, 360) : clamp(W / 2 - cwCss * half - ach.gap - 16, 120, 250);
    achWrapL.style.setProperty('--achW', w + 'px');
    achWrapR.style.setProperty('--achW', w + 'px');
    ach.w = w;
    // free space for the single phone line: between the chapter headline and body text
    const bodies = $$('#shoe .chap .body'), heads = $$('#shoe .chap .t');
    ach.bodyTop = Math.min(innerHeight, ...bodies.map(b => b.offsetTop));
    ach.headBot = Math.max(0, ...heads.map(h => h.offsetTop + h.offsetHeight));
    ach.hL = achL.map(li => li.offsetHeight);
    ach.hR = achR.map(li => li.offsetHeight);
    // phones: one line at a time, both lists woven together by position
    achMerged = [...achL.map((el, i) => ({ el, h: ach.hL[i], f: i / achL.length })),
                 ...achR.map((el, i) => ({ el, h: ach.hR[i], f: (i + .5) / achR.length }))].sort((a, b) => a.f - b.f);
  }

  function updateAch(rot, enter) {
    const W = innerWidth, H = innerHeight, t = map(rot, .03, .97);
    if (ach.narrow) {
      // one line at a time, in the free space below the shoe (or above it if there is none)
      const chN = canvas.offsetHeight, topN = H / 2 - chN / 2;
      let r0 = -1, r1 = -1;
      if (union.ready) for (let r = 0; r < PR; r++) if (!Number.isNaN(union.L[r])) { if (r0 < 0) r0 = r; r1 = r; }
      const shoeTop = r0 < 0 ? topN + chN * .2 : topN + r0 / PR * chN, shoeBot = r1 < 0 ? topN + chN * .8 : topN + (r1 + 1) / PR * chN;
      const below = shoeBot + 14, above = shoeTop - 14;
      const n = achMerged.length, pos = t * n;
      achMerged.forEach((it, j) => {
        const d = Math.abs(pos - j - .5);
        const o = (1 - smooth(map(d, .3, .5))) * enter;
        it.el.style.opacity = o;
        if (o <= 0) return;
        const h = it.h;                                                  // measured once, not every frame
        let y = below;                                                   // top edge of the line
        if (y + h > ach.bodyTop - 10) y = above - h >= ach.headBot + 10 ? above - h : (shoeBot + ach.bodyTop - h) / 2;
        it.el.style.transform = `translate(${(W - ach.w) / 2}px, ${y + (pos - j - .5) * -14}px)`;
      });
      return;
    }
    const cx = W / 2;
    // the lists rise out of the space just above the chapter's body text, on both sides
    const top = H * .25, bot = clamp(ach.bodyTop - 34, H * .62, H * .86), band = bot - top, mid = (top + bot) / 2;
    const gapL = Math.max(44, band / 9);
    const travel = band + (achL.length - 1) * gapL + 80;
    const gapR = (travel - band - 80) / Math.max(1, achR.length - 1);
    // the shoe's outer envelope over the whole turn, on screen
    const cwCss = canvas.offsetWidth, chCss = canvas.offsetHeight;
    const cLeft = cx - cwCss / 2, cTop = H / 2 - chCss / 2;
    const edge = (y0, y1, side) => {                 // outermost envelope edge between two screen rows
      if (!union.ready) return null;
      const r0 = clamp(Math.floor((y0 - cTop) / chCss * PR) - 4, 0, PR - 1), r1 = clamp(Math.ceil((y1 - cTop) / chCss * PR) + 4, 0, PR - 1);
      let e = null;
      for (let r = r0; r <= r1; r++) {
        const v = side < 0 ? union.L[r] : union.R[r];
        if (Number.isNaN(v)) continue;
        e = e === null ? v : side < 0 ? Math.min(e, v) : Math.max(e, v);
      }
      return e === null ? null : cLeft + e * cwCss;
    };
    const k = damp(.22, ach.dt || 1 / 60);
    const lay = (items, hs, gap, side) => {
      items.forEach((el, i) => {
        const y = bot + 40 + i * gap - t * travel;               // flows upward with the spin
        const v = (y - mid) / (band / 2);                        // −1 top … 1 bottom
        if (Math.abs(v) > 1.05) { if (el.style.opacity !== '0') el.style.opacity = 0; el._x = undefined; return; }
        // hug the shoe's real outline, never closer than an inner ellipse, never off-screen
        const ex = ach.a * .85 * Math.sqrt(Math.max(0, 1 - Math.pow(v * .7, 2)));
        const sE = edge(y - hs[i] / 2, y + hs[i] / 2, side);
        let x = side < 0 ? Math.min(sE === null ? cx : sE - ach.gap, cx - ex) - ach.w
                         : Math.max(sE === null ? cx : sE + ach.gap, cx + ex);
        x = clamp(x, 14, W - 14 - ach.w);
        el._x = el._x === undefined ? x : el._x + (x - el._x) * k;
        const ang = (side < 0 ? -v : v) * 9;
        el.style.opacity = smooth(map(1 - Math.abs(v), 0, .3)) * enter;
        el.style.transform = `translate(${el._x}px, ${y - hs[i] / 2}px) rotate(${ang}deg)`;
      });
    };
    lay(achL, ach.hL, gapL, -1);
    lay(achR, ach.hR, gapR, 1);
  }

  /* --- from above + colourway switcher -------------------------------- */
  const KEYS = ['yellow-ochre', 'washed-black', 'black-toe', 'hyper-royal', 'palomino'];
  const NAMES = { 'yellow-ochre': 'Yellow Ochre', 'washed-black': 'Washed Black', 'black-toe': 'Black Toe Reimagined',
                  'hyper-royal': 'Hyper Royal Smoke Grey', 'palomino': 'Palomino' };
  const aboveImg = $('#aboveImg'), phTop = $('#phTop'), phPair = $('#phPair');
  const aA = $('#aboveA'), aB = $('#aboveB'), sw = $('#sw'), swName = $('#swName');
  const swBtns = $$('#sw button');
  let sel = 0;
  const imgOf = (ph, k) => $(`img[data-k="${k}"]`, ph);
  function loadImg(img) { if (img && img.dataset.src && !img.getAttribute('src')) img.src = img.dataset.src; }
  function select(i) {
    sel = (i + KEYS.length) % KEYS.length;
    const k = KEYS[sel];
    [phTop, phPair].forEach(ph => $$('img', ph).forEach(im => {
      const on = im.dataset.k === k; if (on) loadImg(im); im.classList.toggle('on', on);
    }));
    swBtns.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.k === k)));
    swName.textContent = NAMES[k];
    // make sure the next one is ready
    const nk = KEYS[(sel + 1) % KEYS.length];
    loadImg(imgOf(phTop, nk)); loadImg(imgOf(phPair, nk));
  }
  swBtns.forEach(b => b.addEventListener('click', () => select(KEYS.indexOf(b.dataset.k))));
  aboveImg.addEventListener('click', () => select(sel + 1));
  addEventListener('load', () => $$('.above-img img').forEach(loadImg));
  select(0);

  function updateAbove(p) {
    const grow = easeOut(map(p, 0, .3));
    const cross = easeIO(map(p, .46, .64));
    aboveImg.style.transform = `translate(-50%,-50%) scale(${lerp(.72, 1, grow) * lerp(1, 1.06, cross)})`;
    phTop.style.opacity = grow * (1 - cross);
    phPair.style.opacity = cross;
    // reveal only while one view is fully settled (no mid-crossfade ghosts)
    revealOn.above = p > 0 && p < 1 ? grow * (1 - smooth(map(Math.abs(cross - .5), .5, .38))) * (1 - map(p, .97, 1)) : 0;
    revealOn.cross = cross;
    cues.above.style.opacity = revealOn.above > .6 && p < .9 ? map(p, .2, .28) : 0;

    const ain = easeOut(map(p, .1, .24)), aout = map(p, .4, .5);
    aA.style.opacity = ain * (1 - aout);
    aA.style.transform = `translateY(${(1 - ain) * 26 - aout * 26}px)`;
    const bin = easeOut(map(p, .66, .8)), bout = map(p, .94, 1);
    aB.style.opacity = bin * (1 - bout);
    aB.style.transform = `translateY(${(1 - bin) * 26 - bout * 26}px)`;
    const s = easeOut(map(p, .12, .26)) * (1 - map(p, .97, 1));
    sw.style.opacity = s;
    sw.style.visibility = s > .02 ? 'visible' : 'hidden';
  }

  /* --- the originals (palettes) --------------------------------------- */
  const rows = $$('#cList li');
  const panelArts = $$('#cPanel img');
  let activeK = null, pointerInList = false;
  function setColour(k) {
    if (k === activeK) return;
    activeK = k;
    rows.forEach(r => r.classList.toggle('on', r.dataset.k === k));
    panelArts.forEach(a => a.classList.toggle('on', a.dataset.k === k));
  }
  rows.forEach(r => r.addEventListener('mouseenter', () => { pick = null; setColour(r.dataset.k); }));
  const cList = $('#cList'), cPanel = $('#cPanel');
  cList.addEventListener('mouseenter', () => pointerInList = true);
  cList.addEventListener('mouseleave', () => pointerInList = false);
  const OG = rows.map(r => r.dataset.k);
  const nextOG = () => OG[(OG.indexOf(activeK) + 1) % OG.length];
  // clicking the shoe moves on to the next original; it holds until scrolling reaches another row
  let pick = null;
  cPanel.addEventListener('click', () => { pick = { k: nextOG(), base: lastBest }; setColour(pick.k); });
  let lastBest = null;
  function updateColours() {
    const mid = innerHeight * .5;
    let best = null, bd = 1e9;
    for (const r of rows) {
      const b = r.getBoundingClientRect();
      const d = Math.abs(b.top + b.height / 2 - mid);
      if (d < bd) { bd = d; best = r; }
    }
    lastBest = best;
    if (pick && pick.base !== best) pick = null;
    if (best && !pointerInList && !pick) setColour(best.dataset.k);
  }

  /* --- archive: six photos pop in one by one, then become six rings ---- */
  const items = $$('.item').map(el => ({
    el,
    fig: $(':scope > figure', el), cap: $('.cap', el), co: $('svg.co', el),
    path: $('svg.co path', el), dot: $('svg.co circle', el), ring: $('.ring', el),
    tx: +el.dataset.tx, ty: +el.dataset.ty,
  }));
  const aHead1 = $('#aHead1'), aHead2 = $('#aHead2');

  // Uses layout offsets (not bounding rects) so the pop-in scale never skews the geometry.
  function placeCallouts() {
    for (const it of items) {
      const f = it.fig, c = it.cap;
      const tx = f.offsetLeft + f.offsetWidth * it.tx;
      const ty = f.offsetTop + f.offsetHeight * it.ty;
      let d;
      if (c.offsetTop >= f.offsetTop + f.offsetHeight - 4) {        // caption sits under the photo (phones)
        const ax = c.offsetLeft + 2, ay = c.offsetTop - 6;
        d = `M${ax} ${ay}L${tx} ${ty}`;
      } else {                                                       // caption sits beside the photo
        const ax = c.offsetLeft - 8, ay = c.offsetTop + 22;
        const kx = f.offsetLeft + f.offsetWidth + 8;
        d = `M${ax} ${ay}L${kx} ${ay}L${tx} ${ty}`;
      }
      it.path.setAttribute('d', d);
      it.len = it.path.getTotalLength() || 1;
      it.path.style.strokeDasharray = `${it.len} ${it.len}`;
      it.dot.setAttribute('cx', tx); it.dot.setAttribute('cy', ty);
    }
  }

  // phase 1 (.03 → .60): photo, caption, callout — one item per slot
  // phase 2 (.64 → .99): each photo hands over to its championship season
  const STEP = .095, FIRST = .03, SW0 = .64, SWS = .05, SWL = .1;
  function updateArchive(p) {
    items.forEach((it, k) => {
      const u = map(p, FIRST + k * STEP, FIRST + (k + 1) * STEP);
      const pop = easeOut(map(u, 0, .38));
      const txt = easeOut(map(u, .4, .66));
      const line = easeIO(map(u, .6, .94));
      const s = easeIO(map(p, SW0 + k * SWS, SW0 + k * SWS + SWL));   // swap to the ring
      const keep = 1 - s;
      it.fig.style.opacity = pop * keep;
      it.fig.style.transform = `scale(${lerp(.86, 1, pop) * lerp(1, .94, s)}) translateY(${(1 - pop) * 26}px)`;
      it.cap.style.opacity = txt * keep;
      it.cap.style.transform = `translateY(${(1 - txt) * 14 - s * 10}px)`;
      it.co.style.opacity = keep;
      it.path.style.strokeDashoffset = (it.len || 1) * (1 - line);
      const d = map(u, .9, 1);
      it.dot.style.opacity = d;
      it.dot.style.transform = `scale(${lerp(.3, 1, d)})`;
      it.ring.style.opacity = s;
      it.ring.style.transform = `scale(${lerp(.92, 1, s)}) translateY(${(1 - s) * 18}px)`;
    });
    const h = easeIO(map(p, SW0 - .02, SW0 + .05));
    aHead1.style.opacity = 1 - h;
    aHead2.style.opacity = h;
  }

  /* --- moments: photo wall ---------------------------------------------- *
   * Mouse: plain CSS :hover. Touch: a tap brings a photo forward, a second tap
   * (or a tap anywhere else) puts it back.
   * -------------------------------------------------------------------- */
  {
    const shots = $$('#wPile button');
    let byTouch = false;
    // A photo that is picked up becomes the top of the pile and stays there. It never drops back
    // under its neighbours, so they cannot pop up over it while it shrinks.
    let topZ = 0;
    const lift = s => { if (+s.style.zIndex !== topZ || !topZ) s.style.zIndex = ++topZ; };
    addEventListener('pointerdown', e => {
      byTouch = e.pointerType !== 'mouse';
    }, { passive: true, capture: true });
    document.addEventListener('click', e => {
      const b = e.target.closest ? e.target.closest('#wPile button') : null;
      shots.forEach(s => s.classList.toggle('on', s === b && byTouch && !s.classList.contains('on')));
      if (b) { lift(b); tried('wall'); if (byTouch) b.blur(); }
    });
    // a short dwell, not a pointer that merely passes by while scrolling
    let dwell = 0;
    shots.forEach(s => {
      s.addEventListener('focus', () => { if (s.matches(':focus-visible')) lift(s); });
      s.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') { lift(s); clearTimeout(dwell); dwell = setTimeout(() => tried('wall'), 900); } });
      s.addEventListener('pointerleave', () => clearTimeout(dwell));
    });
    // the photos drop onto the pile as they come into view
    if (!reduce && 'IntersectionObserver' in window) {
      const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.remove('wait'); io.unobserve(e.target); } }), { rootMargin: '0px 0px -4% 0px' });
      shots.forEach(s => { s.classList.add('wait'); io.observe(s); });
    }
  }

  /* --- hover reveal ---------------------------------------------------- *
   * A soft circle follows the mouse and shows what lies "underneath":
   *   · the Air Jordan outline → the photograph it was traced from
   *   · the shoe from above / the pair → the next colourway
   *   · the originals → the next OG colourway
   * On touch screens the same circle opens under a finger that is held still for a moment,
   * and then follows it; a finger that moves straight away scrolls the page as usual.
   * The circle is filled with the photo's own backdrop colour first and the photo is
   * drawn inside it, so the picture's rectangle never shows at the circle's edge.
   * -------------------------------------------------------------------- */
  const Reveal = (() => {
    const cv = $('#liq'), c = cv.getContext('2d');
    const lay = document.createElement('canvas'), lc = lay.getContext('2d');
    if (!c || !lc) return null;
    document.documentElement.classList.add('reveal');

    // #jordan's viewBox is the photo cropped at (66, 507), 957 units wide
    const photo = new Image(); photo.src = 'assets/logos/jumpman-photo.jpg';
    const JORD_VB = { x: 66, y: 507, w: 957 };
    let photoGround = '#000';
    photo.decode().then(() => {
      const t = document.createElement('canvas'); t.width = t.height = 4;
      const tx = t.getContext('2d'); tx.drawImage(photo, 0, 0, 4, 4, 0, 0, 4, 4);
      const d = tx.getImageData(0, 0, 1, 1).data; photoGround = `rgb(${d[0]},${d[1]},${d[2]})`;
    }).catch(() => {});

    let W = 0, H = 0, D = 1;
    function size() {
      const nd = Math.min(devicePixelRatio || 1, 2), nw = innerWidth, nh = innerHeight;
      if (nd === D && nw === W && nh === H) return;
      D = nd; W = nw; H = nh;
      cv.width = lay.width = Math.round(W * D); cv.height = lay.height = Math.round(H * D);
    }
    size(); addEventListener('resize', size);

    let mx = -999, my = -999, px = 0, py = 0, lift = 0, seen = false, inside = false, vis = 0, R = 0, drawn = false;
    let held = null, inl = null, stay = 0;
    const mode = { jordan: 0, above: 0, og: 0 };
    let last = { ground: '#fff' };
    addEventListener('pointermove', e => {
      if (e.pointerType && e.pointerType !== 'mouse') return;
      mx = e.clientX; my = e.clientY; inside = true; lift = 0; inl = null;
      if (!seen) { seen = true; px = mx; py = my; }
    }, { passive: true });
    document.addEventListener('mouseleave', () => { inside = false; });
    // (coming back in is picked up by pointermove; phones fake a mouseenter after every tap)

    // touch: hold still for HOLD ms to open the circle; from then on the finger moves it and
    // the page stays put. The only non-passive listeners sit on the pictures themselves.
    const HOLD = 170, SLOP = 9;
    let holdT = 0, sx = 0, sY = 0;
    const open = () => {
      held = true; clearTimeout(stay);
      mx = sx; my = sY; lift = 46;
      px = mx; py = my - lift; seen = inside = true; R = 0;
    };
    const end = () => { clearTimeout(holdT); if (held) { held = null; inside = false; } };
    const touchable = (el, img) => {
      el.addEventListener('touchstart', e => {
        clearTimeout(holdT);
        if (e.touches.length > 1) return end();
        sx = e.touches[0].clientX; sY = e.touches[0].clientY;
        holdT = setTimeout(() => { inl = img || null; open(); }, HOLD);
      }, { passive: true });
      el.addEventListener('touchmove', e => {
        const t = e.touches[0];
        if (held) { if (e.cancelable) e.preventDefault(); mx = t.clientX; my = t.clientY; }
        else if (Math.hypot(t.clientX - sx, t.clientY - sY) > SLOP) clearTimeout(holdT);
      }, { passive: false });
      // a hold is a look, not a tap: it must not also switch the colour
      el.addEventListener('touchend', e => { if (held && e.cancelable) e.preventDefault(); end(); }, { passive: false });
      el.addEventListener('touchcancel', end, { passive: true });
      el.addEventListener('contextmenu', e => { if (held || e.pointerType === 'touch') e.preventDefault(); });
    };
    touchable(jordan); touchable(aboveImg); touchable(cPanel);
    $$('.c-list .inl').forEach(im => touchable(im, im));
    // a quick tap on the logo does nothing else, so it opens the circle for a moment too
    jordan.addEventListener('click', e => {
      if (!matchMedia('(hover: none)').matches || !revealOn.jordan) return;
      sx = e.clientX; sY = e.clientY; inl = null; open(); held = null; lift = 0; py = my;
      stay = setTimeout(() => { inside = false; }, 1500);
    });

    const within = r => r && mx >= r.left && mx <= r.right && my >= r.top && my <= r.bottom;
    const ready = im => im && im.complete && im.naturalWidth > 0;
    function containRect(el, img) {                          // object-fit:contain box of a photo inside its element
      const r = el.getBoundingClientRect();
      const s = Math.min(r.width / img.naturalWidth, r.height / img.naturalHeight), w = img.naturalWidth * s, h = img.naturalHeight * s;
      const left = r.left + (r.width - w) / 2, top = r.top + (r.height - h) / 2;
      return { left, top, width: w, height: h, right: left + w, bottom: top + h };
    }
    function blob(ctx, x, y, r, t) {                         // a circle whose edge breathes very slightly
      ctx.beginPath();
      for (let k = 0; k <= 64; k++) {
        const th = k / 64 * Math.PI * 2;
        const rr = r * (1 + .020 * Math.sin(3 * th + t * .55) + .014 * Math.sin(5 * th - t * .42 + 1.3) + .010 * Math.sin(2 * th + t * .31 + 2.2));
        const qx = x + Math.cos(th) * rr, qy = y + Math.sin(th) * rr;
        k ? ctx.lineTo(qx, qy) : ctx.moveTo(qx, qy);
      }
      ctx.closePath();
    }

    function frame(dt, t) {
      px += (mx - px) * damp(.2, dt); py += (my - lift - py) * damp(.2, dt);
      vis += ((inside && seen ? 1 : 0) - vis) * damp(.1, dt);

      // what is under the pointer, and what would show through it
      const tg = {};
      let jr = null;
      if (revealOn.jordan && ready(photo)) {
        const r = jordan.getBoundingClientRect(), u = r.width / JORD_VB.w;
        jr = { left: r.left - JORD_VB.x * u, top: r.top - JORD_VB.y * u, width: photo.naturalWidth * u, height: photo.naturalHeight * u, R: clamp(r.width * .48, 110, 220) };
        tg.jordan = within(r) ? 1 : 0;
      }
      const aImg = imgOf(revealOn.cross > .5 ? phPair : phTop, KEYS[(sel + 1) % KEYS.length]);
      let ar = null;
      if (revealOn.above > .02 && ready(aImg)) { ar = containRect(aboveImg, aImg); ar.R = clamp(ar.width * .16, 90, 150); tg.above = within(ar) ? revealOn.above : 0; }
      const oImg = panelArts.find(a => a.dataset.k === (inl ? OG[(OG.indexOf(inl.closest('li').dataset.k) + 1) % OG.length] : nextOG()));
      const oBox = inl || cPanel;                            // phones: each row shows its own shoe
      let or = null;
      if (oBox.offsetWidth && ready(oImg)) {
        const r = oBox.getBoundingClientRect();
        if (r.bottom > 0 && r.top < H) { or = containRect(oBox, oImg); or.R = clamp(or.width * .2, 90, 150); tg.og = within(or) ? 1 : 0; }
      }
      for (const m in mode) mode[m] += ((tg[m] || 0) - mode[m]) * damp(.1, dt);
      const reveal = Math.max(mode.jordan, mode.above, mode.og);

      // only the strongest target draws (they never overlap on screen)
      const top = mode.jordan >= mode.above && mode.jordan >= mode.og ? 'jordan' : mode.above >= mode.og ? 'above' : 'og';
      const pick = { jordan: jr && { img: photo, r: jr, ground: photoGround },
                     above: ar && { img: aImg, r: ar, ground: '#fff', filter: 'brightness(1.012)' },
                     og: or && { img: oImg, r: or, ground: '#fff' } }[top];
      if (pick) last = pick;
      R += (((last.r && last.r.R) || 120) * (tg[top] ? 1 : 0) * vis - R) * damp(.09, dt);

      if (R > 40 && reveal > .6) tried(top);

      const show = R >= .5 && reveal >= .005 && !!last.img;
      if (show !== drawn) { drawn = show; cv.classList.toggle('live', show); }   // no full-screen layer while idle
      if (!show) return;
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.clearRect(0, 0, cv.width, cv.height);

      lc.setTransform(D, 0, 0, D, 0, 0);
      lc.globalCompositeOperation = 'source-over'; lc.globalAlpha = 1; lc.filter = 'none';
      lc.clearRect(0, 0, W, H);
      // 1 · mask: the circle with a soft edge (drawn off-canvas, brought back blurred through its shadow)
      const OFF = 10000, F = Math.max(4, R * .09);
      lc.save();
      lc.shadowColor = '#000'; lc.shadowBlur = F * D; lc.shadowOffsetX = OFF * D;
      lc.fillStyle = '#000'; blob(lc, px - OFF, py, R, t); lc.fill();
      lc.restore();
      // 2 · the photo's own backdrop colour fills the whole circle
      lc.globalCompositeOperation = 'source-in';
      lc.fillStyle = last.ground; lc.fillRect(px - R - F * 3, py - R - F * 3, (R + F * 3) * 2, (R + F * 3) * 2);
      // 3 · the picture on top (same colour as its backdrop, so no edges)
      lc.globalCompositeOperation = 'source-atop';
      if (last.filter) lc.filter = last.filter;
      lc.drawImage(last.img, last.r.left, last.r.top, last.r.width, last.r.height);
      lc.filter = 'none'; lc.globalCompositeOperation = 'source-over';
      // 4 · lay the finished circle on at one opacity
      c.globalAlpha = Math.min(1, reveal);
      c.drawImage(lay, 0, 0);
      c.globalAlpha = 1;
    }
    return { frame };
  })();

  /* --- section rail: jump straight to a part of the page ---------------- */
  // A short white veil covers the jump, and the smoothed scroll and spin snap to the new
  // spot instead of racing through every section in between.
  const railLinks = $$('#rail a').map(a => ({ a, k: a.getAttribute('href').slice(1) }));
  const veil = $('#veil'), rail = $('#rail');
  const noHover = matchMedia('(hover: none)');
  // phones: the list opens from a button and closes on a choice, a tap elsewhere, or scrolling
  const railBtn = $('#railBtn');
  const openRail = on => { rail.classList.toggle('open', on); railBtn.setAttribute('aria-expanded', String(on)); railBtn.setAttribute('aria-label', on ? 'Close the section list' : 'Jump to a section'); };
  const railOpen = () => rail.classList.contains('open');
  railBtn.addEventListener('click', () => openRail(!railOpen()));
  document.addEventListener('pointerdown', e => { if (railOpen() && !rail.contains(e.target)) openRail(false); }, { passive: true });
  addEventListener('keydown', e => { if (e.key === 'Escape' && railOpen()) { openRail(false); railBtn.focus(); } });
  // how far into each pinned section to land, so its opening content is already on screen
  const LAND = { intro: 0, wall: 0, shoe: 0, above: .14, colours: 0, archive: .08 };
  let snap = false, railOn = '', jumping = false;
  railLinks.forEach(({ a, k }) => a.addEventListener('click', e => {
    e.preventDefault();
    if (!introDone || jumping || !geo[k]) return;
    jumping = true;
    openRail(false);
    veil.classList.add('on');
    setTimeout(() => {
      // phones have a line of text above the photo wall: land so that it shows
      const back = k === 'wall' && noHover.matches ? innerHeight * .3 : 0;
      window.scrollTo(0, geo[k].top - back + (LAND[k] || 0) * Math.max(0, geo[k].h - innerHeight));
      snap = true;
      setTimeout(() => { veil.classList.remove('on'); jumping = false; }, 60);
    }, reduce ? 0 : 230);
  }));
  function updateRail() {
    const y = sy + innerHeight * .5;
    let cur = railLinks[0].k;
    for (const { k } of railLinks) if (geo[k] && y >= geo[k].top) cur = k;
    if (cur === railOn) return;
    railOn = cur;
    railLinks.forEach(({ a, k }) => { a.classList.toggle('on', k === cur); if (k === cur) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current'); });
  }

  /* --- spin: never come to rest on a blended picture ------------------- */
  // Between two photos (and while one colourway wipes into the next) the shoe is drawn as two
  // pictures at once. That is what makes the turn smooth, but it should never be where the
  // spin stops: when scrolling settles there, the page carries on a little in the same
  // direction to the next clean photo. The page's own easing turns that nudge into a glide.
  let lastY = getY(), dir = 1, settleT = 0, touching = false;
  const SNAP_MS = 160, TOL = .03;
  const spinSpan = () => Math.max(1, geo.shoe.h - innerHeight);
  const yToF = y => map(clamp((y - geo.shoe.top) / spinSpan()), .015, .975) * (N - 1);
  const fToY = f => geo.shoe.top + (.015 + (f / (N - 1)) * .96) * spinSpan();
  function cleanF(f) {
    if (f <= 0 || f >= N - 1) return null;
    // inside a colour change-over → its edge, in the scroll direction
    const m = Math.round(f / SEG);
    if (m > 0 && m < SPIN.length && Math.abs(f - m * SEG) < XF - TOL)
      return dir > 0 ? m * SEG + XF + TOL : m * SEG - XF - TOL;
    // between two photos → the next whole photo, in the scroll direction
    const fr = f - Math.floor(f);
    if (fr > .3 + TOL && fr < .7 - TOL) return dir > 0 ? Math.ceil(f) : Math.floor(f);
    return null;
  }
  function settle() {
    if (touching || jumping || !introDone || !geo.shoe) return;
    const y = getY();
    if (y <= geo.shoe.top || y >= geo.shoe.top + spinSpan()) return;
    const f = cleanF(yToF(y));
    if (f !== null) window.scrollTo(0, Math.round(fToY(f)));
  }
  addEventListener('scroll', () => {
    const y = getY();
    if (y !== lastY) dir = y > lastY ? 1 : -1;
    lastY = y;
    clearTimeout(settleT); settleT = setTimeout(settle, SNAP_MS);
  }, { passive: true });
  // a finger still on the screen is holding the spin there on purpose: wait until it lifts
  addEventListener('touchstart', () => { touching = true; clearTimeout(settleT); }, { passive: true });
  addEventListener('touchmove', () => { if (railOpen()) openRail(false); }, { passive: true });
  addEventListener('touchend', () => { touching = false; clearTimeout(settleT); settleT = setTimeout(settle, SNAP_MS); }, { passive: true });
  addEventListener('touchcancel', () => { touching = false; }, { passive: true });

  /* --- main loop ------------------------------------------------------ */
  const bar = $('#progress i');
  let sy = 0, rotS = 0, last = performance.now();
  const live = { intro: true, shoe: true, above: true, colours: true, archive: true };   // first frame sets everything

  // keep the loop alive even if one part throws (and say what threw)
  function frame(now) {
    try { tick(now); } catch (e) { if (!frame.warned) { frame.warned = true; console.error(e); } }
    requestAnimationFrame(frame);
  }
  function tick(now) {
    const dt = clamp((now - last) / 1000, 0, .05); last = now; ach.dt = dt;
    const target = getY();
    sy += (target - sy) * (reduce ? 1 : damp(.1, dt));
    if (snap || !Number.isFinite(sy) || Math.abs(target - sy) < .05) sy = target;

    // Only sections on (or just off) screen are updated. Each gets one last update as it leaves,
    // so it settles in its final state (progress is clamped at 0 / 1) instead of freezing mid-way.
    const near = k => sy > geo[k].top - innerHeight * 1.25 && sy < geo[k].top + geo[k].h + innerHeight * .25;
    const run = (k, fn) => { const on = near(k); if (on || live[k]) fn(); live[k] = on; };

    run('intro', () => updateIntro(prog('intro', sy)));
    const wc = sy > geo.wall.top + innerHeight * (noHover.matches ? .1 : -.65) ? '1' : '0';   // its hint waits for the photos (phones: until the line above them has gone)
    if (cues.wall.style.opacity !== wc) cues.wall.style.opacity = wc;

    // The rotation gets its own, softer inertia on top of the smoothed scroll,
    // so the shoe glides through the frames instead of stepping with the wheel.
    const rotTarget = map(prog('shoe', sy), .015, .975);
    rotS += (rotTarget - rotS) * (reduce ? 1 : damp(.07, dt));
    if (snap || !Number.isFinite(rotS) || Math.abs(rotTarget - rotS) < .0002) rotS = rotTarget;
    snap = false;
    run('shoe', () => updateShoe(rotS, geo.shoe.top - sy));

    run('above', () => updateAbove(prog('above', sy)));
    run('colours', updateColours);
    run('archive', () => updateArchive(prog('archive', sy)));
    if (Reveal) Reveal.frame(dt, now / 1000);

    const total = document.documentElement.scrollHeight - innerHeight;
    bar.style.transform = `scaleY(${total > 0 ? clamp(sy / total) : 0})`;
    updateRail();
  }

  function onResize() { sizeCanvas(); measure(); }
  addEventListener('resize', onResize);
  addEventListener('load', onResize);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(onResize);

  sizeCanvas(); measure();
  requestAnimationFrame(frame);
})();
