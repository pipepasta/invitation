import { changeSets } from '@schema';
import { db, eq } from 'void/db';
import { type SendEmailResult, sendEmail } from 'void/email';
import { env } from 'void/env';
import { notificationMessage, type ReplyNotice } from './message';

declare module 'void' {
  interface CloudBindings {
    /** '[STG] ' on the test target, so its mail never passes for the real thing. */
    NOTIFY_SUBJECT_PREFIX: string;
  }
}

/** Why a send failed, short enough for a table cell, or null when the provider accepted it. */
export function sendFailure(result: SendEmailResult): string | null {
  if (result.ok) return null;
  if ('error' in result) return short(`${result.error.code}: ${result.error.message}`);
  const failed = result.deliveries.flatMap((d) => (d.ok ? [] : [d.error]));
  const first = failed[0];
  const reason = first ? `${first.code}: ${first.message}` : 'unknown';
  return short(`${failed.length}/${result.deliveries.length}件の宛先で失敗 ${reason}`);
}

const short = (text: string) => (text.length > 200 ? `${text.slice(0, 199)}…` : text);

/**
 * Mails the reply's notice to the admins and records the outcome on its change set. A send that
 * dies before the record is left with neither, which the admin screens read as a failure in time.
 */
export async function notifyReply(changeSetId: string, notice: ReplyNotice, subjectPrefix: string): Promise<void> {
  const { subject, text } = notificationMessage(notice);
  const failure = sendFailure(await sendEmail({ to: env.NOTIFY_TO, subject: subjectPrefix + subject, text }));
  await db
    .update(changeSets)
    .set(failure === null ? { notifiedAt: new Date() } : { notifyError: failure })
    .where(eq(changeSets.id, changeSetId));
}
