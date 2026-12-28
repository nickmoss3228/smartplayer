import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { passwordResetEmail } from "./email.service.js";

const URL = "https://xn--80aa4acdq.xn--p1ai/forgot-password#token=abc123";

describe("passwordResetEmail", () => {
  it("carries the working link in the button and in the plain text", () => {
    const mail = passwordResetEmail(URL, "masha");
    assert.ok(mail.html.includes(`href="${URL}"`));
    assert.ok(mail.text.includes(URL));
    assert.ok(mail.html.includes("https://малако.рф/forgot-password#token=abc123"), "the visible link reads малако.рф");
  });

  it("escapes the username, which is whatever the person typed at sign-up", () => {
    const { html } = passwordResetEmail(URL, '<a href="https://evil.example">x</a>');
    assert.ok(!html.includes("evil.example\">"));
    assert.ok(!html.includes("<a href=\"https://evil"));
  });
});
