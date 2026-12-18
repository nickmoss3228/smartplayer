# malako (малако.рф)

## Goal
An app that helps people study English, especially listening. Stories are narrated audio
split into sentence-level parts: the learner replays any sentence, slows it down and has it
repeat, then checks themselves with quizzes and vocabulary practice. Russian speakers are the
audience, so the UI is Russian first, with English alongside.

Around that core: accounts and progress, a penguin mascot with a room and a wardrobe, bought
with three currencies (milk, cream, ice cream), and an admin panel whose Story Builder is the
only way stories are added (they live in the database, not in the repo). Selling is switched
off for now: `SHOP_ENABLED = false` in `src/config/features.ts`.

## Stack
- Frontend: React 19, TypeScript, Vite, React Router, Tailwind 4, i18next (`src/locales/en`
  and `src/locales/ru`), wavesurfer.js for the waveform, three.js via `@react-three/fiber`
  for the 3D room.
- State: Redux Toolkit holds only the player's playback state (`src/store/`). Everything else
  (auth, wallet, progress, penguin, catalog, entitlements) is a React Context in `src/context/`.
- Backend: Node.js, Express 4, PostgreSQL (Drizzle ORM, `backend/src/db/`).

## Conventions
- Use functional components only. The one exception is an error boundary, which React
  only supports as a class (`SceneBoundary` in `src/components/Mascot/Mascot.tsx`).
- Prefer async/await over .then chains
- Frontend tests live next to the source as `*.test.ts(x)`; backend HTTP tests live in `backend/test/api/*.test.js`
- Any new UI string goes into both `src/locales/en` and `src/locales/ru`.

## Commands
- `npm run dev` — start dev server
- `npm test` — frontend unit tests (Vitest)
- `cd backend && npm run test:api` — backend HTTP tests against the local Postgres (database `smartplayer_test`)
- `cd backend && npm run db:generate` / `db:migrate` — create / apply a Drizzle migration
- `npm run lint` — lint code
- `npm run build` — `tsc -b`, the Vite build, then the prerendered static pages

## Notes
- Keep API responses in camelCase
- Do not use emojis; use icons instead (react-icons is installed).

## Branches: what is where
- `origin/master` is production. Since 2026-12-18 local `master` points at it again; the
  checkout's uncommitted work sits on top of production's code. The subscriptions commit
  (`f7b1590`, with pronunciation sets and the problem landing) is parked on the local
  branch `parked/subscriptions`, and `snapshot/checkout-2026-12-18` keeps the checkout as
  it was before. Never push either branch.
- `origin/staging` has diverged from `origin/master` too (its own shop variants, an older
  landing). Never push or merge master into it.
- The main checkout nearly always holds the user's uncommitted work. To ship only Claude's
  change: build the commit in a scratch worktree on `origin/master`, push that commit, then
  cherry-pick it onto `origin/staging` in a second worktree and push that.
- The staging site only answers with an unlock cookie (every path is a 404 without it), so
  a curl 404 there proves nothing. Judge a staging deploy by its workflow run.

## Working with subagents: Opus oversees, Sonnet and Haiku do the work

Standing instruction from the user: when this session runs on Opus, hand small and
medium tasks to the two malako subagents through the Agent tool. This counts as the
user asking for subagents. Opus plans, writes the briefs, reviews and integrates the
results, and does the hard parts itself.

- `subagent_type: "malako-helper"` runs on Haiku; `"malako-worker"` runs on Sonnet.
  Their definitions set the model, so do not pass `model`.
- They live in `~/.claude/agents/` (user level), because Claude is usually launched
  from `D:/Programming/ed-tech`, which is outside this repo, and project agents are
  only found between the launch folder and the repo root.
- Do not use `general-purpose` for malako work: it has no guard. `Explore` is fine
  for read-only searches.

### Who does what
- **`malako-helper` (Haiku)**: mechanical work that is easy to check. Finding files
  and usages, reading logs, running `npm test` / `npm run build` / `npm run test:api`
  and summarising the failures, adding a key to both `src/locales/en` and
  `src/locales/ru`, renames, copy edits, one-file changes with an exact spec.
