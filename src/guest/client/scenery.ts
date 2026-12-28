// The rabbits' orb, the venue painting, the countdown and what takes its place on the day.
import { countdown, nextInDay } from '../format';
import { now } from './clock';

const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * The orb with the two rabbits drifts once, from the lower left of the greeting to the upper right
 * and off the screen, when the gap below the greeting comes into view.
 */
export function startOrb() {
  const orb = document.getElementById('orbFly');
  const greeting = document.querySelector<HTMLElement>('.sheet.msg');
  const sheets = document.querySelector('.sheets');
  if (!orb || !greeting || !sheets) return;
  const place = () => {
    if (orb.classList.contains('go')) return;
    orb.style.left = `${Math.max(4, greeting.offsetLeft - 14)}px`;
    orb.style.top = `${greeting.offsetTop + greeting.offsetHeight - 30}px`;
  };
  place();
  const resize = new ResizeObserver(place);
  resize.observe(sheets);
  if (reduceMotion) return;
  const sight = new IntersectionObserver(
    ([entry]) => {
      if (!entry?.isIntersecting) return;
      sight.disconnect();
      resize.disconnect();
      // Far enough to leave past the right edge of the screen.
      orb.style.setProperty('--dx', `${innerWidth - orb.getBoundingClientRect().left + 40}px`);
      orb.classList.add('go');
    },
    { rootMargin: '0px 0px -18% 0px', threshold: 1 },
  );
  sight.observe(orb);
  orb.addEventListener('animationend', (event) => {
    if (event.animationName === 'drift') orb.hidden = true;
  });
}

/** Ticks the countdown the server drew, every second until the start. */
export function startCountdown() {
  const box = document.querySelector<HTMLElement>('.cd[data-until]');
  const until = box?.dataset.until;
  if (!box || !until) return;
  const cell = (unit: string) => box.querySelector<HTMLElement>(`[data-cd="${unit}"]`);
  const cells = { days: cell('days'), hours: cell('hours'), minutes: cell('minutes'), seconds: cell('seconds') };
  const pad = (n: number) => String(n).padStart(2, '0');
  const tick = () => {
    const left = countdown(now(), until);
    if (cells.days) cells.days.textContent = String(left.days);
    if (cells.hours) cells.hours.textContent = pad(left.hours);
    if (cells.minutes) cells.minutes.textContent = pad(left.minutes);
    if (cells.seconds) cells.seconds.textContent = pad(left.seconds);
  };
  tick();
  setInterval(tick, 1000);
}

/** On the day, moves on to the next step of the schedule as each time comes. */
export function startToday() {
  const today = document.getElementById('today');
  const { day, times } = today?.dataset ?? {};
  if (!today || !day || !times) return;
  const steps = [...today.querySelectorAll<HTMLElement>('[data-step]')];
  const show = () => {
    const next = nextInDay(now(), day, times.split(','));
    steps.forEach((step, i) => {
      step.hidden = i !== next;
    });
  };
  show();
  setInterval(show, 10_000);
  document.addEventListener('visibilitychange', show);
}

/** Lights the venue's windows and sets its boat and birds moving, once the painting is seen. */
export function startVenue() {
  const villa = document.getElementById('villa');
  if (!villa) return;
  const sight = new IntersectionObserver(
    ([entry]) => {
      if (!entry?.isIntersecting) return;
      sight.disconnect();
      villa.classList.add('lit');
    },
    { threshold: 0.6 },
  );
  sight.observe(villa);
}
