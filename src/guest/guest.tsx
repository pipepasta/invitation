import { deadline, sealUrl } from 'virtual:invitation-content';
import type { CloudContext, RenderAssetTags } from 'void';
import { db } from 'void/db';
import { newId } from '../admin/ids';
import type { Stamp } from '../admin/submit';
import type { GuestId } from '../domain/answers';
import { acceptsGuestSubmission } from '../domain/deadline';
import { replyFieldsFrom } from '../domain/reply-form';
import { missingRequired } from '../domain/required';
import { invitationStatus } from '../domain/status';
import { type GuestInvitation, loadByToken } from '../store/answer-store';
import { replyByLine } from './format';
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

type RenderOptions = { now: Date; status?: 200 | 400 | 409; envelope?: boolean; preview?: boolean; stamp?: Stamp };

function renderPage(
  c: CloudContext,
  assetTags: RenderAssetTags,
  loaded: GuestInvitation,
  state: CardState,
  { now, status = 200, envelope = true, preview = false, stamp = freshStamp(loaded) }: RenderOptions,
) {
  return c.html(
    <GuestPage
      assetTags={assetTags}
      origin={new URL(c.req.url).origin}
      invitation={loaded.invitation}
      envelope={envelope}
      preview={preview}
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

/** GET /i/:token. Writes nothing: link preview crawlers fetch it too. Null when the token is not live. */
export async function showInvitation(c: CloudContext, assetTags: RenderAssetTags, token: string) {
  const loaded = await loadByToken(db, token);
  if (!loaded) return null;
  const now = new Date();
  const state = currentCard(loaded, now, c.req.query('edit') !== undefined);
  return renderPage(c, assetTags, loaded, state, { now, preview: c.req.query('preview') === '1' });
}