- **`malako-worker` (Sonnet)**: medium work with a clear spec. A component or endpoint
  that follows an existing pattern, writing tests, fixing a bug whose cause is already
  known, a refactor inside one area.
- **Opus, inline**: design and architecture; root-causing a bug nobody understands
  yet; anything touching auth, payments, access control (`accessFor`) or sessions;
  DB migrations; everything that reaches staging or production (git push, the VM,
  buckets, the remote databases); design and UX calls the user should see; reviewing
  all delegated work; talking to the user.

Do it inline when writing the brief would take longer than making the change (a
one-line fix in a file already open), or when the task leans on context from this
conversation that is hard to write down.

### Writing the brief
A subagent starts cold. It has not seen this conversation or the memory notes, and may
not have read this file. The agent definitions already carry the project basics, the
conventions, the hard limits and the report format, so the brief only states:
1. The goal and why it matters, in two or three sentences.
2. The exact files, plus an existing file whose pattern to copy.
3. What "done" means: which command must pass (`npm run build` is the `tsc` gate,
   `npm test`, `cd backend && npm run test:api`) and what must visibly work.
4. Anything the task specifically must not touch.

### Hard limits (built into the agents)
Neither agent may write to git, reach anything remote (the VM, `yc`, buckets, the
staging or production database), start dev servers, install packages or touch `.env`
files. The reasons: a push to `master` or `staging` IS a deploy, the index often holds
pre-staged work, and a leftover server keeps port 3000 busy.

- **Enforcement:** a PreToolUse hook in both definitions,
  `~/.claude/hooks/malako-subagent-guard.js`, blocks these commands. After editing it,
  run `node ~/.claude/hooks/malako-subagent-guard.test.js`.
- **It is a seatbelt, not a sandbox:** a node script that uploads from its own code
  gets through. Never brief a subagent to run upload or seed scripts.
- **What you keep:** never delegate a step that needs one of these limits; do that
  step yourself. A subagent reporting a block means the guard worked.

### Running them
- Work in the main checkout, not `isolation: "worktree"`. A worktree starts from HEAD,
  and this checkout usually carries uncommitted work the task depends on. Use a
  worktree only for a task on committed code.
- Run editing subagents in parallel only when they touch different files. Read-only
  ones (searching, reviewing) can always run in parallel.
- Pass `run_in_background: false` when the next step needs the result.

### Reviewing: never pass on "done" unchecked
- Read the diff of every file the subagent touched, and run its done-command yourself.
- If the work is wrong, send corrections to the same agent with `SendMessage`, which
  keeps its context, instead of starting a new one. After two failed rounds, move the
  task up a level: `malako-helper` to `malako-worker`, `malako-worker` to Opus inline.
- When reporting to the user, say which parts were delegated, to which model, and
  what you checked.

## Infrastructure you can reach from this machine

Verified on 2026-09-24; the VM part was rewritten after the 2026-10-25 server move. Check
here before assuming something is out of reach — several of these look unavailable but are not.

### PostgreSQL — yes
Production and staging share one `postgres:16` container on the VM
(`smartplayer-db`), databases `smartplayer_prod` and `smartplayer_staging`.
Its port is on the VM's loopback only; reach it with
`ssh -N -L 15432:localhost:5432 smartplayer` or
`ssh smartplayer 'docker exec -it smartplayer-db psql -U postgres -d smartplayer_staging'`.
Locally, the `smartplayer-postgres` container (`docker compose --profile localdb up -d postgres`)
holds `smartplayer_dev`; `backend/.env` points at it. MongoDB Atlas is no longer used.

### Yandex Object Storage — yes
S3 credentials are in `backend/.env` (`YANDEX_*`). Use `@aws-sdk/client-s3` from
`backend/`, `forcePathStyle: true`. Two buckets, and they are NOT interchangeable:

- `audioplayer-data` — production
- `audioplayer-data-staging` — staging (the staging frontend is built against it)

