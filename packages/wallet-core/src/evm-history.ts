export type EvmHistoryNetwork = "ethereum-mainnet" | "bsc-mainnet";
export type EvmHistoryCategory =
  | "native"
  | "contract-call"
  | "internal"
  | "erc20"
  | "erc721"
  | "erc1155";

export interface EvmIndexedHistoryItem {
  readonly id: string;
  readonly network: EvmHistoryNetwork;
  readonly category: EvmHistoryCategory;
  readonly direction: "incoming" | "outgoing" | "self";
  readonly transactionHash: string;
  readonly from: string;
  readonly to: string;
  readonly contractAddress: string | null;
  readonly rawAmount: string;
  readonly decimals: number;
  readonly symbol: string;
  readonly tokenName: string;
  readonly tokenId: string | null;
  readonly timestamp: number;
  readonly blockNumber: string;
  readonly execution: "success" | "failed" | "unknown";
  readonly gasUsed: string | null;
  readonly gasPriceWei: string | null;
  readonly traceId: string | null;
}

export interface EvmIndexedHistoryPage {
  readonly network: EvmHistoryNetwork;
  readonly address: string;
  readonly page: number;
  readonly offset: number;
  readonly items: readonly EvmIndexedHistoryItem[];
  readonly source: "Etherscan API V2";
  readonly complete: boolean;
  readonly missingCategories: readonly EvmHistoryCategory[];
  readonly fetchErrors: readonly { readonly category: EvmHistoryCategory; readonly code: string }[];
  readonly hasMore: boolean;
  readonly fetchedAt: string;
}

export type EvmHistoryFetch = (input: string, init?: RequestInit) => Promise<Response>;

const ETHERSCAN_V2_API = "https://api.etherscan.io/v2/api";
const CHAIN_IDS: Record<EvmHistoryNetwork, number> = {
  "ethereum-mainnet": 1,
  "bsc-mainnet": 56
};
const PAGE_OFFSET_MAX = 100;
const ACTIONS = [
  { action: "txlist", category: "native" as const },
  { action: "txlistinternal", category: "internal" as const },
  { action: "tokentx", category: "erc20" as const },
  { action: "tokennfttx", category: "erc721" as const },
  { action: "token1155tx", category: "erc1155" as const }
] as const;

type JsonRecord = Record<string, unknown>;

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asString(value: unknown): string {
  return typeof value === "string" ? value : typeof value === "number" && Number.isSafeInteger(value) ? String(value) : "";
}

function parseDecimal(value: unknown, fallback: number): number {
  const number = typeof value === "number" ? value : Number(value);
  return Number.isInteger(number) && number >= 0 && number <= 255 ? number : fallback;
}

function classifyExecution(row: JsonRecord, category: EvmHistoryCategory): "success" | "failed" | "unknown" {
  if (category === "native" || category === "internal") {
    const isError = asString(row.isError);
    const receiptStatus = asString(row.txreceipt_status);
    const errCode = asString(row.errCode);
    if (isError === "1" || receiptStatus === "0" || errCode.length > 0) return "failed";
    if (isError === "0" || receiptStatus === "1") return "success";
  }
  return "unknown";
}

