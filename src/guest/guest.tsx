import { deadline, sealUrl } from 'virtual:invitation-content';
import type { CloudContext, RenderAssetTags } from 'void';
import { db } from 'void/db';
import { newId } from '../admin/ids';
import { readStamp, STALE_MESSAGE, type Stamp } from '../admin/submit';
import { changedAnswers, type GuestId, type Submission } from '../domain/answers';
import { acceptsGuestSubmission } from '../domain/deadline';
import { parseReply, replyFieldsFrom, replyFieldsOf } from '../domain/reply-form';
import { missingRequired } from '../domain/required';
import { invitationStatus } from '../domain/status';
import { notifyReply } from '../notify/send';
import { applyAnswerChange, changeSetSaved, type GuestInvitation, loadByToken } from '../store/answer-store';
import { jstMinute, replyByLine } from './format';
import { GuestPage } from './page';
import { type CardGuest, type CardState, ReplyCard } from './reply-card';

const cardGuests = ({ guests }: GuestInvitation): CardGuest[] =>
  guests.map((g) => ({ id: g.id as GuestId, kind: g.kind, nameJa: g.nameJa }));

/** A reply card drawn now: a new change set id, at the invitation's latest answer event. */
const freshStamp = (loaded: GuestInvitation): Stamp => ({ changeSetId: newId(), baseEventId: loaded.baseEventId });

/**
 * The card for the answers as they are: the form while the guest has something to fill in, thanks
 * once every required answer is there (or the form again when they asked to edit), and the answers
 * alone once the deadline has passed and the guest has replied before.
 */
function currentCard(loaded: GuestInvitation, now: Date, edit: boolean): CardState {
  if (!acceptsGuestSubmission(now, deadline, loaded.hasGuestAnswer)) return { kind: 'closed' };
  const guests = cardGuests(loaded);
  const values = replyFieldsFrom(guests, loaded.answers);
  const missing = missingRequired(guests, loaded.answers);
  const status = invitationStatus({ openedAt: null, answers: loaded.answers, missing });
  if (status === 'complete' && !edit) return { kind: 'thanks', values };
  return { kind: 'form', values, errors: [], missing: status === 'partial' ? missing : [] };
}

type RenderOptions = {
  now: Date;
  status?: 200 | 400 | 409;
  envelope?: boolean;
  preview?: boolean;
  pretend?: boolean;
  stamp?: Stamp;
};

function renderPage(
  c: CloudContext,
  assetTags: RenderAssetTags,
  loaded: GuestInvitation,
  state: CardState,
  { now, status = 200, envelope = true, preview = false, pretend = false, stamp = freshStamp(loaded) }: RenderOptions,
) {
  return c.html(
    <GuestPage
      assetTags={assetTags}
      origin={new URL(c.req.url).origin}
      invitation={loaded.invitation}
      envelope={envelope}
      preview={preview}
      pretend={pretend}
      now={now}
    >
      <ReplyCard
        token={loaded.invitation.token}
        guests={cardGuests(loaded)}
        answers={loaded.answers}
        stamp={stamp}
        replyBy={replyByLine(deadline)}
        sealUrl={sealUrl}
        state={state}
      />
    </GuestPage>,
    status,
  );
}

/**
 * GET /i/:token. Writes nothing: link preview crawlers fetch it too. Null when the token is not live.
 * A preview can add at=2099-01-01T10:40 to show the page as it looks at that minute in Japan.
 */
export async function showInvitation(c: CloudContext, assetTags: RenderAssetTags, token: string) {
  const loaded = await loadByToken(db, token);
  if (!loaded) return null;
  const preview = c.req.query('preview') === '1';
  const at = preview ? jstMinute(c.req.query('at') ?? '') : null;
  const now = at ?? new Date();
  const state = preview ? { kind: 'preview' as const } : currentCard(loaded, now, c.req.query('edit') !== undefined);
  return renderPage(c, assetTags, loaded, state, { now, preview, pretend: at !== null });
}

/** How many of the guests attend and decline once the submission is saved; a guest's reply answers every one. */
function attendanceCounts(guests: readonly CardGuest[], submission: Submission) {
  const answers = guests.map((g) => submission.guests.get(g.id)?.get('attendance'));
  return {
    attending: answers.filter((a) => a === 'yes').length,
    declining: answers.filter((a) => a === 'no').length,
  };
}

/**
 * POST /i/:token/rsvp, the reply card. A saved reply, a card with nothing changed, and the same card
 * sent again all get 303 to the reply card on the page. Otherwise the page comes back landed, without
 * the envelope: with the missing answers marked (400), with the closed card after the deadline (409),
 * or drawn again with the answers as they are now when someone saved since the card was drawn (409).
 * Null when the token is not live.
 */
export async function receiveReply(c: CloudContext, assetTags: RenderAssetTags, token: string) {
  const loaded = await loadByToken(db, token);
  if (!loaded) return null;
  const body = await c.req.parseBody();
  const stamp = readStamp(body);
  if (!stamp) return c.text('フォームが壊れています。ページを開き直してください。', 400);
  const now = new Date();
  const saved = () => c.redirect(`/i/${token}#rsvp`, 303);
  const stale = (current: GuestInvitation) => {
    const values = replyFieldsFrom(cardGuests(current), current.answers);
    const state: CardState = { kind: 'form', values, errors: [], missing: [], alert: STALE_MESSAGE };
    return renderPage(c, assetTags, current, state, { now, status: 409, envelope: false });
  };

  // A card drawn before the latest answer is either this same reply sent again, or stale.
  const drawnBefore = stamp.baseEventId !== loaded.baseEventId;
  if (drawnBefore && (await changeSetSaved(db, stamp.changeSetId))) return saved();
  if (!acceptsGuestSubmission(now, deadline, loaded.hasGuestAnswer)) {
    return renderPage(c, assetTags, loaded, { kind: 'closed' }, { now, status: 409, envelope: false });
  }
  if (drawnBefore) return stale(loaded);

  const fields = replyFieldsOf(body);
  const parsed = parseReply(fields, cardGuests(loaded));
  if (!parsed.ok) {
    const state: CardState = { kind: 'form', values: fields, errors: parsed.errors, missing: [] };
    return renderPage(c, assetTags, loaded, state, { now, status: 400, envelope: false, stamp });
  }
  const [first, ...rest] = changedAnswers(loaded.answers, parsed.submission);
  if (!first) return saved();
  const outcome = await applyAnswerChange(db, {
    ...stamp,
    invitationId: loaded.invitation.id,
    by: { actor: 'guest', actorEmail: null },
    changes: [first, ...rest],
    now,
  });
  if (outcome === 'applied') {
    const { invitation } = loaded;
    const notice = {
      addresseeJa: invitation.addresseeJa,
      isChange: loaded.hasGuestAnswer,
      ...attendanceCounts(cardGuests(loaded), parsed.submission),
      adminUrl: `${new URL(c.req.url).origin}/admin/invitations/${invitation.id}`,
    };
    // After the response: the guest never waits for the mail, and a failed send is only recorded.
    c.executionCtx.waitUntil(notifyReply(stamp.changeSetId, notice, c.env.NOTIFY_SUBJECT_PREFIX));
  }
  if (outcome !== 'stale') return saved();
  const current = await loadByToken(db, token);
  return current ? stale(current) : null;
}
