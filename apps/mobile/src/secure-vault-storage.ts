import * as SecureStore from "expo-secure-store";
import type { EncryptedSecret } from "@nova/wallet-core";

const STORAGE_KEY = "nova.wallet.v1.encrypted-secret";
const BACKUP_CONFIRMED_KEY = "nova.wallet.v1.recovery-phrase-backup-confirmed";
const MAX_SECURE_STORE_BYTES = 2048;

function isEncryptedSecret(value: unknown): value is EncryptedSecret {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Record<string, unknown>;
  return candidate.format === "nova-vault-v1" &&
    candidate.kdf === "PBKDF2-SHA-256" &&
    candidate.iterations === 310_000 &&
    candidate.cipher === "AES-256-GCM" &&
    typeof candidate.salt === "string" &&
    typeof candidate.iv === "string" &&
    typeof candidate.ciphertext === "string";
}

/**
 * Stores only the password-encrypted vault envelope.
 * Android SecureStore encrypts persisted values with Android Keystore.
 * The plaintext phrase and wallet password are never written to storage.
 */
export async function saveEncryptedSecret(secret: EncryptedSecret): Promise<void> {
  if (!isEncryptedSecret(secret)) throw new Error("INVALID_ENCRYPTED_VAULT");
  const serialized = JSON.stringify(secret);
  if (new TextEncoder().encode(serialized).byteLength > MAX_SECURE_STORE_BYTES) {
    throw new Error("ENCRYPTED_VAULT_TOO_LARGE");
  }
  await SecureStore.setItemAsync(STORAGE_KEY, serialized, {
    keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY
  });
}

export async function loadEncryptedSecret(): Promise<EncryptedSecret | null> {
  const serialized = await SecureStore.getItemAsync(STORAGE_KEY, {
    keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY
  });
  if (serialized === null) return null;
  if (new TextEncoder().encode(serialized).byteLength > MAX_SECURE_STORE_BYTES) {
    throw new Error("INVALID_STORED_VAULT");
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(serialized);
  } catch {
    throw new Error("INVALID_STORED_VAULT");
  }
  if (!isEncryptedSecret(parsed)) throw new Error("INVALID_STORED_VAULT");
  return parsed;
}

/**
 * Missing status is deliberately treated as not confirmed. This safely
 * migrates existing installations without falsely showing a completed backup.
 */
export async function loadRecoveryPhraseBackupConfirmed(): Promise<boolean> {
  const value = await SecureStore.getItemAsync(BACKUP_CONFIRMED_KEY, {
    keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY
  });
  return value === "true";
}

/** Stores only a boolean status; never stores the phrase or private key. */
export async function saveRecoveryPhraseBackupConfirmed(confirmed: boolean): Promise<void> {
  await SecureStore.setItemAsync(BACKUP_CONFIRMED_KEY, confirmed ? "true" : "false", {
    keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY
  });
}

export async function deleteEncryptedSecret(): Promise<void> {
  await SecureStore.deleteItemAsync(STORAGE_KEY);
  await SecureStore.deleteItemAsync(BACKUP_CONFIRMED_KEY);
}
