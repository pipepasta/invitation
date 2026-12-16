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

`npm install` also installs the git hooks (lefthook). Before a commit they run Biome on the staged files, the type check, and `scripts/check-pii.mjs --staged`, which refuses email addresses, `.env` and `.remember/` files, and the couple's names when `INVITATION_CONTENT` is set in the environment or in `.env`. Before a push they run the tests. CI (`.github/workflows/ci.yml`) runs the same checks on every pull request and on `main`, with `--tracked` in place of `--staged`, because hooks can be skipped.

The invitation text lives in a private YAML file outside this repository, and so does the wax seal image, which carries the couple's initials. The YAML names the seal file in `assets.seal`, relative to itself; the build copies it into the client assets under a hashed name. `content.example.yaml` and `content.example.seal.webp` are dummies for the dev server and tests. A build needs the YAML's path and the reply deadline:

```sh
INVITATION_CONTENT=path/to/content.yaml RSVP_DEADLINE=YYYY-MM-DD RSVP_TARGET=stg mise exec -- npm run build
```

The build fails without them, and fails when the couple's names show up in the client assets.

## Deploy targets

`stg` and `production` are separate Workers with separate D1 databases. Each keeps its own lock in `locks/<target>.json`. Run every `void` command that touches Cloudflare through the script, which swaps that lock in:

```sh
INVITATION_CONTENT=... RSVP_DEADLINE=... scripts/void.sh stg deploy --platform cloudflare --require-email
```

Commit `locks/<target>.json` after it changes.
