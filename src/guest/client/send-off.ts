// The send-off: after a reply that someone attends is saved, a card goes into an envelope, the seal is
// pressed, and the kingfisher carries it away. It plays over the garden while the page behind it changes
// to thanks. It is only ever a show of something already done, so any trouble ends it at once.
import { images } from '../images';
import { BEAK, decoded, flyingKingfisher, goldDust } from './effects';
import { bakePapers } from './paper';
import { type Reply, writeReply } from './slip';

const html = document.documentElement;
const template = () => document.querySelector<HTMLTemplateElement>('template#sendoff');

let art: Promise<unknown> | undefined;

/** Loads what the send-off shows, when the guest starts on the form. */
export function prepareSendOff() {
  const seal = template()?.content.querySelector<HTMLImageElement>('.seal img')?.src;
  if (!seal || art) return;
  art = Promise.all(
    [
      images.envPocket,
      images.envFlap,
      images.envFlapBack,
      images.envShadow,
      images.liner,
      images.kingfisherFlight,
      seal,
    ].map(decoded),
  );
}

const within = (promise: Promise<unknown>, ms: number) =>
  Promise.race([promise.then(() => true), new Promise<boolean>((done) => setTimeout(done, ms, false))]);

const LETTER_SCALE = 0.34;

/**
 * Plays the send-off of a reply. `behind` runs once the page is out of sight, and
 * always runs. A tap skips to the end.
 */
export async function sendOff(reply: Reply, behind: () => void) {
  prepareSendOff();
  const scene = template()?.content.firstElementChild?.cloneNode(true) as HTMLElement | undefined;
  if (!scene || !art || !(await within(art, 1500))) {
    behind();
    return;
  }
  const part = <T extends HTMLElement>(selector: string) => scene.querySelector<T>(selector) as T;
  const env = part('.env');
  const card = part('.card');
  const dust = part<HTMLCanvasElement>('canvas');
  const slip = part('[data-slip]');
  // The lines are there from the start, unseen, and the pen writes them once the card is in view.
  writeReply(slip, reply);

  let skip = () => {};
  const skipped = new Promise<void>((done) => {
    skip = done;
  });
  let over = false;
  skipped.then(() => {
    over = true;
  });
  const wait = (ms: number) => Promise.race([new Promise<void>((done) => setTimeout(done, ms)), skipped]);
  const played = (...moves: Animation[]) =>
    Promise.race([Promise.all(moves.map((m) => m.finished)).catch(() => {}), skipped]);

  let changed = false;
  const change = () => {
    if (changed) return;
    changed = true;
    behind();
  };

  html.classList.add('sending');
  document.body.appendChild(scene);
  scene.addEventListener('click', () => skip());
  try {
    bakePapers(new Map([[card, ['inv', 7]]]));
    scene.getBoundingClientRect();
    scene.classList.add('in');
    await wait(650);
    change();
    await wait(450);
    scene.classList.add('writing');
    await wait(1700 + (reply.message ? 700 : 0));
    scene.classList.add('tucked');
    await wait(800);
    scene.classList.add('closed');
    await wait(760);
    scene.classList.add('sealed');
    await wait(230);
    if (!over) {
      const seal = part('.seal').getBoundingClientRect();
      goldDust(dust, seal.left + seal.width / 2, seal.top + seal.height / 2, 40);
    }
    await wait(480);
    if (!over) await carryAway(scene, env, played, wait);
  } catch (error) {
    // The reply is saved by now; the caller would tell the guest it was not.
    console.error(error);
  } finally {
    change();
    scene.classList.add('out');
    html.classList.remove('sending');
    setTimeout(() => scene.remove(), 500);
  }
}

/** The envelope draws back to a letter; the kingfisher takes it by the top edge and climbs out of the screen. */
async function carryAway(
  scene: HTMLElement,
  env: HTMLElement,
  played: (...moves: Animation[]) => Promise<unknown>,
  wait: (ms: number) => Promise<void>,
) {
  const box = env.getBoundingClientRect();
  const width = Math.min(190, innerWidth * 0.46);
  const height = (width * 566) / 480;
  const hold = { x: box.left + box.width / 2 + 24, y: innerHeight * 0.44 };
  // The envelope's transform origin is the middle of its top edge, where the beak takes it.
  const toHold = { x: hold.x - (box.left + box.width / 2), y: hold.y - box.top };
  const letter = (dx: number, dy: number, turn: number) =>
    `translate(${toHold.x + dx}px, ${toHold.y + dy}px) rotate(${turn}deg) scale(${LETTER_SCALE})`;

  const bird = flyingKingfisher(width);
  bird.style.left = `${hold.x - BEAK.x * width + 7}px`;
  bird.style.top = `${hold.y - BEAK.y * height + 3}px`;
  scene.appendChild(bird);
  const shrink = env.animate([{ transform: 'none' }, { transform: letter(0, 0, 0) }], {
    duration: 900,
    easing: 'cubic-bezier(.5,0,.2,1)',
    fill: 'forwards',
  });
  const approach = bird.animate(
    [
      {
        transform: `translate(${-hold.x - 40}px, ${-innerHeight * 0.16}px) rotate(8deg)`,
        easing: 'cubic-bezier(.3,.2,.5,1)',
      },
      {
        transform: `translate(${-hold.x * 0.3}px, 34px) rotate(2deg)`,
        offset: 0.66,
        easing: 'cubic-bezier(.3,0,.4,1)',
      },
      { transform: 'none' },
    ],
    { duration: 1350, delay: 150, fill: 'both' },
  );
  await played(shrink, approach);
  await wait(90);

  const away = { duration: 1750, fill: 'forwards' } as const;
  // Both follow one path with one set of easings, so the letter never leaves the beak. It swings behind the climb.
  const path = [
    { x: 0, y: 0, bird: 0, letter: 0, at: 0, easing: 'cubic-bezier(.4,0,.6,1)' },
    { x: 14, y: 26, bird: 4, letter: -7, at: 0.2, easing: 'cubic-bezier(.4,0,.7,.7)' },
    {
      x: innerWidth * 0.26,
      y: -innerHeight * 0.12,
      bird: -14,
      letter: 15,
      at: 0.58,
      easing: 'cubic-bezier(.3,.3,.7,.8)',
    },
    { x: innerWidth * 1.05, y: -innerHeight * 0.52, bird: -20, letter: 22, at: 1, easing: 'linear' },
  ];
  const climb = played(
    bird.animate(
      path.map((p) => ({
        transform: `translate(${p.x}px, ${p.y}px) rotate(${p.bird}deg)`,
        offset: p.at,
        easing: p.easing,
      })),
      away,
    ),
    env.animate(
      path.map((p) => ({ transform: letter(p.x, p.y, p.letter), offset: p.at, easing: p.easing })),
      away,
    ),
  );
  // The page comes back while the last of the flight leaves the screen.
  await Promise.race([climb, wait(1500)]);
}
