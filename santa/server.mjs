// The Santa game's own little server: password page, then the built files.
// No dependencies, so on the VM it runs in a stock node image.
// It refuses to start without a password and a day: a mistake closes the game, never opens it.
import { createServer } from "node:http";
import { createHmac, timingSafeEqual } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { extname, join, relative, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const BASE = "/santa";
const COOKIE = "santa_pass";
const MAX_FAILS = 10;
const FAIL_WINDOW_MS = 10 * 60_000;

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webp": "image/webp",
  ".mp3": "audio/mpeg",
};

// Same rules as nginx-security-headers.conf, minus the hosts the game never talks to.
const HEADERS = {
  "Content-Security-Policy":
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; " +
    "font-src 'self' data:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "same-origin",
  "X-Robots-Tag": "noindex, nofollow",
};

const page = (title, body) => `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title><style>
*{box-sizing:border-box}body{margin:0;min-height:100dvh;display:grid;place-items:center;padding:20px;
font:600 17px/1.45 Manrope,system-ui,sans-serif;color:#1b2a4e;background:linear-gradient(#6fa3d6,#b9d6ee 62%,#f3f8fd 62.2%)}
main{width:min(100%,360px);background:#fff;border-radius:24px;padding:28px 24px;box-shadow:0 18px 50px #1b2a4e33}
h1{margin:0 0 6px;font-size:26px;line-height:1.2;letter-spacing:-.02em}p{margin:0 0 18px;color:#52618a}
label{display:block;margin-bottom:6px;font-size:15px}
input,button{width:100%;font:inherit;height:52px;border-radius:14px}
input{border:2px solid #b9c8e2;padding:0 14px;color:inherit}input:focus-visible,button:focus-visible{outline:3px solid #2f6fd0;outline-offset:2px}
button{margin-top:12px;border:0;background:#c8283c;color:#fff;font-weight:800;cursor:pointer}
.err{margin:10px 0 0;color:#b01f33}</style></head><body><main>${body}</main></body></html>`;

const loginPage = (error) =>
  page(
    "Log in",
    `<h1>What is Santa doing?</h1><p>Enter the password to play.</p>
<form method="post" action="${BASE}/login"><label for="p">Password</label>
<input id="p" name="password" type="password" autocomplete="current-password" autocapitalize="none" spellcheck="false" required autofocus>
${error ? `<p class="err" role="alert">${error}</p>` : ""}<button>Log in</button></form>`,
  );
const overPage = page("The game is over", `<h1>The game is over</h1><p>Thank you for playing!</p>`);

/** Every built file, read once: a request can only ever name one of these, so there is no path to escape. */
function loadFiles(dir) {
  const files = new Map();
  for (const entry of readdirSync(dir, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const full = join(entry.parentPath, entry.name);
    files.set("/" + relative(dir, full).split(sep).join("/"), {
      body: readFileSync(full),
      type: TYPES[extname(full)] ?? "application/octet-stream",
    });
  }
  return files;
}

export function createGameServer({ password, day, dir, now = Date.now }) {
  if (!password) throw new Error("SANTA_PASSWORD is not set");
  const start = Date.parse(`${day}T00:00:00+03:00`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day ?? "") || Number.isNaN(start)) throw new Error("SANTA_LAST_DAY must look like 2026-12-31");
  const endsAt = start + 24 * 3600_000;
  const files = loadFiles(dir);
  if (!files.has("/index.html")) throw new Error(`no build in ${dir}`);

  const hmac = (text) => createHmac("sha256", password).update(text).digest();
  const token = hmac(`pass:${day}`).toString("hex");
  const same = (a, b) => timingSafeEqual(hmac(a), hmac(b));
  const fails = new Map();

  const send = (res, status, body, headers = {}) => {
    res.writeHead(status, { ...HEADERS, "Content-Type": TYPES[".html"], "Cache-Control": "no-store", ...headers });
    res.end(body);
  };
  // Caddy appends the real address last; anything before it was sent by the visitor.
  const ipOf = (req) => (req.headers["x-forwarded-for"] ?? "").split(",").pop().trim() || req.socket.remoteAddress;
  const hasPass = (req) =>
    (req.headers.cookie ?? "").split(";").some((c) => {
      const [name, value = ""] = c.trim().split("=");
      return name === COOKIE && same(value, token);
    });

  async function login(req, res) {
    const ip = ipOf(req);
    for (const [key, f] of fails) if (f.until < now()) fails.delete(key);
    if ((fails.get(ip)?.count ?? 0) >= MAX_FAILS) return send(res, 429, loginPage("Too many tries. Wait 10 minutes."));
    let body = "";
    for await (const chunk of req) {
      body += chunk;
      if (body.length > 2000) return send(res, 413, loginPage("That password is too long."), { Connection: "close" });
    }
    // phones start a field with a capital letter: capitals do not matter
    if (!same((new URLSearchParams(body).get("password") ?? "").trim().toLowerCase(), password.toLowerCase())) {
      const f = fails.get(ip) ?? { count: 0, until: now() + FAIL_WINDOW_MS };
      f.count++;
      fails.set(ip, f);
      return send(res, 401, loginPage("Wrong password. Try again."));
    }
    fails.delete(ip);
    const secure = req.headers["x-forwarded-proto"] === "https" ? "; Secure" : "";
    const maxAge = Math.floor((endsAt - now()) / 1000);
    send(res, 303, "", {
      Location: `${BASE}/`,
      "Set-Cookie": `${COOKIE}=${token}; Path=${BASE}; Max-Age=${maxAge}; HttpOnly; SameSite=Lax${secure}`,
    });
  }

  return createServer((req, res) => {
    const path = (req.url ?? "/").split("?")[0];
    if (path !== BASE && !path.startsWith(`${BASE}/`)) return send(res, 404, "");
    if (now() >= endsAt) return send(res, 410, overPage);
    if (req.method === "POST" && path === `${BASE}/login`) return void login(req, res).catch(() => res.destroy());
    if (req.method !== "GET" && req.method !== "HEAD") return send(res, 405, "");
    if (!hasPass(req)) return send(res, 401, loginPage());
    if (path === BASE || path === `${BASE}/login`) return send(res, 303, "", { Location: `${BASE}/` });
    const name = path.slice(BASE.length);
    const file = files.get(name === "/" ? "/index.html" : name);
    if (!file) return send(res, 404, "");
    send(res, 200, file.body, {
      "Content-Type": file.type,
      // private: no shared cache may keep a copy that outlives the password
      "Cache-Control": name.startsWith("/assets/") ? "private, max-age=86400" : "no-store",
    });
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { SANTA_PASSWORD: password, SANTA_LAST_DAY: day, SANTA_PORT = "5192" } = process.env;
  const dir = fileURLToPath(new URL("./dist", import.meta.url));
  createGameServer({ password, day, dir }).listen(Number(SANTA_PORT), () =>
    console.log(`Santa game: http://localhost:${SANTA_PORT}${BASE}/ (open until the end of ${day}, Moscow time)`),
  );
}
