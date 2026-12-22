import * as SecureStore from "expo-secure-store";

export type TronLocalActivityStatus =
  | "signed-not-broadcast"
  | "broadcast-accepted"
  | "uncertain"
  | "solidified-success"
  | "solidified-failed"
  | "solidified-unknown";

export interface TronLocalActivity {
  readonly network: "tron-mainnet";
  readonly transactionId: string;
  readonly from: string;
  readonly to: string;
  readonly amountSun: string;
  readonly createdAt: string;
  readonly status: TronLocalActivityStatus;
  readonly feeSun?: string;
  readonly blockNumber?: string;
}

const STORAGE_KEY = "nova.wallet.v1.local-tron-activity";
const MAX_ITEMS = 8;
const MAX_STORAGE_BYTES = 1_850;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isDigits(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 &&
    [...value].every((character) => character >= "0" && character <= "9");
}

function isTronActivity(value: unknown): value is TronLocalActivity {
  if (!isRecord(value)) return false;
  if (value.network !== "tron-mainnet") return false;
  if (typeof value.transactionId !== "string" ||
      !/^[0-9a-fA-F]{64}$/.test(value.transactionId)) return false;
  if (typeof value.from !== "string" || !/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(value.from)) return false;
  if (typeof value.to !== "string" || !/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(value.to)) return false;
  if (!isDigits(value.amountSun)) return false;
  if (typeof value.createdAt !== "string" || !Number.isFinite(Date.parse(value.createdAt))) return false;
  if (![
    "signed-not-broadcast", "broadcast-accepted", "uncertain",
    "solidified-success", "solidified-failed", "solidified-unknown"
  ].includes(String(value.status))) return false;
  if (value.feeSun !== undefined && !isDigits(value.feeSun)) return false;
  if (value.blockNumber !== undefined && !isDigits(value.blockNumber)) return false;
  return true;
}

/** Persists only public transaction metadata, never signed payloads or wallet secrets. */
export async function loadTronLocalActivity(): Promise<TronLocalActivity[]> {
  const serialized = await SecureStore.getItemAsync(STORAGE_KEY, {
    keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY
  });
  if (serialized === null) return [];
  if (new TextEncoder().encode(serialized).byteLength > MAX_STORAGE_BYTES) {
    throw new Error("TRON_ACTIVITY_STORAGE_TOO_LARGE");
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(serialized);
  } catch {
    throw new Error("TRON_ACTIVITY_STORAGE_INVALID");
  }
  if (!Array.isArray(parsed) || parsed.length > MAX_ITEMS || !parsed.every(isTronActivity)) {
    throw new Error("TRON_ACTIVITY_STORAGE_INVALID");
  }
  return parsed;
}

async function persist(items: readonly TronLocalActivity[]): Promise<void> {
  const bounded = [...items].slice(0, MAX_ITEMS);
  let serialized = JSON.stringify(bounded);
  while (new TextEncoder().encode(serialized).byteLength > MAX_STORAGE_BYTES && bounded.length > 1) {
    bounded.pop();
    serialized = JSON.stringify(bounded);
  }
  if (new TextEncoder().encode(serialized).byteLength > MAX_STORAGE_BYTES) {
    throw new Error("TRON_ACTIVITY_RECORD_TOO_LARGE");
  }
  await SecureStore.setItemAsync(STORAGE_KEY, serialized, {
    keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY
  });
}

export async function saveTronLocalActivity(item: TronLocalActivity): Promise<void> {
  if (!isTronActivity(item)) throw new Error("TRON_ACTIVITY_RECORD_INVALID");
  const existing = await loadTronLocalActivity();
  const next = [
    item,
    ...existing.filter((current) =>
      current.transactionId.toLowerCase() !== item.transactionId.toLowerCase()
    )
  ].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  await persist(next);
}

export async function updateTronLocalActivity(input: {
  readonly transactionId: string;
  readonly status: TronLocalActivityStatus;
  readonly feeSun?: string;
  readonly blockNumber?: string;
}): Promise<void> {
  const existing = await loadTronLocalActivity();
  const next = existing.map((item) => {
    if (item.transactionId.toLowerCase() !== input.transactionId.toLowerCase()) return item;
    return {
      ...item,
      status: input.status,
      ...(input.feeSun !== undefined ? { feeSun: input.feeSun } : {}),
      ...(input.blockNumber !== undefined ? { blockNumber: input.blockNumber } : {})
    } satisfies TronLocalActivity;
  });
  await persist(next);
}
