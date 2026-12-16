import { defineMiddleware } from 'void';
import { accessGuard, remoteKeySet } from '../../src/admin/access';

const guard = accessGuard(remoteKeySet);

// The dev server has no Access in front of it; production builds drop this branch entirely.
export default defineMiddleware((c, next) => {
  if (import.meta.env.DEV) {
    c.set('adminEmail', 'local-dev');
    return next();
  }
  return guard(c, next);
});
