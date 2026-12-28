// The gold vine through the day's schedule. It grows down to where the guest is reading, puts out its
// leaves on the way, and ripens the fruit beside each time as it gets there.
const SVG = 'http://www.w3.org/2000/svg';
const LEAF = 'M0 0C5 -3.6 15 -3.6 24 0C15 3.6 5 3.6 0 0Z';
const SWAY = 15;
const STEP = 3;
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

type Growth = {
  length: number;
  /** How long the stem is when it reaches a height of the list. */
  lengthAt: (y: number) => number;
  /** Shows the vine grown to a length. */
  grow: (length: number) => void;
};

function make(name: string, attributes: Record<string, string>, parent: Element) {
  const el = document.createElementNS(SVG, name);
  for (const [key, value] of Object.entries(attributes)) el.setAttribute(key, value);
  parent.appendChild(el as unknown as Node);
  return el;
}

/** Draws the vine through the middle of each fruit, swaying to alternate sides between them. */
function draw(list: HTMLElement): Growth {
  list.querySelector('.vine')?.remove();
  const box = list.getBoundingClientRect();
  const rows = [...list.querySelectorAll<HTMLElement>('li')];
  const nodes = rows.map((row) => {
    const fruit = (row.querySelector('.dm') as HTMLElement).getBoundingClientRect();
    return { row, x: fruit.left - box.left + fruit.width / 2, y: fruit.top - box.top + fruit.height / 2 };
  });
  const svg = make('svg', { class: 'vine', 'aria-hidden': 'true' }, list);
  const defs = make('defs', {}, svg);
  const gold = make(
    'linearGradient',
    { id: 'vine-gold', gradientUnits: 'userSpaceOnUse', x1: '40', y1: '0', x2: '110', y2: String(box.height) },
    defs,
  );
  for (const [offset, color] of [
    ['0', '#8a6a36'],
    ['.25', '#c9a55c'],
    ['.5', '#94713a'],
    ['.75', '#c9a55c'],
    ['1', '#8a6a36'],
  ] as const)
    make('stop', { offset, 'stop-color': color }, gold);

  let side = 1;
  let d = '';
  nodes.forEach(({ x, y }, i) => {
    const before = nodes[i - 1];
    if (!before) {
      d = `M${x - 9} ${y - 46}C${x + 7} ${y - 46} ${x - SWAY} ${y - 24} ${x} ${y}`;
      return;
    }
    const third = (y - before.y) / 3;
    d += `C${before.x + SWAY * side} ${before.y + third} ${x + SWAY * side} ${y - third} ${x} ${y}`;
    side = -side;
  });
  const last = nodes.at(-1);
  // The tip ends in a curl.
  if (last)
    d += `c${9 * side} 14 ${17 * side} 30 ${7 * side} 37c${-7 * side} 5 ${-15 * side} -3 ${-9 * side} -9c${4 * side} -4 ${9 * side} 0 ${6 * side} 4`;
  const stem = make('path', { class: 'stem', d, stroke: 'url(#vine-gold)' }, svg) as unknown as SVGPathElement;
  const length = stem.getTotalLength();
  stem.style.strokeDasharray = `${length}`;

  const heights: number[] = [];
  for (let at = 0; at <= length; at += STEP) heights.push(stem.getPointAtLength(at).y);
  const lengthAt = (y: number) => {
    const reached = heights.findIndex((height) => height >= y);
    return reached === -1 ? length : reached * STEP;
  };

  const leaves: { el: Element; at: number }[] = [];
  let turn = 1;
  for (let at = 12; at < length; at += 15) {
    const { x, y } = stem.getPointAtLength(at);
    if (last && y > last.y) break;
    if (nodes.some((node) => Math.hypot(node.x - x, node.y - y) < 21)) continue;
    const ahead = stem.getPointAtLength(at + 1);
    const angle = (Math.atan2(ahead.y - y, ahead.x - x) * 180) / Math.PI + 46 * turn;
    turn = -turn;
    const place = make('g', { transform: `translate(${x} ${y}) rotate(${angle}) scale(.54)` }, svg);
    leaves.push({ el: make('path', { class: 'leaf', d: LEAF, fill: 'url(#vine-gold)' }, place), at });
  }
  const ripen = nodes.map(({ row, y }) => ({ el: row as unknown as Element, at: lengthAt(y) }));

  return {
    length,
    lengthAt,
    grow(to) {
      stem.style.strokeDashoffset = `${length - to}`;
      for (const { el, at } of leaves) el.classList.toggle('out', to >= at);
      for (const { el, at } of ripen) el.classList.toggle('ripe', to >= at);
    },
  };
}

export function startVine() {
  const list = document.querySelector<HTMLElement>('.sheet.day .tl');
  if (!list) return;
  let vine = draw(list);
  list.classList.add('vined');
  // How much of the vine is out, from 0 to 1. It never draws back when the guest scrolls up.
  let grown = 0;
  let goal = 0;
  let growing = false;

  const step = () => {
    grown = goal - grown < 0.002 ? goal : grown + (goal - grown) * 0.09;
    vine.grow(grown * vine.length);
    growing = grown < goal;
    if (growing) requestAnimationFrame(step);
  };
  const read = () => {
    const y = innerHeight * 0.74 - list.getBoundingClientRect().top;
    goal = reduceMotion ? 1 : Math.max(goal, y <= 0 ? 0 : vine.lengthAt(y) / vine.length);
    if (reduceMotion) grown = goal;
    if (goal >= 1) removeEventListener('scroll', read);
    if (!growing && document.documentElement.classList.contains('landed')) {
      growing = true;
      requestAnimationFrame(step);
    }
  };
  addEventListener('scroll', read, { passive: true });
  new ResizeObserver(() => {
    vine = draw(list);
    vine.grow(grown * vine.length);
    read();
  }).observe(list);
}
