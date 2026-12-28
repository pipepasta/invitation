// The living garden around the cards: gold that catches the light as it comes into view, animals that
// arrive and answer a tap, specks of light and a distant kingfisher behind the cards.
// Everything here is decoration. With reduced motion the animals are simply there.

import { images } from '../images';
import { decoded, flyingKingfisher, goldDust } from './effects';

const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

let sight: IntersectionObserver | undefined;

/** The perched kingfisher arrives on the wing: in from the left, down onto the edge of its card. */
async function flyIn(perched: HTMLElement) {
  perched.classList.add('comes');
  await Promise.race([decoded(images.kingfisherFlight), new Promise((done) => setTimeout(done, 1500))]);
  const sheet = perched.offsetParent as HTMLElement | null;
  if (!sheet) return settle(perched);
  const size = perched.offsetWidth * 1.15;
  const bird = flyingKingfisher(size);
  const left = perched.offsetLeft - size * 0.08;
  const top = perched.offsetTop - size * 0.12;
  bird.style.left = `${left}px`;
  bird.style.top = `${top}px`;
  sheet.appendChild(bird);
  const from = -(sheet.getBoundingClientRect().left + left + size + 20);
  const flight = bird.animate(
    [
      { transform: `translate(${from}px, 60px) rotate(-6deg)`, easing: 'cubic-bezier(.3,.1,.5,1)' },
      {
        transform: `translate(${from * 0.3}px, -56px) rotate(-10deg)`,
        offset: 0.62,
        easing: 'cubic-bezier(.4,0,.3,1)',
      },
      { transform: 'translate(0, 0) rotate(-24deg)' },
    ],
    { duration: 1700, fill: 'forwards' },
  );
  await flight.finished.catch(() => {});
  bird.remove();
  settle(perched);
}

function settle(pet: HTMLElement) {
  pet.classList.remove('waits', 'comes', 'alights');
  pet.classList.add('settled');
}

function arrive(pet: HTMLElement) {
  if (reduceMotion) return settle(pet);
  if (pet.dataset.pet === 'kingfisher') {
    flyIn(pet);
    return;
  }
  pet.classList.add('alights');
  pet.classList.remove('waits');
  pet.addEventListener('animationend', () => settle(pet), { once: true });
}

/** Watches the gold headings and the animals under root, each of which moves once, when it is seen. */
export function wake(root: HTMLElement | Document) {
  sight ??= new IntersectionObserver(
    (entries) => {
      for (const { isIntersecting, target } of entries) {
        if (!isIntersecting) continue;
        sight?.unobserve(target);
        const el = target as HTMLElement;
        if (el.dataset.pet) arrive(el);
        else el.classList.add('shine');
      }
    },
    { rootMargin: '0px 0px -12% 0px', threshold: 0.4 },
  );
  for (const el of root.querySelectorAll<HTMLElement>('.foil:not(.shine), [data-pet].waits:not(.comes)'))
    sight.observe(el);
}

/** Sends the reply card's kingfisher away, so that it can come back once it has carried the reply. */
export function sendKingfisherAway() {
  const kingfisher = document.querySelector<HTMLElement>('#rsvp [data-pet="kingfisher"]');
  if (!kingfisher) return;
  sight?.unobserve(kingfisher);
  kingfisher.classList.remove('settled', 'plays');
  kingfisher.classList.add('waits');
}

let dust: HTMLCanvasElement | undefined;

/** The canvas over the whole screen that gold dust is thrown on while the page is in use. */
export function dustOverPage(): HTMLCanvasElement {
  if (!dust) {
    dust = document.createElement('canvas');
    dust.className = 'tap-dust';
    dust.setAttribute('aria-hidden', 'true');
    document.body.appendChild(dust);
  }
  return dust;
}

