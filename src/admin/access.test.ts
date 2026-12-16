import { Hono, type MiddlewareHandler } from 'hono';
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT, type JWTPayload } from 'jose';
import { beforeAll, describe, expect, it } from 'vitest';
import { accessGuard } from './access';

const env = { ACCESS_TEAM_DOMAIN: 'team.cloudflareaccess.test', ACCESS_AUD: 'test-audience' };
const issuer = `https://${env.ACCESS_TEAM_DOMAIN}`;

type Key = Awaited<ReturnType<typeof generateKeyPair>>['privateKey'];
let teamKey: Key;
let otherKey: Key;
let app: Hono;

beforeAll(async () => {
  const team = await generateKeyPair('RS256');
  teamKey = team.privateKey;
  otherKey = (await generateKeyPair('RS256')).privateKey;
  const jwks = { keys: [{ ...(await exportJWK(team.publicKey)), kid: 'team', alg: 'RS256' }] };
  app = new Hono();
  app.use(accessGuard(() => createLocalJWKSet(jwks)) as unknown as MiddlewareHandler);
  app.get('/admin', (c) => c.text(String(c.get('adminEmail' as never))));
});

function sign(claims: JWTPayload, { key = teamKey, expiresIn = '1h' }: { key?: Key; expiresIn?: string } = {}) {
  return new SignJWT({ email: 'admin-one', iss: issuer, aud: env.ACCESS_AUD, ...claims })
    .setProtectedHeader({ alg: 'RS256', kid: 'team' })
    .setIssuedAt()
    .setExpirationTime(expiresIn)
    .sign(key);
}

function get(token?: string) {
  const headers: Record<string, string> = token ? { 'Cf-Access-Jwt-Assertion': token } : {};
  return app.request('/admin', { headers }, env);
}

describe('accessGuard', () => {
  it('rejects a request without the Access header', async () => {
    expect((await get()).status).toBe(403);
  });

  it('rejects a token that is not a JWT', async () => {
    expect((await get('not-a-jwt')).status).toBe(403);
  });

  it.each([
    ['signed by another key', () => sign({}, { key: otherKey })],
    ['for another application', () => sign({ aud: 'other-audience' })],
    ['from another team', () => sign({ iss: 'https://other.cloudflareaccess.test' })],
    ['that has expired', () => sign({}, { expiresIn: '-1m' })],
    ['without an email', () => sign({ email: undefined })],
  ])('rejects a token %s', async (_, token) => {
    expect((await get(await token())).status).toBe(403);
  });

  it('passes a valid token through with its email', async () => {
    const response = await get(await sign({}));

    expect(response.status).toBe(200);
    expect(await response.text()).toBe('admin-one');
  });
});
