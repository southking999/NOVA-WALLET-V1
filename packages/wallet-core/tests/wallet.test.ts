import { describe, expect, it } from "vitest";
import { createEvmWallet, importEvmWallet, unlockEvmWallet } from "../src/wallet";

describe("EVM wallet lifecycle primitives", () => {
  it("creates an encrypted wallet and can unlock it", async () => {
    const created = await createEvmWallet("a long test-only password");
    expect(created.recoveryPhrase.split(" ")).toHaveLength(12);
    expect(created.address).toMatch(/^0x[0-9a-fA-F]{40}$/);
    expect(created.encryptedSecret.cipher).toBe("AES-256-GCM");

    const unlocked = await unlockEvmWallet(created.encryptedSecret, "a long test-only password");
    expect(unlocked.address).toBe(created.address);
    expect(unlocked.recoveryPhrase).toBe(created.recoveryPhrase);
  });

  it("imports a valid recovery phrase", async () => {
    const phrase = "test test test test test test test test test test test junk";
    const imported = await importEvmWallet(phrase, "a long test-only password");
    expect(imported.address).toBe("0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266");
  });

  it("rejects an invalid imported phrase", async () => {
    await expect(importEvmWallet("not a valid phrase", "a long test-only password"))
      .rejects.toThrow("INVALID_RECOVERY_PHRASE");
  });
});
