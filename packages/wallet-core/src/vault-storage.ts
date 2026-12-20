import type { EncryptedSecret } from "./vault";

const DATABASE_NAME = "nova-wallet-v1";
const DATABASE_VERSION = 1;
const STORE_NAME = "encrypted-vaults";
const DEFAULT_VAULT_KEY = "default";

function openDatabase(): Promise<IDBDatabase> {
  if (typeof indexedDB === "undefined") return Promise.reject(new Error("INDEXEDDB_UNAVAILABLE"));

  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(STORE_NAME)) {
        database.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("VAULT_DATABASE_OPEN_FAILED"));
    request.onblocked = () => reject(new Error("VAULT_DATABASE_BLOCKED"));
  });
}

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

/** Persists only an encrypted envelope in browser IndexedDB; never stores a password or phrase. */
export async function saveEncryptedVault(envelope: EncryptedSecret): Promise<void> {
  const database = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, "readwrite");
      transaction.objectStore(STORE_NAME).put(envelope, DEFAULT_VAULT_KEY);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error ?? new Error("VAULT_SAVE_FAILED"));
      transaction.onabort = () => reject(transaction.error ?? new Error("VAULT_SAVE_ABORTED"));
    });
  } finally {
    database.close();
  }
}

/** Returns null when no local vault exists. Stored content is treated as untrusted input. */
export async function loadEncryptedVault(): Promise<EncryptedSecret | null> {
  const database = await openDatabase();
  try {
    return await new Promise<EncryptedSecret | null>((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, "readonly");
      const request = transaction.objectStore(STORE_NAME).get(DEFAULT_VAULT_KEY);
      let result: EncryptedSecret | null = null;
      request.onsuccess = () => {
        if (request.result !== undefined) {
          if (!isEncryptedSecret(request.result)) {
            reject(new Error("INVALID_STORED_VAULT"));
            return;
          }
          result = request.result;
        }
      };
      request.onerror = () => reject(request.error ?? new Error("VAULT_READ_FAILED"));
      transaction.oncomplete = () => resolve(result);
      transaction.onerror = () => reject(transaction.error ?? new Error("VAULT_READ_FAILED"));
      transaction.onabort = () => reject(transaction.error ?? new Error("VAULT_READ_ABORTED"));
    });
  } finally {
    database.close();
  }
}

/** Deletes the encrypted local vault. This does not affect blockchain accounts or funds. */
export async function deleteEncryptedVault(): Promise<void> {
  const database = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, "readwrite");
      transaction.objectStore(STORE_NAME).delete(DEFAULT_VAULT_KEY);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error ?? new Error("VAULT_DELETE_FAILED"));
      transaction.onabort = () => reject(transaction.error ?? new Error("VAULT_DELETE_ABORTED"));
    });
  } finally {
    database.close();
  }
}
