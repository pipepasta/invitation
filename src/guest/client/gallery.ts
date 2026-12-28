// The framed portraits of the couple. The row scrolls by itself under a finger; this marks which portrait
// is in the middle, and gives a mouse two arrows to move with.
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

export function startGallery() {
  const gallery = document.getElementById('gallery');
  const row = gallery?.querySelector<HTMLElement>('.row');
  if (!gallery || !row) return;
  const frames = [...row.querySelectorAll<HTMLElement>('.framed')];
  const pips = [...gallery.querySelectorAll<HTMLElement>('.pips i')];
  const arrows = [...gallery.querySelectorAll<HTMLButtonElement>('[data-turn]')];
  let middle = 0;

  const mark = (at: number) => {
    middle = at;
    frames.forEach((frame, i) => {
      frame.classList.toggle('on', i === at);
    });
    pips.forEach((pip, i) => {
      pip.classList.toggle('on', i === at);
    });
    for (const arrow of arrows) arrow.disabled = !frames[at + Number(arrow.dataset.turn)];
  };
  mark(0);
  gallery.classList.add('live');

  // A frame counts as the middle one while it crosses the center line of the row.
  const sight = new IntersectionObserver(
    (entries) => {
      const entry = entries.find((e) => e.isIntersecting);
      if (entry) mark(frames.indexOf(entry.target as HTMLElement));
    },
    { root: row, rootMargin: '0px -50% 0px -50%' },
  );
  for (const frame of frames) sight.observe(frame);

  for (const arrow of arrows) {
    arrow.addEventListener('click', () => {
      const next = frames[middle + Number(arrow.dataset.turn)];
      if (!next) return;
      const left = next.offsetLeft + next.offsetWidth / 2 - row.clientWidth / 2;
      row.scrollTo({ left, behavior: reduceMotion ? 'auto' : 'smooth' });
    });
  }
}
