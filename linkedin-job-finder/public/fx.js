// Visual effects shared by the Search and Reports pages (god-design). Decoration only: the tool works without it.
// - Mouse spotlight on cards: Magic UI magic-card (MIT) and React Bits SpotlightCard (MIT + Commons Clause), rebuilt
//   as two CSS variables (--mx, --my) set on whichever card is under the pointer.
// - Particle field behind the hero: Magic UI particles by magicuidesign (MIT), rebuilt on a plain canvas.
(() => {
  const still = window.matchMedia('(prefers-reduced-motion: reduce)');

  document.addEventListener(
    'pointermove',
    e => {
      const card = e.target.closest?.('.card, .step, .hero');
      if (!card) return;
      const box = card.getBoundingClientRect();
      card.style.setProperty('--mx', `${e.clientX - box.left}px`);
      card.style.setProperty('--my', `${e.clientY - box.top}px`);
    },
    { passive: true },
  );

  const canvas = document.getElementById('heroParticles');
  const ctx = canvas?.getContext('2d');
  if (!ctx) return;
  const mouse = { x: -999, y: -999 };
  let dots = [];
  let width = 0;
  let height = 0;
  let frame = 0;
  let visible = true;

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    canvas.width = width * ratio;
    canvas.height = height * ratio;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    const count = Math.min(90, Math.round(width / 14));
    dots = Array.from({ length: count }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      vx: (Math.random() - 0.5) * 0.22,
      vy: (Math.random() - 0.5) * 0.22,
      r: Math.random() * 1.4 + 0.4,
    }));
    draw();
  }

  function draw() {
    ctx.clearRect(0, 0, width, height);
    for (const d of dots) {
      // Dots near the pointer link to it.
      const near = 1 - Math.hypot(d.x - mouse.x, d.y - mouse.y) / 130;
      if (near > 0) {
        ctx.strokeStyle = `rgba(168, 255, 83, ${near * 0.45})`;
        ctx.beginPath();
        ctx.moveTo(d.x, d.y);
        ctx.lineTo(mouse.x, mouse.y);
        ctx.stroke();
      }
      ctx.fillStyle = `rgba(200, 255, 170, ${near > 0 ? 0.9 : 0.35})`;
      ctx.beginPath();
      ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function tick() {
    for (const d of dots) {
      d.x = (d.x + d.vx + width) % width;
      d.y = (d.y + d.vy + height) % height;
    }
    draw();
    frame = requestAnimationFrame(tick);
  }

  // Runs only while the hero is on screen, the tab is in front and motion is allowed.
  function sync() {
    cancelAnimationFrame(frame);
    if (visible && !document.hidden && !still.matches) frame = requestAnimationFrame(tick);
  }

  const hero = canvas.parentElement;
  hero.addEventListener('pointermove', e => {
    const box = canvas.getBoundingClientRect();
    mouse.x = e.clientX - box.left;
    mouse.y = e.clientY - box.top;
  });
  hero.addEventListener('pointerleave', () => (mouse.x = mouse.y = -999));
  new ResizeObserver(resize).observe(canvas);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    sync();
  }).observe(canvas);
  document.addEventListener('visibilitychange', sync);
  still.addEventListener('change', sync);
})();
