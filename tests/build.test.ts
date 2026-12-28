import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';

const root = fileURLToPath(new URL('..', import.meta.url));
const viteBin = fileURLToPath(new URL('../node_modules/vite/bin/vite.js', import.meta.url));
const exampleEnv = { INVITATION_CONTENT: 'content.example.yaml', RSVP_DEADLINE: '2098-12-01' };
const workerBundle = join(root, '.cloudflare/output/v1/workers/default/bundle');
const clientAssets = join(root, '.cloudflare/output/v1/workers/default/assets');
const filesIn = (dir: string) =>
  readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((f) => f.isFile())
    .map((f) => join(f.parentPath, f.name));

function run(command: string, args: string[], env: Record<string, string>) {
  const inherited = Object.fromEntries(
    Object.entries(process.env).filter(
      ([key]) => !['NODE_ENV', 'INVITATION_CONTENT', 'RSVP_DEADLINE'].includes(key) && !key.startsWith('VITEST'),
    ),
  );
  const result = spawnSync(command, args, {
    cwd: root,
    env: { ...inherited, RSVP_TARGET: 'stg', ...env },
    encoding: 'utf8',
  });
  return { status: result.status, output: result.stdout + result.stderr };
}

const viteBuild = (env: Record<string, string>, ...args: string[]) =>
  run(process.execPath, [viteBin, 'build', ...args], env);
const checkClientPii = (dir: string) =>
  run(process.execPath, ['scripts/check-pii.mjs', dir], { INVITATION_CONTENT: exampleEnv.INVITATION_CONTENT });

