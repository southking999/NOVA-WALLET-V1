import { describe, expect, it, vi } from "vitest";
import {
  EVM_NETWORKS,
  fetchEvmAccountSnapshot,
  formatEvmNativeBalance,
  type EvmRpcFetch
} from "./evm-read";

const address = "0x1111111111111111111111111111111111111111";
const blockNumber = "0x123456";
const blockHash = "0x" + "ab".repeat(32);
const endpoints = EVM_NETWORKS["ethereum-mainnet"].rpcUrls;
const endpoint0 = endpoints[0]!;
const endpoint1 = endpoints[1]!;
const endpoint2 = endpoints[2]!;

type ProviderFixture = {
  chainId?: string;
  head?: string;
  blockHash?: string;
  balance?: string;
  fail?: boolean;
};

function fakeRpc(fixtures: Record<string, ProviderFixture>): EvmRpcFetch {
  return vi.fn(async (input, init) => {
    const url = String(input);
    const fixture = fixtures[url];
    if (!fixture || fixture.fail) throw new Error("fixture unavailable");
    const body = JSON.parse(String(init?.body)) as {
      id: number;
      method: string;
      params: unknown[];
    };
    let result: unknown;
    switch (body.method) {
      case "eth_chainId":
        result = fixture.chainId ?? "0x1";
        break;
      case "eth_blockNumber":
        result = fixture.head ?? blockNumber;
        break;
      case "eth_getBlockByNumber":
        result = {
          number: body.params[0],
          hash: fixture.blockHash ?? blockHash
        };
        break;
      case "eth_getBalance":
        result = fixture.balance ?? "0x16345785d8a0000";
        break;
      default:
        throw new Error("unexpected RPC method");
    }
    return new Response(JSON.stringify({
      jsonrpc: "2.0",
      id: body.id,
      result
    }), { status: 200, headers: { "content-type": "application/json" } });
  }) as unknown as EvmRpcFetch;
}

function healthyProviders(overrides: Record<string, ProviderFixture> = {}) {
  return Object.fromEntries(endpoints.map((url) => [
    url,
    { chainId: "0x1", head: blockNumber, blockHash, balance: "0x16345785d8a0000", ...overrides[url] }
  ]));
}

