import { csrf } from 'hono/csrf';
import { defineMiddleware } from 'void';
import { accessGuard, remoteKeySet } from '../../src/admin/access';

const guard = accessGuard(remoteKeySet);
// A form post from another site gets 403, even with the admin's Access cookie riding along.
const sameOrigin = csrf();

// The dev server has no Access in front of it; production builds drop this branch entirely.
export default defineMiddleware((c, next) => {
  if (import.meta.env.DEV) {
    c.set('adminEmail', 'local-dev');
    return sameOrigin(c, next);
  }
  return guard(c, async () => {
    await sameOrigin(c, next);
  });
});
