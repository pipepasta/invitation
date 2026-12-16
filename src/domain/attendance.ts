import type { Answers, Guest, GuestKind } from './answers';

export type Tally = { attending: number; declining: number; unanswered: number };

/**
 * How many of the guests attend, decline, or have not answered, adults and children apart. An
 * attendance that is missing, or no longer reads, counts as unanswered.
 */
export function countAttendance(
  invitations: readonly { guests: readonly Guest[]; answers: Answers }[],
): Record<GuestKind, Tally> {
  const counts: Record<GuestKind, Tally> = {
    adult: { attending: 0, declining: 0, unanswered: 0 },
    child: { attending: 0, declining: 0, unanswered: 0 },
  };
  for (const { guests, answers } of invitations) {
    for (const guest of guests) {
      const attendance = answers.guests.get(guest.id)?.get('attendance');
      const tally = counts[guest.kind];
      if (attendance === 'yes') tally.attending++;
      else if (attendance === 'no') tally.declining++;
      else tally.unanswered++;
    }
  }
  return counts;
}
