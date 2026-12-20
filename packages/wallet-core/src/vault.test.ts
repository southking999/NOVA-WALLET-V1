import "fake-indexeddb/auto";
import { afterEach, describe, expect, it } from "vitest";
import {
  decryptSecret,
  encryptSecret,
  type EncryptedSecret
} from "./vault";
import {
  deleteEncryptedVault,
  loadEncryptedVault,
  saveEncryptedVault
} from "./vault-storage";

const TEST_ONLY_SECRET = "FAKE TEST-ONLY RECOVERY PHRASE — NOT A REAL WALLET";

afterEach(async () => {
  await deleteEncryptedVault();
});

describe("local encrypted vault security boundary", () => {
  it("encrypts with randomized salt and IV and decrypts only with the correct password", async () => {
    const first = await encryptSecret(TEST_ONLY_SECRET, "test-password-one");
    const second = await encryptSecret(TEST_ONLY_SECRET, "test-password-one");

    expect(first.cipher).toBe("AES-256-GCM");
    expect(first.kdf).toBe("PBKDF2-SHA-256");
    expect(first.ciphertext).not.toBe(TEST_ONLY_SECRET);
    expect(first.salt).not.toBe(second.salt);
    expect(first.iv).not.toBe(second.iv);
    await expect(decryptSecret(first, "test-password-one")).resolves.toBe(TEST_ONLY_SECRET);
    await expect(decryptSecret(first, "wrong-password")).rejects.toBeDefined();
  });

  it("rejects ciphertext tampering and unsupported envelope metadata", async () => {
    const envelope = await encryptSecret(TEST_ONLY_SECRET, "test-password");
    const tampered: EncryptedSecret = {
      ...envelope,
      ciphertext: envelope.ciphertext.slice(0, -4) + "AAAA"
    };
    await expect(decryptSecret(tampered, "test-password")).rejects.toBeDefined();
    await expect(
      decryptSecret({ ...envelope, iterations: envelope.iterations + 1 }, "test-password")
    ).rejects.toThrow("UNSUPPORTED_VAULT_FORMAT");
  });

  it("persists only the encrypted envelope in IndexedDB and can delete it", async () => {
    const envelope = await encryptSecret(TEST_ONLY_SECRET, "test-password");
    await saveEncryptedVault(envelope);

    const stored = await loadEncryptedVault();
    expect(stored).toEqual(envelope);
    expect(JSON.stringify(stored)).not.toContain(TEST_ONLY_SECRET);
    await expect(decryptSecret(stored!, "test-password")).resolves.toBe(TEST_ONLY_SECRET);

    await deleteEncryptedVault();
    await expect(loadEncryptedVault()).resolves.toBeNull();
  });

  it("rejects malformed stored records instead of treating them as valid vaults", async () => {
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("nova-wallet-v1", 1);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction("encrypted-vaults", "readwrite");
      transaction.objectStore("encrypted-vaults").put(
        { format: "nova-vault-v1", ciphertext: "not-a-valid-envelope" },
        "default"
      );
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
    });
    database.close();

    await expect(loadEncryptedVault()).rejects.toThrow("INVALID_STORED_VAULT");
  });
});
