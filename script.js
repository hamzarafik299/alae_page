(() => {
  'use strict';

  const canvas = document.getElementById('sky');
  const ctx = canvas.getContext('2d');
  const TAU = Math.PI * 2;
  const rand = (a, b) => a + Math.random() * (b - a);

  // Timeline, in seconds
  const GATHER_AT = 3;     // particles float freely until now
  const DRAW_SPAN = 6.5;   // time over which the flowers are drawn
  const FLIGHT = 2.2;      // travel time of one particle
  const TEXT_AT = GATHER_AT + DRAW_SPAN + FLIGHT - 0.4;

  // Colours: pre-rendered glow sprites are far faster than shadowBlur
  const COLORS = ['#ff5fa8', '#ffa6d2', '#a86bff', '#d3b0ff', '#ffc861', '#fff6ee', '#4fc99a'];
  const [ROSE, BLUSH, VIOLET, LILAC, GOLD, WHITE, LEAF] = [0, 1, 2, 3, 4, 5, 6];
  const sprites = COLORS.map(color => {
    const c = document.createElement('canvas');
    c.width = c.height = 32;
    const g = c.getContext('2d');
    const grad = g.createRadialGradient(16, 16, 0, 16, 16, 16);
    grad.addColorStop(0, '#fff');
    grad.addColorStop(0.18, color);
    grad.addColorStop(0.45, color + '55');
    grad.addColorStop(1, color + '00');
    g.fillStyle = grad;
    g.fillRect(0, 0, 32, 32);
    return c;
  });

  let W = 0, H = 0;
  let particles = [], sparkles = [], flowers = [];
  let start = null;

  /* ---------- Flower design ---------- */

  // Flower positions (fractions of the screen), leaving the centre free for text
  function layout() {
    const s = Math.min(W, H);
    if (W > H) {
      return [
        { x: .15, y: .40, r: s * .20, c: [ROSE, BLUSH] },
        { x: .85, y: .37, r: s * .20, c: [VIOLET, LILAC] },
        { x: .31, y: .79, r: s * .13, c: [LILAC, WHITE] },
        { x: .69, y: .80, r: s * .13, c: [BLUSH, WHITE] },
        { x: .50, y: .17, r: s * .11, c: [GOLD, BLUSH], short: true }
      ];
    }
    return [
      { x: .25, y: .17, r: W * .20, c: [ROSE, BLUSH], short: true },
      { x: .76, y: .24, r: W * .17, c: [VIOLET, LILAC], short: true },
      { x: .26, y: .77, r: W * .19, c: [LILAC, WHITE] },
      { x: .75, y: .72, r: W * .21, c: [BLUSH, ROSE] }
    ];
  }

  // A random point on a petal, mostly along its outline so the shape reads clearly
  function petalPoint(angle, length, width) {
    const t = Math.random();
    const edge = Math.random() < .55;
    const side = edge ? (Math.random() < .5 ? -1 : 1) : rand(-1, 1);
    const half = width * Math.pow(Math.sin(Math.PI * Math.min(t * .93 + .02, 1)), .7) * side;
    const along = t * length;
    return {
      x: Math.cos(angle) * along - Math.sin(angle) * half,
      y: Math.sin(angle) * along + Math.cos(angle) * half,
      t, edge
    };
  }

  // Returns a target point; "order" (0..1) decides when it gets drawn
  function flowerPoint(f) {
    const k = Math.random();
    const R = f.r;
    let p, color, order, stem = false;

    if (k < .14) {                       // stem, growing upwards
      const u = Math.random();
      p = { x: Math.sin(u * Math.PI) * R * .18 * f.bend + rand(-1.5, 1.5), y: f.stem * (1 - u) };
      color = LEAF; order = u * .25; stem = true;
    } else if (k < .21) {                // two leaves
      const right = Math.random() < .5;
      p = petalPoint(right ? -.55 : Math.PI + .55, R * .65, R * .17);
      p.x += R * .1 * f.bend;
      p.y += f.stem * (right ? .7 : .5);
      color = LEAF; order = .15 + p.t * .15; stem = true;
    } else if (k < .62) {                // outer petals
      const i = Math.floor(Math.random() * 8);
      p = petalPoint(i * TAU / 8 + f.turn, R, R * .27);
      color = p.edge ? f.c[0] : (p.t > .6 ? f.c[0] : VIOLET);
      order = .25 + p.t * .3 + i * .012;
    } else if (k < .85) {                // inner petals
      const i = Math.floor(Math.random() * 6);
      p = petalPoint(i * TAU / 6 + f.turn + .4, R * .62, R * .19);
      color = p.edge ? f.c[1] : (p.t > .5 ? f.c[1] : f.c[0]);
      order = .62 + p.t * .2;
    } else {                             // golden heart (sunflower spiral)
      const n = Math.random() * 120;
      const rr = Math.sqrt(n / 120) * R * .22;
      p = { x: Math.cos(n * 2.39996) * rr, y: Math.sin(n * 2.39996) * rr };
      color = Math.random() < .8 ? GOLD : WHITE;
      order = .85 + (n / 120) * .15;
    }
    if (!stem) p.y *= .9;                // slight perspective tilt
    return { x: p.x, y: p.y, color, order, stem };
  }

  /* ---------- Setup ---------- */

  function build() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth;
    H = window.innerHeight;
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    flowers = layout().map((d, i) => ({
      ...d,
      cx: d.x * W,
      cy: d.y * H,
      stem: d.short ? d.r * 1.45 : Math.max(H - d.y * H, d.r * 1.5),
      turn: rand(0, TAU),
      bend: i % 2 ? -1 : 1,
      phase: rand(0, TAU),
      delay: i * .25
    }));

    // Particle count scales with the screen, capped for performance
    const total = Math.round(Math.max(3200, Math.min(W * H / 200, 6500)));
    const area = flowers.reduce((sum, f) => sum + f.r * f.r, 0);

    particles = [];
    flowers.forEach(f => {
      const count = Math.round(total * f.r * f.r / area);
      for (let i = 0; i < count; i++) {
        const q = flowerPoint(f);
        particles.push({
          f, ...q,
          fx: rand(0, W), fy: rand(0, H),          // free-floating home
          phase: rand(0, TAU),
          drift: rand(12, 40),
          size: rand(4, 9) * (q.stem ? .8 : 1),
          at: GATHER_AT + f.delay + q.order * (DRAW_SPAN - 1) + rand(0, .25),
          swirl: rand(-90, 90)
        });
      }
    });

    sparkles = Array.from({ length: 170 }, (_, i) => ({
      // Two thirds orbit the flowers, the rest twinkle across the sky
      f: i % 3 ? flowers[i % flowers.length] : null,
      x: rand(0, W), y: rand(0, H),
      orbit: rand(.8, 1.5),
      angle: rand(0, TAU),
      speed: rand(.05, .25) * (Math.random() < .5 ? -1 : 1),
      size: rand(5, 16),
      color: [WHITE, GOLD, BLUSH, LILAC][i % 4]
    }));
  }

  /* ---------- Rendering ---------- */

  function dot(color, x, y, size, alpha) {
    ctx.globalAlpha = alpha;
    ctx.drawImage(sprites[color], x - size / 2, y - size / 2, size, size);
  }

  function frame(now) {
    if (start === null) start = now;
    const t = (now - start) / 1000;

    // Fade the previous frame instead of clearing it: this creates soft trails
    ctx.globalCompositeOperation = 'destination-out';
    ctx.globalAlpha = 1;
    ctx.fillStyle = 'rgba(0,0,0,0.38)';
    ctx.fillRect(0, 0, W, H);
    ctx.globalCompositeOperation = 'lighter';

    const intro = Math.min(t / 1.8, 1);

    for (const p of particles) {
      let x = p.fx + Math.sin(t * .5 + p.phase) * p.drift;
      let y = p.fy + Math.cos(t * .4 + p.phase * 1.3) * p.drift;
      let size = p.size;
      let alpha = intro * .45;

      let k = (t - p.at) / FLIGHT;
      if (k > 0) {
        k = Math.min(k, 1);
        const e = 1 - Math.pow(1 - k, 3);
        const f = p.f;

        // Living flower: gentle breathing and swaying
        const breathe = p.stem ? 1 : 1 + Math.sin(t * 1.1 + f.phase) * .025;
        const height = p.stem ? Math.max(0, 1 - p.y / f.stem) : 1;
        const tx = f.cx + p.x * breathe + Math.sin(t * .7 + f.phase) * 7 * height;
        const ty = f.cy + p.y * breathe;

        const arc = Math.sin(e * Math.PI) * p.swirl;
        x += (tx - x) * e + arc;
        y += (ty - y) * e - arc * .5;
        size = p.size * (1 - e * .25);
        alpha = .45 + e * (p.stem ? .05 : .3) + Math.sin(t * 3 + p.phase) * .15;
      }
      dot(p.color, x, y, size, alpha);
    }

    const magic = Math.min(Math.max((t - GATHER_AT) / 5, .25), 1);
    for (const s of sparkles) {
      let x = s.x, y = s.y;
      if (s.f) {
        const a = s.angle + t * s.speed;
        x = s.f.cx + Math.cos(a) * s.f.r * s.orbit;
        y = s.f.cy + Math.sin(a) * s.f.r * s.orbit * .9;
      }
      const glint = Math.pow(Math.max(0, Math.sin(t * 1.6 + s.angle * 5)), 6);
      dot(s.color, x, y, s.size * (.5 + glint), intro * magic * (.15 + glint * .85));
      if (glint > .6) {                  // little cross-shaped flare
        ctx.fillStyle = '#fff';
        ctx.fillRect(x - s.size * glint, y - .5, s.size * glint * 2, 1);
        ctx.fillRect(x - .5, y - s.size * glint, 1, s.size * glint * 2);
      }
    }

    if (t > TEXT_AT) document.body.classList.add('show');
    requestAnimationFrame(frame);
  }

  /* ---------- Music: your own audio file, placed next to index.html ---------- */

  const SONG = 'music.mp3';
  const SPEED = 1;   // keep 1 for a sped-up file; use 1.25 to speed up an original

  const button = document.getElementById('music');
  const song = new Audio(SONG);
  song.loop = true;
  song.volume = .8;
  song.defaultPlaybackRate = song.playbackRate = SPEED;
  song.preservesPitch = false;   // higher pitch, like a "speed up" version

  // Autoplay: try on load; if the browser blocks it, start on the first gesture
  const GESTURES = ['pointerup', 'touchend', 'click', 'keydown'];
  const stopWaiting = () => GESTURES.forEach(g => document.removeEventListener(g, unlock));
  const play = () => song.play().then(stopWaiting).catch(() => {});

  function unlock(event) {
    if (event.target !== button) play();   // the button handles itself
  }

  function updateButton() {
    button.textContent = song.paused ? '♪ Play music' : '♪ Mute music';
    button.setAttribute('aria-pressed', String(!song.paused));
  }

  song.addEventListener('play', updateButton);
  song.addEventListener('pause', updateButton);
  song.addEventListener('error', () => { button.textContent = 'music.mp3 not found'; });

  button.addEventListener('click', () => {
    stopWaiting();
    if (song.paused) play();
    else song.pause();
  });

  function autoStart() {
    GESTURES.forEach(g => document.addEventListener(g, unlock));
    play();
  }

  /* ---------- Start ---------- */

  let resizeTimer;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      // Ignore tiny height changes, such as a mobile address bar sliding away
      if (window.innerWidth !== W || Math.abs(window.innerHeight - H) > 120) build();
    }, 250);
  });

  build();
  autoStart();   // plays right away if the browser allows it

  // The first tap opens the greeting and starts the music together
  const opener = document.getElementById('open');
  opener.addEventListener('click', () => {
    play();
    opener.remove();
    requestAnimationFrame(frame);
  }, { once: true });
})();
