import { defineMiddleware } from 'void';

const PORTRAIT = /^\/i\/[^/]+\/portraits\//;

/**
 * Browsers keep nothing but the files whose names change with their content: those under /assets/, and the
 * couple's portraits, which only the guest's own browser may keep.
 * This is not in void.config.ts because rules there ignore the status: a 404 for an asset that a
 * deploy has not finished spreading would stay in the browser for a year.
 */
export default defineMiddleware(async (c, next) => {
  await next();
  const found = c.res.ok || c.res.status === 304;
  const keep =
    (found && c.req.path.startsWith('/assets/') && 'public, max-age=31536000, immutable') ||
    (found && PORTRAIT.test(c.req.path) && 'private, max-age=31536000, immutable');
  c.header('Cache-Control', keep || 'private, no-store');
});
