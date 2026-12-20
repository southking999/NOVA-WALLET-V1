export type EvmNetworkId = "ethereum-mainnet" | "bsc-mainnet";

export interface EvmNetworkConfig {
  readonly id: EvmNetworkId;
  readonly label: string;
  readonly chainId: number;
  readonly caip2: string;
  /**
   * Public mainnet endpoints operated by separate services.
   * They are a development fallback set, not an uptime/SLA commitment.
   * Production deployment must replace or augment these with contracted
   * provider endpoints and operational monitoring.
   */
  readonly rpcUrls: readonly string[];
  readonly minimumAgreement: number;
  readonly maximumHeadLag: number;
  readonly explorerUrl: string;
  readonly currencySymbol: string;
}

export const EVM_NETWORKS: Readonly<Record<EvmNetworkId, EvmNetworkConfig>> = {
  "ethereum-mainnet": {
    id: "ethereum-mainnet",
    label: "Ethereum Mainnet",
    chainId: 1,
    caip2: "eip155:1",
    rpcUrls: [
      "https://ethereum-rpc.publicnode.com",
      "https://public.1rpc.io/eth",
      "https://eth-mainnet.g.alchemy.com/public"
    ],
    minimumAgreement: 2,
    maximumHeadLag: 16,
    explorerUrl: "https://etherscan.io",
    currencySymbol: "ETH"
  },
  "bsc-mainnet": {
    id: "bsc-mainnet",
    label: "BNB Smart Chain Mainnet",
    chainId: 56,
    caip2: "eip155:56",
    rpcUrls: [
      "https://bsc-dataseed.bnbchain.org",
      "https://bnb.api.onfinality.io/public",
      "https://bnb-mainnet.g.alchemy.com/public"
    ],
    minimumAgreement: 2,
    maximumHeadLag: 16,
    explorerUrl: "https://bscscan.com",
    currencySymbol: "BNB"
  },
} as const;

export interface EvmAccountSnapshot {
  readonly network: EvmNetworkConfig;
  readonly address: string;
  readonly balanceWei: bigint;
  readonly blockNumber: bigint;
  readonly blockHash: string;
  readonly agreeingEndpoints: number;
  readonly configuredEndpoints: number;
  readonly checkedAt: string;
}

type JsonRpcResponse = {
  readonly jsonrpc?: unknown;
  readonly id?: unknown;
  readonly result?: unknown;
  readonly error?: { readonly code?: number; readonly message?: string };
};

type RpcBlock = {
  readonly number?: unknown;
  readonly hash?: unknown;
};

type EndpointHead = {
  readonly url: string;
  readonly blockNumber: bigint;
};

type EndpointRead = {
  readonly url: string;
  readonly blockHash: string;
  readonly balanceWei: bigint;
};

export type EvmRpcFetch = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

function assertAddress(address: string): void {
  if (!/^0x[0-9a-fA-F]{40}$/.test(address)) {
    throw new Error("INVALID_EVM_ADDRESS");
  }
}

function parseQuantity(value: unknown, code: string): bigint {
  if (typeof value !== "string" || !/^0x(?:0|[1-9a-fA-F][0-9a-fA-F]*)$/.test(value)) {
    throw new Error(code);
  }
  return BigInt(value);
}

function toRpcQuantity(value: bigint): string {
  if (value < 0n) throw new Error("INVALID_EVM_BLOCK_NUMBER");
  return "0x" + value.toString(16);
}

async function rpcRequest(
  rpcUrl: string,
  method: string,
  params: readonly unknown[],
  id: number,
  fetcher: EvmRpcFetch,
  timeoutMs: number
): Promise<unknown> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetcher(rpcUrl, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id, method, params }),
      signal: controller.signal
    });
    if (!response.ok) throw new Error("EVM_RPC_HTTP_ERROR");
    const payload = await response.json() as JsonRpcResponse;
    if (payload.jsonrpc !== "2.0" || payload.id !== id) {
      throw new Error("EVM_RPC_INVALID_RESPONSE");
    }
    if (payload.error) {
      throw new Error("EVM_RPC_ERROR_" + String(payload.error.code ?? "UNKNOWN"));
    }
    return payload.result;
  } catch (cause) {
    if (cause instanceof Error && cause.name === "AbortError") {
      throw new Error("EVM_RPC_TIMEOUT");
    }
    if (cause instanceof Error && cause.message.startsWith("EVM_RPC_")) throw cause;
    throw new Error("EVM_RPC_UNAVAILABLE");
  } finally {
    clearTimeout(timeout);
  }
}

function parseBlock(value: unknown, expectedNumber: bigint): { number: bigint; hash: string } {
  if (!value || typeof value !== "object") throw new Error("EVM_RPC_INVALID_BLOCK");
  const block = value as RpcBlock;
  const number = parseQuantity(block.number, "EVM_RPC_INVALID_BLOCK");
  if (number !== expectedNumber || typeof block.hash !== "string" ||
      !/^0x[0-9a-fA-F]{64}$/.test(block.hash)) {
    throw new Error("EVM_RPC_INVALID_BLOCK");
  }
  return { number, hash: block.hash.toLowerCase() };
}

/**
 * Reads a mainnet account using independent RPC services.
 *
 * The function fails closed unless at least the configured minimum number of
 * endpoints agree on chain identity, the hash of a common block, and the
 * account balance at that exact block. It never combines a balance from one
 * block with a height reported by another endpoint.
 *
 * The built-in public endpoints are best-effort. They do not provide a
 * commercial SLA and are not a substitute for contracted production RPC
 * capacity, monitoring, or an independently operated node.
 */
