import { describe, expect, it } from "vitest";
import {
  getNovaMainnetChainTarget,
  isNovaMainnetChainId,
  NOVA_MAINNET_CHAIN_TARGETS
} from "./chain-catalog";

describe("NOVA V1 mainnet product allowlist", () => {
  it("contains exactly the seven approved native assets and excludes NEAR and XMR", () => {
    expect(NOVA_MAINNET_CHAIN_TARGETS.map((chain) => chain.symbol)).toEqual([
      "BTC", "ETH", "BNB", "TRX", "XRP", "SOL", "XLM"
    ]);
    expect(NOVA_MAINNET_CHAIN_TARGETS).toHaveLength(7);
    expect(isNovaMainnetChainId("near:mainnet")).toBe(false);
    expect(isNovaMainnetChainId("monero:mainnet")).toBe(false);
  });

  it("identifies production network records only", () => {
    for (const chain of NOVA_MAINNET_CHAIN_TARGETS) {
      expect(chain.environment).toBe("mainnet");
      expect(chain.id.toLowerCase()).not.toContain("testnet");
      expect(chain.id.toLowerCase()).not.toContain("devnet");
      expect(chain.id.toLowerCase()).not.toContain("localhost");
    }
  });

  it("pins ETH and BNB to chain IDs 1 and 56", () => {
    expect(getNovaMainnetChainTarget("eip155:1")).toMatchObject({symbol:"ETH",chainId:1,family:"evm"});
    expect(getNovaMainnetChainTarget("eip155:56")).toMatchObject({symbol:"BNB",chainId:56,family:"evm"});
  });

  it("excludes unrelated EVM networks and unsupported chains", () => {
    for (const chainId of [10, 100, 137, 324, 999, 8453, 42161, 43114, 11155111]) {
      expect(isNovaMainnetChainId("eip155:" + chainId)).toBe(false);
    }
    expect(isNovaMainnetChainId("dogecoin:mainnet")).toBe(false);
    expect(isNovaMainnetChainId("cardano:mainnet")).toBe(false);
  });
});
