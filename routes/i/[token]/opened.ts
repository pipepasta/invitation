import { invitations } from '@schema';
import { defineHandler } from 'void';
import { and, db, eq, isNull } from 'void/db';

// The guest screen sends this with navigator.sendBeacon when the seal is tapped. Only the first
// tap sets opened_at; a GET of the page never does, so link preview crawlers leave it empty.
export const POST = defineHandler(async (c) => {
  const live = and(eq(invitations.token, c.req.param('token') ?? ''), isNull(invitations.archivedAt));
  const [found] = await db.select({ id: invitations.id }).from(invitations).where(live);
  if (!found) return c.notFound();
  await db
    .update(invitations)
    .set({ openedAt: new Date() })
    .where(and(eq(invitations.id, found.id), isNull(invitations.openedAt)));
  return c.body(null, 204);
});
