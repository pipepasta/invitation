// Paper for the cards, drawn once per size on a canvas behind each one: the generated card with its
// gold border and relief for the invitation, the photographed paper cut straight for the print behind
// it, and the same paper with a deckled edge and a gold foil frame for the information sheets.
import { images } from '../images';

export type PaperKind = 'inv' | 'print' | 'sheet';

const DPR = Math.min(devicePixelRatio || 1, 2);
const MARGIN = 40;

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

function straight(w: number, h: number): Path2D {
  const path = new Path2D();
  path.rect(0, 0, w, h);
  return path;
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

/** The single gold foil frame on a sheet. */
function foilFrame(x: CanvasRenderingContext2D, w: number, h: number) {
  x.save();
  x.strokeStyle = foilGradient(x, w, h);
  x.shadowColor = 'rgba(90,65,25,.4)';
  x.shadowOffsetX = 0.5 * DPR;
  x.shadowOffsetY = 0.7 * DPR;
  x.shadowBlur = 0.6 * DPR;
  x.lineWidth = 0.7;
  x.strokeRect(12, 12, w - 24, h - 24);
  x.restore();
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
  if (kind === 'inv' && paper.cardReady) {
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
    return;
  }
  const random = seeded(seed);
  // The invitation's own colour, for the moment before its image has decoded.
  const base = kind === 'inv' ? '#fdf4e4' : '#f9f5ec';
  const cut = (amp: number) => (kind === 'sheet' ? deckle(w, h, amp, random) : straight(w, h));
  const edge = cut(3.2);
  const fringe = cut(1.1);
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
  if (kind === 'sheet') foilFrame(x, w, h);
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
