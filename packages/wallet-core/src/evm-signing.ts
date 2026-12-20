import { mnemonicToAccount } from "viem/accounts";
import { EVM_NETWORKS, type EvmNetworkId } from "./evm-read";
import { isValidRecoveryPhrase } from "./mnemonic";

/**
 * A fully populated EIP-1559 transaction request.
 * Values are supplied by the caller after fetching fresh mainnet nonce,
 * gas estimate and fee data. This module never fetches RPC data or broadcasts.
 */
export interface EvmSigningRequest {
  readonly network: EvmNetworkId;
  readonly recoveryPhrase: string;
  readonly to: string;
  readonly value: bigint;
  readonly nonce: number;
  readonly gas: bigint;
  readonly maxFeePerGas: bigint;
  readonly maxPriorityFeePerGas: bigint;
  readonly data?: `0x${string}`;
  readonly from?: string;
  readonly accountIndex?: number;
  readonly addressIndex?: number;
}

const ADDRESS_PATTERN = /^0x[0-9a-fA-F]{40}$/;
const HEX_DATA_PATTERN = /^0x(?:[0-9a-fA-F]{2})*$/;

function assertNonNegativeSafeIndex(value: number, code: string): void {
  if (!Number.isSafeInteger(value) || value < 0) throw new Error(code);
}

/**
 * Signs an EIP-1559 transaction locally for Ethereum or BNB Smart Chain.
 *
 * The recovery phrase is consumed only in process memory. The function
 * returns the signed serialized transaction, never a private key. It does
 * not submit the transaction to an RPC endpoint.
 *
 * The caller must display the exact network, recipient, value, fee and
 * decoded execution effects and obtain the user's explicit approval before
 * calling this function. This primitive is not a substitute for that UI gate.
 *
 * JavaScript runtimes cannot guarantee zeroization of immutable strings or
 * internal library key objects. Production threat modelling must account for
 * that platform limitation.
 */
export async function signEvmTransaction(
  request: EvmSigningRequest
): Promise<`0x${string}`> {
  const network = EVM_NETWORKS[request.network];
  if (!network) throw new Error("UNSUPPORTED_EVM_NETWORK");

  const phrase = request.recoveryPhrase.trim().split(/\s+/).join(" ");
  if (!phrase || !isValidRecoveryPhrase(phrase)) {
    throw new Error("INVALID_RECOVERY_PHRASE");
  }
  if (!ADDRESS_PATTERN.test(request.to)) throw new Error("INVALID_EVM_RECIPIENT");
  if (request.from !== undefined && !ADDRESS_PATTERN.test(request.from)) {
    throw new Error("INVALID_EVM_SENDER");
  }
  if (request.from !== undefined) {
    // Sender is checked against the selected derivation below.
  }
  if (!Number.isSafeInteger(request.nonce) || request.nonce < 0) {
    throw new Error("INVALID_EVM_NONCE");
  }
  if (request.value < 0n) throw new Error("INVALID_EVM_VALUE");
  if (request.gas <= 0n) throw new Error("INVALID_EVM_GAS_LIMIT");
  if (request.maxFeePerGas <= 0n || request.maxPriorityFeePerGas < 0n ||
      request.maxPriorityFeePerGas > request.maxFeePerGas) {
    throw new Error("INVALID_EVM_FEE");
  }
  const data = request.data ?? "0x";
  if (!HEX_DATA_PATTERN.test(data)) throw new Error("INVALID_EVM_CALLDATA");

  const accountIndex = request.accountIndex ?? 0;
  const addressIndex = request.addressIndex ?? 0;
  assertNonNegativeSafeIndex(accountIndex, "INVALID_ACCOUNT_INDEX");
  assertNonNegativeSafeIndex(addressIndex, "INVALID_ADDRESS_INDEX");

  const account = mnemonicToAccount(phrase, { accountIndex, addressIndex });
  if (request.from && account.address.toLowerCase() !== request.from.toLowerCase()) {
    throw new Error("EVM_SENDER_DERIVATION_MISMATCH");
  }

  return account.signTransaction({
    type: "eip1559",
    chainId: network.chainId,
    nonce: request.nonce,
    to: request.to as `0x${string}`,
    value: request.value,
    gas: request.gas,
    maxFeePerGas: request.maxFeePerGas,
    maxPriorityFeePerGas: request.maxPriorityFeePerGas,
    data
  });
}

import { decryptSecret, type EncryptedSecret } from "./vault";

/**
 * Decrypts the local encrypted vault and signs without returning the plaintext
 * recovery phrase to the caller. This function performs no network request and
 * never broadcasts. The caller must complete its explicit transaction review
 * and approval flow before invoking it.
 *
 * JavaScript strings and cryptographic library internals cannot be reliably
 * zeroized; the local-only boundary reduces exposure but is not a hardware
 * wallet or a guarantee against a compromised runtime.
 */
export async function signEncryptedEvmTransaction(args: {
  readonly encryptedSecret: EncryptedSecret;
  readonly password: string;
  readonly transaction: Omit<EvmSigningRequest, "recoveryPhrase">;
}): Promise<`0x${string}`> {
  let recoveryPhrase = await decryptSecret(args.encryptedSecret, args.password);
  try {
    return await signEvmTransaction({
      ...args.transaction,
      recoveryPhrase
    });
  } finally {
    recoveryPhrase = "";
  }
}
