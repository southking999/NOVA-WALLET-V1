import { createRecoveryPhrase, deriveEvmAddress, isValidRecoveryPhrase } from "./mnemonic";
import { decryptSecret, encryptSecret, type EncryptedSecret } from "./vault";

export interface CreatedEvmWallet {
  /** Shown once during onboarding so the user can back it up offline. */
  readonly recoveryPhrase: string;
  readonly address: `0x${string}`;
  /** Safe to persist locally; never sync to NOVA servers. */
  readonly encryptedSecret: EncryptedSecret;
}

export interface UnlockedEvmWallet {
  readonly recoveryPhrase: string;
  readonly address: `0x${string}`;
}

/** Creates a BIP-39 wallet and encrypts its recovery phrase before returning. */
export async function createEvmWallet(password: string): Promise<CreatedEvmWallet> {
  const recoveryPhrase = createRecoveryPhrase();
  const address = deriveEvmAddress(recoveryPhrase);
  const encryptedSecret = await encryptSecret(recoveryPhrase, password);
  return { recoveryPhrase, address, encryptedSecret };
}

/** Imports a BIP-39 phrase and returns its first standard EVM account plus encrypted local material. */
export async function importEvmWallet(
  recoveryPhrase: string,
  password: string
): Promise<CreatedEvmWallet> {
  const normalized = recoveryPhrase.trim().split(/\s+/).join(" ");
  if (!isValidRecoveryPhrase(normalized)) throw new Error("INVALID_RECOVERY_PHRASE");
  const address = deriveEvmAddress(normalized);
  const encryptedSecret = await encryptSecret(normalized, password);
  return { recoveryPhrase: normalized, address, encryptedSecret };
}

/** Unlocks an encrypted phrase and derives the public EVM address. */
export async function unlockEvmWallet(
  encryptedSecret: EncryptedSecret,
  password: string
): Promise<UnlockedEvmWallet> {
  const recoveryPhrase = await decryptSecret(encryptedSecret, password);
  if (!isValidRecoveryPhrase(recoveryPhrase)) throw new Error("INVALID_RECOVERY_PHRASE");
  return { recoveryPhrase, address: deriveEvmAddress(recoveryPhrase) };
}
