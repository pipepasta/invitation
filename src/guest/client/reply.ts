// The reply card: fields shown for the attendance chosen, sending without leaving the page, and the
// address started from the postal code. Without this script the card still works as a plain form.
import { normalizePostalCode } from '../../domain/postal-code';
import { sendKingfisherAway, wake } from './garden';
import { prepareSendOff, sendOff } from './send-off';
import { celebrate, type Reply, readReply, startSlip } from './slip';

const ZIPCLOUD = 'https://zipcloud.ibsnet.co.jp/api/search?zipcode=';
const SEND_FAILED = '送信できませんでした。通信の状態を確かめて、もう一度お送りください';
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Shows each guest the fields that apply to the attendance they chose, as the server marked them. */
function showFieldsFor(form: HTMLFormElement) {
  for (const guest of form.querySelectorAll<HTMLElement>('[data-guest]')) {
    const chosen = guest.querySelector<HTMLInputElement>('input[data-attendance]:checked')?.value;
    for (const field of guest.querySelectorAll<HTMLElement>('[data-when]'))
      field.hidden = field.dataset.when !== chosen;
  }
}

/** The text fields of a form as a urlencoded body. */
function formBody(form: HTMLFormElement): URLSearchParams {
  const body = new URLSearchParams();
  for (const el of form.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input[name], textarea[name]')) {
    if (el instanceof HTMLInputElement && (el.type === 'radio' || el.type === 'checkbox') && !el.checked) continue;
    body.append(el.name, el.value);
  }
  return body;
}

/** Fills the address unless the guest has written their own; a pick from the candidates always fills it. */
function fillAddress(address: HTMLTextAreaElement, text: string, picked: boolean) {
  if (!picked && address.value !== '' && address.value !== address.dataset.filled) return;
  address.value = text;
  address.dataset.filled = text;
}

/**
 * Once the postal code has seven digits, asks zipcloud for its prefecture, city and town. One result
 * goes into the address; several become buttons to choose from; none or a failure leaves the address
 * to the guest. The address stays editable either way.
 */
async function lookUpPostalCode(input: HTMLInputElement) {
  const field = input.closest<HTMLElement>('[data-postal-field]');
  const address = field?.querySelector<HTMLTextAreaElement>('[data-postal-address]');
  const picks = field?.querySelector<HTMLElement>('[data-postal-picks]');
  const digits = normalizePostalCode(input.value);
  if (!address || !picks || !/^\d{7}$/.test(digits) || input.dataset.looked === digits) return;
  input.dataset.looked = digits;
  picks.hidden = true;
  picks.replaceChildren();
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), 5000);
  let found: string[];
  try {
    const response = await fetch(ZIPCLOUD + digits, { referrerPolicy: 'no-referrer', signal: abort.signal });
    const data = (await response.json()) as {
      results: { address1: string; address2: string; address3: string }[] | null;
    };
    found = (data.results ?? []).map((r) => `${r.address1}${r.address2}${r.address3}`);
  } catch {
    return;
  } finally {
    clearTimeout(timer);
  }
  if (input.dataset.looked !== digits) return;
  const [only, ...more] = found;
  if (only && more.length === 0) {
    fillAddress(address, only, false);
    return;
  }
  for (const text of found) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = text;
    button.dataset.postalPick = text;
    picks.appendChild(button);
  }
  picks.hidden = found.length === 0;
}

