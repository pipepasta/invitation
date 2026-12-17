import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { vi } from 'vitest';
import { createTestEnv, type TestEnv } from 'void/testing';
// The Worker entry Void generates imports env.ts, which registers the schema that parses NOTIFY_TO.
import '../env';

export const ORIGIN = 'https://invite.example.com';
export const ADMIN_EMAIL = 'admin@example.com';
export const NOTIFY_TO = ['groom@example.com', 'bride@example.com'];
const access = { ACCESS_TEAM_DOMAIN: 'team.cloudflareaccess.test', ACCESS_AUD: 'test-audience' };
const notify = {
  NOTIFY_TO: NOTIFY_TO.join(', '),
  NOTIFY_SUBJECT_PREFIX: '[STG] ',
  // What Void sets from email.from in void.config.ts on a configured deploy.
  __VOID_EMAIL_FROM: 'RSVP STG <notify@invite-stg.pipepasta.com>',
};

/**
 * The whole app, as Void builds it from routes/, over local D1, with Cloudflare Access in front:
 * the dev sign-in bypass is off and Access's key set is served from a key made here.
 */
export async function startAdminApp() {
  vi.stubEnv('DEV', false);
  const { privateKey, publicKey } = await generateKeyPair('RS256');
  const jwks = { keys: [{ ...(await exportJWK(publicKey)), kid: 'k', alg: 'RS256' }] };
  vi.stubGlobal('fetch', async (url: string | URL) => {
    if (String(url) === `https://${access.ACCESS_TEAM_DOMAIN}/cdn-cgi/access/certs`) return Response.json(jwks);
    throw new Error(`Unexpected fetch: ${url}`);
  });
  const jwt = await new SignJWT({ email: ADMIN_EMAIL })
    .setProtectedHeader({ alg: 'RS256', kid: 'k' })
    .setIssuer(`https://${access.ACCESS_TEAM_DOMAIN}`)
    .setAudience(access.ACCESS_AUD)
    // Far ahead, so admin requests still pass when a test sets the clock after the reply deadline.
    .setExpirationTime('200y')
    .sign(privateKey);
  const t: TestEnv = await createTestEnv({ vars: { ...access, ...notify } });
  const pending: Promise<unknown>[] = [];
  const executionContext = {
    waitUntil: (work: Promise<unknown>) => void pending.push(work),
    passThroughOnException() {},
    props: {},
  };
  /** Waits for the work responses handed to waitUntil, as the Worker runtime would after responding. */
  const settle = async () => {
    await Promise.all(pending.splice(0));
  };
  const { default: app } = await import('virtual:void-routes');

  async function request(path: string, init: RequestInit = {}, { signedIn = true } = {}) {
    const headers = new Headers(init.headers);
    if (signedIn) headers.set('Cf-Access-Jwt-Assertion', jwt);
    return t.run(() => app.request(`${ORIGIN}${path}`, { ...init, headers }, t.env, executionContext));
  }

  /** Submits a form the way a browser on this site does. */
  function post(path: string, fields: Record<string, string>, { origin = ORIGIN } = {}) {
    return request(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Origin: origin },
      body: new URLSearchParams(fields),
    });
  }

  /** Reads a page and the fields of its form as a browser would submit them. */
  async function open(path: string) {
    const response = await request(path);
    const html = await response.text();
    return { response, html, form: formFields(html) };
  }

  async function query<T>(sql: string): Promise<T[]> {
    const db = t.env.DB as D1Database;
    return (await db.prepare(sql).all<T>()).results;
  }

  return { t, request, post, open, query, settle };
}

/** Reads back the text of an attribute or element as the page escaped it. */
export const decode = (s: string) =>
  s
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');

/**
 * The named fields of a form on the page, with their drawn values, as a browser would send them: the
 * form that posts to `action`; else the first form that posts back to the page itself (no action); else
 * the page's first form.
 */
export function formFields(html: string, action?: string): Record<string, string> {
  const forms = html.match(/<form[\s\S]*?<\/form>/g) ?? [];
  const form =
    (action
      ? forms.find((f) => f.startsWith(`<form method="post" action="${action}"`))
      : (forms.find((f) => !/^<form[^>]*\saction=/.test(f)) ?? forms[0])) ?? '';
  const fields: Record<string, string> = {};
  for (const [, attrs = ''] of form.matchAll(/<input([^>]*)>/g)) {
    const name = /name="([^"]*)"/.exec(attrs)?.[1];
    // A radio button or checkbox is sent only when it is checked.
    if (/type="(radio|checkbox)"/.test(attrs) && !/\schecked/.test(attrs)) continue;
    if (name) fields[name] = decode(/value="([^"]*)"/.exec(attrs)?.[1] ?? '');
  }
  for (const [, name, options] of form.matchAll(/<select name="([^"]*)"[^>]*>([\s\S]*?)<\/select>/g)) {
    const selected =
      /<option value="([^"]*)" selected/.exec(options ?? '') ?? /<option value="([^"]*)"/.exec(options ?? '');
    if (name && selected?.[1]) fields[name] = selected[1];
  }
  for (const [, name, text] of form.matchAll(/<textarea name="([^"]*)"[^>]*>([\s\S]*?)<\/textarea>/g)) {
    if (name) fields[name] = decode(text ?? '');
  }
  return fields;
}
