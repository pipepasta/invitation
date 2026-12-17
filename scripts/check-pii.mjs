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
// The private words (names, initials, venue, date) come from the content file in INVITATION_CONTENT,
// read from the environment, the untracked .env, or else .remember/content/invitation.yaml. With --staged or --tracked and no content file, only the name check is
// skipped, and it says so.
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'yaml';

const PRIVATE_CONTENT = '.remember/content/invitation.yaml';
const DEFAULT_DIRS = ['.cloudflare/output/v1/workers/default/assets', 'dist/client'];
// Secrets, the private notes, and data files that would hold guest rows.
const NEVER_COMMIT = [/^\.env(\..*)?$/, /(^|\/)\.remember\//, /\.(sqlite3?|db|xlsx?|numbers)$/i];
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
  const line = (existsSync('.env') ? readFileSync('.env', 'utf8') : '')
    .split('\n')
    .find((l) => l.startsWith('INVITATION_CONTENT='));
  return (
    line
      ?.slice('INVITATION_CONTENT='.length)
      .trim()
      .replace(/^["']|["']$/g, '') ||
    // The decided home of the private content file; absent in CI, where this check then says it skipped.
    (existsSync(PRIVATE_CONTENT) ? PRIVATE_CONTENT : undefined)
  );
}

/** The private words a content file holds: the couple's names and initials, the venue, the wedding date. */
function privatePatterns(file) {
  const { couple, event, venue } = parse(readFileSync(file, 'utf8'));
  const names = [couple.groom.ja, couple.groom.en, couple.bride.ja, couple.bride.en];
  const words = [...names.flatMap((n) => [n, ...n.split(/\s+/)]), couple.monogram];
  if (venue) {
    const postal = String(venue.postalCode ?? '');
    // The address up to its town: the block numbers alone say little, the town says where.
    const town = String(venue.address ?? '').replace(/[\d０-９\-－ー丁目番地号\s]+$/u, '');
    words.push(venue.nameJa, venue.nameEn, venue.tel, postal, postal.replace('-', ''), town);
  }
  if (event?.date) {
    const date = event.date instanceof Date ? event.date.toISOString().slice(0, 10) : String(event.date);
    const [y, m, d] = date.split('-');
    words.push(date, `${y}/${m}/${d}`, `${y}年${Number(m)}月${Number(d)}日`);
  }
  const terms = [...new Set(words.filter(Boolean).map(String))].filter((t) => t.length >= 2);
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
const patterns = content ? privatePatterns(content) : [];
const files = filesToCheck();
// In a binary file (an image, a database) a short ASCII term such as the initials can turn up in the
// bytes by chance, so only that kind of term is skipped there. Every other check still runs on it.
const isShortAscii = (term) => term.length <= 3 && /^[\x20-\x7e]+$/.test(term);

const hits = files.flatMap(([path, text]) => [
  ...(inRepo && NEVER_COMMIT.some((rule) => rule.test(path)) ? [`${path}: this file never belongs in git`] : []),
  ...patterns
    .filter(({ term }) => !(text.includes('\u0000') && isShortAscii(term)))
    .filter(({ regex }) => regex.test(text))
    .map(({ term }) => `${path}: ${term}`),
  ...(inRepo
    ? [...text.matchAll(EMAIL)]
        .map(([address]) => address)
        .filter((address) => !RESERVED_DOMAIN.test(address.split('@')[1]) && !OWN_SENDERS.has(address.toLowerCase()))
        .map((address) => `${path}: email address ${address}`)
    : []),
]);

if (hits.length > 0) fail(`private data found:\n${hits.join('\n')}`);
const scope = `${mode} files`;
const nameNote = content
  ? `names, venue and date from ${content}`
  : 'names, venue and date not checked (no content file)';
console.log(`check-pii: ${files.length} ${scope} clean; ${nameNote}${inRepo ? ', email addresses' : ''}.`);
