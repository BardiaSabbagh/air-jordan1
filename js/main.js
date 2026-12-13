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

  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
  window.scrollTo(0, 0);

  /* ------------------------------------------------------------------ *
   * 1 · Preload the 360° frame sequence
   *     img01–img36 are a full 10° turn. We start on frame 04
   *     (a three-quarter view) and loop round to frame 03.
   * ------------------------------------------------------------------ */
  const FRAME_DIR = 'assets/shoe/yellow-ochre/';
  const N = 36, START = 4;
  const order = Array.from({ length: N }, (_, i) => ((START - 1 + i) % N) + 1);
  const frames = new Array(N).fill(null);
  let loaded = 0;
  const loadbar = $('#loadbar');

  order.forEach((n, i) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = img.onerror = () => {
      loaded++;
      loadbar.style.transform = `scaleX(${loaded / N})`;
      frames[i] = img.naturalWidth ? img : null;
      if (loaded === N) loadbar.style.opacity = 0;
    };
    img.src = `${FRAME_DIR}img${String(n).padStart(2, '0')}.jpg`;
  });

  /* ------------------------------------------------------------------ *
   * 2 · Opening: draw the Nike swoosh with a stroke animation
   * ------------------------------------------------------------------ */
  const swoosh = $('#swoosh'), pen = $('#pen'), hint = $('#hint');
  const html = document.documentElement;
  let introDone = false;
  // Lock scrolling during the intro by blocking input, not with overflow:hidden on <html>
  // (toggling that on iOS Safari can leave <body> as the scroller and freeze scrollY at 0).
  const lockKeys = new Set([' ', 'PageDown', 'PageUp', 'ArrowDown', 'ArrowUp', 'Home', 'End']);
  const block = e => { if (!introDone) e.preventDefault(); };
  addEventListener('wheel', block, { passive: false });
  addEventListener('touchmove', block, { passive: false });
  addEventListener('keydown', e => { if (!introDone && lockKeys.has(e.key)) e.preventDefault(); });

  const swooshLen = swoosh.getTotalLength();
  const DRAW_MS = reduce ? 1 : 3600;
  const t0 = performance.now() + 1900;   // let the credit pop in first

  function drawSwoosh(now) {
    const k = clamp((now - t0) / DRAW_MS);
    const e = easeIO(k);
    swoosh.style.strokeDashoffset = 1 - e;
    const pt = swoosh.getPointAtLength(e * swooshLen);
    pen.setAttribute('cx', pt.x); pen.setAttribute('cy', pt.y);
    pen.style.opacity = k > 0 && k < 1 ? 1 : 0;
    if (k < 1) return requestAnimationFrame(drawSwoosh);
    // Finished: drop the dash so the closed outline renders as one clean shape (sharp, joined tip)
    swoosh.style.strokeDasharray = 'none';
    swoosh.style.strokeDashoffset = '0';
    swoosh.style.strokeLinejoin = 'round';
    introDone = true;
    window.scrollTo(0, 0);
    hint.style.opacity = 1;
  }
  requestAnimationFrame(drawSwoosh);

  /* ------------------------------------------------------------------ *
   * 3 · Geometry
   * ------------------------------------------------------------------ */
  const secs = { intro: $('#intro'), shoe: $('#shoe'), above: $('#above'), archive: $('#archive') };
  const geo = {};
  // Document position from layout offsets: independent of which element is scrolling
  const docTop = el => { let t = 0; for (; el; el = el.offsetParent) t += el.offsetTop; return t; };
  // Read scroll from whichever element actually scrolls (window, <html> or <body>)
  const getY = () => Math.max(window.pageYOffset || 0,
    document.documentElement.scrollTop || 0, document.body.scrollTop || 0);
  function measure() {
    for (const k in secs) {
      const el = secs[k];
      geo[k] = { top: docTop(el), h: el.offsetHeight };
    }
    placeCallouts();
  }
  // Guard against a zero-height viewport (0/0 → NaN would poison the damped state for good)
  const prog = (k, y) => {
    const span = geo[k].h - innerHeight;
    return span > 0 ? clamp((y - geo[k].top) / span) : 0;
  };

  /* --- intro: logo coordination -------------------------------------- */
  const nike = $('#nike'), jordan = $('#jordan');
  const jumpman = $('#jumpman'), jText = $('#jtext'), credit = $('#credit');
  const TEXT_DASH = 30;

  function updateIntro(p) {
    // Nike climbs out of frame first (0 → .22)
    const n = easeIO(map(p, 0, .22));
    nike.style.transform = `translate(-50%, calc(-50% - ${n * 85}vh))`;
    nike.style.visibility = p > .235 ? 'hidden' : 'visible';
    credit.style.transform = `translate(-50%, ${-n * 85}vh)`;
    credit.style.visibility = p > .235 ? 'hidden' : 'visible';

    // Air Jordan only begins once Nike has fully left (.26+)
    jordan.style.visibility = p > .255 && p < .93 ? 'visible' : 'hidden';
    const q = map(p, .26, .56);
    // While drawing, use a dash; once complete, drop it so the closing edge
    // (ball → left side of the arm) is included and the outline is one joined line.
    const jo = 1 - easeOut(map(q, 0, .8));
    jumpman.style.strokeDasharray = jo <= .0005 ? 'none' : '1';
    jumpman.style.strokeDashoffset = jo;
    jText.style.strokeDashoffset = TEXT_DASH * (1 - easeOut(map(q, .62, 1)));

    // then it exits upward (.66 → .9)
    const j = easeIO(map(p, .66, .9));
    jordan.style.transform = `translate(-50%, calc(-50% - ${j * 95}vh))`;

    hint.style.opacity = introDone && p < .02 ? 1 : 0;
  }

  /* --- 360 shoe ------------------------------------------------------- */
  const canvas = $('#canvas'), ctx = canvas.getContext('2d');
  const chaps = $$('#shoe .chap').map(el => ({ el, a: +el.dataset.a }));
  const degEl = $('#deg');
  let cw = 0, ch = 0, lastKey = '';

  function sizeCanvas() {
    const r = canvas.getBoundingClientRect();
    const dpr = Math.min(devicePixelRatio || 1, 2);
    // getBoundingClientRect includes the entrance scale, so use layout size
    const w = canvas.offsetWidth * dpr, h = canvas.offsetHeight * dpr;
    cw = Math.round(w || r.width * dpr); ch = Math.round(h || r.height * dpr);
    if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
    lastKey = '';
  }

  function nearestFrame(i) {
    if (frames[i]) return frames[i];
    for (let d = 1; d < N; d++) {
      if (frames[(i + d) % N]) return frames[(i + d) % N];
      if (frames[(i - d + N) % N]) return frames[(i - d + N) % N];
    }
    return null;
  }

  // Short eased cross-dissolve between neighbouring photographs. The window is narrow
  // (30–70% of each step) so the shoe stays crisp but never pops.
  function drawShoe(rot) {
    const f = clamp(rot, 0, 1) * (N - 1);
    const i0 = Math.min(Math.floor(f), N - 1), i1 = Math.min(i0 + 1, N - 1);
    const b = smooth(map(f - i0, .3, .7));
    const key = i0 + ':' + b.toFixed(2) + ':' + loaded + ':' + cw;
    if (key === lastKey) return;
    lastKey = key;
    const A = nearestFrame(i0), B = nearestFrame(i1);
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, cw, ch);
    if (A) ctx.drawImage(A, 0, 0, cw, ch);
    if (B && b > .01 && i1 !== i0) { ctx.globalAlpha = b; ctx.drawImage(B, 0, 0, cw, ch); ctx.globalAlpha = 1; }
  }

  function updateShoe(rot, rawTop) {
    drawShoe(rot);
    degEl.textContent = String(Math.round(rot * 360)).padStart(3, '0');

    // fade/scale in as the section enters
    const enter = clamp((innerHeight - rawTop) / (innerHeight * .7));
    canvas.style.opacity = easeOut(enter);
    canvas.style.transform = `translate(-50%, -50%) scale(${lerp(.9, 1, easeOut(enter))})`;

    // Chapters stay on screen until the NEXT one starts to arrive.
    // The last chapter never fades — it leaves with the stage, together with the shoe.
    chaps.forEach((c, i) => {
      const next = chaps[i + 1];
      const inn = easeOut(map(rot, c.a, c.a + .04));
      const out = next ? easeOut(map(rot, next.a, next.a + .04)) : 0;
      c.el.style.opacity = inn * (1 - out);
      c.el.style.transform = `translateY(${(1 - inn) * 28 - out * 18}px)`;
    });
  }

  /* --- from above ----------------------------------------------------- */
  const aboveImg = $('#aboveImg'), imgTop = $('#imgTop'), imgPair = $('#imgPair');
  const aA = $('#aboveA'), aB = $('#aboveB');
  function updateAbove(p) {
    const grow = easeOut(map(p, 0, .3));
    const cross = easeIO(map(p, .46, .64));
    aboveImg.style.transform = `translate(-50%,-50%) scale(${lerp(.72, 1, grow) * lerp(1, 1.06, cross)})`;
    imgTop.style.opacity = grow * (1 - cross);
    imgPair.style.opacity = cross;

    const ain = easeOut(map(p, .1, .24)), aout = map(p, .4, .5);
    aA.style.opacity = ain * (1 - aout);
    aA.style.transform = `translateY(${(1 - ain) * 26 - aout * 26}px)`;
    const bin = easeOut(map(p, .66, .8)), bout = map(p, .94, 1);
    aB.style.opacity = bin * (1 - bout);
    aB.style.transform = `translateY(${(1 - bin) * 26 - bout * 26}px)`;
  }

  /* --- colourways ----------------------------------------------------- */
  const rows = $$('#cList li');
  const panelImgs = $$('#cPanel img');
  let activeK = null, pointerInList = false;
  function setColour(k) {
    if (k === activeK) return;
    activeK = k;
    rows.forEach(r => r.classList.toggle('on', r.dataset.k === k));
    panelImgs.forEach(i => i.classList.toggle('on', i.dataset.k === k));
  }
  rows.forEach(r => r.addEventListener('mouseenter', () => setColour(r.dataset.k)));
  const cList = $('#cList');
  cList.addEventListener('mouseenter', () => pointerInList = true);
  cList.addEventListener('mouseleave', () => pointerInList = false);
  function updateColours() {
    const mid = innerHeight * .5;
    let best = null, bd = 1e9;
    for (const r of rows) {
      const b = r.getBoundingClientRect();
      const d = Math.abs(b.top + b.height / 2 - mid);
      if (d < bd) { bd = d; best = r; }
    }
    if (best && !pointerInList) setColour(best.dataset.k);
  }

  /* --- archive: six photos pop in one by one, each followed by its text --- */
  const items = $$('.item').map(el => ({
    el,
    fig: $('figure', el), cap: $('.cap', el),
    path: $('svg.co path', el), dot: $('svg.co circle', el),
    tx: +el.dataset.tx, ty: +el.dataset.ty,
  }));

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
      it.dot.setAttribute('cx', tx); it.dot.setAttribute('cy', ty);
    }
  }

  const STEP = .14, FIRST = .05;
  function updateArchive(p) {
    items.forEach((it, k) => {
      const u = map(p, FIRST + k * STEP, FIRST + (k + 1) * STEP);   // each item's own time slot
      const pop = easeOut(map(u, 0, .38));                           // 1 · photo pops up
      const txt = easeOut(map(u, .4, .66));                          // 2 · then its text
      const line = easeIO(map(u, .6, .94));                          // 3 · then the callout line
      it.fig.style.opacity = pop;
      it.fig.style.transform = `scale(${lerp(.86, 1, pop)}) translateY(${(1 - pop) * 26}px)`;
      it.cap.style.opacity = txt;
      it.cap.style.transform = `translateY(${(1 - txt) * 14}px)`;
      it.path.style.strokeDashoffset = 1 - line;
      const d = map(u, .9, 1);
      it.dot.style.opacity = d;
      it.dot.style.transform = `scale(${lerp(.3, 1, d)})`;
    });                                                              // nothing ever fades out again
  }

  /* --- main loop ------------------------------------------------------ */
  const bar = $('#progress i');
  let sy = 0, rotS = 0, last = performance.now();
  // frame-rate independent damping
  const damp = (rate, dt) => 1 - Math.pow(1 - rate, dt * 60);

  function frame(now) {
    const dt = clamp((now - last) / 1000, 0, .05); last = now;
    const target = getY();
    sy += (target - sy) * (reduce ? 1 : damp(.1, dt));
    if (!Number.isFinite(sy) || Math.abs(target - sy) < .05) sy = target;

    updateIntro(prog('intro', sy));

    // The rotation gets its own, softer inertia on top of the smoothed scroll,
    // so the shoe glides through the frames instead of stepping with the wheel.
    const rotTarget = map(prog('shoe', sy), .015, .975);
    rotS += (rotTarget - rotS) * (reduce ? 1 : damp(.07, dt));
    if (!Number.isFinite(rotS) || Math.abs(rotTarget - rotS) < .0002) rotS = rotTarget;
    updateShoe(rotS, geo.shoe.top - sy);

    updateAbove(prog('above', sy));
    updateColours();
    updateArchive(prog('archive', sy));

    const total = document.documentElement.scrollHeight - innerHeight;
    bar.style.transform = `scaleY(${clamp(sy / total)})`;
    requestAnimationFrame(frame);
  }

  function onResize() { measure(); sizeCanvas(); }
  addEventListener('resize', onResize);
  addEventListener('load', onResize);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(onResize);

  measure(); sizeCanvas();
  requestAnimationFrame(frame);
})();
