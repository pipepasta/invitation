# invitation

A web-based wedding invitation with RSVP.
Guests open the invitation on their smartphones and reply with their attendance through the website.

## Status

In development. The foundation is in place: the field table and answer rules, the D1 schema, the content file loader, and the Cloudflare Access check for `/admin`.

## Development

Node is pinned in `mise.toml`; run commands through `mise exec --`.

```sh
mise exec -- npm install
mise exec -- npm run dev     # dummy content from content.example.yaml, /admin without sign-in
mise exec -- npm test
mise exec -- npm run lint    # Biome format and lint check
mise exec -- npm run format  # apply Biome's fixes
```

The Worker refuses every request until `NOTIFY_TO` is set (see [Reply notifications](#reply-notifications)). For the dev server, put a test address in the untracked `.env`, for example `NOTIFY_TO=you@example.com`. Mail sent there lands in the dev server's local inbox, whose URL it prints on start.

`npm install` also installs the git hooks (lefthook). Before a commit they run Biome on the staged files, the type check, and `scripts/check-pii.mjs --staged`, which refuses email addresses, `.env` and `.remember/` files, and the couple's names when `INVITATION_CONTENT` is set in the environment or in `.env`. Before a push they run the tests. CI (`.github/workflows/ci.yml`) runs the same checks on every pull request and on `main`, with `--tracked` in place of `--staged`, because hooks can be skipped.

The invitation text lives in a private YAML file outside this repository, and so does the wax seal image, which carries the couple's initials. The YAML names the seal file in `assets.seal`, relative to itself; the build copies it into the client assets under a hashed name. The couple's portraits, listed in `assets.portraits`, sit beside the YAML too. They go into the Worker instead, which hands them only to a live invitation; without any, the page leaves the gallery out. `content.example.yaml` and the `content.example.*.webp` images are dummies for the dev server and tests. A build needs the YAML's path and the reply deadline:

```sh
INVITATION_CONTENT=path/to/content.yaml RSVP_DEADLINE=YYYY-MM-DD RSVP_TARGET=stg mise exec -- npm run build
```

The build fails without them, and fails when the couple's names show up in the client assets.

## Deploy targets

`stg` and `production` are separate Workers with separate D1 databases. Each keeps its own lock in `locks/<target>.json`. Run every `void` command that touches Cloudflare through the script, which swaps that lock in:

```sh
INVITATION_CONTENT=... RSVP_DEADLINE=... scripts/void.sh stg deploy --platform cloudflare
```

The script adds `--require-email` to every deploy, so a target whose email setup is missing or unverified fails to deploy instead of losing notifications. Commit `locks/<target>.json` after it changes.

## Reply notifications

When a guest's reply changes at least one answer, the Worker mails the admins after it has responded to the guest. The mail names the addressee, says whether the reply is new or a change, and gives the attendance counts and a link to the invitation in `/admin`. It never carries the address, allergies, meals or message. Each guest reply records `notified_at` or `notify_error` on its change set. `/admin` marks an invitation 通知の失敗あり when a send failed or recorded nothing within 10 minutes, and the invitation page shows each reply's result.

- **Sender:** `email.from` per target in `void.config.ts`. Mail from `stg` has a `[STG] ` subject prefix.
- **Recipients:** the `NOTIFY_TO` secret, a comma-separated list of addresses (`env.ts` validates it). Each one must be a verified destination under Email Routing → Destination addresses in the Cloudflare account. The Worker has no `email/` handler and sends only to those. Set it per target:

  ```sh
  scripts/void.sh stg secret put NOTIFY_TO
  ```

- **Setup:** run `scripts/void.sh <target> email setup --platform cloudflare` once per target in an interactive terminal, then commit its lock.