Reads and writes both work. `backend/src/helpers/uploadToStorage.js` is the upload path;
finite `Cache-Control` for anything referenced by an unversioned URL.
Local (`backend/.env` and the frontend `.env`) uses the staging bucket, because
upload keys are deterministic and a local upload into production replaced live audio.

### The production VM over SSH — yes
`ssh smartplayer` — an alias in `~/.ssh/config` for `deploy@95.163.228.35`, key
`smartplayer_vm`. Confirmed working non-interactively with `-o BatchMode=yes`.
When the DurevVPN tunnel is up it swallows traffic to the VM (SSH times out during
the banner exchange), and adding the IP to its bypass list does not help. Ask the
user to run this in an admin PowerShell; it lasts until the VPN reconnects:
`New-NetRoute -DestinationPrefix "95.163.228.35/32" -InterfaceAlias "Беспроводная сеть" -NextHop "192.168.1.1" -RouteMetric 1`

**Why this IP, and not 89.169.159.92:** the app used to run on a Yandex Cloud VM
(`smartplayer-vm`, 89.169.159.92, zone ru-central1-a in Vladimir). That data centre
was struck on 2026-10-11 and the VM became unreachable, so on 2026-10-25 the app was
rebuilt on a reg.ru cloud server (Рег.облако, Moscow, `Stdp C2-M2-D40`) from the repo,
the 2026-10-10 database backup and the Yandex image registry. `docs/new-server-migration.md`
is the full guide. Afterwards:
- малако.рф (`xn--80aa4acdq.xn--p1ai`) has its DNS at reg.ru and points to 95.163.228.35.
- The GitHub secret `VM_SSH_HOST` was switched on 2026-10-25 and already reaches the
  new server; don't "fix" it because its date looks old.
- Images are still built into Yandex Container Registry (`cr.yandex`) and pulled from there.
- The old Yandex VM still exists but is STOPPED, with its IP reserved. Don't start it
  or deploy to it.
- The new server was down once, from 2026-12-14 21:30 UTC to about 2026-12-16 18:00 UTC.
  Deploys then fail with `dial tcp ***:22: i/o timeout` and the uptime check fails;
  once it is back, `gh run rerun <id>` on the failed deploy is enough.

This machine's DNS often can't resolve малако.рф. To check production from here, pin
the address: `curl --resolve xn--80aa4acdq.xn--p1ai:443:95.163.228.35 https://xn--80aa4acdq.xn--p1ai/healthz`.

### Docker — local and on the VM
Installed locally, where it runs the dev Postgres container above. On the VM the
`deploy` user runs `docker` without sudo: `ssh smartplayer 'docker ps'`. Compose
lives in `~/smartplayer` there and runs the app (`smartplayer-frontend`, `-backend`,
their `-staging` twins, `smartplayer-caddy`) and the shared `smartplayer-db`. Grafana, Loki,
Prometheus and their exporters are the compose profile `monitoring`; they ran on the old VM,
and whether they were started on the new server has not been checked.

### GitHub CLI — yes
`gh` is on PATH, authenticated as `nickmoss3228`. Useful for watching deploys:
`gh run list --branch master`, `gh run watch <id> --exit-status`.

### yc CLI — yes, but not on PATH
`~/yandex-cloud/bin/yc.exe` (v1.25.0), configured with the right cloud and
folder; it works unattended. The app no longer runs in Yandex Cloud, but the image
registry (`cr.yandex`), both buckets and Postbox email still do, and `yc` is how to
inspect them. It is a standalone binary that can't self-update, so
newer command groups such as `postbox` are missing — call Postbox's SES-compatible
API with the service account's static key instead.

### Deploys are automatic
Pushing to `master` deploys production and pushing to `staging` deploys staging;
there is no manual step — the push IS the deploy. The workflows are path-filtered:
the backend one runs only when `backend/**` changes, and the frontend one skips
pushes that touch only `backend/**`, `docs/**` or `README.md`. Any other file, CLAUDE.md
included, triggers a full frontend rebuild and deploy of production. Neither runs tests
or lint. The frontend's only gate is `tsc` (inside `npm run build`); the
backend's is the Docker build, the migration step and the container healthcheck.
