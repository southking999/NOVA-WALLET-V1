import { describe, expect, it } from "vitest";
import { createRecoveryPhrase, deriveEvmAddress, isValidRecoveryPhrase } from "../src/mnemonic";

describe("BIP-39 recovery phrase", () => {
  it("creates valid 12-word and 24-word phrases", () => {
    const twelve = createRecoveryPhrase(128);
    const twentyFour = createRecoveryPhrase(256);
    expect(twelve.split(" ")).toHaveLength(12);
    expect(twentyFour.split(" ")).toHaveLength(24);
    expect(isValidRecoveryPhrase(twelve)).toBe(true);
    expect(isValidRecoveryPhrase(twentyFour)).toBe(true);
  });

  it("rejects phrases with an invalid checksum", () => {
    expect(isValidRecoveryPhrase("abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon")).toBe(false);
  });

  it("derives the standard first EVM address without exposing a private key", () => {
    const phrase = "test test test test test test test test test test test junk";
    expect(deriveEvmAddress(phrase)).toBe("0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266");
  });

  it("rejects invalid indices and invalid phrases", () => {
    const phrase = "test test test test test test test test test test test junk";
    expect(() => deriveEvmAddress(phrase, -1)).toThrow("INVALID_ADDRESS_INDEX");
    expect(() => deriveEvmAddress("not a recovery phrase")).toThrow("INVALID_RECOVERY_PHRASE");
  });
});
