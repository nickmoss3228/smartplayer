# Telegram notifications

The backend tells the owner about new accounts, logins, feedback, purchases and
server errors.

    backend -> Google Apps Script (telegram-relay/Code.gs) -> Telegram -> your chat

The relay exists because the production server is in Russia and cannot reach
`api.telegram.org` (checked 2026-12-25: every attempt timed out), while
`script.google.com` answers in about 0.3 s. The bot token lives only in the script.

## What is sent

| Event | Message |
|---|---|
| New account | device type |
| Login | device type. Sessions last 7 days, so an ordinary visit is not a login |
| Feedback | the page, and whether the person was signed in. Read the text in the admin panel |
| Purchase | items, order total, order id |
| Payment with a wrong amount | the same, marked "needs checking"; nothing was granted |
| Server error | status, method and path (ids blanked), e.g. `500 POST /api/feedback` |
| Crash, unhandled rejection, failed payment check | the error's type and place in the code |

Errors come in 10-minute windows: the first 5 different problems are sent at once, and
everything else is counted into one summary at the end. Error messages are left out
because database errors quote people's data; read them with `docker logs smartplayer-backend`.

Not covered: the server being completely down, or failing to start. Nothing is left
running to send the alert. The GitHub uptime check emails about that.

Messages pass through Google and Telegram, both outside Russia. So no username, email
address, phone number, IP address or feedback text is sent: the message says that
something happened, and the admin panel has the details.

To add an event: a function in `backend/src/helpers/ownerNotifications.ts`, called
after the thing has been saved.

## Setup (once)

1. In Telegram, open **@BotFather**, send `/newbot`, and copy the token. Then open
   your new bot and send it any message: a bot cannot write to you first.
2. At <https://script.google.com>, create a project and replace its code with
   `telegram-relay/Code.gs`.
3. **Project Settings > Script Properties**: add `BOT_TOKEN` (from step 1) and
   `RELAY_SECRET` (a long random string, e.g. from `openssl rand -hex 32`).
4. In the editor, choose `findChatId` and press **Run**. Google asks for permission the
   first time. Add the number from the log as the property `CHAT_ID`.
5. Run `sendTest`. The message should arrive in Telegram.
6. **Deploy > New deployment > Web app**: execute as **Me**, access **Anyone**. Copy the
   URL ending in `/exec`. "Anyone" is needed because the server has no Google account;
   the secret is what keeps strangers out.
7. On the server, add to `~/smartplayer/backend/.env.production`:

       TELEGRAM_RELAY_URL=https://script.google.com/macros/s/.../exec
       TELEGRAM_RELAY_SECRET=the same string as RELAY_SECRET

   then run `docker compose up -d --no-build backend` in `~/smartplayer`.

After editing the script, use **Deploy > Manage deployments > Edit > New version**. A new
deployment would get a different URL.

## When nothing arrives

`docker logs smartplayer-backend 2>&1 | grep telegram` on the server:

- `forbidden`: the two secrets differ.
- `did not answer with JSON`: the web app's access is not "Anyone".
- `Unauthorized` or `chat not found`: wrong `BOT_TOKEN` or `CHAT_ID`.
- Nothing in the log: one of the two variables is missing, so sending is off.

A message is tried three times over about 17 seconds plus timeouts, then dropped. The
queue is in memory, so a crash loses what was waiting. The admin panel and the database
remain the full record.