describe('build', { timeout: 120_000 }, () => {
  it.each([
    ['both are missing', {}],
    ['RSVP_DEADLINE is missing', { INVITATION_CONTENT: exampleEnv.INVITATION_CONTENT }],
    ['INVITATION_CONTENT is missing', { RSVP_DEADLINE: exampleEnv.RSVP_DEADLINE }],
  ])('fails when %s', (_, env) => {
    const { status, output } = viteBuild(env);

    expect(status, output).not.toBe(0);
    expect(output).toContain('Set INVITATION_CONTENT (path to the content YAML) and RSVP_DEADLINE (YYYY-MM-DD)');
  });

  it('fails when client code imports the content module', () => {
    const { status, output } = viteBuild(
      exampleEnv,
      '--config',
      'tests/fixtures/client-imports-content.vite.config.ts',
    );

    expect(status, output).not.toBe(0);
    expect(output).toContain('virtual:invitation-content holds private content');
  });

  it('succeeds with the content file and deadline set, without the dev sign-in bypass', () => {
    const { status, output } = viteBuild(exampleEnv);

    expect(status, output).toBe(0);
    const code = filesIn(workerBundle)
      .map((f) => readFileSync(f, 'utf8'))
      .join('\n');
    expect(code).toContain('Cf-Access-Jwt-Assertion');
    expect(code).not.toContain('local-dev');
  });

  it('puts the seal from the content file in the client assets under a hashed name', () => {
    expect(viteBuild(exampleEnv).status).toBe(0);

    const seals = filesIn(clientAssets).filter((f) => /\/assets\/seal-[0-9a-f]{10}\.webp$/.test(f));
    expect(seals).toHaveLength(1);
    expect(readFileSync(seals[0] ?? '')).toEqual(readFileSync(join(root, 'content.example.seal.webp')));
  });

  it('keeps the portraits out of the client assets, which anyone can open', () => {
    expect(viteBuild(exampleEnv).status).toBe(0);
    const portraits = [1, 2, 3].map((n) => readFileSync(join(root, `content.example.portrait-${n}.webp`)));

    const emitted = filesIn(clientAssets).map((f) => readFileSync(f));

    expect(emitted.filter((file) => portraits.some((portrait) => portrait.equals(file)))).toEqual([]);
    expect(emitted.filter((file) => portraits.some((p) => file.includes(p.toString('base64').slice(0, 200))))).toEqual(
      [],
    );
  });

  it('emits every image the pages point at, under the names the server writes', () => {
    expect(viteBuild(exampleEnv).status).toBe(0);
    const server = filesIn(workerBundle)
      .filter((f) => /\.m?js$/.test(f))
      .map((f) => readFileSync(f, 'utf8'))
      .join('\n');
    const emitted = new Set(filesIn(join(clientAssets, 'assets')).map((f) => basename(f)));

    const referenced = new Set([...server.matchAll(/\/assets\/([\w-]+\.(?:webp|jpg|png|svg))/g)].map((m) => m[1]));

    expect([...referenced].filter((name) => name?.startsWith('seal-'))).toHaveLength(1);
    expect([...referenced].filter((name) => name?.endsWith('.png'))).toHaveLength(2);
    expect(referenced.size).toBeGreaterThanOrEqual(19);
    expect([...referenced].filter((name) => !emitted.has(name ?? ''))).toEqual([]);
  });

  it('keeps the content out of client code', () => {
    expect(viteBuild(exampleEnv).status).toBe(0);
    const content = parse(readFileSync(join(root, exampleEnv.INVITATION_CONTENT), 'utf8'));

    const client = filesIn(clientAssets)
      .filter((f) => /\.(js|css|html)$/.test(f))
      .map((f) => readFileSync(f, 'utf8'))
      .join('\n');
    expect(client).not.toBe('');
    for (const text of [
      'virtual:invitation-content',
      content.venue.nameJa,
      content.venue.address,
      content.greeting.paragraphs[0],
      content.notes[0].body,
      content.og.title,
    ]) {
      expect(client).not.toContain(text);
    }
  });

  it('lets browsers keep hashed assets but never pages or a missing asset', async () => {
    expect(viteBuild(exampleEnv).status).toBe(0);
    const port = await new Promise<number>((done) => {
      const probe = createServer().listen(0, () => {
        const { port } = probe.address() as { port: number };
        probe.close(() => done(port));
      });
    });
    const preview = spawn(process.execPath, [viteBin, 'preview', '--port', String(port), '--strictPort'], {
      cwd: root,
      // The Worker refuses every request until env.ts validates.
      env: { ...process.env, RSVP_TARGET: 'stg', NOTIFY_TO: 'admin@example.com' },
    });
    const get = (path: string) => fetch(`http://localhost:${port}${path}`);
    try {
      const isUp = () =>
        get('/')
          .then((res) => res.ok)
          .catch(() => false);
      for (let i = 0; i < 100 && !(await isUp()); i++) await new Promise((r) => setTimeout(r, 100));
      const [asset] = readdirSync(join(root, '.cloudflare/output/v1/workers/default/assets/assets'));

      for (const path of ['/', '/nope', '/admin']) {
        expect((await get(path)).headers.get('cache-control'), path).toBe('private, no-store');
      }
      expect((await get(`/assets/${asset}`)).headers.get('cache-control')).toBe('public, max-age=31536000, immutable');
      // Right after a deploy an asset can be missing for a moment; a browser must ask for it again.
      const missing = await get('/assets/missing-00000000.webp');
      expect(missing.status).toBe(404);
      expect(missing.headers.get('cache-control')).toBe('private, no-store');
    } finally {
      preview.kill();
    }
  });

  it('runs the client PII check after `npm run build` and passes on the real build', () => {
    const npm = join(dirname(process.execPath), 'npm');
    const { status, output } = run(npm, ['run', 'build'], exampleEnv);

    expect(status, output).toBe(0);
    expect(output).toContain('client files clean; names, venue and date from content.example.yaml');
  });

  const { couple } = parse(readFileSync(join(root, exampleEnv.INVITATION_CONTENT), 'utf8'));
  const escaped = (s: string) =>
    s
      .split('')
      .map((unit) => `\\u${unit.charCodeAt(0).toString(16).padStart(4, '0')}`)
      .join('');

  it.each([
    ["the groom's Japanese name", couple.groom.ja],
    ["the bride's given name alone, in another case", couple.bride.en.split(' ')[0].toUpperCase()],
    ['a unicode-escaped Japanese name', escaped(couple.bride.ja)],
  ])('catches %s planted in the client assets', (_, planted) => {
    const dir = mkdtempSync(join(tmpdir(), 'client-assets-'));
    writeFileSync(join(dir, 'clean.js'), 'const greeting = "ようこそ";');
    writeFileSync(join(dir, 'planted.js'), `const greeting = "${planted}";`);

    const { status, output } = checkClientPii(dir);

    expect(status, output).not.toBe(0);
    expect(output).toContain('planted.js');
    expect(output).not.toContain('clean.js');
  });
});
