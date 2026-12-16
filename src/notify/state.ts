/** A guest's change set as far as its notification goes. */
export type NotifyRecord = { createdAt: Date; notifiedAt: Date | null; notifyError: string | null };

export type NotifyState =
  | { kind: 'sent'; at: Date }
  | { kind: 'failed'; reason: string }
  /** Nothing recorded yet; the send may still be running. */
  | { kind: 'sending' }
  /** Nothing recorded long after the reply: the send died without recording. */
  | { kind: 'lost' };

const GIVE_UP_MS = 10 * 60 * 1000;

export function notifyState({ createdAt, notifiedAt, notifyError }: NotifyRecord, now: Date): NotifyState {
  if (notifyError !== null) return { kind: 'failed', reason: notifyError };
  if (notifiedAt !== null) return { kind: 'sent', at: notifiedAt };
  return now.getTime() - createdAt.getTime() > GIVE_UP_MS ? { kind: 'lost' } : { kind: 'sending' };
}

/** Whether the admins may have missed this reply's mail. */
export const notifyFailed = (state: NotifyState) => state.kind === 'failed' || state.kind === 'lost';
