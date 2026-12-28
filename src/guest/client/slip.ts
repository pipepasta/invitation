// The reply written out on paper as the guest fills in the form. What the slip under the form shows is
// also what the card in the send-off says.
import { goldDust } from './effects';
import { dustOverPage } from './garden';
import { bakePapers } from './paper';

export type Reply = {
  guests: { name: string; attendance: 'yes' | 'no' | null; said: string }[];
  message: string;
};

const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
// The pen the message is written with. Only a guest who comes to the form needs it.
const PEN = 'https://fonts.googleapis.com/css2?family=Klee+One&display=swap';

/** The reply as the form stands now. */
export function readReply(form: HTMLFormElement): Reply {
  const guests = [...form.querySelectorAll<HTMLElement>('[data-guest]')].map((guest) => {
    const chosen = guest.querySelector<HTMLInputElement>('input[data-attendance]:checked');
    return {
      name: guest.dataset.guest ?? '',
      attendance: chosen ? (chosen.value === 'yes' ? ('yes' as const) : ('no' as const)) : null,
      said: chosen?.closest('label')?.querySelector('i')?.textContent ?? '',
    };
  });
  return { guests, message: form.querySelector<HTMLTextAreaElement>('[data-letter]')?.value.trim() ?? '' };
}

/** Writes a reply on a slip. A line that says something new is written with the pen; the rest stay as they are. */
export function writeReply(slip: HTMLElement, { guests, message }: Reply) {
  const list = slip.querySelector<HTMLElement>('[data-slip-guests]');
  const words = slip.querySelector<HTMLElement>('[data-slip-message]');
  if (!list || !words) return;
  guests.forEach(({ name, attendance, said }, i) => {
    let row = list.children[i] as HTMLElement | undefined;
    if (!row) {
      row = document.createElement('div');
      const who = document.createElement('span');
      who.textContent = name;
      row.appendChild(who);
      list.appendChild(row);
    }
    if (row.dataset.said === said) return;
    row.dataset.said = said;
    row.querySelector('.said')?.remove();
    if (!attendance) return;
    const line = document.createElement('span');
    line.className = attendance === 'yes' ? 'said written foil' : 'said written';
    line.textContent = said;
    row.appendChild(line);
  });
  words.textContent = message;
}

function loadPen() {
  if (document.querySelector('link[data-pen]')) return;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = PEN;
  link.dataset.pen = '';
  document.head.appendChild(link);
}

/** Shows the slip under a form and keeps it to what the form says. */
export function startSlip(form: HTMLFormElement) {
  const paper = form.querySelector<HTMLElement>('[data-reply-paper]');
  const slip = paper?.querySelector<HTMLElement>('[data-slip]');
  if (!paper || !slip) return;
  paper.hidden = false;
  bakePapers(new Map([[paper, ['sheet', 27]]]));
  const write = () => writeReply(slip, readReply(form));
  write();
  form.addEventListener('input', write);
  const near = new IntersectionObserver(
    ([entry]) => {
      if (!entry?.isIntersecting) return;
      near.disconnect();
      loadPen();
    },
    { rootMargin: '100% 0px' },
  );
  near.observe(form);
}

/** A pinch of gold dust from the box a guest ticks to say they come. */
export function celebrate(input: HTMLInputElement) {
  const box = input.closest('label')?.querySelector('.box')?.getBoundingClientRect();
  if (box && !reduceMotion) goldDust(dustOverPage(), box.left + box.width / 2, box.top + box.height / 2, 22, 0.6);
}
