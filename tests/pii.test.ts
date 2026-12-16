import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';

const script = fileURLToPath(new URL('../scripts/check-pii.mjs', import.meta.url));
const exampleContent = fileURLToPath(new URL('../content.example.yaml', import.meta.url));
const { couple } = parse(readFileSync(exampleContent, 'utf8'));
// Built at run time so this file does not trip the check it tests.
const realLookingAddress = ['someone', 'mail-provider.jp'].join('@');

function write(dir: string, files: Record<string, string>) {
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), text);
  }
}

function repoWithStaged(files: Record<string, string>) {
  const dir = mkdtempSync(join(tmpdir(), 'check-pii-'));
  execFileSync('git', ['init', '-q'], { cwd: dir });
  write(dir, files);
  execFileSync('git', ['add', '--force', '.'], { cwd: dir });
  return dir;
}

function check(flag: '--staged' | '--tracked', dir: string, env: Record<string, string> = {}) {
  const result = spawnSync(process.execPath, [script, flag], {
    cwd: dir,
    env: { PATH: process.env.PATH ?? '', HOME: process.env.HOME ?? '', ...env },
    encoding: 'utf8',
  });
  return { status: result.status, output: result.stdout + result.stderr };
}
const checkStaged = (dir: string, env: Record<string, string> = {}) => check('--staged', dir, env);

describe('check-pii --staged', () => {
  it('passes clean files and addresses on reserved example domains', () => {
    const dir = repoWithStaged({ 'src/a.ts': 'const to = "admin@example.com"; const cc = "ops@stg.test";' });

    const { status, output } = checkStaged(dir, { INVITATION_CONTENT: exampleContent });

    expect(status, output).toBe(0);
  });

  it("passes the app's own notification senders", () => {
    const dir = repoWithStaged({
      'void.config.ts':
        "from: 'RSVP <notify@invite.pipepasta.com>'; from: 'RSVP STG <notify@invite-stg.pipepasta.com>'",
    });

    const { status, output } = checkStaged(dir);

    expect(status, output).toBe(0);
  });

  it("refuses another address on the app's own domain", () => {
    const other = ['someone', 'invite.pipepasta.com'].join('@');
    const dir = repoWithStaged({ 'src/a.ts': `const to = "${other}";` });

    const { status, output } = checkStaged(dir);

    expect(status).not.toBe(0);
    expect(output).toContain(`src/a.ts: email address ${other}`);
  });

  it('refuses a staged email address on a real domain', () => {
    const dir = repoWithStaged({ 'src/a.ts': `const to = "${realLookingAddress}";` });

    const { status, output } = checkStaged(dir);

    expect(status).not.toBe(0);
    expect(output).toContain(`src/a.ts: email address ${realLookingAddress}`);
  });

  it.each(['.env', '.env.production', '.remember/rsvp/notes.md', 'docs/.remember/x.md'])(
    'refuses to commit %s',
    (path) => {
      const dir = repoWithStaged({ [path]: 'nothing private in here' });

      const { status, output } = checkStaged(dir);

      expect(status).not.toBe(0);
      expect(output).toContain(`${path}: this file never belongs in git`);
    },
  );

  it("refuses the couple's names from the content file", () => {
    const dir = repoWithStaged({ 'README.md': `# ${couple.groom.ja}` });

    const { status, output } = checkStaged(dir, { INVITATION_CONTENT: exampleContent });

    expect(status).not.toBe(0);
    expect(output).toContain(`README.md: ${couple.groom.ja}`);
  });

  it('reads the content file path from the untracked .env', () => {
    const dir = repoWithStaged({ 'README.md': `# ${couple.bride.ja}` });
    write(dir, { '.env': `INVITATION_CONTENT="${exampleContent}"\n` });

    const { status, output } = checkStaged(dir);

    expect(status).not.toBe(0);
    expect(output).toContain(`README.md: ${couple.bride.ja}`);
  });

  it('says so when it cannot check names', () => {
    const dir = repoWithStaged({ 'README.md': `# ${couple.groom.ja}` });

    const { status, output } = checkStaged(dir);

    expect(status, output).toBe(0);
    expect(output).toContain('names not checked (no INVITATION_CONTENT)');
  });

  it('checks what will be committed, not the working copy', () => {
    const dir = repoWithStaged({ 'src/a.ts': 'const ok = true;' });
    write(dir, { 'src/a.ts': `const to = "${realLookingAddress}";` });

    const { status, output } = checkStaged(dir);

    expect(status, output).toBe(0);
  });
});

describe('check-pii --tracked', () => {
  it('refuses an email address in a committed file', () => {
    const dir = repoWithStaged({ 'src/a.ts': `const to = "${realLookingAddress}";` });
    execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-qm', 'x'], { cwd: dir });

    const { status, output } = check('--tracked', dir);

    expect(status).not.toBe(0);
    expect(output).toContain(`src/a.ts: email address ${realLookingAddress}`);
  });

  it('ignores files git does not track', () => {
    const dir = repoWithStaged({ 'src/a.ts': 'const ok = true;' });
    write(dir, { 'notes.txt': `ask ${realLookingAddress}`, '.env': 'INVITATION_CONTENT=nowhere.yaml\n' });

    const { status, output } = check('--tracked', dir, { INVITATION_CONTENT: exampleContent });

    expect(status, output).toBe(0);
  });
});
