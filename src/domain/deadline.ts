const JST_OFFSET_MS = 9 * 60 * 60 * 1000;

/** Reads RSVP_DEADLINE (YYYY-MM-DD) as the last instant of that day in JST, or null when it is not a real date. */
export function parseDeadline(text: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return null;
  const deadline = new Date(`${text}T23:59:59.999+09:00`);
  if (Number.isNaN(deadline.getTime())) return null;
  const jstDay = new Date(deadline.getTime() + JST_OFFSET_MS).toISOString().slice(0, 10);
  return jstDay === text ? deadline : null;
}

/** Guests can change answers until the deadline. A guest's first answer is accepted at any time. */
export function acceptsGuestSubmission(now: Date, deadline: Date, hasGuestAnswer: boolean): boolean {
  return now.getTime() <= deadline.getTime() || !hasGuestAnswer;
}
