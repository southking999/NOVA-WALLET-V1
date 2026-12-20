import type { ChainFamily } from "./types";

/**
 * Product allowlist for NOVA V1 native assets.
 * This scopes product exposure; it does not claim each chain's complete wallet
 * operations have passed mainnet acceptance.
 */
export interface NovaMainnetChainTarget {
  readonly id: string;
  readonly name: string;
  readonly symbol: string;
  readonly family: ChainFamily;
  readonly environment: "mainnet";
  readonly chainId?: number;
}

export const NOVA_MAINNET_CHAIN_TARGETS = [
  { id: "bitcoin:mainnet", name: "Bitcoin", symbol: "BTC", family: "bitcoin", environment: "mainnet" },
  { id: "eip155:1", name: "Ethereum", symbol: "ETH", family: "evm", chainId: 1, environment: "mainnet" },
  { id: "eip155:56", name: "BNB Smart Chain", symbol: "BNB", family: "evm", chainId: 56, environment: "mainnet" },
  { id: "tron:mainnet", name: "TRON", symbol: "TRX", family: "tron", environment: "mainnet" },
  { id: "xrpl:mainnet", name: "XRP Ledger", symbol: "XRP", family: "xrpl", environment: "mainnet" },
  { id: "solana:mainnet", name: "Solana", symbol: "SOL", family: "solana", environment: "mainnet" },
  { id: "stellar:pubnet", name: "Stellar", symbol: "XLM", family: "stellar", environment: "mainnet" }
] as const satisfies readonly NovaMainnetChainTarget[];

export type NovaMainnetChainId = typeof NOVA_MAINNET_CHAIN_TARGETS[number]["id"];
export type NovaAssetSymbol = typeof NOVA_MAINNET_CHAIN_TARGETS[number]["symbol"];

export function isNovaMainnetChainId(value: string): value is NovaMainnetChainId {
  return NOVA_MAINNET_CHAIN_TARGETS.some((chain) => chain.id === value);
}

export function getNovaMainnetChainTarget(value: string): NovaMainnetChainTarget | undefined {
  return NOVA_MAINNET_CHAIN_TARGETS.find((chain) => chain.id === value);
}
