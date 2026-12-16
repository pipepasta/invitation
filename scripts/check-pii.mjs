// Fails when private data shows up where it must not.
//
// usage:
//   node scripts/check-pii.mjs [dir ...]   built client assets (default: the build output).
//                                          Looks for the couple's names; needs INVITATION_CONTENT.
//   node scripts/check-pii.mjs --staged    files staged for commit (the pre-commit hook).
//   node scripts/check-pii.mjs --tracked   every file git tracks (CI).
//                                          Both look for the couple's names, email addresses,
//                                          and files that never belong in git.
//
// The names come from the content file in INVITATION_CONTENT, read from the environment or from
// the untracked .env. With --staged or --tracked and no content file, only the name check is
// skipped, and it says so.
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'yaml';

const DEFAULT_DIRS = ['.cloudflare/output/v1/workers/default/assets', 'dist/client'];
const NEVER_COMMIT = [/^\.env(\..*)?$/, /(^|\/)\.remember\//];
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g;
// Domains reserved for documentation and tests (RFC 2606, RFC 6761).
const RESERVED_DOMAIN = /(^|\.)(example\.(com|net|org)|example|test|invalid|localhost)$/i;
// The app's own notification senders: public by design, in void.config.ts and in each target's lock.
const OWN_SENDERS = new Set(['notify@invite.pipepasta.com', 'notify@invite-stg.pipepasta.com']);

const mode = { '--staged': 'staged', '--tracked': 'tracked' }[process.argv[2]] ?? 'client';
const inRepo = mode !== 'client';
const fail = (message) => {
  console.error(`check-pii: ${message}`);
  process.exit(1);
};

function contentFile() {
  if (process.env.INVITATION_CONTENT) return process.env.INVITATION_CONTENT;
  if (!existsSync('.env')) return undefined;
  const line = readFileSync('.env', 'utf8')
    .split('\n')
    .find((l) => l.startsWith('INVITATION_CONTENT='));
  return (
    line
      ?.slice('INVITATION_CONTENT='.length)
      .trim()
      .replace(/^["']|["']$/g, '') || undefined
  );
}

function namePatterns(file) {
  const { couple } = parse(readFileSync(file, 'utf8'));
  const names = [couple.groom.ja, couple.groom.en, couple.bride.ja, couple.bride.en];
  const terms = [...new Set(names.flatMap((n) => [n, ...n.split(/\s+/)]))].filter((t) => t.length >= 2);
  const escapeRegExp = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const unicodeEscaped = (s) =>
    s
      .split('')
      .map((unit) => `\\u${unit.charCodeAt(0).toString(16).padStart(4, '0')}`)
      .join('');
  return terms.map((term) =>
    /^[\x20-\x7e]+$/.test(term)
      ? { term, regex: new RegExp(`\\b${escapeRegExp(term)}\\b`, 'i') }
      : { term, regex: new RegExp(`${escapeRegExp(term)}|${escapeRegExp(unicodeEscaped(term))}`, 'i') },
  );
}

/** [path, text] for each file to check. Staged files are read from the index, as they will be committed. */
function filesToCheck() {
  if (mode === 'tracked') {
    const out = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8' });
    return out
      .split('\0')
      .filter(Boolean)
      .map((path) => [path, readFileSync(path, 'utf8')]);
  }
  if (mode === 'staged') {
    const out = execFileSync('git', ['diff', '--cached', '--name-only', '--diff-filter=ACMR', '-z'], {
      encoding: 'utf8',
    });
    return out
      .split('\0')
      .filter(Boolean)
      .map((path) => [path, execFileSync('git', ['show', `:${path}`], { encoding: 'utf8', maxBuffer: 1 << 28 })]);
  }
  const dirs = process.argv.length > 2 ? process.argv.slice(2) : DEFAULT_DIRS.filter((d) => existsSync(d));
  if (dirs.length === 0) fail(`no client output found in ${DEFAULT_DIRS.join(' or ')}. Build first.`);
  return dirs.flatMap((dir) =>
    readdirSync(dir, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => join(entry.parentPath, entry.name))
      .map((path) => [path, readFileSync(path, 'utf8')]),
  );
}

const content = contentFile();
if (!content && !inRepo) fail('set INVITATION_CONTENT to the content file the build used.');
const patterns = content ? namePatterns(content) : [];
const files = filesToCheck();

const hits = files.flatMap(([path, text]) => [
  ...(inRepo && NEVER_COMMIT.some((rule) => rule.test(path)) ? [`${path}: this file never belongs in git`] : []),
  ...patterns.filter(({ regex }) => regex.test(text)).map(({ term }) => `${path}: ${term}`),
  ...(inRepo
    ? [...text.matchAll(EMAIL)]
        .map(([address]) => address)
        .filter((address) => !RESERVED_DOMAIN.test(address.split('@')[1]) && !OWN_SENDERS.has(address.toLowerCase()))
        .map((address) => `${path}: email address ${address}`)
    : []),
]);

if (hits.length > 0) fail(`private data found:\n${hits.join('\n')}`);
const scope = `${mode} files`;
const nameNote = content ? `names from ${content}` : 'names not checked (no INVITATION_CONTENT)';
console.log(`check-pii: ${files.length} ${scope} clean; ${nameNote}${inRepo ? ', email addresses' : ''}.`);
