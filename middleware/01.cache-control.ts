import { defineMiddleware } from 'void';

/**
 * Browsers keep nothing but the files under /assets/, whose names change with their content.
 * This is not in void.config.ts because rules there ignore the status: a 404 for an asset that a
 * deploy has not finished spreading would stay in the browser for a year.
 */
export default defineMiddleware(async (c, next) => {
  await next();
  const keep = c.req.path.startsWith('/assets/') && (c.res.ok || c.res.status === 304);
  c.header('Cache-Control', keep ? 'public, max-age=31536000, immutable' : 'private, no-store');
});
