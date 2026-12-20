import { describe, expect, it } from "vitest";
import { parseTransaction, recoverTransactionAddress } from "viem";
import { signEvmTransaction, signEncryptedEvmTransaction } from "./evm-signing";
import { encryptSecret } from "./vault";

const fixturePhrase = "test test test test test test test test test test test junk";
const fixtureAddress = "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266";
const recipient = "0x000000000000000000000000000000000000dEaD";

const request = {
  network: "ethereum-mainnet" as const,
  recoveryPhrase: fixturePhrase,
  from: fixtureAddress,
  to: recipient,
  value: 1n,
  nonce: 0,
  gas: 21_000n,
  maxFeePerGas: 2_000_000_000n,
  maxPriorityFeePerGas: 1_000_000_000n
};

describe("local EVM transaction signing", () => {
  it("signs an EIP-1559 transaction for Ethereum mainnet without exposing a private key", async () => {
    const serialized = await signEvmTransaction(request);
    expect(serialized.startsWith("0x02")).toBe(true);
    const parsed = parseTransaction(serialized);
    expect(parsed.chainId).toBe(1);
    expect(parsed.to?.toLowerCase()).toBe(recipient.toLowerCase());
    expect(parsed.value).toBe(1n);
    expect(await recoverTransactionAddress({ serializedTransaction: serialized as `0x02${string}` }))
      .toBe(fixtureAddress);
  });

  it("binds the signature to BNB Smart Chain mainnet when selected", async () => {
    const serialized = await signEvmTransaction({ ...request, network: "bsc-mainnet" });
    expect(parseTransaction(serialized).chainId).toBe(56);
    expect(await recoverTransactionAddress({ serializedTransaction: serialized as `0x02${string}` }))
      .toBe(fixtureAddress);
  });

  it("rejects a sender that does not match the selected mnemonic path", async () => {
    await expect(signEvmTransaction({ ...request, from: "0x0000000000000000000000000000000000000001" }))
      .rejects.toThrow("EVM_SENDER_DERIVATION_MISMATCH");
  });

  it("rejects invalid recipients, negative values and malformed call data", async () => {
    await expect(signEvmTransaction({ ...request, to: "not-an-address" }))
      .rejects.toThrow("INVALID_EVM_RECIPIENT");
    await expect(signEvmTransaction({ ...request, value: -1n }))
      .rejects.toThrow("INVALID_EVM_VALUE");
    await expect(signEvmTransaction({ ...request, data: "0x123" as `0x${string}` }))
      .rejects.toThrow("INVALID_EVM_CALLDATA");
  });

  it("rejects invalid fee relationships and nonce values", async () => {
    await expect(signEvmTransaction({ ...request, maxFeePerGas: 1n, maxPriorityFeePerGas: 2n }))
      .rejects.toThrow("INVALID_EVM_FEE");
    await expect(signEvmTransaction({ ...request, nonce: -1 }))
      .rejects.toThrow("INVALID_EVM_NONCE");
  });
});

describe("encrypted-vault to local signer handoff", () => {
  it("signs directly from the encrypted vault without returning plaintext recovery material", async () => {
    const { mnemonicToAccount } = await import("viem/accounts");
    const account = mnemonicToAccount(fixturePhrase);
    const encryptedSecret = await encryptSecret(fixturePhrase, "test-only-password");
    const serialized = await signEncryptedEvmTransaction({
      encryptedSecret,
      password: "test-only-password",
      transaction: {
        network: "ethereum-mainnet",
        from: account.address,
        to: recipient,
        value: 42n,
        nonce: 3,
        gas: 21_000n,
        maxFeePerGas: 3_000_000_000n,
        maxPriorityFeePerGas: 1_000_000_000n
      }
    });
    expect(parseTransaction(serialized).chainId).toBe(1);
    expect(await recoverTransactionAddress({
      serializedTransaction: serialized as `0x02${string}`
    })).toBe(account.address);
    expect(typeof serialized).toBe("string");
    expect(serialized).not.toContain(fixturePhrase);
  });

  it("fails closed when the local vault password is wrong", async () => {
    const encryptedSecret = await encryptSecret(fixturePhrase, "correct-test-password");
    await expect(signEncryptedEvmTransaction({
      encryptedSecret,
      password: "wrong-test-password",
      transaction: {
        network: "ethereum-mainnet",
        to: recipient,
        value: 1n,
        nonce: 0,
        gas: 21_000n,
        maxFeePerGas: 3_000_000_000n,
        maxPriorityFeePerGas: 1_000_000_000n
      }
    })).rejects.toBeDefined();
  });
});