export function startReplyCard() {
  const sheet = document.getElementById('rsvp');
  if (!sheet) return;
  const replyForm = () => sheet.querySelector<HTMLFormElement>('form[data-reply-form]');
  const bringIntoView = (behavior: ScrollBehavior = 'smooth') =>
    sheet.scrollIntoView({ block: 'start', behavior: reduceMotion ? 'auto' : behavior });
  /** Sets up the form the card holds now, on load and after each swap. */
  const startForm = () => {
    const form = replyForm();
    if (!form) return;
    showFieldsFor(form);
    startSlip(form);
  };
  startForm();

  /**
   * Puts the card the server drew in place of this one: thanks after a save, or the form with what to
   * fix. The kingfisher sends off a reply that someone attends when nobody did before it, whether it is
   * the first or a change of mind. Any other reply goes quietly.
   */
  async function swapIn(next: Element, reply: Reply) {
    const attending = next.querySelector('[data-attending]') !== null;
    const attendedBefore = sheet?.querySelector('[data-attending]') !== null;
    const swap = (scroll: ScrollBehavior) => {
      document.getElementById('reply')?.replaceWith(document.importNode(next, true));
      startForm();
      bringIntoView(scroll);
    };
    if (attending && !attendedBefore && !reduceMotion) {
      await sendOff(reply, () => {
        sendKingfisherAway();
        swap('instant');
      });
    } else {
      swap('smooth');
    }
    if (sheet) wake(sheet);
    const thanks = sheet?.querySelector<HTMLElement>('[data-thanks]');
    if (thanks) {
      thanks.classList.add('stamped');
      thanks.focus({ preventScroll: true });
      return;
    }
    const form = replyForm();
    const alert = form?.querySelector<HTMLElement>('[role="alert"]');
    if (!alert) return;
    alert.tabIndex = -1;
    alert.focus({ preventScroll: true });
  }

  async function send(form: HTMLFormElement) {
    const button = form.querySelector<HTMLButtonElement>('button[type="submit"]');
    const status = form.querySelector<HTMLElement>('[data-reply-status]');
    if (button) button.disabled = true;
    if (status) status.textContent = '送信しています…';
    const reply = readReply(form);
    try {
      // A saved reply answers 303, which fetch follows to the page; any other answer is a page too.
      const response = await fetch(form.action, { method: 'POST', body: formBody(form) });
      const page = new DOMParser().parseFromString(await response.text(), 'text/html');
      const next = page.getElementById('reply');
      if (!next) throw new Error(`The answer to the reply card had no card (${response.status})`);
      await swapIn(next, reply);
    } catch {
      if (status) status.textContent = SEND_FAILED;
      if (button) button.disabled = false;
    }
  }

  sheet.addEventListener('change', (event) => {
    const target = event.target as HTMLElement;
    const form = target.closest<HTMLFormElement>('form[data-reply-form]');
    if (!form || !target.matches('input[data-attendance]')) return;
    showFieldsFor(form);
    if ((target as HTMLInputElement).value === 'yes') celebrate(target as HTMLInputElement);
    if (!reduceMotion) prepareSendOff();
  });
  sheet.addEventListener('input', (event) => {
    const target = event.target as HTMLElement;
    if (target instanceof HTMLInputElement && target.matches('[data-postal]')) lookUpPostalCode(target);
  });
  sheet.addEventListener('submit', (event) => {
    const form = event.target as HTMLElement;
    if (!(form instanceof HTMLFormElement) || !form.matches('[data-reply-form]')) return;
    event.preventDefault();
    send(form);
  });
  sheet.addEventListener('click', (event) => {
    const target = event.target as HTMLElement;
    const pick = target.closest<HTMLButtonElement>('[data-postal-pick]');
    if (pick) {
      const field = pick.closest<HTMLElement>('[data-postal-field]');
      const address = field?.querySelector<HTMLTextAreaElement>('[data-postal-address]');
      if (!address) return;
      fillAddress(address, pick.dataset.postalPick ?? '', true);
      pick.parentElement?.setAttribute('hidden', '');
      address.focus();
      return;
    }
    if (!target.closest('[data-edit]')) return;
    // Show the form kept under the thanks, instead of loading the page again with ?edit=1.
    const form = replyForm();
    const thanks = sheet.querySelector<HTMLElement>('[data-thanks]');
    if (!form || !thanks) return;
    event.preventDefault();
    thanks.hidden = true;
    form.hidden = false;
    showFieldsFor(form);
    bringIntoView();
    form.querySelector<HTMLInputElement>('input[data-attendance]')?.focus({ preventScroll: true });
  });
}
