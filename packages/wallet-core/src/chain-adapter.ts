import type { ChainRef } from "./types";

export interface ChainAdapter {
  readonly chain: ChainRef;
  validateAddress(address: string): boolean;
  getBalance(address: string, signal?: AbortSignal): Promise<bigint>;
}

/**
 * Adapters must be explicit about network identity. Never infer a mainnet
 * from a missing or malformed chain identifier.
 */
export function assertSameNetwork(expected: ChainRef, actual: ChainRef): void {
  if (expected.family !== actual.family || expected.network !== actual.network) {
    throw new Error("NETWORK_MISMATCH");
  }
}