export async function fetchEvmAccountSnapshot(args: {
  readonly network: EvmNetworkId;
  readonly address: string;
  readonly fetcher?: EvmRpcFetch;
  readonly timeoutMs?: number;
}): Promise<EvmAccountSnapshot> {
  assertAddress(args.address);
  const network = EVM_NETWORKS[args.network];
  const fetcher = args.fetcher ?? fetch;
  const timeoutMs = args.timeoutMs ?? 10_000;
  const rpcUrls = [...network.rpcUrls];

  if (
    rpcUrls.length < network.minimumAgreement ||
    new Set(rpcUrls).size !== rpcUrls.length ||
    rpcUrls.some((url) => !url.startsWith("https://")) ||
    network.minimumAgreement < 2
  ) {
    throw new Error("EVM_RPC_CONFIGURATION_INVALID");
  }

  let chainMismatchCount = 0;
  const headResults = await Promise.allSettled(rpcUrls.map(async (url): Promise<EndpointHead> => {
    const [chainIdResult, blockResult] = await Promise.all([
      rpcRequest(url, "eth_chainId", [], 1, fetcher, timeoutMs),
      rpcRequest(url, "eth_blockNumber", [], 2, fetcher, timeoutMs)
    ]);
    const actualChainId = parseQuantity(chainIdResult, "EVM_RPC_INVALID_CHAIN_ID");
    if (actualChainId !== BigInt(network.chainId)) {
      chainMismatchCount += 1;
      throw new Error("EVM_RPC_CHAIN_MISMATCH");
    }
    return { url, blockNumber: parseQuantity(blockResult, "EVM_RPC_INVALID_BLOCK") };
  }));

  const heads = headResults.flatMap((result) =>
    result.status === "fulfilled" ? [result.value] : []
  );
  if (heads.length < network.minimumAgreement) {
    if (chainMismatchCount >= network.minimumAgreement) {
      throw new Error("EVM_RPC_CHAIN_MISMATCH");
    }
    throw new Error("EVM_RPC_QUORUM_UNAVAILABLE");
  }

  const highestHead = heads.reduce((highest, item) =>
    item.blockNumber > highest ? item.blockNumber : highest, 0n
  );
  const freshHeads = heads.filter((item) =>
    highestHead - item.blockNumber <= BigInt(network.maximumHeadLag)
  );
  if (freshHeads.length < network.minimumAgreement) {
    throw new Error("EVM_RPC_HEAD_LAG");
  }

  // All providers read the balance at this same block, avoiding a mixed-time snapshot.
  const firstFreshHead = freshHeads[0];
  if (!firstFreshHead) throw new Error("EVM_RPC_QUORUM_UNAVAILABLE");
  const commonBlock = freshHeads.reduce((lowest, item) =>
    item.blockNumber < lowest ? item.blockNumber : lowest, firstFreshHead.blockNumber
  );
  const blockTag = toRpcQuantity(commonBlock);

  const readResults = await Promise.allSettled(freshHeads.map(async (head): Promise<EndpointRead> => {
    const [blockResult, balanceResult] = await Promise.all([
      rpcRequest(head.url, "eth_getBlockByNumber", [blockTag, false], 3, fetcher, timeoutMs),
      rpcRequest(head.url, "eth_getBalance", [args.address, blockTag], 4, fetcher, timeoutMs)
    ]);
    const block = parseBlock(blockResult, commonBlock);
    return {
      url: head.url,
      blockHash: block.hash,
      balanceWei: parseQuantity(balanceResult, "EVM_RPC_INVALID_BALANCE")
    };
  }));

  const reads = readResults.flatMap((result) =>
    result.status === "fulfilled" ? [result.value] : []
  );
  const groups = new Map<string, EndpointRead[]>();
  for (const read of reads) {
    const key = read.blockHash + ":" + read.balanceWei.toString();
    const group = groups.get(key) ?? [];
    group.push(read);
    groups.set(key, group);
  }
  const consensus = [...groups.values()].sort((a, b) => b.length - a.length)[0];
  const consensusRead = consensus?.[0];
  if (!consensus || consensus.length < network.minimumAgreement || !consensusRead) {
    throw new Error("EVM_RPC_NO_CONSENSUS");
  }

  return {
    network,
    address: args.address,
    balanceWei: consensusRead.balanceWei,
    blockNumber: commonBlock,
    blockHash: consensusRead.blockHash,
    agreeingEndpoints: consensus.length,
    configuredEndpoints: rpcUrls.length,
    checkedAt: new Date().toISOString()
  };
}

/** Formats wei without floating-point conversion or silently rounding wallet value. */
export function formatEvmNativeBalance(balanceWei: bigint, fractionDigits = 6): string {
  if (balanceWei < 0n) throw new Error("INVALID_EVM_BALANCE");
  if (!Number.isInteger(fractionDigits) || fractionDigits < 0 || fractionDigits > 18) {
    throw new Error("INVALID_FRACTION_DIGITS");
  }
  const base = 10n ** 18n;
  const whole = balanceWei / base;
  const fraction = balanceWei % base;
  if (fractionDigits === 0) return whole.toString();
  const displayed = (fraction / (10n ** BigInt(18 - fractionDigits)))
    .toString()
    .padStart(fractionDigits, "0")
    .replace(/0+$/, "");
  return displayed ? whole.toString() + "." + displayed : whole.toString();
}
