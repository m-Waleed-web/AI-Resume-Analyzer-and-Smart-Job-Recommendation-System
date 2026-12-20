// Animated hero: data particles stream into the AI mind, with glow pulses.
(function () {
  const wrap = document.querySelector('.hero-ai-visual');
  if (!wrap) return;
  const canvas = document.createElement('canvas');
  canvas.className = 'hero-canvas';
  wrap.appendChild(canvas);
  const ctx = canvas.getContext('2d');
  let W = 0, H = 0, mind = { x: 0, y: 0 };
  const particles = [];
  const pulses = [];
  const DIGITS = '01<>/{}$#01';

  function resize() {
    const r = wrap.getBoundingClientRect();
    W = canvas.width = Math.max(300, r.width);
    H = canvas.height = Math.max(300, r.height);
    // mind point: upper-center of the head in the image
    mind = { x: W * 0.50, y: H * 0.24 };
  }
  resize();
  addEventListener('resize', resize);

  function spawn() {
    // start from random edges / around the figure
    const side = Math.random();
    let x, y;
    if (side < 0.35) { x = Math.random() * W; y = -10; }
    else if (side < 0.6) { x = -10; y = Math.random() * H * 0.7; }
    else if (side < 0.85) { x = W + 10; y = Math.random() * H * 0.7; }
    else { x = Math.random() * W; y = H + 10; }
    particles.push({
      x, y,
      t: 0,
      speed: 0.0035 + Math.random() * 0.006,
      curve: (Math.random() - 0.5) * 220,
      size: 1.6 + Math.random() * 2.6,
      digit: Math.random() < 0.16 ? DIGITS[(Math.random() * DIGITS.length) | 0] : null,
      sx: x, sy: y,
    });
  }

  function frame() {
    ctx.clearRect(0, 0, W, H);

    // soft glow at the mind
    const glow = ctx.createRadialGradient(mind.x, mind.y, 0, mind.x, mind.y, 90);
    const pulseGlow = 0.16 + 0.07 * Math.sin(Date.now() / 420);
    glow.addColorStop(0, `rgba(190,215,255,${pulseGlow})`);
    glow.addColorStop(1, 'rgba(190,215,255,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(mind.x, mind.y, 90, 0, Math.PI * 2); ctx.fill();

    // expanding rings when data reaches the mind
    for (let i = pulses.length - 1; i >= 0; i--) {
      const p = pulses[i];
      p.r += 1.6; p.a -= 0.012;
      if (p.a <= 0) { pulses.splice(i, 1); continue; }
      ctx.strokeStyle = `rgba(200,225,255,${p.a})`;
      ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.arc(mind.x, mind.y, p.r, 0, Math.PI * 2); ctx.stroke();
    }

    if (particles.length < 130 && Math.random() < 0.85) spawn();

    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.t += p.speed * (1 + p.t * 2.2); // accelerate into the mind
      const t = Math.min(1, p.t);
      const ease = t * t * (3 - 2 * t);
      // quadratic curve: start -> control (offset) -> mind
      const cx = (p.sx + mind.x) / 2 + p.curve;
      const cy = (p.sy + mind.y) / 2 - Math.abs(p.curve) * 0.35;
      const x = (1 - ease) ** 2 * p.sx + 2 * (1 - ease) * ease * cx + ease ** 2 * mind.x;
      const y = (1 - ease) ** 2 * p.sy + 2 * (1 - ease) * ease * cy + ease ** 2 * mind.y;

      // trail line toward previous position
      ctx.strokeStyle = 'rgba(170,200,255,0.55)';
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(x, y); ctx.stroke();
      p.x = x; p.y = y;

      const alpha = 0.45 + ease * 0.55;
      if (p.digit) {
        ctx.fillStyle = `rgba(210,230,255,${alpha})`;
        ctx.font = `${11 + ease * 5}px monospace`;
        ctx.fillText(p.digit, x, y);
      } else {
        ctx.fillStyle = `rgba(220,238,255,${alpha})`;
        ctx.shadowColor = 'rgba(170,205,255,0.9)';
        ctx.shadowBlur = 8;
        ctx.beginPath(); ctx.arc(x, y, p.size * (0.7 + ease * 0.6), 0, Math.PI * 2); ctx.fill();
        ctx.shadowBlur = 0;
      }

      if (t >= 1) {
        particles.splice(i, 1);
        if (Math.random() < 0.45) pulses.push({ r: 6, a: 0.55 });
      }
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
