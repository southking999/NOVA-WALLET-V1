import { generateMnemonic, validateMnemonic } from "@scure/bip39";
import { wordlist } from "@scure/bip39/wordlists/english";
import { mnemonicToAccount } from "viem/accounts";

export type RecoveryPhraseStrength = 128 | 256;

/** Generates a BIP-39 English recovery phrase (12 or 24 words). */
export function createRecoveryPhrase(strength: RecoveryPhraseStrength = 128): string {
  if (strength !== 128 && strength !== 256) throw new Error("UNSUPPORTED_MNEMONIC_STRENGTH");
  return generateMnemonic(wordlist, strength);
}

/** Validates BIP-39 checksum and word membership; it does not prove a phrase belongs to the user. */
export function isValidRecoveryPhrase(phrase: string): boolean {
  const normalized = phrase.trim().split(/\s+/).join(" ");
  return validateMnemonic(normalized, wordlist);
}

/**
 * Derives only the public EVM address for the standard BIP-44 account path.
 * Private key material is deliberately not returned by this API.
 */
export function deriveEvmAddress(phrase: string, addressIndex = 0): `0x${string}` {
  const normalized = phrase.trim().split(/\s+/).join(" ");
  if (!validateMnemonic(normalized, wordlist)) throw new Error("INVALID_RECOVERY_PHRASE");
  if (!Number.isSafeInteger(addressIndex) || addressIndex < 0) {
    throw new Error("INVALID_ADDRESS_INDEX");
  }
  return mnemonicToAccount(normalized, { addressIndex }).address;
}
