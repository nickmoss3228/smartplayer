// Google Apps Script: passes malako's notifications on to Telegram.
//
// The production server is in Russia and cannot reach api.telegram.org, but it
// can reach script.google.com. The backend posts { secret, text } here and this
// script sends the text to one fixed chat. Setup: docs/telegram-bot.md.
//
// Script properties (Project Settings), never written into this file because
// the repo is public:
//   BOT_TOKEN     from @BotFather
//   CHAT_ID       from findChatId() below
//   RELAY_SECRET  the same value as TELEGRAM_RELAY_SECRET on the server

function doPost(e) {
  try {
    const props = PropertiesService.getScriptProperties();
    const secret = props.getProperty("RELAY_SECRET");
    const body = JSON.parse(e.postData.contents);
    // An unset secret must refuse everyone, not let everyone in.
    if (!secret || body.secret !== secret) return reply({ ok: false, error: "forbidden" });
    if (typeof body.text !== "string" || !body.text) return reply({ ok: false, error: "no text" });
    return reply(send(body.text));
  } catch (error) {
    return reply({ ok: false, error: "relay error" });
  }
}

function send(text) {
  const props = PropertiesService.getScriptProperties();
  const response = UrlFetchApp.fetch(
    "https://api.telegram.org/bot" + props.getProperty("BOT_TOKEN") + "/sendMessage",
    {
      method: "post",
      contentType: "application/json",
      // No parse_mode: people's own words must arrive as plain text.
      payload: JSON.stringify({
        chat_id: props.getProperty("CHAT_ID"),
        text: text,
        link_preview_options: { is_disabled: true },
      }),
      muteHttpExceptions: true,
    },
  );
  const result = JSON.parse(response.getContentText());
  return result.ok ? { ok: true } : { ok: false, error: result.description };
}

// Apps Script always answers HTTP 200, so the outcome is in the body.
function reply(result) {
  return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
}

/** Run by hand after sending the bot any message: logs the chat id to use. */
function findChatId() {
  const token = PropertiesService.getScriptProperties().getProperty("BOT_TOKEN");
  const response = UrlFetchApp.fetch("https://api.telegram.org/bot" + token + "/getUpdates", {
    muteHttpExceptions: true,
  });
  const result = JSON.parse(response.getContentText());
  if (!result.ok) return console.log("Telegram said: " + result.description);
  const chats = result.result.filter((u) => u.message).map((u) => u.message.chat);
  if (!chats.length) return console.log("No messages yet. Write anything to the bot, then run this again.");
  chats.forEach((chat) => console.log("CHAT_ID " + chat.id + " (" + (chat.username || chat.title || chat.first_name) + ")"));
}

/** Run by hand: sends a test message. */
function sendTest() {
  console.log(JSON.stringify(send("malako: the bot works")));
}
