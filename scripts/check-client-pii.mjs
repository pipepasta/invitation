// Fails when a name of the couple from the content file appears in the built client assets.
// usage: INVITATION_CONTENT=<content.yaml> node scripts/check-client-pii.mjs [client dir ...]
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'yaml';

const DEFAULT_DIRS = ['.cloudflare/output/v1/workers/default/assets', 'dist/client'];

const contentFile = process.env.INVITATION_CONTENT;
if (!contentFile) {
  console.error('check-client-pii: set INVITATION_CONTENT to the content file the build used.');
  process.exit(1);
}
const { couple } = parse(readFileSync(contentFile, 'utf8'));
const names = [couple.groom.ja, couple.groom.en, couple.bride.ja, couple.bride.en];
const terms = [...new Set(names.flatMap((n) => [n, ...n.split(/\s+/)]))].filter((t) => t.length >= 2);

const escapeRegExp = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const unicodeEscaped = (s) =>
  s
    .split('')
    .map((unit) => `\\u${unit.charCodeAt(0).toString(16).padStart(4, '0')}`)
    .join('');
const patterns = terms.map((term) =>
  /^[\x20-\x7e]+$/.test(term)
    ? { term, regex: new RegExp(`\\b${escapeRegExp(term)}\\b`, 'i') }
    : { term, regex: new RegExp(`${escapeRegExp(term)}|${escapeRegExp(unicodeEscaped(term))}`, 'i') },
);

const dirs = process.argv.length > 2 ? process.argv.slice(2) : DEFAULT_DIRS.filter((d) => existsSync(d));
if (dirs.length === 0) {
  console.error(`check-client-pii: no client output found in ${DEFAULT_DIRS.join(' or ')}. Build first.`);
  process.exit(1);
}

const files = dirs.flatMap((dir) =>
  readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name)),
);
const hits = files.flatMap((file) => {
  const text = readFileSync(file, 'utf8');
  return patterns.filter(({ regex }) => regex.test(text)).map(({ term }) => `${file}: ${term}`);
});

if (hits.length > 0) {
  console.error(`check-client-pii: names from ${contentFile} found in client assets:\n${hits.join('\n')}`);
  process.exit(1);
}
console.log(`check-client-pii: no names from ${contentFile} in ${files.length} client files.`);
