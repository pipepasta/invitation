// The guest page's client. It reads everything it needs from the page; the content module is
// server-only and the build refuses it here.
import './guest/guest.css';
import { startGallery } from './guest/client/gallery';
import { startGarden } from './guest/client/garden';
import { cardInEnvelope, startOpening } from './guest/client/opening';
import { bakePapers, type PaperKind } from './guest/client/paper';
import { startReplyCard } from './guest/client/reply';
import { startCountdown, startOrb, startToday, startVenue } from './guest/client/scenery';
import { startVine } from './guest/client/vine';

const card = document.getElementById('inv');
if (card) {
  document.documentElement.classList.add('booted');
  const stage = document.getElementById('stage');
  const copy = stage ? cardInEnvelope(stage, card) : null;
  const papers = new Map<HTMLElement, [PaperKind, number]>([[card, ['inv', 7]]]);
  if (copy) papers.set(copy, ['inv', 7]);
  const print = document.getElementById('print');
  if (print) papers.set(print, ['print', 31]);
  for (const sheet of document.querySelectorAll<HTMLElement>('.sheet')) {
    papers.set(sheet, ['sheet', Number(sheet.dataset.seed)]);
  }
  const cardDecoded = bakePapers(papers);
  if (stage && copy) startOpening(stage, card, copy, cardDecoded, startGarden);
  else startGarden();
  startReplyCard();
  startGallery();
  startOrb();
  startCountdown();
  startToday();
  startVine();
  startVenue();
}
