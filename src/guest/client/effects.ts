// Small pieces the opening, the send-off and the garden share: decoding images ahead, gold dust, and wings.
import { images } from '../images';

/** Settles once the image can be painted without a wait, or could not be loaded. */
export const decoded = (src: string) =>
  new Promise<void>((done) => {
    const img = new Image();
    img.src = src;
    img.decode().then(
      () => done(),
      () => done(),
    );
  });

const GOLD = ['#f3e3b3', '#d8b56a', '#fff1c9'];

/** Throws gold dust from a point of the screen, on a canvas that covers the screen. */
export function goldDust(canvas: HTMLCanvasElement, clientX: number, clientY: number, count: number, force = 1) {
  const x = canvas.getContext('2d');
  if (!x) return;
  const dpr = Math.min(devicePixelRatio || 1, 2);
  const w = innerWidth * dpr;
  const h = innerHeight * dpr;
  canvas.width = w;
  canvas.height = h;
  const motes = Array.from({ length: count }, () => {
    const a = Math.random() * Math.PI * 2;
    const v = (1.5 + Math.random() * 4) * dpr * force;
    return {
      x: clientX * dpr,
      y: clientY * dpr,
      vx: Math.cos(a) * v,
      vy: Math.sin(a) * v - 1.5 * dpr * force,
      size: (0.7 + Math.random() * 1.8) * dpr,
      life: 1,
      fade: 0.012 + Math.random() * 0.014,
      color: GOLD[Math.floor(Math.random() * GOLD.length)] ?? '#f3e3b3',
    };
  });
  x.globalCompositeOperation = 'lighter';
  const tick = () => {
    x.clearRect(0, 0, w, h);
    let alive = 0;
    for (const m of motes) {
      if (m.life <= 0) continue;
      alive++;
      m.x += m.vx;
      m.y += m.vy;
      m.vx *= 0.96;
      m.vy = m.vy * 0.96 + 0.07 * dpr;
      m.life -= m.fade;
      x.globalAlpha = Math.max(0, m.life);
      x.fillStyle = m.color;
      x.beginPath();
      x.arc(m.x, m.y, m.size, 0, 7);
      x.fill();
    }
    if (alive) requestAnimationFrame(tick);
  };
  tick();
}

/** Where the tip of the beak sits in a frame of the flight strip, as fractions of its width and height. */
export const BEAK = { x: 474 / 480, y: 262 / 566 };

/** The kingfisher on the wing, beating until it is removed. CSS cuts its frames from the strip. */
export function flyingKingfisher(width: number): HTMLElement {
  const bird = document.createElement('span');
  bird.className = 'kf-fly';
  bird.style.width = `${width}px`;
  bird.style.backgroundImage = `url(${images.kingfisherFlight})`;
  bird.setAttribute('aria-hidden', 'true');
  return bird;
}
