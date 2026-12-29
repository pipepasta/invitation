// The envelope: shown only once every image it needs has decoded, opened by a tap on the seal (which
// lifts with the flap and never breaks), and skipped on a return visit. Ported from the design mock.
import { images } from '../images';
import { decoded, goldDust } from './effects';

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

/** A copy of the invitation card inside the envelope, drawn on the same paper so the two swap unseen. */
export function cardInEnvelope(stage: HTMLElement, card: HTMLElement): HTMLElement {
  const copy = card.cloneNode(true) as HTMLElement;
  copy.removeAttribute('id');
  copy.setAttribute('aria-hidden', 'true');
  need(stage, '#slot').appendChild(copy);
  return copy;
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

/** Scrolls to the reply card, or to today's guide on the day itself, and again once the web fonts have settled the layout, unless the guest scrolled. */
function landOnReturn() {
  const card = document.getElementById('today') ?? document.getElementById('rsvp');
  if (!card) return;
  card.scrollIntoView({ block: 'start' });
  const at = scrollY;
  document.fonts.ready.then(() => {
    if (scrollY === at) card.scrollIntoView({ block: 'start' });
  });
}

export function startOpening(
  stage: HTMLElement,
  card: HTMLElement,
  copy: HTMLElement,
  cardDecoded: Promise<void>,
  onLanded: () => void,
) {
  const fly = need<HTMLElement>(stage, '#fly');
  const again = document.querySelector<HTMLButtonElement>('[data-again]');
  const sealImage = need<HTMLImageElement>(stage, '.seal img');
  let ready = false;
  let opening = false;

  const envelopeImages = [
    images.envPocket,
    images.envFlap,
    images.envFlapBack,
    images.envShadow,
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
    onLanded();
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
    const seal = need(stage, '.seal').getBoundingClientRect();
    if (!reduceMotion) goldDust(need(stage, '#dust'), seal.left + seal.width / 2, seal.top + seal.height / 2, 46);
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
  landOnReturn();
  if (again) again.hidden = false;
  onLanded();
}
