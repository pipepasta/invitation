// The envelope: shown only once every image it needs has decoded, opened by a tap on the seal (which
// lifts with the flap and never breaks), and skipped on a return visit. Ported from the design mock.
import { images } from '../images';

const html = document.documentElement;
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
// --tempo stretches the CSS transitions; the waits between steps stretch with it.
const tempo = Number.parseFloat(getComputedStyle(html).getPropertyValue('--tempo')) || 1;
const wait = (ms: number) => new Promise((done) => setTimeout(done, reduceMotion ? 0 : ms * tempo));

// The project's types merge Cloudflare's HTMLRewriter Element into the DOM's, which hides
// ParentNode.append and prepend; this file uses HTMLElement roots and appendChild instead.
function need<T extends Element>(root: HTMLElement, selector: string): T {
  const el = root.querySelector<T>(selector);
  if (!el) throw new Error(`The guest page has no ${selector}`);
  return el;
}

const decoded = (src: string) =>
  new Promise<void>((done) => {
    const img = new Image();
    img.src = src;
    img.decode().then(
      () => done(),
      () => done(),
    );
  });

/** A copy of the invitation card inside the envelope, drawn on the same paper so the two swap unseen. */
export function cardInEnvelope(stage: HTMLElement, card: HTMLElement): HTMLElement {
  const copy = card.cloneNode(true) as HTMLElement;
  copy.removeAttribute('id');
  copy.setAttribute('aria-hidden', 'true');
  need(stage, '#slot').appendChild(copy);
  return copy;
}

/** Gold dust from the seal when it is tapped. */
function burst(stage: HTMLElement) {
  const canvas = need<HTMLCanvasElement>(stage, '#dust');
  const x = canvas.getContext('2d');
  if (!x) return;
  const dpr = Math.min(devicePixelRatio || 1, 2);
  const w = innerWidth * dpr;
  const h = innerHeight * dpr;
  canvas.width = w;
  canvas.height = h;
  const seal = need(stage, '.seal').getBoundingClientRect();
  const cx = (seal.left + seal.width / 2) * dpr;
  const cy = (seal.top + seal.height / 2) * dpr;
  const colors = ['#f3e3b3', '#d8b56a', '#fff1c9'];
  const motes = Array.from({ length: 46 }, () => {
    const a = Math.random() * Math.PI * 2;
    const v = (1.5 + Math.random() * 4) * dpr;
    return {
      x: cx,
      y: cy,
      vx: Math.cos(a) * v,
      vy: Math.sin(a) * v - 1.5 * dpr,
      size: (0.7 + Math.random() * 1.8) * dpr,
      life: 1,
      fade: 0.012 + Math.random() * 0.014,
      color: colors[Math.floor(Math.random() * 3)] ?? '#f3e3b3',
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

/** Records the open on the server (only the first one counts there) and remembers it on this device. */
function recordOpen(stage: HTMLElement) {
  const url = stage.dataset.openedUrl;
  if (url) navigator.sendBeacon(url);
  const key = html.dataset.remember;
  if (!key) return;
  try {
    localStorage.setItem(key, '1');
  } catch {
    // Storage can be off; the envelope then shows again next time, which is fine.
  }
}

/** Scrolls to the reply card, and again once the web fonts have settled the layout, unless the guest scrolled. */
function landOnReplyCard() {
  const card = document.getElementById('rsvp');
  if (!card) return;
  card.scrollIntoView({ block: 'start' });
  const at = scrollY;
  document.fonts.ready.then(() => {
    if (scrollY === at) card.scrollIntoView({ block: 'start' });
  });
}

export function startOpening(stage: HTMLElement, card: HTMLElement, copy: HTMLElement, cardDecoded: Promise<void>) {
  const fly = need<HTMLElement>(stage, '#fly');
  const again = document.querySelector<HTMLButtonElement>('[data-again]');
  const sealImage = need<HTMLImageElement>(stage, '.seal img');
  let ready = false;
  let opening = false;

  const envelopeImages = [
    images.envPocket,
    images.envFlap,
    images.envFlapBack,
    images.liner,
    images.garden,
    sealImage.src,
  ];
  const timeLimit = new Promise((done) => setTimeout(done, 8000));
  Promise.race([Promise.all([...envelopeImages.map(decoded), cardDecoded]), timeLimit]).then(() =>
    requestAnimationFrame(() => {
      ready = true;
      stage.classList.add('ready');
    }),
  );

  function finish() {
    stage.remove();
    html.classList.remove('locked', 'returning');
    html.classList.add('landed');
    if (again) again.hidden = false;
  }

  // The envelope again is a fresh load: the opening rewrites too much of the page to wind back.
  const here = new URL(location.href);
  if (here.searchParams.has('envelope')) {
    here.searchParams.delete('envelope');
    history.replaceState(history.state, '', here);
  }
  again?.addEventListener('click', () => {
    const url = new URL(location.href);
    url.searchParams.set('envelope', '1');
    url.hash = '';
    location.assign(url);
  });

  async function open() {
    if (opening || !ready) return;
    opening = true;
    recordOpen(stage);
    scrollTo(0, 0);
    stage.classList.add('s1');
    if (!reduceMotion) burst(stage);
    await wait(260);
    stage.classList.add('s2');
    await wait(950);
    stage.classList.add('s3');
    await wait(1100);
    // Lift the card out of the envelope and carry it to where the page's card sits.
    const from = copy.getBoundingClientRect();
    fly.style.left = `${from.left}px`;
    fly.style.top = `${from.top}px`;
    fly.style.width = `${from.width}px`;
    fly.appendChild(copy);
    fly.getBoundingClientRect();
    stage.classList.add('s4');
    const to = card.getBoundingClientRect();
    fly.style.transform = `translate(${to.left - from.left}px,${to.top - from.top}px)`;
    await wait(950);
    finish();
  }
  stage.addEventListener('click', open);

  if (!html.classList.contains('returning')) return;
  // A return visit: the head script has already left the envelope closed and out of the way.
  const url = stage.dataset.openedUrl;
  if (url) navigator.sendBeacon(url);
  landOnReplyCard();
  if (again) again.hidden = false;
}
