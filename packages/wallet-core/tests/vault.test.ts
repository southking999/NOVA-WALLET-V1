import { describe, expect, it } from "vitest";
import { decryptSecret, encryptSecret } from "../src/vault";

describe("local encrypted secret container", () => {
  it("round-trips a secret with the correct password", async () => {
    const secret = "sample recovery phrase for tests only";
    const envelope = await encryptSecret(secret, "correct horse battery staple");
    expect(envelope.format).toBe("nova-vault-v1");
    expect(await decryptSecret(envelope, "correct horse battery staple")).toBe(secret);
  });

  it("uses a fresh salt and IV for each encryption", async () => {
    const first = await encryptSecret("same test secret", "test password");
    const second = await encryptSecret("same test secret", "test password");
    expect(first.salt).not.toBe(second.salt);
    expect(first.iv).not.toBe(second.iv);
    expect(first.ciphertext).not.toBe(second.ciphertext);
  });

  it("rejects an incorrect password", async () => {
    const envelope = await encryptSecret("test secret", "right password");
    await expect(decryptSecret(envelope, "wrong password")).rejects.toBeDefined();
  });

  it("rejects unsupported envelope formats", async () => {
    const envelope = await encryptSecret("test secret", "test password");
    await expect(decryptSecret({ ...envelope, format: "future-format" } as never, "test password"))
      .rejects.toThrow("UNSUPPORTED_VAULT_FORMAT");
  });
});
