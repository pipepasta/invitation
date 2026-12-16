import { defineHandler } from 'void';
import { db } from 'void/db';
import { invitationPage, proxyGuests } from '../../../../src/admin/invitation-page';
import { loadRoster } from '../../../../src/admin/roster-store';
import { readStamp, redirectDone, STALE_MESSAGE, settleOldForm } from '../../../../src/admin/submit';
import { changedAnswers } from '../../../../src/domain/answers';
import { parseReply, replyFieldsOf } from '../../../../src/domain/reply-form';
import { applyAnswerChange, loadById } from '../../../../src/store/answer-store';

/**
 * POST /admin/invitations/:id/answers, the admin's answers on the guests' behalf. Saved through the
 * same guarded change set as a guest's reply, as the signed-in admin, with no deadline, no required
 * field and no notification. A save, a repeat of one and a form with nothing changed get 303 to the
 * invitation page; a form drawn before another answer was saved gets 409 with the answers now.
 */
export const POST = defineHandler(async (c) => {
  const id = c.req.param('id') ?? '';
  const [roster, current] = await Promise.all([loadRoster(db, id), loadById(db, id)]);
  if (!roster || !current) return c.notFound();
  const body = await c.req.parseBody();
  const stamp = readStamp(body);
  if (!stamp) return c.text('フォームが壊れています。招待の画面を開き直してください。', 400);
  const old = await settleOldForm(stamp, current.baseEventId);
  if (old === 'duplicate') return redirectDone(c, id, 'answered');
  if (old === 'stale') return invitationPage(c, roster, { alert: STALE_MESSAGE }, 409);

  const values = replyFieldsOf(body);
  const parsed = parseReply(values, proxyGuests(current), { allowMissing: true });
  if (!parsed.ok) return invitationPage(c, roster, { proxy: { stamp, values, errors: parsed.errors } }, 400);
  const [first, ...rest] = changedAnswers(current.answers, parsed.submission);
  if (!first) return redirectDone(c, id, 'unchanged');
  const outcome = await applyAnswerChange(db, {
    ...stamp,
    invitationId: id,
    by: { actor: 'admin', actorEmail: c.get('adminEmail') },
    changes: [first, ...rest],
    now: new Date(),
  });
  if (outcome !== 'stale') return redirectDone(c, id, 'answered');
  const fresh = await loadRoster(db, id);
  return fresh ? invitationPage(c, fresh, { alert: STALE_MESSAGE }, 409) : c.notFound();
});
