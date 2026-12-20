import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { deleteEncryptedVault, loadEncryptedVault, saveEncryptedVault } from "../src/vault-storage";
import { encryptSecret } from "../src/vault";

describe("encrypted vault browser storage", () => {
  beforeEach(async () => {
    await deleteEncryptedVault();
  });

  it("stores and retrieves only the encrypted envelope", async () => {
    const envelope = await encryptSecret("test phrase", "test password");
    await saveEncryptedVault(envelope);
    expect(await loadEncryptedVault()).toEqual(envelope);
  });

  it("returns null when no vault exists", async () => {
    expect(await loadEncryptedVault()).toBeNull();
  });

  it("deletes the local encrypted vault", async () => {
    const envelope = await encryptSecret("test phrase", "test password");
    await saveEncryptedVault(envelope);
    await deleteEncryptedVault();
    expect(await loadEncryptedVault()).toBeNull();
  });
});