function normalizeRow(
  row: JsonRecord,
  network: EvmHistoryNetwork,
  address: string,
  category: EvmHistoryCategory
): EvmIndexedHistoryItem | null {
  const hash = asString(row.hash);
  const from = asString(row.from).toLowerCase();
  const to = asString(row.to).toLowerCase();
  const timestamp = Number(asString(row.timeStamp));
  const rawAmount = asString(row.value);
  const blockNumber = asString(row.blockNumber);
  if (!/^0x[0-9a-fA-F]{64}$/.test(hash) ||
      !/^0x[0-9a-f]{40}$/.test(from) ||
      (to !== "" && !/^0x[0-9a-f]{40}$/.test(to)) ||
      !Number.isSafeInteger(timestamp) || timestamp <= 0 ||
      !/^(?:0|[1-9]\d*)$/.test(rawAmount) ||
      !/^(?:0|[1-9]\d*)$/.test(blockNumber)) return null;

  const normalizedAddress = address.toLowerCase();
  const direction = from === normalizedAddress && to === normalizedAddress
    ? "self"
    : to === normalizedAddress
      ? "incoming"
      : "outgoing";
  const contractAddressRaw = asString(row.contractAddress).toLowerCase();
  const contractAddress = /^0x[0-9a-f]{40}$/.test(contractAddressRaw) ? contractAddressRaw : null;
  const tokenDecimals = parseDecimal(row.tokenDecimal, category === "erc721" || category === "erc1155" ? 0 : 18);
  const tokenName = asString(row.tokenName);
  const tokenSymbol = asString(row.tokenSymbol);
  const tokenId = category === "erc721" || category === "erc1155" ? asString(row.tokenID) || null : null;
  const traceId = category === "internal" ? asString(row.traceId) || null : null;
  const logIndex = asString(row.logIndex);
  const gasUsed = asString(row.gasUsed);
  const gasPriceWei = asString(row.gasPrice);
  const inferredCategory: EvmHistoryCategory = category === "native" && asString(row.input) !== "" && asString(row.input) !== "0x"
    ? "contract-call"
    : category;

  return {
    id: [
      hash.toLowerCase(),
      inferredCategory,
      traceId ?? "",
      contractAddress ?? "",
      tokenId ?? "",
      logIndex
    ].join(":"),
    network,
    category: inferredCategory,
    direction,
    transactionHash: hash.toLowerCase(),
    from,
    to,
    contractAddress,
    rawAmount,
    decimals: inferredCategory === "native" || inferredCategory === "contract-call" || inferredCategory === "internal"
      ? 18
      : tokenDecimals,
    symbol: inferredCategory === "native" || inferredCategory === "contract-call" || inferredCategory === "internal"
      ? (network === "ethereum-mainnet" ? "ETH" : "BNB")
      : tokenSymbol || (inferredCategory === "erc721" ? "NFT" : "TOKEN"),
    tokenName,
    tokenId,
    timestamp,
    blockNumber,
    execution: classifyExecution(row, category),
    gasUsed: /^(?:0|[1-9]\d*)$/.test(gasUsed) ? gasUsed : null,
    gasPriceWei: /^(?:0|[1-9]\d*)$/.test(gasPriceWei) ? gasPriceWei : null,
    traceId
  };
}

