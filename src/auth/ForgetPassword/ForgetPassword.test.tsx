// @vitest-environment jsdom
//
// The reset page's two promises: a refused link offers a new one instead of an
// error in English, and the sent screen never claims the address has an account.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import en from "../../locales/en/translation.json";

const auth = { requestPasswordReset: vi.fn(), confirmPasswordReset: vi.fn() };
vi.mock("../../context/AuthContext", () => ({ useAuth: () => auth }));
vi.mock("../AuthPanel", () => ({ AuthPanel: () => null }));

import ForgotPassword from "./ForgetPassword";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
i18n.use(initReactI18next).init({ lng: "en", resources: { en: { translation: en } }, interpolation: { escapeValue: false } });

let container: HTMLDivElement;
let root: Root;

const open = async (hash: string) => {
  window.history.replaceState(null, "", `/forgot-password${hash}`);
  await act(async () => root.render(<MemoryRouter initialEntries={["/forgot-password"]}><ForgotPassword /></MemoryRouter>));
};
const type = async (id: string, value: string) => {
  const input = container.querySelector<HTMLInputElement>(`#${id}`)!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
};
const submit = () =>
  act(async () => {
    container.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  });

beforeEach(() => {
  auth.requestPasswordReset.mockReset().mockResolvedValue({ success: true, error: null });
  auth.confirmPasswordReset.mockReset();
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  window.history.replaceState(null, "", "/");
});

describe("password reset page", () => {
  it("offers a new link when the old one is refused", async () => {
    auth.confirmPasswordReset.mockResolvedValue({
      success: false,
      error: { message: "Invalid or expired reset token", code: "INVALID_RESET_TOKEN" },
    });
    await open("#token=old");
    await type("newPassword", "long-enough-1");
    await type("confirmPassword", "long-enough-1");
    await submit();
    expect(auth.confirmPasswordReset).toHaveBeenCalledWith("old", "long-enough-1");
    expect(container.textContent).toContain("This link doesn't work");

    const again = [...container.querySelectorAll("button")].find((b) => b.textContent === "Get a new link")!;
    await act(async () => again.click());
    expect(container.querySelector("#email")).not.toBeNull();
  });

  it("does not say whether the address has an account, and can send again", async () => {
    await open("");
    await type("email", "masha@example.com");
    await submit();
    expect(container.textContent).toContain("If there is an account with this email");
    await submit();
    expect(auth.requestPasswordReset).toHaveBeenCalledTimes(2);
    expect(container.textContent).toContain("Sent again");
  });

  it("shows a failed send in the page's language", async () => {
    auth.requestPasswordReset.mockResolvedValue({ success: false, error: { message: "Server text", code: "EMAIL_NOT_SENT" } });
    await open("");
    await type("email", "masha@example.com");
    await submit();
    expect(container.textContent).toContain("The email could not be sent");
    expect(container.textContent).not.toContain("Server text");
  });
});
