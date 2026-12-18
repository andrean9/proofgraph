// Hero constellation: drifting evidence nodes + connecting lines (vanilla JS).
// Reference pattern: layered field, denser in the right negative space,
// sparse behind the headline, one lit red FAIL cluster. Palette is strict
// navy / blue / red. Honors prefers-reduced-motion (static frame) and
// pauses when off-screen or the tab is hidden. DPR is capped for perf.
(function () {
  var canvas = document.getElementById('hero-canvas');
  if (!canvas || !canvas.getContext) return;
  var ctx = canvas.getContext('2d');
  var reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var W = 0, H = 0, nodes = [], raf = 0, running = false, t0 = 0;

  // Deterministic-ish layout seed so the composition is stable per load size.
  function rand(seed) { var x = Math.sin(seed * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }

  function build() {
    var rect = canvas.getBoundingClientRect();
    var dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    W = Math.max(1, Math.round(rect.width));
    H = Math.max(1, Math.round(rect.height));
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    var mobile = W < 760;
    var count = mobile ? 30 : 48;
    nodes = [];
    for (var i = 0; i < count; i++) {
      // Bias x toward the right (negative space); keep the text side sparse.
      var ux = Math.pow(rand(i * 3 + 1), 0.62);
      var uy = rand(i * 3 + 2);
      var depth = 0.3 + rand(i * 3 + 3) * 0.7; // layered planes
      nodes.push({
        x: ux * W, y: uy * H, depth: depth,
        r: 0.8 + depth * 1.9,
        vx: (rand(i * 7 + 4) - 0.5) * 0.14 * depth,
        vy: (rand(i * 7 + 5) - 0.5) * 0.11 * depth,
        red: false, phase: rand(i * 11 + 6) * Math.PI * 2
      });
    }
    // One lit FAIL cluster in the upper-right negative space.
    var cx = W * (mobile ? 0.82 : 0.88), cy = H * 0.16;
    for (var j = 0; j < 7; j++) {
      var a = (j / 7) * Math.PI * 2;
      var rad = j === 0 ? 0 : 26 + rand(j * 13 + 7) * 34;
      nodes.push({
        x: cx + Math.cos(a) * rad, y: cy + Math.sin(a) * rad * 0.72,
        depth: 1, r: j === 0 ? 4.2 : 2 + rand(j * 13 + 8) * 1.6,
        vx: (rand(j * 17 + 9) - 0.5) * 0.05,
        vy: (rand(j * 17 + 10) - 0.5) * 0.04,
        red: true, phase: j * 0.9
      });
    }
  }

  function draw(now) {
    ctx.clearRect(0, 0, W, H);
    var link = Math.min(150, W * 0.16);
    var i, j, n, m, dx, dy, d2, alpha;
    // Connecting lines first (under the nodes).
    for (i = 0; i < nodes.length; i++) {
      n = nodes[i];
      for (j = i + 1; j < nodes.length; j++) {
        m = nodes[j];
        dx = n.x - m.x; dy = n.y - m.y; d2 = dx * dx + dy * dy;
        if (d2 > link * link) continue;
        alpha = (1 - Math.sqrt(d2) / link) * 0.44 * Math.min(n.depth, m.depth);
        if (n.red && m.red) {
          ctx.strokeStyle = 'rgba(248,113,113,' + (alpha * 1.9).toFixed(3) + ')';
        } else if (n.red || m.red) {
          ctx.strokeStyle = 'rgba(248,113,113,' + (alpha * 0.8).toFixed(3) + ')';
        } else {
          ctx.strokeStyle = 'rgba(94,162,255,' + alpha.toFixed(3) + ')';
        }
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(n.x, n.y); ctx.lineTo(m.x, m.y); ctx.stroke();
      }
    }
    // Nodes with radial glow on the near plane.
    for (i = 0; i < nodes.length; i++) {
      n = nodes[i];
      var pulse = n.red && !reduced ? 0.75 + 0.25 * Math.sin(now / 620 + n.phase) : 1;
      if (n.depth > 0.72) {
        var g = ctx.createRadialGradient(n.x, n.y, 0, n.x, n.y, n.r * 7);
        g.addColorStop(0, n.red ? 'rgba(248,113,113,' + (0.4 * pulse).toFixed(3) + ')'
                                : 'rgba(47,123,255,0.32)');
        g.addColorStop(1, 'rgba(47,123,255,0)');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(n.x, n.y, n.r * 7, 0, Math.PI * 2); ctx.fill();
      }
      ctx.fillStyle = n.red ? 'rgba(248,113,113,' + (0.95 * pulse).toFixed(3) + ')'
                            : 'rgba(159,216,255,' + (0.35 + n.depth * 0.55).toFixed(3) + ')';
      ctx.beginPath(); ctx.arc(n.x, n.y, n.r, 0, Math.PI * 2); ctx.fill();
    }
  }

  function step(now) {
    if (!running) return;
    if (!t0) t0 = now;
    for (var i = 0; i < nodes.length; i++) {
      var n = nodes[i];
      n.x += n.vx; n.y += n.vy;
      if (n.x < -12) n.x = W + 12; if (n.x > W + 12) n.x = -12;
      if (n.y < -12) n.y = H + 12; if (n.y > H + 12) n.y = -12;
    }
    draw(now);
    raf = requestAnimationFrame(step);
  }

  function start() {
    if (running || reduced) return;
    running = true; t0 = 0;
    raf = requestAnimationFrame(step);
  }
  function stop() {
    running = false;
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
  }

  var resizeTimer = 0;
  window.addEventListener('resize', function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () { build(); draw(0); }, 160);
  }, { passive: true });

  document.addEventListener('visibilitychange', function () {
    if (document.hidden) stop(); else if (visible) start();
  });

  var visible = true;
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(function (entries) {
      visible = entries[0].isIntersecting;
      if (visible && !document.hidden) start(); else stop();
    }, { threshold: 0.02 }).observe(canvas);
  }

  build();
  draw(0); // static frame first (also the reduced-motion rendering)
  if (!reduced) start();
})();