describe("Ethereum Mainnet multi-provider account read", () => {
  it("returns a snapshot only after two endpoints agree at one pinned mainnet block", async () => {
    const fetcher = fakeRpc(healthyProviders());
    const snapshot = await fetchEvmAccountSnapshot({
      network: "ethereum-mainnet",
      address,
      fetcher
    });

    expect(snapshot.network.chainId).toBe(1);
    expect(snapshot.network.caip2).toBe("eip155:1");
    expect(snapshot.blockNumber).toBe(BigInt(blockNumber));
    expect(snapshot.balanceWei).toBe(0x16345785d8a0000n);
    expect(snapshot.blockHash).toBe(blockHash);
    expect(snapshot.agreeingEndpoints).toBe(3);
    expect(snapshot.configuredEndpoints).toBe(3);

    const requests = vi.mocked(fetcher).mock.calls.map((call) =>
      JSON.parse(String(call[1]?.body)) as { method: string; params: unknown[] }
    );
    const pinnedReads = requests.filter((request) => request.method === "eth_getBalance");
    expect(pinnedReads).toHaveLength(3);
    expect(pinnedReads.every((request) => request.params[1] === blockNumber)).toBe(true);
  });

  it("continues with a two-endpoint quorum when one public endpoint is unavailable", async () => {
    const fixtures = healthyProviders({
      [endpoint2]: { fail: true }
    });
    const snapshot = await fetchEvmAccountSnapshot({
      network: "ethereum-mainnet",
      address,
      fetcher: fakeRpc(fixtures)
    });
    expect(snapshot.agreeingEndpoints).toBe(2);
    expect(snapshot.configuredEndpoints).toBe(3);
  });

  it("rejects responses from a non-mainnet RPC when no mainnet quorum remains", async () => {
    const fixtures = healthyProviders({
      [endpoint0]: { chainId: "0x2" },
      [endpoint1]: { chainId: "0x2" },
      [endpoint2]: { fail: true }
    });
    await expect(fetchEvmAccountSnapshot({
      network: "ethereum-mainnet",
      address,
      fetcher: fakeRpc(fixtures)
    })).rejects.toThrow("EVM_RPC_CHAIN_MISMATCH");
  });

  it("rejects a balance disagreement instead of guessing which provider is correct", async () => {
    const fixtures = healthyProviders({
      [endpoint0]: { balance: "0x1" },
      [endpoint1]: { balance: "0x2" }
    });
    await expect(fetchEvmAccountSnapshot({
      network: "ethereum-mainnet",
      address,
      fetcher: fakeRpc(fixtures)
    })).rejects.toThrow("EVM_RPC_NO_CONSENSUS");
  });

  it("rejects a block-hash disagreement even when balances happen to match", async () => {
    const fixtures = healthyProviders({
      [endpoint0]: { blockHash: "0x" + "cd".repeat(32) },
      [endpoint1]: { blockHash: "0x" + "ef".repeat(32) }
    });
    await expect(fetchEvmAccountSnapshot({
      network: "ethereum-mainnet",
      address,
      fetcher: fakeRpc(fixtures)
    })).rejects.toThrow("EVM_RPC_NO_CONSENSUS");
  });

  it("rejects a lone endpoint because a single response is not a quorum", async () => {
    const fixtures = healthyProviders({
      [endpoint1]: { fail: true },
      [endpoint2]: { fail: true }
    });
    await expect(fetchEvmAccountSnapshot({
      network: "ethereum-mainnet",
      address,
      fetcher: fakeRpc(fixtures)
    })).rejects.toThrow("EVM_RPC_QUORUM_UNAVAILABLE");
  });

  it("rejects a provider that is too far behind the highest observed head", async () => {
    const fixtures = healthyProviders({
      [endpoint2]: { head: "0x100000" }
    });
    const snapshot = await fetchEvmAccountSnapshot({
      network: "ethereum-mainnet",
      address,
      fetcher: fakeRpc(fixtures)
    });
    expect(snapshot.agreeingEndpoints).toBe(2);
  });

  it("rejects malformed addresses before making any network request", async () => {
    const fetcher = vi.fn();
    await expect(fetchEvmAccountSnapshot({
      network: "ethereum-mainnet",
      address: "0x1234",
      fetcher: fetcher as unknown as EvmRpcFetch
    })).rejects.toThrow("INVALID_EVM_ADDRESS");
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("formats wei without floating-point conversion", () => {
    expect(formatEvmNativeBalance(1_234_567_890_123_456_789n)).toBe("1.234567");
    expect(formatEvmNativeBalance(1_000_000_000_000_000_000n)).toBe("1");
    expect(formatEvmNativeBalance(0n)).toBe("0");
  });

    })).rejects.toThrow("EVM_RPC_CHAIN_MISMATCH");
  });

  it("exposes only explicitly configured production mainnet identities", () => {
    expect(Object.keys(EVM_NETWORKS)).toEqual(["ethereum-mainnet", "bsc-mainnet"]);
    expect(EVM_NETWORKS["ethereum-mainnet"].chainId).toBe(1);
    expect(EVM_NETWORKS["ethereum-mainnet"].caip2).toBe("eip155:1");
    expect(EVM_NETWORKS["bsc-mainnet"].chainId).toBe(56);
    expect(EVM_NETWORKS["bsc-mainnet"].caip2).toBe("eip155:56");
    for (const config of Object.values(EVM_NETWORKS)) {
      expect(config.rpcUrls.length).toBeGreaterThanOrEqual(config.minimumAgreement);
      expect(config.minimumAgreement).toBeGreaterThanOrEqual(2);
      expect(config.rpcUrls.every((url) => url.startsWith("https://"))).toBe(true);
    }
  });
});
