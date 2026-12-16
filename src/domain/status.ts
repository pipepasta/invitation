import type { Answers } from './answers';
import type { MissingAnswer } from './required';

export type InvitationStatus = 'unopened' | 'openedNoReply' | 'partial' | 'complete';

export function invitationStatus({
  openedAt,
  answers,
  missing,
}: {
  openedAt: Date | null;
  answers: Answers;
  missing: readonly MissingAnswer[];
}): InvitationStatus {
  const answered = answers.invitation.size > 0 || [...answers.guests.values()].some((v) => v.size > 0);
  if (answered) return missing.length === 0 ? 'complete' : 'partial';
  return openedAt === null ? 'unopened' : 'openedNoReply';
}
