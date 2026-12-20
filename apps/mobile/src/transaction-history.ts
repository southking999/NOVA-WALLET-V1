import * as SecureStore from "expo-secure-store";
import type { EvmNetworkId } from "@nova/wallet-core";

export type LocalEvmActivityStatus = "submitted" | "uncertain" | "confirmed" | "reverted";

export interface LocalEvmTransactionActivity {
  readonly network: EvmNetworkId;
  readonly chainId: 1 | 56;
  readonly transactionHash: string;
  readonly from: string;
  readonly to: string;
  readonly valueWei: string;
  readonly createdAt: string;
  readonly status: LocalEvmActivityStatus;
  readonly blockNumber?: string;
  readonly confirmations?: string;
}

const STORAGE_KEY = "nova.wallet.v1.local-evm-activity";
const MAX_ITEMS = 8;
const MAX_STORAGE_BYTES = 1_850;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isActivity(value: unknown): value is LocalEvmTransactionActivity {
  if (!isRecord(value)) return false;
  const network = value.network;
  const chainId = value.chainId;
  if (network !== "ethereum-mainnet" && network !== "bsc-mainnet") return false;
  if ((network === "ethereum-mainnet" && chainId !== 1) ||
      (network === "bsc-mainnet" && chainId !== 56)) return false;
  if (typeof value.transactionHash !== "string" || !/^0x[0-9a-fA-F]{64}$/.test(value.transactionHash)) return false;
  if (typeof value.from !== "string" || !/^0x[0-9a-fA-F]{40}$/.test(value.from)) return false;
  if (typeof value.to !== "string" || !/^0x[0-9a-fA-F]{40}$/.test(value.to)) return false;
  if (typeof value.valueWei !== "string" || !/^\d+$/.test(value.valueWei)) return false;
  if (typeof value.createdAt !== "string" || !Number.isFinite(Date.parse(value.createdAt))) return false;
  if (!["submitted", "uncertain", "confirmed", "reverted"].includes(String(value.status))) return false;
  if (value.blockNumber !== undefined && (typeof value.blockNumber !== "string" || !/^\d+$/.test(value.blockNumber))) return false;
  if (value.confirmations !== undefined && (typeof value.confirmations !== "string" || !/^\d+$/.test(value.confirmations))) return false;
  return true;
}

/**
 * Stores only public transaction metadata locally. No mnemonic, private key,
 * wallet password, signed raw transaction, or RPC credential is persisted.
 * The record is deliberately bounded because SecureStore is not a database.
 */
export async function loadLocalEvmTransactionHistory(): Promise<LocalEvmTransactionActivity[]> {
  const serialized = await SecureStore.getItemAsync(STORAGE_KEY, {
    keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY
  });
  if (serialized === null) return [];
  if (new TextEncoder().encode(serialized).byteLength > MAX_STORAGE_BYTES) {
    throw new Error("LOCAL_ACTIVITY_STORAGE_TOO_LARGE");
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(serialized);
  } catch {
    throw new Error("LOCAL_ACTIVITY_STORAGE_INVALID");
  }
  if (!Array.isArray(parsed) || parsed.length > MAX_ITEMS || !parsed.every(isActivity)) {
    throw new Error("LOCAL_ACTIVITY_STORAGE_INVALID");
  }
  return parsed;
}

async function persistBounded(items: readonly LocalEvmTransactionActivity[]): Promise<void> {
  const bounded = [...items].slice(0, MAX_ITEMS);
  let serialized = JSON.stringify(bounded);
  while (new TextEncoder().encode(serialized).byteLength > MAX_STORAGE_BYTES && bounded.length > 1) {
    bounded.pop();
    serialized = JSON.stringify(bounded);
  }
  if (new TextEncoder().encode(serialized).byteLength > MAX_STORAGE_BYTES) {
    throw new Error("LOCAL_ACTIVITY_RECORD_TOO_LARGE");
  }
  await SecureStore.setItemAsync(STORAGE_KEY, serialized, {
    keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY
  });
}

export async function saveLocalEvmTransactionActivity(
  activity: LocalEvmTransactionActivity
): Promise<void> {
  if (!isActivity(activity)) throw new Error("LOCAL_ACTIVITY_RECORD_INVALID");
  const existing = await loadLocalEvmTransactionHistory();
  const next = [
    activity,
    ...existing.filter((item) =>
      !(item.network === activity.network &&
        item.transactionHash.toLowerCase() === activity.transactionHash.toLowerCase())
    )
  ].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  await persistBounded(next);
}

export async function updateLocalEvmTransactionActivity(input: {
  readonly network: EvmNetworkId;
  readonly transactionHash: string;
  readonly status: LocalEvmActivityStatus;
  readonly blockNumber?: string;
  readonly confirmations?: string;
}): Promise<void> {
  const existing = await loadLocalEvmTransactionHistory();
  const next = existing.map((item) => {
    if (item.network !== input.network ||
        item.transactionHash.toLowerCase() !== input.transactionHash.toLowerCase()) return item;
    const updated: LocalEvmTransactionActivity = {
      ...item,
      status: input.status,
      ...(input.blockNumber !== undefined ? { blockNumber: input.blockNumber } : {}),
      ...(input.confirmations !== undefined ? { confirmations: input.confirmations } : {})
    };
    return updated;
  });
  await persistBounded(next);
}
