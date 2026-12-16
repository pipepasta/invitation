import { createRemoteJWKSet, type JWTVerifyGetKey, jwtVerify } from 'jose';
import { defineMiddleware } from 'void';

declare module 'void' {
  interface CloudBindings {
    ACCESS_TEAM_DOMAIN: string;
    ACCESS_AUD: string;
  }
  interface CloudContextVariables {
    adminEmail: string;
  }
}

export type KeySet = (teamDomain: string) => JWTVerifyGetKey;

export const remoteKeySet: KeySet = (teamDomain) =>
  createRemoteJWKSet(new URL(`https://${teamDomain}/cdn-cgi/access/certs`));

/**
 * Admits a request only with a valid Cloudflare Access JWT (team key, issuer, audience, expiry)
 * and puts its email in `adminEmail`. Everything else gets 403.
 */
export function accessGuard(keySet: KeySet) {
  let keys: JWTVerifyGetKey | undefined;
  return defineMiddleware(async (c, next) => {
    const { ACCESS_TEAM_DOMAIN: teamDomain, ACCESS_AUD: audience } = c.env;
    if (!teamDomain || !audience) return c.text('Cloudflare Access is not configured', 500);
    const token = c.req.header('Cf-Access-Jwt-Assertion');
    if (!token) return c.text('Forbidden', 403);
    keys ??= keySet(teamDomain);
    let email: unknown;
    try {
      const { payload } = await jwtVerify(token, keys, {
        issuer: `https://${teamDomain}`,
        audience,
        algorithms: ['RS256'],
      });
      email = payload.email;
    } catch {
      return c.text('Forbidden', 403);
    }
    if (typeof email !== 'string' || email === '') return c.text('Forbidden', 403);
    c.set('adminEmail', email);
    return next();
  });
}
