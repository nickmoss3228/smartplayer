// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Certificate } from "../services/testingServices";
import CertificatePage from "./Certificate";
import { setLanguage } from "../i18n";

const api = vi.hoisted(() => ({
  fetchCertificate: vi.fn(),
  setCertificateName: vi.fn(),
}));
vi.mock("../services/testingServices", async () => ({
  ...(await vi.importActual<typeof import("../services/testingServices")>("../services/testingServices")),
  ...api,
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root, container: HTMLDivElement;

const cert = (over: Partial<Certificate> = {}): Certificate => ({
  code: "MLK-7Q4K-2M9X", level: "B1", holderName: "Anna Ivanova", score: 11, maxScore: 12, percent: 92,
  issuedAt: "2026-12-10T10:00:00Z", updatedAt: "2026-12-18T10:00:00Z", valid: true, revokedAt: null, mine: false, ...over,
});

const render = async (path: string) =>
  act(async () =>
    root.render(
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/certificate" element={<CertificatePage />} />
          <Route path="/certificate/:code" element={<CertificatePage />} />
        </Routes>
      </MemoryRouter>,
    ),
  );
const button = (label: string) =>
  [...container.querySelectorAll("button")].find((b) => b.textContent?.trim() === label);

beforeEach(async () => {
  await setLanguage("en");
  Object.values(api).forEach((f) => f.mockReset());
  window.localStorage.setItem("token", "tok");
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

describe("Certificate page", () => {
  it("shows a genuine certificate with the bilingual face", async () => {
    api.fetchCertificate.mockResolvedValue(cert());
    await render("/certificate/MLK-7Q4K-2M9X");
    expect(api.fetchCertificate).toHaveBeenCalledWith("MLK-7Q4K-2M9X", "tok");
    const text = container.textContent ?? "";
    expect(text).toContain("This certificate is genuine");
    expect(text).toContain("Anna Ivanova");
    expect(text).toContain("has passed the malako listening test at level B1 (CEFR scale)");
    expect(text).toContain("сдал(а) тест malako на понимание английского на слух, уровень B1 (по шкале CEFR)");
    expect(text).toContain("92%");
    expect(text).toContain("Result updated");
    expect(text).toContain(`${window.location.origin}/certificate/MLK-7Q4K-2M9X`);
    expect(button("Print / Save as PDF")).toBeUndefined();
    expect(button("Change name")).toBeUndefined();
  });

  it("says a revoked certificate was withdrawn and greys it out", async () => {
    api.fetchCertificate.mockResolvedValue(cert({ valid: false, revokedAt: "2026-12-20T10:00:00Z" }));
    await render("/certificate/MLK-7Q4K-2M9X");
    expect(container.textContent).toContain("This certificate was withdrawn on");
    expect(container.querySelector(".certificate-face")!.className).toContain("grayscale");
  });

  it("says when no certificate has the code and offers the code form", async () => {
    api.fetchCertificate.mockResolvedValue(null);
    await render("/certificate/MLK-NOPE-NOPE");
    expect(container.textContent).toContain("No certificate with this code");
    expect(container.querySelector("input")).not.toBeNull();
  });

  it("shows the code form alone on the bare route", async () => {
    await render("/certificate");
    expect(api.fetchCertificate).not.toHaveBeenCalled();
    expect(container.textContent).toContain("Check a certificate");
  });

  it("offers print and change-name only for the holder, and print calls window.print", async () => {
    const print = vi.fn();
    vi.stubGlobal("print", print);
    api.fetchCertificate.mockResolvedValue(cert({ mine: true }));
    await render("/certificate/MLK-7Q4K-2M9X");
    expect(button("Change name")).toBeDefined();
    await act(async () => button("Print / Save as PDF")!.click());
    expect(print).toHaveBeenCalledTimes(1);
  });

  it("switches the print styles on while mounted", async () => {
    api.fetchCertificate.mockResolvedValue(cert());
    await render("/certificate/MLK-7Q4K-2M9X");
    expect(document.body.classList.contains("print-certificate")).toBe(true);
  });
});
