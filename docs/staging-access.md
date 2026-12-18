# Staging access

How to get into `test.малако.рф`, how the gate works, and why it is built this
way. For the environment itself — architecture, deploys, what keeps staging and
production apart — see [staging.md](./staging.md).

## Getting in

Open `https://test.малако.рф` and type the password. That is all: the page
sets a cookie, so each browser asks once (the cookie lasts a year).

The password is `STAGING_GATE_SECRET`, which is deliberately **not in this
repo, which is public**. It lives on the VM:

```bash
ssh smartplayer 'grep STAGING_GATE_SECRET ~/smartplayer/.env'
```

On the maintainer's computer it is also written down in
`docs/staging-password.md`, a local file that `.gitignore` keeps out of git.

Use only letters, digits and hyphens in it. The page URL-encodes what is typed
before putting it in the cookie, so any other character never matches.

The old unlock link still works and sets the same cookie:
`https://test.малако.рф/__unlock/<password>`.

### No registration: tester accounts

With `GUEST_LOGIN=true` in `backend/.env.staging`, the login page shows a
**Тестовый сервер** block with two buttons:

- **Новый ученик** — a brand-new learner: onboarding, empty wallet.
- **Всё открыто** — onboarding skipped, 5000 milk / 1000 cream / 300 ice cream,
  every level pack granted.

Each press makes a new account named `tester-xxxxxx`, with no phone, email or
password, and signs this browser into it. The backend deletes tester accounts
24 hours after they were made (`GUEST_TTL_HOURS`), with everything they did:
progress, wallet, penguin, house, sessions, and their fake-driver payments.
Real signups cannot take a `tester-` name while this is on.

The switch is refused when `NODE_ENV=production`, whatever the variable says.
Code: `backend/src/controllers/guest.controller.js`,
`backend/src/jobs/expireGuests.js`, `src/auth/Login/TesterLogin.tsx`.

## How the gate works

```
GET /anything              ->  password page (200)   without the cookie
GET /api/...               ->  404                    without the cookie
GET /__unlock/<secret>     ->  302, Set-Cookie: gate=<secret>  (a year)
GET /anything + cookie     ->  proxied to frontend-staging
```

Defined in [`Caddyfile`](../Caddyfile); the page is
[`staging-gate/index.html`](../staging-gate/index.html), mounted into the Caddy
container at `/srv/staging-gate`. Typing the password sets the `gate` cookie in
JavaScript and reloads the same address. Caddy compares the cookie with the
secret: a match reaches the app, a mismatch gets the page again, which notices
its own cookie, says the password was wrong and clears it. The password never
travels in a URL, so it stays out of the access log (Caddy redacts `Cookie`).

The cookie is not HttpOnly on purpose: a browser will not let a script replace
an HttpOnly cookie, so after a password change an old one would trap that
browser at the page.

The secret comes from `STAGING_GATE_SECRET` in `~/smartplayer/.env` on the VM,
injected into the Caddy container by [`docker-compose.yml`](../docker-compose.yml).
`docker-compose.yml` defaults the variable to an unguessable placeholder rather
than an empty string. That matters: an empty secret would reduce the cookie
check to `*gate=*` and let anyone through. With the placeholder, a missing
variable makes the password unguessable — the gate **fails closed**.

The repo is public, so how the gate works is no secret; only the password is.
Caddy does not rate-limit guesses, so pick something long (four or five words
joined by hyphens).

## Do not put basic_auth on this site

It was tried, and it made the site unusable. This is the single most important
thing on this page.

**HTTP defines exactly one `Authorization` header.** The app authenticates with
`Authorization: Bearer <jwt>`, so the moment a user logs in, every API call
overwrites the browser's cached `Authorization: Basic`. Caddy sees a bearer
token where it wants basic credentials and returns 401. The app reads that 401
as an expired session and logs the user out, while the browser simultaneously
re-opens the credential prompt.

The symptom is distinctive: log in successfully, get prompted again immediately,
lose page state, get partway into the account, then get thrown out on the next
navigation.

Proof, on one URL:

| Request | Result |
|---|---|
| `curl -u tester:pw .../api/stories/easy` | 200 |
| `curl -H "Authorization: Bearer x.y.z" .../api/stories/easy` | **401** |
| Same bearer request against production (no basic_auth) | 200 |

Any gate for this site must therefore avoid the `Authorization` header
entirely. A cookie works. So would a `remote_ip` allowlist, or `forward_auth`.

## Rotating the secret

```bash
NEW=new-staging-password-here   # letters, digits, hyphens
ssh smartplayer "cd ~/smartplayer \
  && sed -i '/^STAGING_GATE_SECRET=/d' .env \
  && echo 'STAGING_GATE_SECRET=$NEW' >> .env \
  && docker compose up -d caddy"
```

`up -d caddy` (a **recreate**), not `caddy reload`. Environment variables are
fixed when a container starts, so a reload keeps serving the old value. The
recreate briefly interrupts **production**, which sits behind the same Caddy —
it returns within seconds, and certificates live in a volume so nothing is
re-issued.

Every browser is asked for the new password on its next visit.

## Caddyfile traps

Two things that fail silently, both hit while building this.

**`redir / 302` does not redirect.** Caddy reads a leading `/` as an inline path
matcher, so it means "redirect the request for exactly `/` to a URL literally
named 302". The unlock path never matched, and the request fell through to an
empty `200` with the cookie set but no redirect. Use `redir * / 302`.

**`{env.VAR}` does not work in matchers.** It is a *runtime* placeholder, while
`path` and `header` matchers are compiled at startup — so it stays literal and
404s everyone, including whoever holds the correct secret. Caddyfile-level
`{$VAR}` substitution is textual, happens before parsing, and works everywhere.
The two look almost identical; only the `$` distinguishes them.

## The manifest and authenticated origins

`index.html` sets `crossorigin="use-credentials"` on the manifest link. A web
app manifest is fetched with credentials **omitted** by default, so on any
origin behind HTTP auth that fetch 401s by itself — and because browsers
re-fetch the manifest on navigation, it surfaces as a credential prompt on every
page change while the page itself authenticates fine.

The cookie gate made this moot (cookies are sent regardless), but the attribute
stays: it costs nothing on production, which is unauthenticated, and prevents
the same surprise on any future gated origin.

## Verifying the gate

```bash
B=https://test.xn--80aa4acdq.xn--p1ai
S=$(ssh smartplayer 'grep -oP "(?<=^STAGING_GATE_SECRET=).*" ~/smartplayer/.env')

curl -s $B/ | grep -c "Тестовый сервер"                           # 1 (the password page)
curl -s -o /dev/null -w "%{http_code}\n" $B/api/stories/easy      # 404
curl -s -o /dev/null -w "%{http_code}\n" -b "gate=wrong" $B/api/stories/easy  # 404
curl -s -o /dev/null -w "%{http_code}\n" -b "gate=$S" $B/api/guest-login      # 200

# the one that matters — cookie and bearer token together
curl -s -o /dev/null -w "%{http_code}\n" -b "gate=$S" \
  -H "Authorization: Bearer x.y.z" $B/api/stories/easy            # 200
```

A 401 anywhere in that sequence means something has reintroduced HTTP auth.
