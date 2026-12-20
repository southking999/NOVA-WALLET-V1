import { afterEach, describe, expect, it, vi } from "vitest";
import { OFFICIAL_TOKEN_REGISTRY } from "./token-authenticity";
import { fetchOfficialTokenLiveVerification } from "./token-authenticity-rpc";

function installRpcMock(chainId: string, symbol = "USDT") {
  const methods: string[] = [];
  const fetchMock = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
    const request = JSON.parse(String(init?.body)) as {
      readonly method: string;
      readonly params?: Array<{ readonly data?: string }>;
    };
    methods.push(request.method);
    let result: unknown;
    if (request.method === "eth_chainId") result = chainId;
    else if (request.method === "eth_getCode") result = "0x60006000";
    else if (request.method === "eth_call" && request.params?.[0]?.data === "0x313ce567") {
      result = `0x${"6".padStart(64, "0")}`;
    } else if (request.method === "eth_call" && request.params?.[0]?.data === "0x95d89b41") {
      result = `0x${Array.from(symbol, (c) => c.charCodeAt(0).toString(16).padStart(2, "0")).join("").padEnd(64, "0")}`;
    } else throw new Error(`UNEXPECTED_RPC_METHOD_${request.method}`);
    return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result }), {
      status: 200, headers: { "content-type": "application/json" }
    });
  });
  vi.stubGlobal("fetch", fetchMock);
  return { methods, fetchMock };
}

afterEach(() => vi.unstubAllGlobals());

describe("NOVA Shield EVM mainnet RPC identity checks", () => {
  it("checks Ethereum mainnet identity before verifying an issuer token", async () => {
    const token = OFFICIAL_TOKEN_REGISTRY.find((entry) => entry.assetId === "tether-usdt-ethereum");
    expect(token).toBeDefined();
    const mock = installRpcMock("0x1", "USDT");
    const result = await fetchOfficialTokenLiveVerification({
      network: token!.network, identity: token!.identity
    });
    expect(result.status).toBe("verified-live");
    expect(mock.methods[0]).toBe("eth_chainId");
    expect(mock.methods).toContain("eth_getCode");
    expect(mock.methods).toContain("eth_call");
  });

  it("fails closed when Ethereum RPC responds with a different chain ID", async () => {
    const token = OFFICIAL_TOKEN_REGISTRY.find((entry) => entry.assetId === "tether-usdt-ethereum");
    expect(token).toBeDefined();
    const mock = installRpcMock("0x38", "USDT");
    const result = await fetchOfficialTokenLiveVerification({
      network: token!.network, identity: token!.identity
    });
    expect(result.status).toBe("pending-live-check");
    expect(result.evidence).toContain("EVM_TOKEN_RPC_CHAIN_MISMATCH");
    expect(mock.methods).toEqual(["eth_chainId"]);
  });
});
