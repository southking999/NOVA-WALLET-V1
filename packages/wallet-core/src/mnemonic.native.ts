import { getRandomBytes } from "expo-crypto";
import { entropyToMnemonic, validateMnemonic } from "@scure/bip39";
import { wordlist } from "@scure/bip39/wordlists/english";
import { mnemonicToAccount } from "viem/accounts";

export type RecoveryPhraseStrength = 128 | 256;

/**
 * Creates BIP-39 entropy using the native Expo CSPRNG. Refuses wallet creation
 * under remote JS debugging, where Expo documents a Math.random fallback.
 */
export function createRecoveryPhrase(strength: RecoveryPhraseStrength = 128): string {
  if (strength !== 128 && strength !== 256) throw new Error("UNSUPPORTED_MNEMONIC_STRENGTH");
  const runtime = globalThis as typeof globalThis & {
    __DEV__?: boolean;
    __REMOTEDEV__?: boolean;
    nativeCallSyncHook?: () => void;
  };
  if (runtime.__DEV__ && (!runtime.nativeCallSyncHook || runtime.__REMOTEDEV__)) {
    throw new Error("SECURE_RANDOM_UNAVAILABLE_IN_REMOTE_DEBUGGER");
  }
  const entropy = getRandomBytes(strength / 8);
  try {
    return entropyToMnemonic(entropy, wordlist);
  } finally {
    entropy.fill(0);
  }
}

/** Validates BIP-39 checksum and English word membership. */
export function isValidRecoveryPhrase(phrase: string): boolean {
  const normalized = phrase.trim().split(/\s+/).join(" ");
  return validateMnemonic(normalized, wordlist);
}

/** Derives only the public EVM address at the standard BIP-44 path. */
export function deriveEvmAddress(phrase: string, addressIndex = 0): `0x${string}` {
  const normalized = phrase.trim().split(/\s+/).join(" ");
  if (!validateMnemonic(normalized, wordlist)) throw new Error("INVALID_RECOVERY_PHRASE");
  if (!Number.isSafeInteger(addressIndex) || addressIndex < 0) throw new Error("INVALID_ADDRESS_INDEX");
  return mnemonicToAccount(normalized, { addressIndex }).address;
}
