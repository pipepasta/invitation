import { portraits } from 'virtual:invitation-content';
import { invitations } from '@schema';
import { defineHandler } from 'void';
import { and, db, eq, isNull } from 'void/db';

// A portrait of the couple. It asks for a live token, as the page does, so nobody without an invitation
// can open one. It is a route because Void sends no request for an image on to the page's own handler.
export const GET = defineHandler(async (c) => {
  const portrait = portraits.find(({ name }) => name === c.req.param('name'));
  if (!portrait) return c.notFound();
  const live = and(eq(invitations.token, c.req.param('token') ?? ''), isNull(invitations.archivedAt));
  const [found] = await db.select({ id: invitations.id }).from(invitations).where(live);
  if (!found) return c.notFound();
  const bytes = Uint8Array.from(atob(portrait.base64), (byte) => byte.charCodeAt(0));
  return c.body(bytes, 200, { 'Content-Type': portrait.type });
});
