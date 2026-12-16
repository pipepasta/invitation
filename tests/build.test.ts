import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const root = fileURLToPath(new URL('..', import.meta.url));
const viteBin = fileURLToPath(new URL('../node_modules/vite/bin/vite.js', import.meta.url));
const exampleEnv = { INVITATION_CONTENT: 'content.example.yaml', RSVP_DEADLINE: '2098-12-01' };
const workerBundle = join(root, '.cloudflare/output/v1/workers/default/bundle');

function viteBuild(env: Record<string, string>, ...args: string[]) {
  const inherited = Object.fromEntries(
    Object.entries(process.env).filter(
      ([key]) => !['NODE_ENV', 'INVITATION_CONTENT', 'RSVP_DEADLINE'].includes(key) && !key.startsWith('VITEST'),
    ),
  );
  const result = spawnSync(process.execPath, [viteBin, 'build', ...args], {
    cwd: root,
    env: { ...inherited, RSVP_TARGET: 'stg', ...env },
    encoding: 'utf8',
  });
  return { status: result.status, output: result.stdout + result.stderr };
}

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
    const { status, output } = viteBuild(exampleEnv, '--config', 'tests/fixtures/client-imports-content.vite.config.ts');

    expect(status, output).not.toBe(0);
    expect(output).toContain('virtual:invitation-content holds private content');
  });

  it('succeeds with the content file and deadline set, without the dev sign-in bypass', () => {
    const { status, output } = viteBuild(exampleEnv);

    expect(status, output).toBe(0);
    const files = readdirSync(workerBundle, { recursive: true, withFileTypes: true }).filter((f) => f.isFile());
    const code = files.map((f) => readFileSync(join(f.parentPath, f.name), 'utf8')).join('\n');
    expect(code).toContain('Cf-Access-Jwt-Assertion');
    expect(code).not.toContain('local-dev');
  });
});