/** A tap on an animal: it answers in its own way, with a pinch of gold dust from where it was touched. */
function startPlay() {
  document.addEventListener('click', (event) => {
    const pet = (event.target as HTMLElement).closest<HTMLElement>('[data-pet]');
    if (!pet?.classList.contains('settled') || pet.classList.contains('plays')) return;
    pet.classList.add('plays');
    pet.addEventListener('animationend', () => pet.classList.remove('plays'), { once: true });
    goldDust(dustOverPage(), event.clientX, event.clientY, 14, 0.55);
  });
}

// Where each speck of light starts (in % of the layer), how far away it is (0 far, 1 near), and its drift.
const SPECKS = [
  [6, 12, 0.3, 14, 9],
  [17, 64, 0.7, -10, 11],
  [24, 38, 0.2, 12, 8],
  [33, 86, 0.5, 16, 10],
  [45, 22, 0.8, -14, 12],
  [52, 58, 0.3, 10, 9],
  [63, 8, 0.6, -12, 11],
  [71, 76, 0.2, 14, 8],
  [78, 44, 0.9, -16, 13],
  [86, 28, 0.4, 10, 10],
  [92, 92, 0.6, -12, 9],
  [97, 60, 0.3, -10, 12],
] as const;

/**
 * The air between the garden and the cards. Nearer specks move further as the page scrolls, and the
 * things standing around the invitation shift against it, which gives the flat painting its depth.
 */
function startAir(): HTMLElement {
  const air = document.createElement('div');
  air.className = 'air';
  air.setAttribute('aria-hidden', 'true');
  const specks = SPECKS.map(([x, y, near, dx, period]) => {
    const speck = document.createElement('i');
    speck.style.cssText = `left:${x}%;--s:${2 + near * 3}px;--dx:${dx}px;--t:${period}s;--w:-${period * near}s`;
    air.appendChild(speck);
    return { speck, y: y / 100, near };
  });
  document.body.insertBefore(air, document.body.firstChild);

  const standing = [...document.querySelectorAll<HTMLElement>('[data-depth]')].map((el) => ({
    el,
    depth: Number(el.dataset.depth),
  }));
  let queued = false;
  const place = () => {
    queued = false;
    const height = air.clientHeight + 20;
    for (const { speck, y, near } of specks) {
      const at = (((y * height - scrollY * (0.06 + near * 0.22)) % height) + height) % height;
      speck.style.translate = `0 ${at.toFixed(1)}px`;
    }
    if (scrollY < innerHeight * 1.2) {
      for (const { el, depth } of standing) el.style.translate = `0 ${(scrollY * depth).toFixed(1)}px`;
    }
  };
  const queue = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(place);
  };
  addEventListener('scroll', queue, { passive: true });
  addEventListener('resize', queue);
  place();
  return air;
}

/** Once, while the countdown is on screen, a kingfisher crosses the sky behind the cards. */
function startFlyby(air: HTMLElement) {
  const count = document.querySelector('.count');
  if (!count) return;
  const seen = new IntersectionObserver(
    async ([entry]) => {
      if (!entry?.isIntersecting) return;
      seen.disconnect();
      await decoded(images.kingfisherFlight);
      const bird = flyingKingfisher(58);
      air.appendChild(bird);
      const across = innerWidth + 140;
      const flight = bird.animate(
        [
          { transform: 'translate(-70px, 26vh)' },
          { transform: `translate(${across * 0.4}px, 15vh) rotate(-4deg)`, offset: 0.45 },
          { transform: `translate(${across}px, 5vh) rotate(-8deg)` },
        ],
        { duration: 5200, easing: 'linear', fill: 'both' },
      );
      await flight.finished.catch(() => {});
      bird.remove();
    },
    { threshold: 0.6 },
  );
  seen.observe(count);
}

/** Starts the garden once the page can be seen. */
export function startGarden() {
  // The ones that stand still from the start; those marked waits come in when they are seen.
  for (const pet of document.querySelectorAll<HTMLElement>('[data-pet]:not(.waits)')) settle(pet);
  wake(document);
  if (reduceMotion) return;
  startPlay();
  startFlyby(startAir());
}
