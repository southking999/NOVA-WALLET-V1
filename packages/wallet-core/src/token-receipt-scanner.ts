const ETHEREUM_RPC = "https://ethereum-rpc.publicnode.com";
const ERC20_TRANSFER_TOPIC =
  "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";

interface RpcError {
  readonly code?: number;
  readonly message?: string;
}
interface RpcPayload<T> {
  readonly result?: T;
  readonly error?: RpcError;
}

async function evmRpc<T>(method: string, params: readonly unknown[]): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12_000);
  try {
    const response = await fetch(ETHEREUM_RPC, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      signal: controller.signal
    });
    if (!response.ok) throw new Error(`RPC_HTTP_${response.status}`);
    const payload = await response.json() as RpcPayload<T>;
    if (payload.error) throw new Error(payload.error.message ?? `RPC_${payload.error.code ?? "ERROR"}`);
    if (payload.result === undefined) throw new Error("RPC_EMPTY_RESULT");
    return payload.result;
  } finally {
    clearTimeout(timer);
  }
}

function decodeAbiUint(value: string): number {
  if (!/^0x[0-9a-fA-F]{64,}$/.test(value)) throw new Error("INVALID_ABI_UINT");
  const result = BigInt(value);
  if (result > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error("ABI_UINT_OUT_OF_RANGE");
  return Number(result);
}

function decodeHexText(hex: string): string {
  if (hex.length % 2 !== 0 || !/^[0-9a-fA-F]*$/.test(hex)) throw new Error("INVALID_ABI_TEXT");
  return hex.match(/.{2}/g)?.map((byte) => String.fromCharCode(parseInt(byte, 16))).join("").replace(/\0+$/g, "") ?? "";
}

function decodeAbiString(value: string): string {
  if (!/^0x(?:[0-9a-fA-F]{2})+$/.test(value)) throw new Error("INVALID_ABI_STRING");
  const hex = value.slice(2);
  if (hex.length === 64) return decodeHexText(hex);
  if (hex.length < 128) throw new Error("INVALID_ABI_DYNAMIC_STRING");
  const offsetBytes = Number(BigInt(`0x${hex.slice(0, 64)}`));
  const offset = offsetBytes * 2;
  if (!Number.isSafeInteger(offset) || offset < 0 || offset + 64 > hex.length) {
    throw new Error("INVALID_ABI_STRING_OFFSET");
  }
  const byteLength = Number(BigInt(`0x${hex.slice(offset, offset + 64)}`));
  const start = offset + 64;
  const data = hex.slice(start, start + byteLength * 2);
  if (!Number.isSafeInteger(byteLength) || byteLength < 0 || data.length !== byteLength * 2) {
    throw new Error("INVALID_ABI_DYNAMIC_STRING");
  }
  return decodeHexText(data);
}

export interface ReceivedEvmTokenTransfer {
  readonly tokenAddress: string;
  readonly transactionHash: string;
  readonly blockNumber: number;
  readonly logIndex: number;
  readonly fromAddress: string | null;
  readonly toAddress: string;
  readonly observedAt: string;
}

export interface EvmTokenScanBatch {
  readonly latestBlock: number;
  readonly transfers: readonly ReceivedEvmTokenTransfer[];
}

/**
 * Scans Ethereum ERC-20 Transfer logs for an incoming wallet address.
 * The caller owns the block cursor and should deduplicate transactionHash + logIndex.
 * This uses a public read-only RPC and performs no wallet signing or broadcasting.
 */
export async function scanRecentEvmTokenTransfers(input: {
  ownerAddress: string;
  fromBlock?: number;
  maxInitialBlocks?: number;
}): Promise<EvmTokenScanBatch> {
  const owner = input.ownerAddress.trim();
  if (!/^0x[0-9a-fA-F]{40}$/.test(owner)) throw new Error("INVALID_EVM_OWNER_ADDRESS");

  const latestBlockHex = await evmRpc<string>("eth_blockNumber", []);
  const latestBlock = Number(BigInt(latestBlockHex));
  if (!Number.isSafeInteger(latestBlock) || latestBlock < 0) throw new Error("INVALID_EVM_LATEST_BLOCK");

  const defaultStart = Math.max(0, latestBlock - (input.maxInitialBlocks ?? 200));
  const fromBlock = Math.max(0, Math.min(input.fromBlock ?? defaultStart, latestBlock));
  if (fromBlock > latestBlock) return { latestBlock, transfers: [] };

  interface TransferLog {
    readonly address?: string;
    readonly topics?: readonly string[];
    readonly transactionHash?: string;
    readonly blockNumber?: string;
    readonly logIndex?: string;
  }

  const paddedOwner = `0x${owner.slice(2).toLowerCase().padStart(64, "0")}`;
  const logs = await evmRpc<readonly TransferLog[]>("eth_getLogs", [{
    fromBlock: `0x${fromBlock.toString(16)}`,
    toBlock: `0x${latestBlock.toString(16)}`,
    topics: [ERC20_TRANSFER_TOPIC, null, paddedOwner]
  }]);

  const transfers: ReceivedEvmTokenTransfer[] = logs.flatMap((log: TransferLog) => {
    const tokenAddress = log.address;
    const transactionHash = log.transactionHash;
    const blockNumber = log.blockNumber;
    const topics = log.topics ?? [];
    if (
      !tokenAddress || !/^0x[0-9a-fA-F]{40}$/.test(tokenAddress) ||
      !transactionHash || !blockNumber || topics.length < 3
    ) return [];

    const fromTopic = topics[1] ?? "";
    const toTopic = topics[2] ?? "";
    const fromAddress = /^0x0{24}[0-9a-fA-F]{40}$/.test(fromTopic)
      ? `0x${fromTopic.slice(-40)}`
      : null;
    if (!/^0x0{24}[0-9a-fA-F]{40}$/.test(toTopic)) return [];

    const toAddress = `0x${toTopic.slice(-40)}`;
    if (toAddress.toLowerCase() !== owner.toLowerCase()) return [];
    const logIndex = log.logIndex ? Number(BigInt(log.logIndex)) : 0;

    return [{
      tokenAddress,
      transactionHash,
      blockNumber: Number(BigInt(blockNumber)),
      logIndex,
      fromAddress,
      toAddress,
      observedAt: new Date().toISOString()
    }];
  });

  return { latestBlock, transfers };
}

/** Reads public ERC-20 metadata for a token contract. Returned metadata is untrusted. */
export async function fetchEvmTokenMetadata(tokenAddress: string): Promise<{
  readonly name?: string;
  readonly symbol?: string;
  readonly decimals?: number;
}> {
  if (!/^0x[0-9a-fA-F]{40}$/.test(tokenAddress.trim())) throw new Error("INVALID_EVM_TOKEN_ADDRESS");
  const address = tokenAddress.trim();

  const result: { name?: string; symbol?: string; decimals?: number } = {};
  const [nameCall, symbolCall, decimalsCall] = await Promise.allSettled([
    evmRpc<string>("eth_call", [{ to: address, data: "0x06fdde03" }, "latest"]),
    evmRpc<string>("eth_call", [{ to: address, data: "0x95d89b41" }, "latest"]),
    evmRpc<string>("eth_call", [{ to: address, data: "0x313ce567" }, "latest"])
  ]);
  if (nameCall.status === "fulfilled") {
    try { result.name = decodeAbiString(nameCall.value); } catch { /* malformed metadata remains absent */ }
  }
  if (symbolCall.status === "fulfilled") {
    try { result.symbol = decodeAbiString(symbolCall.value); } catch { /* malformed metadata remains absent */ }
  }
  if (decimalsCall.status === "fulfilled") {
    try { result.decimals = decodeAbiUint(decimalsCall.value); } catch { /* malformed decimals remain absent */ }
  }
  return result;
}
