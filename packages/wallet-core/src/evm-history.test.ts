import { describe, expect, it, vi } from "vitest";
import {
  fetchEvmIndexedAccountHistory,
  type EvmHistoryFetch
} from "./evm-history";

const ADDRESS = "0x1111111111111111111111111111111111111111";
const HASH = "0x" + "ab".repeat(32);

function json(value: unknown): Response {
  return new Response(JSON.stringify(value), {
    status: 200,
    headers: { "content-type": "application/json" }
  });
}

describe("Etherscan V2 account history", () => {
  it("requests both EVM mainnets and all five transaction categories with bounded pagination", async () => {
    const requested: URL[] = [];
    const fetcher: EvmHistoryFetch = async (input) => {
      const url = new URL(input);
      requested.push(url);
      return json({ status: "0", message: "No transactions found", result: "No transactions found" });
    };
    const result = await fetchEvmIndexedAccountHistory({
      network: "bsc-mainnet",
      address: ADDRESS,
      apiKey: "test-key",
      page: 2,
      offset: 75,
      fetcher
    });
    expect(requested).toHaveLength(5);
    expect(requested.every((url) => url.origin === "https://api.etherscan.io")).toBe(true);
    expect(requested.every((url) => url.pathname === "/v2/api")).toBe(true);
    expect(requested.every((url) => url.searchParams.get("chainid") === "56")).toBe(true);
    expect(requested.every((url) => url.searchParams.get("address") === ADDRESS)).toBe(true);
    expect(requested.every((url) => url.searchParams.get("page") === "2")).toBe(true);
    expect(requested.every((url) => url.searchParams.get("offset") === "75")).toBe(true);
    expect(requested.map((url) => url.searchParams.get("action"))).toEqual([
      "txlist", "txlistinternal", "tokentx", "tokennfttx", "token1155tx"
    ]);
    expect(result.items).toHaveLength(0);
    expect(result.complete).toBe(true);
  });

  it("normalizes native, contract, internal, ERC20 and NFT activity without inventing success", async () => {
    const fetcher: EvmHistoryFetch = async (input) => {
      const action = new URL(input).searchParams.get("action");
      switch (action) {
        case "txlist":
          return json({ status: "1", message: "OK", result: [
            {
              blockNumber: "100", timeStamp: "1800000001", hash: HASH,
              from: ADDRESS, to: "0x2222222222222222222222222222222222222222",
              value: "1000000000000000000", input: "0x", isError: "0",
              txreceipt_status: "1", gasUsed: "21000", gasPrice: "100"
            },
            {
              blockNumber: "101", timeStamp: "1800000002", hash: "0x" + "cd".repeat(32),
              from: ADDRESS, to: "0x3333333333333333333333333333333333333333",
              value: "0", input: "0xa9059cbb", isError: "0",
              txreceipt_status: "0", gasUsed: "50000", gasPrice: "100"
            }
          ] });
        case "txlistinternal":
          return json({ status: "1", message: "OK", result: [
            {
              blockNumber: "102", timeStamp: "1800000003", hash: "0x" + "ef".repeat(32),
              traceId: "0_1", from: "0x4444444444444444444444444444444444444444",
              to: ADDRESS, value: "2000000000000000000", isError: "0"
            }
          ] });
        case "tokentx":
          return json({ status: "1", message: "OK", result: [
            {
              blockNumber: "103", timeStamp: "1800000004", hash: "0x" + "12".repeat(32),
              from: "0x5555555555555555555555555555555555555555", to: ADDRESS,
              contractAddress: "0x6666666666666666666666666666666666666666",
              value: "1234500", tokenName: "Example Token", tokenSymbol: "EXT",
              tokenDecimal: "6"
            }
          ] });
        case "tokennfttx":
          return json({ status: "1", message: "OK", result: [
            {
              blockNumber: "104", timeStamp: "1800000005", hash: "0x" + "34".repeat(32),
              from: ADDRESS, to: "0x7777777777777777777777777777777777777777",
              contractAddress: "0x8888888888888888888888888888888888888888",
              value: "1", tokenID: "42", tokenName: "Collectible",
              tokenSymbol: "NFT", tokenDecimal: "0"
            }
          ] });
        case "token1155tx":
          return json({ status: "1", message: "OK", result: [
            {
              blockNumber: "105", timeStamp: "1800000006", hash: "0x" + "56".repeat(32),
              from: ADDRESS, to: "0x9999999999999999999999999999999999999999",
              contractAddress: "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
              value: "3", tokenID: "88", tokenName: "Multi Asset",
              tokenSymbol: "M1155", tokenDecimal: "0"
            }
          ] });
        default:
          return json({ status: "0", message: "No transactions found", result: "No transactions found" });
      }
    };
    const result = await fetchEvmIndexedAccountHistory({
      network: "ethereum-mainnet",
      address: ADDRESS,
      apiKey: "test-key",
      fetcher
    });
    expect(result.items).toHaveLength(5);
    expect(result.complete).toBe(true);
    const native = result.items.find((item) => item.category === "native");
    expect(native?.direction).toBe("outgoing");
    expect(native?.execution).toBe("success");
    const contract = result.items.find((item) => item.category === "contract-call");
    expect(contract?.execution).toBe("failed");
    const internal = result.items.find((item) => item.category === "internal");
    expect(internal?.direction).toBe("incoming");
    const erc20 = result.items.find((item) => item.category === "erc20");
    expect(erc20?.decimals).toBe(6);
    expect(erc20?.symbol).toBe("EXT");
    expect(erc20?.direction).toBe("incoming");
    const nft = result.items.find((item) => item.category === "erc721");
    expect(nft?.tokenId).toBe("42");
    expect(nft?.execution).toBe("unknown");
    expect(result.items[0]?.timestamp).toBe(1_800_000_006);
  });

  it("marks the returned page incomplete when an index endpoint fails", async () => {
    const fetcher: EvmHistoryFetch = async (input) => {
      const action = new URL(input).searchParams.get("action");
      if (action === "tokennfttx") return new Response("unavailable", { status: 503 });
      return json({ status: "0", message: "No transactions found", result: [] });
    };
    const result = await fetchEvmIndexedAccountHistory({
      network: "ethereum-mainnet",
      address: ADDRESS,
      apiKey: "test-key",
      fetcher
    });
    expect(result.complete).toBe(false);
    expect(result.missingCategories).toContain("erc721");
  });

  it("stops requests after an API key rejection or rate limit", async () => {
    const fetcher = vi.fn(async () => json({
      status: "0",
      message: "NOTOK",
      result: "Invalid API Key"
    }));
    await expect(fetchEvmIndexedAccountHistory({
      network: "ethereum-mainnet",
      address: ADDRESS,
      apiKey: "bad-key",
      fetcher
    })).rejects.toThrow("EVMSCAN_API_KEY_INVALID");
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("rejects malformed addresses, keys and pagination values before network access", async () => {
    const fetcher = vi.fn(async () => json({ status: "0", message: "No transactions found", result: [] }));
    await expect(fetchEvmIndexedAccountHistory({
      network: "ethereum-mainnet", address: "bad", apiKey: "test-key", fetcher
    })).rejects.toThrow("EVMSCAN_ADDRESS_INVALID");
    await expect(fetchEvmIndexedAccountHistory({
      network: "ethereum-mainnet", address: ADDRESS, apiKey: " ", fetcher
    })).rejects.toThrow("EVMSCAN_API_KEY_INVALID");
    await expect(fetchEvmIndexedAccountHistory({
      network: "ethereum-mainnet", address: ADDRESS, apiKey: "test-key", offset: 101, fetcher
    })).rejects.toThrow("EVMSCAN_OFFSET_INVALID");
    expect(fetcher).not.toHaveBeenCalled();
  });
});