async function parseEtherscanResult(response: Response, action: string): Promise<JsonRecord[]> {
  if (!response.ok) throw new Error("EVMSCAN_HTTP_" + response.status);
  const payload: unknown = await response.json();
  if (!isRecord(payload)) throw new Error("EVMSCAN_RESPONSE_INVALID");
  const status = asString(payload.status);
  const message = asString(payload.message);
  if (status === "1" && Array.isArray(payload.result)) {
    return payload.result.filter(isRecord);
  }
  const resultText = asString(payload.result);
  if (
    status === "0" &&
    (/no transactions found/i.test(message) || /no transactions found/i.test(resultText)) &&
    (Array.isArray(payload.result) || typeof payload.result === "string")
  ) {
    return [];
  }
  const description = resultText || message || "UNKNOWN";
  if (/rate limit|too many|throttl/i.test(description + " " + message)) {
    throw new Error("EVMSCAN_RATE_LIMITED");
  }
  if (/invalid api.?key|missing api.?key|unauthorized/i.test(description + " " + message)) {
    throw new Error("EVMSCAN_API_KEY_INVALID");
  }
  throw new Error("EVMSCAN_" + action.toUpperCase() + "_FAILED");
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Fetches one bounded page of address activity from Etherscan API V2.
 * Native, internal, ERC-20, ERC-721 and ERC-1155 categories are requested
 * independently; missing endpoints are reported as incomplete coverage.
 * The API key is sent only to api.etherscan.io and never to NOVA services.
 */
export async function fetchEvmIndexedAccountHistory(args: {
  readonly network: EvmHistoryNetwork;
  readonly address: string;
  readonly apiKey: string;
  readonly page?: number;
  readonly offset?: number;
  readonly fetcher?: EvmHistoryFetch;
}): Promise<EvmIndexedHistoryPage> {
  const address = args.address.trim().toLowerCase();
  const apiKey = args.apiKey.trim();
  const page = args.page ?? 1;
  const offset = args.offset ?? PAGE_OFFSET_MAX;
  if (!/^0x[0-9a-f]{40}$/.test(address)) throw new Error("EVMSCAN_ADDRESS_INVALID");
  if (!apiKey || apiKey.length > 256 || apiKey.includes(String.fromCharCode(10)) || apiKey.includes(String.fromCharCode(13))) {
    throw new Error("EVMSCAN_API_KEY_INVALID");
  }
  if (!Number.isSafeInteger(page) || page < 1 || page > 1000) throw new Error("EVMSCAN_PAGE_INVALID");
  if (!Number.isSafeInteger(offset) || offset < 1 || offset > PAGE_OFFSET_MAX) throw new Error("EVMSCAN_OFFSET_INVALID");
  const fetcher = args.fetcher ?? fetch;
  const items: EvmIndexedHistoryItem[] = [];
  const missingCategories: EvmHistoryCategory[] = [];
  const fetchErrors: Array<{ category: EvmHistoryCategory; code: string }> = [];
  let hasMore = false;

  for (let index = 0; index < ACTIONS.length; index += 1) {
    const definition = ACTIONS[index]!;
    if (index > 0) await sleep(350);
    const url = new URL(ETHERSCAN_V2_API);
    url.searchParams.set("chainid", String(CHAIN_IDS[args.network]));
    url.searchParams.set("module", "account");
    url.searchParams.set("action", definition.action);
    url.searchParams.set("address", address);
    url.searchParams.set("page", String(page));
    url.searchParams.set("offset", String(offset));
    url.searchParams.set("sort", "desc");
    url.searchParams.set("apikey", apiKey);
    try {
      const rows = await parseEtherscanResult(await fetcher(url.toString(), { method: "GET" }), definition.action);
      if (rows.length >= offset) hasMore = true;
      for (const row of rows) {
        const normalized = normalizeRow(row, args.network, address, definition.category);
        if (normalized) items.push(normalized);
      }
    } catch (cause) {
      const code = cause instanceof Error ? cause.message : "EVMSCAN_UNKNOWN_ERROR";
      missingCategories.push(definition.category);
      fetchErrors.push({ category: definition.category, code });
      // Authentication and rate-limit errors affect all remaining calls; do not
      // flood the API with more requests after a hard failure.
      if (code === "EVMSCAN_API_KEY_INVALID" || code === "EVMSCAN_RATE_LIMITED") {
        for (const remaining of ACTIONS.slice(index + 1)) {
          missingCategories.push(remaining.category);
          fetchErrors.push({ category: remaining.category, code });
        }
        break;
      }
    }
  }

  const deduplicated = new Map<string, EvmIndexedHistoryItem>();
  for (const item of items) deduplicated.set(item.id, item);
  const sorted = [...deduplicated.values()].sort((a, b) =>
    b.timestamp - a.timestamp ||
    a.transactionHash.localeCompare(b.transactionHash) ||
    a.id.localeCompare(b.id)
  );

  return {
    network: args.network,
    address,
    page,
    offset,
    items: sorted,
    source: "Etherscan API V2",
    complete: missingCategories.length === 0,
    missingCategories,
    fetchErrors,
    hasMore,
    fetchedAt: new Date().toISOString()
  };
}
