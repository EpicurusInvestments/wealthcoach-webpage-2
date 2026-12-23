/* WealthCoach by Epicurus · Landing
   JavaScript sin dependencias. Estándar de scrub: Blob por streaming con anillo,
   lerp normalizado por dt, seeks controlados, escrituras al DOM solo con cambios. */
(() => {
  'use strict';

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const smoothstep = (p, e0, e1) => { const t = clamp((p - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); };
  const easeInOut = t => (t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const easeOut = t => 1 - Math.pow(1 - t, 3);
  const rng = seed => { let s = seed >>> 0; return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296; };
  const root = document.documentElement;
  const RM = matchMedia('(prefers-reduced-motion: reduce)');
  /* Movimiento reducido del sistema, salvo que la persona haya pedido ver las animaciones */
  const reduced = () => RM.matches && !root.classList.contains('motion-on');
  const fmt = new Intl.NumberFormat('es-MX');

  /* ============ División de texto (una vez al cargar) ============ */
  function splitText(el) {
    const mode = el.dataset.split;
    const rand = rng(+el.dataset.seed || 1);
    const band = el.closest('.band');
    const spread = parseFloat((band && band.dataset.spread) || '.5');
    const isGrid = !!(band && band.classList.contains('fx-grid'));
    const total = el.textContent.replace(/\s+/g, '').length;
    const sr = document.createElement('span');
    sr.className = 'sr-only';
    sr.textContent = el.textContent.replace(/\s+/g, ' ').trim();
    const vis = document.createElement('span');
    vis.setAttribute('aria-hidden', 'true');
    const words = [];
    let ci = 0;
    const walk = (node, parent) => {
      node.childNodes.forEach(n => {
        if (n.nodeType === 3) {
          n.textContent.split(/(\s+)/).forEach(part => {
            if (!part) return;
            if (/^\s+$/.test(part)) { parent.appendChild(document.createTextNode(' ')); return; }
            const w = document.createElement('span');
            w.className = 'w';
            if (mode === 'words') { w.textContent = part; words.push(w); }
            else {
              for (const ch of part) {
                const c = document.createElement('span');
                c.className = 'c';
                c.textContent = ch;
                if (isGrid) {
                  c.style.setProperty('--th', ((ci / total) * spread + rand() * 0.06).toFixed(3));
                  c.style.setProperty('--jx', ((rand() * 40 + 24) * (ci % 2 ? 1 : -1)).toFixed(1) + 'px');
                } else {
                  c.style.setProperty('--th', (rand() * spread).toFixed(3));
                  c.style.setProperty('--jx', ((rand() - .5) * 170).toFixed(1) + 'px');
                  c.style.setProperty('--jy', ((rand() - .5) * 120).toFixed(1) + 'px');
                  c.style.setProperty('--jr', ((rand() - .5) * 60).toFixed(1) + 'deg');
                }
                w.appendChild(c);
                ci++;
              }
            }
            parent.appendChild(w);
          });
        } else if (n.nodeType === 1) {
          const shell = n.cloneNode(false);
          parent.appendChild(shell);
          walk(n, shell);
        }
      });
    };
    walk(el, vis);
    if (mode === 'words') words.forEach((w, i) => w.style.setProperty('--th', (i / words.length * 0.5).toFixed(3)));
    el.textContent = '';
    el.append(sr, vis);
  }
  $$('[data-split]').forEach(splitText);

  /* ============ HERO ============ */
  const hero = $('.hero');
  const stage = $('.stage');
  const video = $('#hero-video');
  const posterLayer = $('.stage__poster');
  const ring = $('.ring');
  const cue = $('.cue');
  const hudNum = $('.hud__num');
  const progressFill = $('.hero-progress');
  const header = $('.site-header');
  const VIDEO_URL = 'assets/hero-scrub.mp4';
  const POSTER_URL = 'assets/img/hero-poster.webp';
  const VIDEO_BYTES = 4618066;
  let useFrames = false;   // lo decide applyHeroMode()

  const bands = $$('.band').map(el => {
    const [a, b] = el.dataset.band.split(',').map(Number);
    return { el, a, b, ramp: el.dataset.ramp ? +el.dataset.ramp : null, op: -1, k: -1, live: null, first: a === 0, last: b === 1 };
  });

  let heroTop = 0, heroRange = 1;
  function measureHero() {
    const r = hero.getBoundingClientRect();
    heroTop = r.top + scrollY;
    heroRange = Math.max(1, hero.offsetHeight - stage.offsetHeight);
  }
  const heroProgress = () => clamp((scrollY - heroTop) / heroRange, 0, 1);

  /* Rampa única de carga para la primera banda (luego cede al scroll) */
  let loadK = 0, loadStart = 0;
  function loadRamp(now) {
    if (!loadStart) loadStart = now;
    loadK = easeOut(clamp((now - loadStart) / 1400, 0, 1));
    updateCaptions(scrubOn ? shown : 0);
    if (loadK < 1) requestAnimationFrame(loadRamp);
  }

  let lastHud = '', lastHudAt = 0, lastHp = -1, cueGone = null;
  function updateCaptions(p) {
    let best = 0, bestOp = -1;
    bands.forEach((bd, i) => {
      const { a, b } = bd;
      const f = Math.min(0.035, (b - a) / 3);
      const op = (bd.first ? 1 : smoothstep(p, a, a + f)) * (bd.last ? 1 : 1 - smoothstep(p, b - f, b));
      let k = clamp((p - a) / (bd.ramp || Math.min(0.025, (b - a) * 0.35)), 0, 1);
      if (bd.first) k = Math.max(k, loadK);
      if (Math.abs(op - bd.op) > 0.003 || (op === 0) !== (bd.op === 0) || (op === 1) !== (bd.op === 1)) {
        bd.op = op;
        bd.el.style.opacity = op.toFixed(3);
      }
      if (Math.abs(k - bd.k) > 0.008 || (k === 1 && bd.k !== 1) || (k === 0 && bd.k !== 0)) {
        bd.k = k;
        bd.el.style.setProperty('--k', k.toFixed(3));
      }
      const live = op > 0.5;
      if (live !== bd.live) { bd.live = live; bd.el.classList.toggle('is-live', live); }
      if (op > bestOp) { bestOp = op; best = i; }
    });
    const now = performance.now();
    const label = String(best + 1).padStart(2, '0');
    if (label !== lastHud && now - lastHudAt > 100) { lastHud = label; lastHudAt = now; hudNum.textContent = label; }
    if (Math.abs(p - lastHp) > 0.002) { lastHp = p; progressFill.style.setProperty('--hp', p.toFixed(3)); }
    const gone = p > 0.03;
    if (gone !== cueGone) { cueGone = gone; cue.classList.toggle('is-gone', gone); }
  }

  /* Seeks controlados (a prueba de deadlocks) */
  let seekBusy = false, pendingTime = null;
  function requestSeek(t) {
    if (!video.duration || !isFinite(video.duration)) return;
    t = clamp(t, 0, video.duration - 0.04);
    if (seekBusy) { pendingTime = t; return; }
    if (Math.abs(video.currentTime - t) < 0.001) return;
    seekBusy = true;
    video.currentTime = t;
  }
  video.addEventListener('seeked', () => {
    seekBusy = false;
    if (pendingTime !== null) { const t = pendingTime; pendingTime = null; requestSeek(t); }
  });
  video.addEventListener('error', () => { seekBusy = false; pendingTime = null; failVideo(); });

  /* Recorrido con fotogramas (teléfonos y tabletas).
     Ahí no se usa el video: iPhone no pinta los saltos de un video que nunca se reprodujo y el modo de
     bajo consumo lo bloquea. Los fotogramas se dibujan en un canvas, se funden mientras hay movimiento
     y al descansar siempre queda uno exacto. */
  const canvas = $('#hero-frames');
  const ctx2d = canvas.getContext('2d', { alpha: false });
  const FRAMES = 73;
  const FRAME_SIZE = { v: [720, 1080], h: [1280, 720] };
  const FRAME_KEEP = 8;      // fotogramas listos en memoria a cada lado del actual
  const FRAME_COARSE = 8;    // uno de cada 8 se queda siempre listo, para los deslizamientos rápidos
  const frameUrl = (set, i) => `assets/hero/${set}/${String(i + 1).padStart(2, '0')}.webp`;
  /* Primero uno de cada 8, luego de cada 4, de cada 2 y el resto: se puede recorrer casi de inmediato */
  const FRAME_ORDER = [];
  [8, 4, 2, 1].forEach(step => { for (let i = 0; i < FRAMES; i += step) if (!FRAME_ORDER.includes(i)) FRAME_ORDER.push(i); });
  /* En los fotogramas 43 a 47 el material original funde un arco con el siguiente y se ve doble.
     Ese tramo se cruza rápido, en la pausa entre las etapas 2 y 3, y la imagen nunca descansa ahí. */
  const FRAME_MAP = [[0, 0], [0.455, 41], [0.5, 47], [1, FRAMES - 1]];
  function frameAt(p) {
    let n = 1;
    while (n < FRAME_MAP.length - 1 && p > FRAME_MAP[n][0]) n++;
    const [p0, f0] = FRAME_MAP[n - 1], [p1, f1] = FRAME_MAP[n];
    const i = Math.round(lerp(f0, f1, (p - p0) / (p1 - p0)));
    return i > 41 && i < 47 ? (i < 44 ? 41 : 47) : i;
  }
  const FRAMES_TO_START = Math.floor((FRAMES - 1) / 4) + 1;
  /* Con doble clic (file://) el navegador bloquea fetch: ahí se cargan como imágenes normales */
  const FRAMES_AS_IMG = location.protocol === 'file:' || !window.createImageBitmap;
  const seq = { set: '', gen: 0, items: [], loaded: 0, settled: 0, ready: false, awake: true, pos: 0, drawn: '' };

  async function fetchFrame(url) {
    if (FRAMES_AS_IMG) { const img = new Image(); img.src = url; await img.decode(); return img; }
    const res = await fetch(url);
    if (!res.ok) throw new Error('fotograma ' + res.status);
    return res.blob();
  }
  const toBitmap = src => (window.createImageBitmap ? createImageBitmap(src) : Promise.resolve(src));
  const freeBitmap = b => { if (b && b.close) b.close(); };
  const frameWanted = i => (seq.awake ? Math.abs(i - seq.pos) <= FRAME_KEEP || i % FRAME_COARSE === 0 : i === Math.round(seq.pos));

  function decodeFrame(i) {
    const it = seq.items[i];
    if (!it || !it.src || it.bmp || it.busy) return;
    it.busy = true;
    const gen = seq.gen;
    toBitmap(it.src).then(b => {
      it.busy = false;
      if (gen !== seq.gen || !frameWanted(i)) { freeBitmap(b); return; }
      it.bmp = b;
      paintFrame();
    }, () => { it.busy = false; it.src = null; });
  }
  function syncFrames() {
    const c = Math.round(seq.pos);
    decodeFrame(c);
    for (let d = 1; d <= FRAME_KEEP && seq.awake; d++) { decodeFrame(c + d); decodeFrame(c - d); }
    seq.items.forEach((it, i) => {
      if (frameWanted(i)) decodeFrame(i);
      else if (it.bmp) { freeBitmap(it.bmp); it.bmp = null; }
    });
  }
  function paintFrame() {
    const a = Math.floor(seq.pos), t = seq.pos - a;
    const A = seq.items[a], B = seq.items[a + 1];
    let base = null, over = null, key = '';
    if (A && A.bmp && t < 0.02) { base = A.bmp; key = String(a); }
    else if (A && A.bmp && B && B.bmp) { base = A.bmp; over = B.bmp; key = a + '+' + t.toFixed(2); }
    else {
      let best = -1;
      seq.items.forEach((it, i) => { if (it.bmp && (best < 0 || Math.abs(i - seq.pos) < Math.abs(best - seq.pos))) best = i; });
      if (best < 0) return;
      base = seq.items[best].bmp; key = String(best);
    }
    if (key !== seq.drawn) {
      seq.drawn = key;
      ctx2d.globalAlpha = 1;
      ctx2d.drawImage(base, 0, 0, canvas.width, canvas.height);
      if (over) { ctx2d.globalAlpha = t; ctx2d.drawImage(over, 0, 0, canvas.width, canvas.height); }
    }
    if (seq.ready && !stage.classList.contains('frames-ready')) stage.classList.add('frames-ready');
  }
  /* Avanza hacia el fotograma que toca; devuelve true cuando ya descansa en uno exacto */
  function stepFrames(f) {
    const goal = frameAt(target);
    const before = Math.round(seq.pos);
    seq.pos += (goal - seq.pos) * f;
    if (Math.abs(goal - seq.pos) < 0.01) seq.pos = goal;
    if (Math.round(seq.pos) !== before) syncFrames();
    paintFrame();
    return seq.pos === goal;
  }
  function loadFrames(set) {
    if (seq.set === set) return;
    seq.items.forEach(it => freeBitmap(it.bmp));
    const gen = ++seq.gen;
    Object.assign(seq, { set, loaded: 0, settled: 0, ready: false, drawn: '', pos: frameAt(heroProgress()) });
    seq.items = Array.from({ length: FRAMES }, () => ({ src: null, bmp: null, busy: false }));
    stage.classList.remove('frames-ready');
    [canvas.width, canvas.height] = FRAME_SIZE[set];
    let next = 0;
    const settle = () => {
      seq.settled++;
      ring.style.setProperty('--ld', Math.round(126 * (1 - Math.min(1, seq.settled / FRAMES_TO_START))));
      if (seq.settled !== FRAMES_TO_START) return;
      cue.classList.add('is-ready');               // también si falló la carga: nunca un anillo bloqueado
      seq.ready = seq.loaded > FRAMES_TO_START / 2; // con muy pocos fotogramas se queda la imagen fija
      syncFrames(); paintFrame();
    };
    const worker = async () => {
      while (gen === seq.gen && next < FRAME_ORDER.length) {
        const i = FRAME_ORDER[next++];
        const url = frameUrl(set, i);
        const src = await fetchFrame(url).catch(() => fetchFrame(url)).catch(() => null);
        if (gen !== seq.gen) return;
        if (src) { seq.items[i].src = src; seq.loaded++; if (frameWanted(i)) decodeFrame(i); }
        settle();
      }
    };
    for (let n = 0; n < 6; n++) worker();
  }

  /* Bucle lerp que descansa */
  let target = 0, shown = 0, rafId = null, lastTick = 0, heroOnScreen = true;
  function tick(now) {
    const dt = Math.min(100, now - (lastTick || now));
    lastTick = now;
    const k = 0.14;
    const f = 1 - Math.pow(1 - k, dt / 16.667);
    shown += (target - shown) * f;
    let resting = Math.abs(target - shown) < 0.0005;
    if (resting) shown = target;
    if (useFrames) resting = stepFrames(f) && resting;
    else if (video.duration) requestSeek(shown * video.duration);
    if (resting) { rafId = null; lastTick = 0; }
    else rafId = requestAnimationFrame(tick);
    updateCaptions(shown);
    updateHeaderTop();
  }
  function onHeroScroll() {
    target = heroProgress();
    if (rafId === null && heroOnScreen) rafId = requestAnimationFrame(tick);
  }
  new IntersectionObserver(es => es.forEach(e => {
    heroOnScreen = e.isIntersecting;
    if (useFrames) { seq.awake = heroOnScreen; syncFrames(); }   // fuera del hero se libera la memoria
    if (heroOnScreen && scrubOn) onHeroScroll();
  })).observe(hero);

  /* Material del recorrido: fotogramas en pantallas táctiles o angostas, video en computadoras */
  function startMedia() {
    const set = innerWidth > innerHeight ? 'h' : 'v';
    posterLayer.style.backgroundImage = `url('${useFrames ? frameUrl(set, 0) : POSTER_URL}')`;
    if (useFrames) loadFrames(set); else initHeroOnce();
  }

  /* Carga del video: póster primero, luego Blob por streaming con anillo honesto */
  let heroInit = false, videoState = 'idle';
  function initHeroOnce() {
    if (heroInit) return;
    heroInit = true;
    let started = false;
    const start = () => { if (started) return; started = true;
      // Con doble clic (file://) el navegador bloquea fetch: ahí el video se abre directo del disco.
      if (location.protocol === 'file:') loadHeroDirect(); else loadHeroBlob().catch(failVideo);
    };
    const img = new Image();
    img.onload = start; img.onerror = start;
    img.src = POSTER_URL;
    setTimeout(start, 4000);
  }
  async function loadHeroBlob() {
    videoState = 'loading';
    const ctrl = new AbortController();
    let watchdog = setTimeout(() => ctrl.abort(), 20000);
    const res = await fetch(VIDEO_URL, { priority: 'low', signal: ctrl.signal });
    if (!res.ok || !res.body) throw new Error('video ' + res.status);
    const total = Number(res.headers.get('Content-Length')) || VIDEO_BYTES;
    const reader = res.body.getReader();
    const chunks = [];
    let got = 0, lastRing = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      clearTimeout(watchdog);
      watchdog = setTimeout(() => ctrl.abort(), 20000);
      chunks.push(value);
      got += value.length;
      const frac = Math.min(1, got / total);
      const now = performance.now();
      if (now - lastRing > 100 || frac === 1) { lastRing = now; ring.style.setProperty('--ld', Math.round(126 * (1 - frac))); }
    }
    clearTimeout(watchdog);
    ring.style.setProperty('--ld', 0);
    video.src = URL.createObjectURL(new Blob(chunks, { type: 'video/mp4' }));
    whenVideoReady();
    video.load();
  }
  function loadHeroDirect() {
    videoState = 'loading';
    whenVideoReady();
    video.preload = 'auto';
    video.src = VIDEO_URL;
    video.load();
  }
  function whenVideoReady() {
    video.addEventListener('canplay', () => {
      videoState = 'ready';
      ring.style.setProperty('--ld', 0);
      requestSeek(heroProgress() * video.duration);
      stage.classList.add('video-ready');
      cue.classList.add('is-ready');
    }, { once: true });
  }
  function failVideo() {
    if (videoState === 'failed') return;
    videoState = 'failed';
    stage.classList.add('video-failed');
    cue.classList.add('is-ready');   // una señal honesta de scroll, nunca un anillo bloqueado
  }

  /* Listas únicas, declaradas en el head de index.html: qué pantallas usan hero fijo y cuáles fotogramas */
  const STATIC_MQ = window.WC_STATIC.map(q => matchMedia(q));
  const FRAMES_MQ = window.WC_FRAMES.map(q => matchMedia(q));
  const COARSE = matchMedia('(pointer: coarse)');
  const layoutWidth = () => root.clientWidth;
  const motionBtn = $('.motion-toggle');
  const motionLabel = $('.motion-toggle__label');
  let scrubOn = false, modeWidth = 0;
  function enableScrub() {
    measureHero();
    startMedia();
    if (scrubOn) { onHeroScroll(); return; }
    scrubOn = true;
    addEventListener('scroll', onHeroScroll, { passive: true });
    bands.forEach(b => { b.op = -1; b.k = -1; b.live = null; });
    lastHp = -1; cueGone = null;
    target = shown = heroProgress();
    updateCaptions(shown);
    if (!useFrames && video.duration) requestSeek(shown * video.duration);
    onHeroScroll();
  }
  function disableScrub() {
    if (!scrubOn) return;
    scrubOn = false;
    removeEventListener('scroll', onHeroScroll);
    if (rafId !== null) { cancelAnimationFrame(rafId); rafId = null; }
  }
  function applyHeroMode() {
    const tooShort = STATIC_MQ.some(m => m.matches);
    const isStatic = tooShort || reduced();
    const bottom = hero.getBoundingClientRect().bottom;
    modeWidth = layoutWidth();
    useFrames = FRAMES_MQ.some(m => m.matches);
    root.classList.toggle('frames', useFrames);
    root.classList.toggle('scrub', !isStatic);
    motionBtn.hidden = tooShort || !RM.matches;
    /* Si el hero cambia de alto mientras se lee más abajo, la lectura no se mueve de lugar */
    const shift = hero.getBoundingClientRect().bottom - bottom;
    if (bottom < 0 && Math.abs(shift) > 1) scrollBy({ top: shift, behavior: 'instant' });
    motionLabel.textContent = root.classList.contains('motion-on') ? 'Quitar animaciones' : 'Ver el recorrido animado';
    if (isStatic) disableScrub(); else enableScrub();
    measureAll();
    updateHeader();
  }
  /* En pantallas táctiles, la barra del navegador y el teclado cambian solo la altura: eso no es un giro */
  function onScreenChange() {
    if (COARSE.matches && layoutWidth() === modeWidth) return;
    applyHeroMode();
  }
  [...STATIC_MQ, ...FRAMES_MQ, matchMedia('(orientation: portrait)')].forEach(m => m.addEventListener('change', onScreenChange));

  /* Teclado: si el foco entra a la banda final aún invisible, llevar la vista al reposo */
  $('.band--rest').addEventListener('focusin', () => {
    if (!scrubOn) return;
    const b = bands[bands.length - 1];
    if (b.op < 0.5) scrollTo({ top: heroTop + heroRange, behavior: 'auto' });
  });

  /* ============ HEADER ============ */
  const themed = $$('main > section, footer');
  const ambient = $('.ambient');
  let hState = '', ambientOff = null;
  function updateHeaderTop() {
    const top = scrubOn && shown < 0.16 && scrollY < heroTop + heroRange * 0.3;
    if (header.classList.contains('is-top') !== top) header.classList.toggle('is-top', top);
  }
  function updateHeader() {
    const probe = 44;
    let dark = false;
    for (const s of themed) {
      const r = s.getBoundingClientRect();
      if (r.top <= probe && r.bottom > probe) { dark = s.dataset.theme === 'dark'; break; }
    }
    const heroBottom = hero.getBoundingClientRect().bottom;
    const inHero = heroBottom > probe * 2;
    /* Mientras el hero cubre la pantalla, la capa ambiental no se ve: se apaga para no gastar procesador */
    const covered = heroBottom >= innerHeight;
    if (covered !== ambientOff) { ambientOff = covered; ambient.classList.toggle('is-off', covered); }
    const state = `${dark}|${inHero}`;
    if (state !== hState) {
      hState = state;
      header.classList.toggle('on-dark', dark);
      header.classList.toggle('in-hero', inHero);
      header.classList.toggle('solid', !inHero);
    }
    updateHeaderTop();
  }

  const menuBtn = $('.menu-btn');
  const menu = $('#menu-movil');
  function setMenu(open) {
    menuBtn.setAttribute('aria-expanded', String(open));
    menuBtn.querySelector('.sr-only').textContent = open ? 'Cerrar menú' : 'Abrir menú';
    menu.hidden = !open;
    header.classList.toggle('menu-open', open);
  }
  menuBtn.addEventListener('click', () => setMenu(menuBtn.getAttribute('aria-expanded') !== 'true'));
  menu.addEventListener('click', e => { if (e.target.closest('a')) setMenu(false); });
  addEventListener('keydown', e => { if (e.key === 'Escape' && !menu.hidden) { setMenu(false); menuBtn.focus(); } });

  /* ============ Arcos que se dibujan con el scroll ============ */
  const arcs = $$('.draw').filter(p => !p.closest('.form__ok')).map(el => ({ el, v: -1, host: el.closest('svg') }));
  function drawArcs() {
    const vh = innerHeight;
    arcs.forEach(a => {
      const r = a.host.getBoundingClientRect();
      if (r.bottom < -200 || r.top > vh + 200) return;
      const t = easeInOut(clamp((vh * 0.92 - r.top) / (vh * 0.5), 0, 1));
      const v = reduced() ? 0 : 1 - t;
      if (Math.abs(v - a.v) > 0.004 || (v === 0 && a.v !== 0)) { a.v = v; a.el.style.setProperty('--dr', v.toFixed(3)); }
    });
  }

  /* Un solo planificador para todo lo que depende del scroll fuera del hero */
  let scrollQueued = false;
  function onScroll() {
    if (scrollQueued) return;
    scrollQueued = true;
    requestAnimationFrame(() => { scrollQueued = false; updateHeader(); drawArcs(); });
  }
  addEventListener('scroll', onScroll, { passive: true });

  function measureAll() { measureHero(); layoutOrdena(); }
  let resizeT = 0;
  addEventListener('resize', () => {
    clearTimeout(resizeT);
    resizeT = setTimeout(() => {
      if (COARSE.matches && layoutWidth() !== modeWidth) applyHeroMode();
      measureAll(); if (scrubOn) onHeroScroll(); onScroll();
    }, 120);
  });

  /* ============ Entradas (coreografía con IntersectionObserver) ============ */
  const revealIO = new IntersectionObserver(es => es.forEach(e => {
    if (!e.isIntersecting) return;
    e.target.classList.add('in');
    setTimeout(() => e.target.classList.add('settled'), 1500);
    revealIO.unobserve(e.target);
  }), { threshold: 0.12, rootMargin: '0px 0px -6% 0px' });
  $$('.reveal').forEach(el => revealIO.observe(el));

  /* Elementos vivos: solo animan con la sección en pantalla */
  $$('.dust').forEach((d, j) => {
    const r = rng(40 + j);
    for (let i = 0; i < 16; i++) {
      const p = document.createElement('i');
      p.style.left = (r() * 100).toFixed(1) + '%';
      p.style.top = (20 + r() * 80).toFixed(1) + '%';
      p.style.setProperty('--s', (1.5 + r() * 2.5).toFixed(1) + 'px');
      p.style.setProperty('--d', (12 + r() * 12).toFixed(1) + 's');
      p.style.setProperty('--dl', (-r() * 20).toFixed(1) + 's');
      p.style.setProperty('--dx', ((r() - .5) * 80).toFixed(0) + 'px');
      p.style.setProperty('--o', (.25 + r() * .45).toFixed(2));
      d.appendChild(p);
    }
  });
  const liveIO = new IntersectionObserver(es => es.forEach(e => e.target.classList.toggle('live', e.isIntersecting)));
  $$('.sec').forEach(s => liveIO.observe(s));
  document.addEventListener('visibilitychange', () => document.body.classList.toggle('paused', document.hidden));

  /* ============ Contadores ============ */
  function setCount(el, v) {
    const pre = el.dataset.prefix || '';
    el.textContent = pre + (el.hasAttribute('data-plain') ? String(Math.round(v)) : fmt.format(Math.round(v)));
  }
  function runCount(el, dur = 1400) {
    const to = +el.dataset.count;
    if (reduced()) { setCount(el, to); return; }
    const t0 = performance.now();
    const run = el._run = (el._run || 0) + 1;   // si alguien reinicia el contador, esta corrida se detiene
    const step = now => {
      if (el._run !== run) return;
      const t = clamp((now - t0) / dur, 0, 1);
      setCount(el, to * easeOut(t));
      if (t < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
  const countIO = new IntersectionObserver(es => es.forEach(e => {
    if (!e.isIntersecting) return;
    runCount(e.target);
    countIO.unobserve(e.target);
  }), { threshold: 0.6 });
  $$('.respaldo [data-count]:not([data-plain])').forEach(el => { setCount(el, 0); countIO.observe(el); });

  /* ============ Las piezas sueltas se ordenan solas al llegar a la sección ============ */
  const ord = $('#ordena');
  const ordStage = $('.ordena__stage');
  const ledger = $('.ledger');
  const pieces = $$('.piece');
  const slots = $$('.ledger__slot');
  const replayBtn = $('.ordena__replay');
  const netEl = $('.ledger__net');
  const SCATTER = [
    { x: .05, y: .135, r: -9 }, { x: .40, y: .215, r: 7 }, { x: .08, y: .40, r: 5 },
    { x: .46, y: .52, r: -6 }, { x: .12, y: .72, r: -4 }, { x: .42, y: .80, r: 8 }
  ];
  const ORD_WAIT = 1000;   // pausa para que se note el desorden antes de ordenar
  const ORD_PLAY = 2800;   // lo que tardan las piezas en acomodarse
  const ORD_MIX = 900;     // regreso al desorden al pedir "Ver de nuevo"
  const ORD_SEEN = 0.6;    // parte del panel que debe verse para arrancar
  let geo = [], ordP = 0, lastLp = -1;
  let ordState = 'idle';   // idle (sueltas) | waiting (en pausa) | playing | mixing | done
  let ordInView = false, ordPinned = false, ordTimer = 0, ordRaf = null, ordLast = 0;

  function layoutOrdena() {
    if (!ordStage) return;
    const sr = ordStage.getBoundingClientRect();
    const W = sr.width, H = sr.height;
    geo = pieces.map((pc, i) => {
      const sl = slots[i].getBoundingClientRect();
      const lr = ledger.getBoundingClientRect();
      const scale = lr.width ? 1 / (lr.width / ledger.offsetWidth) : 1; // corrige la escala del ledger
      const tw = sl.width * scale;
      pc.style.width = tw.toFixed(1) + 'px';
      const s0 = .74;
      const sc = SCATTER[i];
      const sx = Math.min(sc.x * W, W - tw * s0 - 10);
      const sy = Math.min(sc.y * H, H - 50);
      const tx = ledger.offsetLeft + slots[i].offsetLeft;
      const ty = ledger.offsetTop + slots[i].offsetTop;
      return { sx, sy, sr: sc.r, tx, ty, s0 };
    });
    renderOrdena();
  }
  function renderOrdena() {
    const n = pieces.length, lag = 0.09, span = 1 - lag * (n - 1);
    pieces.forEach((pc, i) => {
      const g = geo[i];
      if (!g) return;
      const e = easeInOut(clamp((ordP - i * lag) / span, 0, 1));
      const x = lerp(g.sx, g.tx, e), y = lerp(g.sy, g.ty, e), r = g.sr * (1 - e), s = lerp(g.s0, 1, e);
      const tf = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) rotate(${r.toFixed(2)}deg) scale(${s.toFixed(3)})`;
      if (pc._tf !== tf) { pc._tf = tf; pc.style.transform = tf; }
    });
    const lp = smoothstep(ordP, .25, .85);
    if (Math.abs(lp - lastLp) > 0.004 || (lp === 1 && lastLp !== 1) || (lp === 0 && lastLp !== 0)) {
      lastLp = lp;
      ledger.style.setProperty('--lp', lp.toFixed(3));
    }
    ord.style.setProperty('--op', ordP.toFixed(3));
  }
  function ordTick(now) {
    const dt = Math.min(250, now - (ordLast || now));   // dura lo mismo en equipos lentos, sin saltos al volver de otra pestaña
    ordLast = now;
    const playing = ordState === 'playing';
    ordP = clamp(ordP + (playing ? dt / ORD_PLAY : -dt / ORD_MIX), 0, 1);
    renderOrdena();
    if (playing ? ordP < 1 : ordP > 0) { ordRaf = requestAnimationFrame(ordTick); return; }
    ordRaf = null;
    if (playing) finishOrdena(); else { zeroNet(); queueOrdena(500); }
  }
  function stopOrdena() {
    clearTimeout(ordTimer);
    if (ordRaf !== null) { cancelAnimationFrame(ordRaf); ordRaf = null; }
    ordLast = 0;
  }
  function runOrdena(state) {
    stopOrdena();
    ordState = state;
    ordRaf = requestAnimationFrame(ordTick);
  }
  function queueOrdena(wait) {
    stopOrdena();
    ordState = 'waiting';
    ordTimer = setTimeout(() => runOrdena('playing'), wait);
  }
  function zeroNet() { netEl._run = (netEl._run || 0) + 1; setCount(netEl, 0); }
  function setReplay(label, busy) {
    replayBtn.textContent = label;
    if (busy) replayBtn.setAttribute('aria-disabled', 'true'); else replayBtn.removeAttribute('aria-disabled');
  }
  function finishOrdena(pinned) {
    stopOrdena();
    ordState = 'done'; ordP = 1; ordPinned = !!pinned;
    renderOrdena();
    ord.classList.add('done', 'seen');
    setReplay(pinned ? 'Ver la animación' : 'Ver de nuevo', false);
    if (pinned) { zeroNet(); setCount(netEl, +netEl.dataset.count); } else runCount(netEl, 1300);
  }
  function resetOrdena() {
    stopOrdena();
    ordState = 'idle'; ordP = 0; ordPinned = false;
    ord.classList.remove('done', 'seen');
    zeroNet();
    renderOrdena();
    if (ordInView && !reduced()) queueOrdena(ORD_WAIT);
  }
  replayBtn.addEventListener('click', () => {
    if (ordState !== 'done') return;
    ordPinned = false;
    ord.classList.remove('done');
    setReplay(replayBtn.textContent, true);
    runOrdena('mixing');
  });
  /* Arranca cuando se ve el 60% del panel, o de la pantalla si el panel es más alto que ella.
     Si la persona se va antes de que termine, se reinicia fuera de su vista y vuelve a correr cuando regresa.
     Si ya la vio completa, se queda en orden. */
  new IntersectionObserver(es => {
    const e = es[es.length - 1];
    const screenH = e.rootBounds ? e.rootBounds.height : innerHeight;
    ordInView = e.isIntersecting && e.intersectionRect.height >= ORD_SEEN * Math.min(e.boundingClientRect.height, screenH);
    if (ordInView) {
      if (ordState === 'idle' && !reduced()) queueOrdena(ORD_WAIT);
    } else if (!e.isIntersecting && ordState !== 'idle' && ordState !== 'done') {
      if (reduced()) finishOrdena(true); else resetOrdena();
    } else if (ordState === 'waiting' && !ord.classList.contains('seen')) {
      stopOrdena(); ordState = 'idle';   // pasó de largo durante la pausa: aún no arranca
    }
  }, { threshold: Array.from({ length: 21 }, (_, i) => i / 20) }).observe(ordStage);

  /* ============ La app: marco fijo que cambia con el scroll ============ */
  const frameShots = $$('.frame__shot');
  const frameDots = $$('.frame__dots i');
  const frameCaption = $('.frame__caption');
  const features = $$('.feature');
  // Copia de la maqueta de Flujos para el layout de teléfono
  const mockSrc = $('.mock-flujos');
  const mockDst = $('.feature__shot--mock');
  if (mockSrc && mockDst) {
    const c = mockSrc.cloneNode(true);
    c.classList.remove('frame__shot');
    c.removeAttribute('data-shot');
    c.classList.add('is-clone');
    mockDst.appendChild(c);
  }
  let activeShot = 0;
  function setShot(i) {
    if (i === activeShot) return;
    activeShot = i;
    frameCaption.textContent = i === 1
      ? 'Maqueta ilustrativa de Flujos con datos ficticios.'
      : 'Captura real de la app con datos ficticios, solo ilustrativos.';
    frameShots.forEach(s => s.classList.toggle('is-active', +s.dataset.shot === i));
    frameDots.forEach((d, j) => d.classList.toggle('is-active', j === i));
    features.forEach(f => f.classList.toggle('is-active', +f.dataset.shot === i));
  }
  const featIO = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) setShot(+e.target.dataset.shot); }),
    { rootMargin: '-45% 0px -45% 0px' });
  features.forEach(f => featIO.observe(f));

  /* ============ Coach: conversación de ejemplo ============ */
  const COACH = [
    { a: 'Tu patrimonio neto hoy es de MX$4,750,000: tienes MX$6,000,000 en activos y MX$1,250,000 en pasivos. El mes pasado era de MX$4,690,000; la diferencia viene sobre todo del pago a tu crédito hipotecario.' },
    { a: 'Tu categoría más alta fue Vivienda: MX$55,500 en el trimestre, por tres pagos de renta de MX$18,500. Le sigue Transferencias, con MX$36,000. Ojo: tienes 4 movimientos sin categoría que podrían cambiar este orden.' },
    { a: 'Tu meta de retiro está cubierta en 31% con lo que tienes asignado hoy: MX$1,240,000 de MX$4,000,000. No tengo tu saldo de AFORE de este año; si cargas tu estado de cuenta, actualizo el cálculo.' },
    { a: 'VOO es un fondo cotizado (ETF) que busca seguir al índice S&P 500, es decir, a unas 500 empresas grandes de Estados Unidos. En tu portafolio pesa 22.1%. Su valor cambia con el mercado y con el tipo de cambio, porque cotiza en dólares.' },
    { a: 'Con tus datos actuales y sin considerar rendimientos, si sumas MX$5,000 al mes a tu meta Departamento Roma Norte, la alcanzarías en unos 56 meses en lugar de 63. Es un cálculo ilustrativo, no un hecho ni una promesa.', sim: true }
  ];
  const qBtns = $$('.chat__q');
  const meMsg = $('.msg--me');
  const coachText = $('.msg__text');
  const simTag = $('.msg__sim');
  let typeTimer = 0, chatSeen = false;
  function renderChat(i, animate) {
    clearTimeout(typeTimer);
    qBtns.forEach((b, j) => {
      b.setAttribute('aria-selected', String(j === i));
      b.tabIndex = j === i ? 0 : -1;
    });
    meMsg.textContent = qBtns[i].textContent;
    simTag.hidden = !COACH[i].sim;
    coachText.textContent = '';
    const words = COACH[i].a.split(' ');
    const spans = words.map((w, j) => {
      const s = document.createElement('span');
      s.className = 'wd';
      s.textContent = w + (j < words.length - 1 ? ' ' : '');
      coachText.appendChild(s);
      return s;
    });
    if (!animate || reduced()) { spans.forEach(s => s.classList.add('on')); return; }
    let j = 0;
    const next = () => { if (j >= spans.length) return; spans[j++].classList.add('on'); typeTimer = setTimeout(next, 34); };
    typeTimer = setTimeout(next, 260);
  }
  qBtns.forEach((b, i) => b.addEventListener('click', () => renderChat(i, true)));
  $('.chat__qs').addEventListener('keydown', e => {
    const i = qBtns.indexOf(document.activeElement);
    if (i < 0) return;
    let n = null;
    if (e.key === 'ArrowDown' || e.key === 'ArrowRight') n = (i + 1) % qBtns.length;
    if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') n = (i - 1 + qBtns.length) % qBtns.length;
    if (e.key === 'Home') n = 0;
    if (e.key === 'End') n = qBtns.length - 1;
    if (n !== null) { e.preventDefault(); qBtns[n].focus(); renderChat(n, true); }
  });
  renderChat(0, false);
  new IntersectionObserver((es, o) => es.forEach(e => {
    if (e.isIntersecting && !chatSeen) { chatSeen = true; renderChat(0, true); o.disconnect(); }
  }), { threshold: 0.5 }).observe($('.chat__window'));

  /* ============ FAQ ============ */
  $$('.acc__btn').forEach(b => b.addEventListener('click', () => {
    const open = b.getAttribute('aria-expanded') !== 'true';
    b.setAttribute('aria-expanded', String(open));
    b.closest('.acc__item').classList.toggle('open', open);
  }));

  /* ============ Prerregistro ============ */
  // PENDIENTE (Gonzalo): definir dónde se guardan los datos. Mientras ENDPOINT sea null, el formulario no envía nada.
  const ENDPOINT = null;
  const form = $('#form-prerregistro');
  const okBox = $('.form__ok');
  const params = new URLSearchParams(location.search);
  const safeId = v => (v && /^[A-Za-z0-9_-]{1,64}$/.test(v) ? v : '');
  $('#f-inv').value = safeId(params.get('inv'));   // ID de invitación (Angel Ventures)
  $('#f-ola').value = safeId(params.get('ola'));   // oleada de la invitación
  if (ENDPOINT) $('.form__demo').hidden = true;

  const rules = {
    nombre: v => (v.trim().length >= 3 ? '' : 'Escribe tu nombre completo.'),
    correo: v => (/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.trim()) ? '' : 'Revisa tu correo, parece incompleto.'),
    telefono: v => (/^\d{10}$/.test(v.replace(/[\s\-().]/g, '').replace(/^(\+?52)/, '')) ? '' : 'Escribe tu celular a 10 dígitos.'),
    aviso: (_, el) => (el.checked ? '' : 'Necesitamos que aceptes el aviso de privacidad.')
  };
  const errFor = { nombre: '#f-nombre-err', correo: '#f-correo-err', telefono: '#f-tel-err', aviso: '#f-aviso-err' };
  function validate(name) {
    const el = form.elements[name];
    const msg = rules[name](el.value, el);
    $(errFor[name]).textContent = msg;
    el.setAttribute('aria-invalid', msg ? 'true' : 'false');
    if (msg) el.setAttribute('aria-describedby', errFor[name].slice(1)); else el.removeAttribute('aria-describedby');
    return !msg;
  }
  Object.keys(rules).forEach(n => {
    const el = form.elements[n];
    el.addEventListener(n === 'aviso' ? 'change' : 'blur', () => { if (el.getAttribute('aria-invalid') || el.value) validate(n); });
  });
  async function enviarPrerregistro(data) {
    if (!ENDPOINT) return { demo: true };
    const r = await fetch(ENDPOINT, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
    if (!r.ok) throw new Error('No se pudo enviar');
    return { demo: false };
  }
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const names = Object.keys(rules);
    const okAll = names.map(validate).every(Boolean);
    if (!okAll) { form.elements[names.find(n => form.elements[n].getAttribute('aria-invalid') === 'true')].focus(); return; }
    const data = Object.fromEntries(new FormData(form).entries());
    const btn = form.querySelector('button[type="submit"]');
    btn.disabled = true;
    try {
      const res = await enviarPrerregistro(data);
      $('.form__ok-name').textContent = data.nombre.trim().split(/\s+/)[0];
      $('.form__ok-demo').hidden = !res.demo;
      okBox.hidden = false;
      okBox.focus();
    } catch (err) {
      $('#f-aviso-err').textContent = 'No pudimos enviar tus datos. Intenta de nuevo en unos minutos.';
    } finally { btn.disabled = false; }
  });

  /* ============ Movimiento reducido en vivo, en ambas direcciones ============ */
  function pinToFinalStates() {
    if (ordState !== 'done') finishOrdena(true);
    $$('.respaldo [data-count]:not([data-plain])').forEach(el => setCount(el, +el.dataset.count));
    $$('.msg__text .wd').forEach(s => s.classList.add('on'));
    drawArcs();
  }
  function unpinFinalStates() {
    if (ordPinned) resetOrdena();
    arcs.forEach(a => { a.v = -1; });
    drawArcs();
  }
  function syncMotion() {
    if (reduced()) pinToFinalStates(); else unpinFinalStates();
    applyHeroMode();
  }
  RM.addEventListener('change', syncMotion);
  motionBtn.addEventListener('click', () => {
    const on = root.classList.toggle('motion-on');
    try {
      if (on) localStorage.setItem('wc-motion', 'on'); else localStorage.removeItem('wc-motion');
    } catch (e) { /* sin almacenamiento: vale solo para esta visita */ }
    scrollTo({ top: 0, behavior: 'instant' });
    syncMotion();
  });

  /* ============ Arranque ============ */
  applyHeroMode();
  layoutOrdena();
  if (reduced()) pinToFinalStates();
  requestAnimationFrame(loadRamp);
  onScroll();
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { measureAll(); onScroll(); });
  addEventListener('load', () => { measureAll(); onScroll(); });
})();
