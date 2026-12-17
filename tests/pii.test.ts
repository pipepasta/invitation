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

  it("refuses the venue's postal code (with or without its hyphen), its town and the wedding date", () => {
    const content = join(mkdtempSync(join(tmpdir(), 'content-')), 'content.yaml');
    writeFileSync(
      content,
      [
        'couple: { groom: { ja: 仮野 太郎, en: Taro Kano }, bride: { ja: 仮野 花子, en: Hanako Kano }, monogram: T&H }',
        'event: { date: 2099-03-04 }',
        'venue: { nameJa: 見本聖堂, nameEn: Mihon Hall, postalCode: 123-4567, address: 架空県見本市見本町9-8, tel: 000-1111-2222 }',
      ].join('\n'),
    );
    const dir = repoWithStaged({
      'a.ts': 'const zip = "1234567";',
      'b.ts': '// 〒123-4567 架空県見本市見本町',
      'c.md': '2099年3月4日',
      'd.ts': 'const ok = "架空県見本市";',
    });

    const { status, output } = checkStaged(dir, { INVITATION_CONTENT: content });

    expect(status).not.toBe(0);
    expect(output).toContain('a.ts: 1234567');
    expect(output).toContain('b.ts: 123-4567');
    expect(output).toContain('b.ts: 架空県見本市見本町');
    expect(output).toContain('c.md: 2099年3月4日');
    expect(output).not.toContain('d.ts');
  });

  it('refuses a binary file under .remember/ and data files, whatever they hold', () => {
    const dir = repoWithStaged({
      '.remember/content/seal.webp': 'RIFF\u0000\u0000WEBP',
      'guests.sqlite': 'SQLite format 3\u0000',
      'roster.xlsx': 'PK\u0003\u0004',
    });

    const { status, output } = checkStaged(dir);

    expect(status).not.toBe(0);
    expect(output).toContain('.remember/content/seal.webp: this file never belongs in git');
    expect(output).toContain('guests.sqlite: this file never belongs in git');
    expect(output).toContain('roster.xlsx: this file never belongs in git');
  });

  it("still finds a name inside a binary file, but not initials that turn up in an image's bytes", () => {
    const dir = repoWithStaged({
      'dump.bin': `\u0000\u0001${couple.groom.ja}\u0000`,
      'photo.jpg': `\u0000\u00ff${couple.monogram}\u0000`,
    });

    const { status, output } = checkStaged(dir, { INVITATION_CONTENT: exampleContent });

    expect(status).not.toBe(0);
    expect(output).toContain(`dump.bin: ${couple.groom.ja}`);
    expect(output).not.toContain('photo.jpg');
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
    expect(output).toContain('names, venue and date not checked (no content file)');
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
