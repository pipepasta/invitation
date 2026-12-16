// Paper for the cards, drawn once per size on a canvas behind each one: the generated deckle-edged
// card for the invitation and the print behind it, the photographed paper cut to a deckled shape
// for the information sheets, and gold foil frames on top. Ported from the design mock.
import { images } from '../images';

export type PaperKind = 'inv' | 'print' | 'sheet';

const DPR = Math.min(devicePixelRatio || 1, 2);
const MARGIN = 40;
const LEAF = new Path2D('M0 0C5 -3.6 15 -3.6 24 0C15 3.6 5 3.6 0 0Z');

/** A small seeded random number generator, so every sheet keeps its own edge from one drawing to the next. */
function seeded(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function deckle(w: number, h: number, amp: number, random: () => number): Path2D {
  const phase = [random() * 9, random() * 9] as const;
  const points: [number, number][] = [];
  const step = 2;
  let t = 0;
  const off = () => {
    t += step;
    return (
      amp *
      (0.55 + 0.25 * Math.sin(t * 0.06 + phase[0]) + 0.18 * Math.sin(t * 0.21 + phase[1]) + 0.35 * (random() - 0.5))
    );
  };
  for (let x = 0; x < w; x += step) points.push([x, off()]);
  for (let y = 0; y < h; y += step) points.push([w - off(), y]);
  for (let x = w; x > 0; x -= step) points.push([x, h - off()]);
  for (let y = h; y > 0; y -= step) points.push([off(), y]);
  const path = new Path2D();
  const [first] = points;
  if (first) path.moveTo(first[0], first[1]);
  for (const [x, y] of points) path.lineTo(x, y);
  path.closePath();
  return path;
}

function sprigPath(x0: number, y0: number, x1: number, y1: number, bend: number, n: number, size: number) {
  const cx = (x0 + x1) / 2 - (y1 - y0) * bend;
  const cy = (y0 + y1) / 2 + (x1 - x0) * bend;
  const leaves = new Path2D();
  const stem = new Path2D();
  stem.moveTo(x0, y0);
  stem.quadraticCurveTo(cx, cy, x1, y1);
  for (let i = 0; i <= n; i++) {
    const t = i === n ? 1 : (i + 0.7) / (n + 0.5);
    const u = 1 - t;
    const bx = u * u * x0 + 2 * u * t * cx + t * t * x1;
    const by = u * u * y0 + 2 * u * t * cy + t * t * y1;
    const angle =
      (Math.atan2(2 * u * (cy - y0) + 2 * t * (y1 - cy), 2 * u * (cx - x0) + 2 * t * (x1 - cx)) * 180) / Math.PI;
    const s = (size * (1 - 0.3 * t)) / 24;
    const turn = i === n ? 0 : i % 2 ? 40 : -40;
    leaves.addPath(
      LEAF,
      new DOMMatrix()
        .translateSelf(bx, by)
        .rotateSelf(angle + turn)
        .scaleSelf(s, s),
    );
  }
  return { leaves, stem };
}

function foilGradient(x: CanvasRenderingContext2D, w: number, h: number): CanvasGradient {
  const g = x.createLinearGradient(0, 0, w, h);
  const stops: [number, string][] = [
    [0, '#8a6a36'],
    [0.22, '#d8bb78'],
    [0.38, '#f4e6bb'],
    [0.55, '#b89350'],
    [0.75, '#e5cf96'],
    [1, '#8f6f3a'],
  ];
  for (const [offset, color] of stops) g.addColorStop(offset, color);
  return g;
}

/** The gold foil: a double frame and an olive sprig on the invitation, a single frame on a sheet. */
function ornament(x: CanvasRenderingContext2D, w: number, h: number, kind: PaperKind, inset: number) {
  const g = foilGradient(x, w, h);
  const foil = (draw: () => void) => {
    x.save();
    x.strokeStyle = g;
    x.fillStyle = g;
    x.shadowColor = 'rgba(90,65,25,.4)';
    x.shadowOffsetX = 0.5 * DPR;
    x.shadowOffsetY = 0.7 * DPR;
    x.shadowBlur = 0.6 * DPR;
    draw();
    x.restore();
  };
  if (kind === 'inv') {
    const b1 = inset * w;
    const b2 = (inset + 0.013) * w;
    foil(() => {
      x.lineWidth = 1.1;
      x.strokeRect(b1, b1, w - 2 * b1, h - 2 * b1);
      x.lineWidth = 0.6;
      x.strokeRect(b2, b2, w - 2 * b2, h - 2 * b2);
    });
    const sprig = sprigPath(0.49 * w, 0.145 * w, 0.39 * w, 0.07 * w, -0.3, 5, 0.038 * w);
    const mirror = new DOMMatrix([-1, 0, 0, 1, w, 0]);
    const leaves = new Path2D();
    const stems = new Path2D();
    leaves.addPath(sprig.leaves);
    leaves.addPath(sprig.leaves, mirror);
    stems.addPath(sprig.stem);
    stems.addPath(sprig.stem, mirror);
    foil(() => {
      x.lineWidth = 0.9;
      x.fill(leaves);
      x.stroke(stems);
      x.beginPath();
      x.arc(0.5 * w, 0.15 * w, 0.009 * w, 0, 7);
      x.fill();
    });
  } else if (kind === 'sheet') {
    foil(() => {
      x.lineWidth = 0.7;
      x.strokeRect(12, 12, w - 24, h - 24);
    });
  }
}

const paper = { photo: new Image(), card: new Image(), photoReady: false, cardReady: false };
paper.photo.src = images.paperCard;
paper.card.src = images.card;

function bake(el: HTMLElement, kind: PaperKind, seed: number) {
  const w = el.offsetWidth;
  const h = el.offsetHeight;
  if (!w || !h) return;
  let canvas = el.querySelector<HTMLCanvasElement>(':scope > canvas.pp');
  if (!canvas) {
    canvas = document.createElement('canvas');
    canvas.className = 'pp';
    canvas.setAttribute('aria-hidden', 'true');
    el.insertBefore(canvas, el.firstChild);
  }
  canvas.width = Math.round((w + 2 * MARGIN) * DPR);
  canvas.height = Math.round((h + 2 * MARGIN) * DPR);
  const x = canvas.getContext('2d');
  if (!x) return;
  x.scale(DPR, DPR);
  x.translate(MARGIN, MARGIN);
  if ((kind === 'inv' || kind === 'print') && paper.cardReady) {
    x.save();
    x.shadowColor = 'rgba(14,20,10,.45)';
    x.shadowBlur = 26 * DPR;
    x.shadowOffsetY = 12 * DPR;
    x.drawImage(paper.card, 0, 0, w, h);
    x.shadowColor = 'rgba(14,20,10,.3)';
    x.shadowBlur = 3 * DPR;
    x.shadowOffsetY = 1.5 * DPR;
    x.drawImage(paper.card, 0, 0, w, h);
    x.restore();
    ornament(x, w, h, kind, 0.058);
    return;
  }
  const random = seeded(seed);
  const base = kind === 'inv' ? '#fbf8f1' : '#f9f5ec';
  const edge = deckle(w, h, 3.2, random);
  const fringe = deckle(w, h, 1.1, random);
  const pattern = paper.photoReady ? x.createPattern(paper.photo, 'repeat') : null;
  pattern?.setTransform(new DOMMatrix().scaleSelf(0.5, 0.5));
  const vignette = x.createRadialGradient(w * 0.35, h * 0.3, 0, w * 0.5, h * 0.5, Math.max(w, h) * 0.8);
  vignette.addColorStop(0, 'rgba(255,255,255,.2)');
  vignette.addColorStop(1, 'rgba(150,125,85,.08)');
  // The shadow on the table and the contact shadow.
  x.save();
  x.fillStyle = base;
  x.shadowColor = 'rgba(14,20,10,.45)';
  x.shadowBlur = 26 * DPR;
  x.shadowOffsetY = 12 * DPR;
  x.fill(edge);
  x.shadowColor = 'rgba(14,20,10,.3)';
  x.shadowBlur = 3 * DPR;
  x.shadowOffsetY = 1.5 * DPR;
  x.fill(edge);
  x.restore();
  // The deckle's fibres, then the paper itself.
  x.save();
  x.globalAlpha = 0.5;
  x.fillStyle = base;
  x.fill(fringe);
  x.restore();
  x.fillStyle = base;
  x.fill(edge);
  if (pattern) {
    x.fillStyle = pattern;
    x.fill(edge);
  }
  x.fillStyle = vignette;
  x.fill(edge);
  x.save();
  x.strokeStyle = 'rgba(255,255,255,.75)';
  x.lineWidth = 1.1;
  x.stroke(edge);
  x.restore();
  ornament(x, w, h, kind, 0.045);
}

/**
 * Draws each element's paper now and again whenever it changes size. The returned promise settles
 * once the invitation card image has decoded, which the envelope waits for.
 */
export function bakePapers(papers: Map<HTMLElement, [PaperKind, number]>): Promise<void> {
  const pending = new Set<HTMLElement>();
  const observer = new ResizeObserver((entries) => {
    for (const entry of entries) pending.add(entry.target as HTMLElement);
    requestAnimationFrame(() => {
      for (const el of pending) {
        const [kind, seed] = papers.get(el) ?? ['sheet', 0];
        bake(el, kind, seed);
      }
      pending.clear();
    });
  });
  for (const el of papers.keys()) observer.observe(el);
  const bakeAll = () => {
    for (const [el, [kind, seed]] of papers) bake(el, kind, seed);
  };
  paper.photo
    .decode()
    .then(() => {
      paper.photoReady = true;
      bakeAll();
    })
    .catch(() => {});
  return paper.card
    .decode()
    .then(() => {
      paper.cardReady = true;
      bakeAll();
    })
    .catch(() => {});
}
