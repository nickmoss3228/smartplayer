import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { newCertificateCode, publicCertificate, readCertificateCode, readHolderName } from "./certificates.js";

describe("certificate codes", () => {
  it("look like MLK-XXXX-XXXX with no easily misread characters", () => {
    for (let i = 0; i < 200; i++) {
      const code = newCertificateCode();
      assert.match(code, /^MLK-[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}$/);
      assert.equal(/[01OIL]/.test(code.slice(4)), false);
    }
  });

  it("read back however they are typed", () => {
    assert.equal(readCertificateCode("mlk-7q4k-2m9x"), "MLK-7Q4K-2M9X");
    assert.equal(readCertificateCode(" MLK 7Q4K 2M9X "), "MLK-7Q4K-2M9X");
    assert.equal(readCertificateCode("7Q4K2M9X"), "MLK-7Q4K-2M9X");
    assert.equal(readCertificateCode("MLK-7Q4K-2M9"), null);
    assert.equal(readCertificateCode("MLK-7Q4K-2M90"), null, "0 is not in the alphabet");
    assert.equal(readCertificateCode(undefined), null);
  });
});

describe("readHolderName", () => {
  it("cleans the name and needs a letter", () => {
    assert.deepEqual(readHolderName("  Анна   Петрова "), { ok: true, name: "Анна Петрова" });
    assert.deepEqual(readHolderName("Ann\u200b\u0007 Lee"), { ok: true, name: "Ann Lee" });
    assert.equal(readHolderName("   ").ok, false);
    assert.equal(readHolderName("123").ok, false);
    assert.equal(readHolderName("a".repeat(81)).ok, false);
    assert.equal(readHolderName(5).ok, false);
  });
});

describe("publicCertificate", () => {
  it("shows no account details", () => {
    const view = publicCertificate({
      id: "c",
      code: "MLK-AAAA-BBBB",
      userId: "secret-user",
      level: "B1",
      attemptId: "secret-attempt",
      holderName: "Ann",
      score: 9,
      maxScore: 10,
      percent: 90,
      issuedAt: new Date(),
      updatedAt: new Date(),
      revokedAt: null,
      revokedBy: "admin",
      revokedReason: "x",
    });
    const text = JSON.stringify(view);
    for (const secret of ["secret-user", "secret-attempt", "revokedBy", "revokedReason"]) {
      assert.equal(text.includes(secret), false, secret);
    }
    assert.equal(view.valid, true);
    assert.equal(view.mine, false);
  });
});
