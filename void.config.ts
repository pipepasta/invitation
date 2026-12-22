import { defineConfig } from 'void/config';

const targets = {
  stg: {
    worker: 'invitation-stg',
    host: 'invite-stg.pipepasta.com',
    accessTeamDomain: 'dawn-smoke-9a16.cloudflareaccess.com',
    accessAud: 'b41959021bce47302a6062c805d1035a2251f5182a838f423693fd7d67d1c7d5',
    emailFrom: 'RSVP STG <notify@invite-stg.pipepasta.com>',
    subjectPrefix: '[STG] ',
  },
  production: {
    worker: 'invitation',
    host: 'invite.pipepasta.com',
    accessTeamDomain: 'dawn-smoke-9a16.cloudflareaccess.com',
    accessAud: '1520975fa0baea8efb079dc7a88f91415cae7a6061680e91e8b8dd9a9eaa11fe',
    emailFrom: 'RSVP <notify@invite.pipepasta.com>',
    subjectPrefix: '',
  },
};

// Unset means local work (dev server, tests, db generate). A deploy must name its target so the
// right lock is swapped in; scripts/void.sh does both.
if (!process.env.RSVP_TARGET && process.argv.includes('deploy')) {
  throw new Error('Deploy with scripts/void.sh <stg|production> deploy ..., which sets RSVP_TARGET and its lock.');
}
const targetName = process.env.RSVP_TARGET ?? 'stg';
if (!Object.hasOwn(targets, targetName)) {
  throw new Error(`Unknown RSVP_TARGET "${targetName}". Use one of: ${Object.keys(targets).join(', ')}.`);
}
const target = targets[targetName as keyof typeof targets];
if (!target.accessTeamDomain || !target.accessAud) {
  throw new Error(
    `RSVP_TARGET=${targetName} has no Cloudflare Access team domain or audience. Fill them in void.config.ts first.`,
  );
}

export default defineConfig({
  email: { from: target.emailFrom },
  routing: {
    isr: false,
    headers: {
      '/*': ['X-Robots-Tag: noindex, nofollow', 'Referrer-Policy: no-referrer', 'Cache-Control: private, no-store'],
      // Vite names everything under /assets/ by content hash, so a URL never changes meaning. The last match wins.
      '/assets/*': ['Cache-Control: public, max-age=31536000, immutable'],
    },
  },
  worker: {
    compatibility_date: '2026-03-24',
    vars: {
      ACCESS_TEAM_DOMAIN: target.accessTeamDomain,
      ACCESS_AUD: target.accessAud,
      NOTIFY_SUBJECT_PREFIX: target.subjectPrefix,
    },
  },
  cloudflare: {
    account_id: 'c59ca92db477a1c3a3ba2c958769e1be',
    name: target.worker,
    workers_dev: false,
    preview_urls: false,
    routes: [{ pattern: target.host, custom_domain: true }],
  },
});
