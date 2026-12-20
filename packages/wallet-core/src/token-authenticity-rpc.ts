import {
  OFFICIAL_TOKEN_REGISTRY,
  verifyOfficialTokenOnChain,
  type DexMarketEvidence,
  type LiveTokenSnapshot,
  type LiveTokenVerification,
  type TokenNetwork
} from "./token-authenticity";

const RPC_ENDPOINTS: Record<TokenNetwork, string> = {
  "eip155:1": "https://ethereum-rpc.publicnode.com",
  "eip155:56": "https://bsc-dataseed.bnbchain.org",
  "tron:mainnet": "https://api.trongrid.io/jsonrpc",
  "solana:mainnet": "https://api.mainnet-beta.solana.com",
  "xrpl:mainnet": "https://xrplcluster.com/",
  "stellar:mainnet": "https://horizon.stellar.org"
};

type EvmTokenNetwork = Extract<TokenNetwork, `eip155:${number}`>;

const EVM_CHAIN_IDS: Record<EvmTokenNetwork, string> = {
  "eip155:1": "0x1",
  "eip155:56": "0x38",
};

const DEX_CHAIN_IDS: Record<TokenNetwork, string> = {
  "eip155:1": "ethereum",
  "eip155:56": "bsc",
  "tron:mainnet": "tron",
  "solana:mainnet": "solana",
  "xrpl:mainnet": "xrpl",
  "stellar:mainnet": "stellar"
};

interface JsonRpcResponse<T> {
  readonly result?: T;
  readonly error?: { readonly code?: number; readonly message?: string };
}

async function postJson<T>(url: string, body: unknown, timeoutMs = 12_000): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: controller.signal
    });
    if (!response.ok) throw new Error(`RPC_HTTP_${response.status}`);
    return await response.json() as T;
  } finally {
    clearTimeout(timer);
  }
}

async function getRpcResult<T>(network: TokenNetwork, method: string, params: readonly unknown[]): Promise<T> {
  const payload = await postJson<JsonRpcResponse<T>>(RPC_ENDPOINTS[network], {
    jsonrpc: "2.0",
    id: 1,
    method,
    params
  });
  if (payload.error) throw new Error(payload.error.message ?? `RPC_${payload.error.code ?? "ERROR"}`);
  if (payload.result === undefined) throw new Error("RPC_EMPTY_RESULT");
  return payload.result;
}

function decodeAbiUint(value: string): number {
  if (!/^0x[0-9a-fA-F]{64,}$/.test(value)) throw new Error("INVALID_ABI_UINT");
  const result = Number(BigInt(value));
  if (!Number.isSafeInteger(result)) throw new Error("ABI_UINT_OUT_OF_RANGE");
  return result;
}

function decodeAbiString(value: string): string {
  if (!/^0x(?:[0-9a-fA-F]{2})+$/.test(value)) throw new Error("INVALID_ABI_STRING");
  const hex = value.slice(2);
  if (hex.length === 64) {
    return hex.match(/.{2}/g)?.map((byte) => String.fromCharCode(parseInt(byte, 16))).join("").replace(/\0+$/g, "") ?? "";
  }
  if (hex.length < 128) throw new Error("INVALID_ABI_DYNAMIC_STRING");
  const offset = Number(BigInt(`0x${hex.slice(0, 64)}`)) * 2;
  const length = Number(BigInt(`0x${hex.slice(offset, offset + 64)}`));
  const data = hex.slice(offset + 64, offset + 64 + length * 2);
  if (!Number.isSafeInteger(length) || data.length !== length * 2) throw new Error("INVALID_ABI_DYNAMIC_STRING");
  return data.match(/.{2}/g)?.map((byte) => String.fromCharCode(parseInt(byte, 16))).join("") ?? "";
}

async function digestSha256(bytes: Uint8Array): Promise<Uint8Array> {
  if (!globalThis.crypto?.subtle) throw new Error("WEB_CRYPTO_UNAVAILABLE");
  const copy = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(copy).set(bytes);
  const digest = await globalThis.crypto.subtle.digest("SHA-256", copy);
  return new Uint8Array(digest);
}

const BASE58_ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

function decodeBase58(value: string): Uint8Array {
  let number = 0n;
  for (const character of value) {
    const index = BASE58_ALPHABET.indexOf(character);
    if (index < 0) throw new Error("INVALID_TRON_BASE58_ADDRESS");
    number = number * 58n + BigInt(index);
  }
  const bytes: number[] = [];
  while (number > 0n) {
    bytes.unshift(Number(number & 0xffn));
    number >>= 8n;
  }
  let zeroes = 0;
  while (zeroes < value.length && value[zeroes] === "1") zeroes += 1;
  return Uint8Array.from([...new Array<number>(zeroes).fill(0), ...bytes]);
}

async function toTronEvmAddress(base58Address: string): Promise<string> {
  const decoded = decodeBase58(base58Address);
  if (decoded.length !== 25 || decoded[0] !== 0x41) throw new Error("INVALID_TRON_ADDRESS_CHECKSUM");
  const payload = decoded.slice(0, 21);
  const checksum = decoded.slice(21);
  const firstHash = await digestSha256(payload);
  const secondHash = await digestSha256(firstHash);
  if (!secondHash.slice(0, 4).every((byte, index) => byte === checksum[index])) {
    throw new Error("INVALID_TRON_ADDRESS_CHECKSUM");
  }
  return `0x${Array.from(payload.slice(1), (byte) => byte.toString(16).padStart(2, "0")).join("")}`;
}

async function fetchEvmLikeSnapshot(network: EvmTokenNetwork | "tron:mainnet", identity: string): Promise<LiveTokenSnapshot> {
  if (network.startsWith("eip155:")) {
    const expectedChainId = EVM_CHAIN_IDS[network as EvmTokenNetwork];
    const actualChainId = await getRpcResult<string>(network, "eth_chainId", []);
    if (actualChainId.toLowerCase() !== expectedChainId) {
      throw new Error("EVM_TOKEN_RPC_CHAIN_MISMATCH");
    }
  }
  const address = network === "tron:mainnet" ? await toTronEvmAddress(identity) : identity;
  const [code, decimalsRaw, symbolRaw] = await Promise.all([
    getRpcResult<string>(network, "eth_getCode", [address, "latest"]),
    getRpcResult<string>(network, "eth_call", [{ to: address, data: "0x313ce567" }, "latest"]),
    getRpcResult<string>(network, "eth_call", [{ to: address, data: "0x95d89b41" }, "latest"])
  ]);
  return {
    network,
    identity,
    accountExists: typeof code === "string" && code !== "0x" && code !== "0x0",
    codePresent: typeof code === "string" && code !== "0x" && code !== "0x0",
    decimals: decodeAbiUint(decimalsRaw),
    symbol: decodeAbiString(symbolRaw),
    observedAt: new Date().toISOString()
  };
}

async function fetchXrplSnapshot(identity: string): Promise<LiveTokenSnapshot> {
  const [currencyHex, issuer] = identity.split(".");
  if (!currencyHex || !issuer || !/^[0-9a-fA-F]{40}$/.test(currencyHex)) {
    throw new Error("INVALID_XRPL_ISSUED_ASSET_IDENTITY");
  }

  const trimmedCurrency = currencyHex.replace(/(?:00)+$/i, "");
  if (!trimmedCurrency || trimmedCurrency.length % 2 !== 0) {
    throw new Error("INVALID_XRPL_CURRENCY_CODE");
  }
  const currencyCode = trimmedCurrency.match(/.{2}/g)
    ?.map((byte) => String.fromCharCode(Number.parseInt(byte, 16)))
    .join("");
  if (!currencyCode || !/^[A-Z0-9]{3,4}$/.test(currencyCode)) {
    throw new Error("UNSUPPORTED_XRPL_CURRENCY_CODE");
  }

  interface GatewayBalancesResult {
    readonly account?: string;
    readonly obligations?: Record<string, string>;
    readonly ledger_index?: number;
    readonly validated?: boolean;
  }
  const result = await getRpcResult<GatewayBalancesResult>("xrpl:mainnet", "gateway_balances", [
    { account: issuer, strict: true, ledger_index: "validated" }
  ]);
  const issuedAmount = result.obligations?.[currencyCode] ?? result.obligations?.[currencyHex];
  const hasIssuedBalance = typeof issuedAmount === "string" && Number.isFinite(Number(issuedAmount)) && Number(issuedAmount) > 0;

  return {
    network: "xrpl:mainnet",
    identity,
    accountExists: result.account === issuer && result.validated === true && hasIssuedBalance,
    symbol: currencyCode,
    observedAt: new Date().toISOString()
  };
}

async function fetchStellarSnapshot(identity: string): Promise<LiveTokenSnapshot> {
  const separator = identity.indexOf("-");
  const assetCode = separator > 0 ? identity.slice(0, separator) : "";
  const issuer = separator > 0 ? identity.slice(separator + 1) : "";
  if (assetCode !== "USDC" || !issuer) throw new Error("INVALID_STELLAR_ASSET_IDENTITY");

  const url = new URL("/assets", RPC_ENDPOINTS["stellar:mainnet"]);
  url.searchParams.set("asset_code", assetCode);
  url.searchParams.set("asset_issuer", issuer);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12_000);
  try {
    const response = await fetch(url, { method: "GET", signal: controller.signal });
    if (!response.ok) throw new Error(`STELLAR_HORIZON_HTTP_${response.status}`);
    const payload = await response.json() as {
      readonly _embedded?: {
        readonly records?: Array<{
          readonly asset_code?: string;
          readonly asset_issuer?: string;
        }>;
      };
    };
    const record = payload._embedded?.records?.find((item) =>
      item.asset_code === assetCode && item.asset_issuer === issuer
    );
    return {
      network: "stellar:mainnet",
      identity,
      accountExists: record !== undefined,
      ...(record?.asset_code ? { symbol: record.asset_code } : {}),
      ...(record ? { decimals: 7 } : {}),
      observedAt: new Date().toISOString()
    };
  } finally {
    clearTimeout(timer);
  }
}

async function fetchSolanaSnapshot(identity: string): Promise<LiveTokenSnapshot> {
  interface AccountInfoResponse {
    readonly value: null | {
      readonly owner?: string;
      readonly data?: {
        readonly parsed?: {
          readonly info?: {
            readonly decimals?: number;
            readonly mintAuthority?: string | null;
            readonly freezeAuthority?: string | null;
          };
        };
      };
    };
  }
  const result = await getRpcResult<AccountInfoResponse>("solana:mainnet", "getAccountInfo", [
    identity,
    { encoding: "jsonParsed", commitment: "confirmed" }
  ]);
  const account = result.value;
  const info = account?.data?.parsed?.info;
  return {
    network: "solana:mainnet",
    identity,
    accountExists: account !== null,
    ...(account?.owner ? { programOwner: account.owner } : {}),
    ...(typeof info?.decimals === "number" ? { decimals: info.decimals } : {}),
    observedAt: new Date().toISOString()
  };
}

/**
 * Performs a live public-RPC read for an issuer-listed address.
 * It never broadcasts a transaction and never trusts token name/logo/DEX data
 * as proof of authenticity. Shared public RPCs are rate-limited and can fail.
 */
export async function fetchOfficialTokenLiveVerification(input: {
  network: TokenNetwork;
  identity: string;
  nowMs?: number;
}): Promise<LiveTokenVerification> {
  const reference = OFFICIAL_TOKEN_REGISTRY.find((token) =>
    token.network === input.network &&
    (input.network.startsWith("eip155:")
      ? token.identity.toLowerCase() === input.identity.toLowerCase()
      : token.identity === input.identity)
  );

  if (!reference) {
    return {
      status: "not-official",
      riskLevel: "unknown",
      title: "未匹配官方资产",
      summary: "该地址未匹配当前官方 Token 注册表，不能被标记为官方资产。",
      observedAt: null,
      evidence: ["先核验链和合约 / Mint 地址；名称、Logo 和 DEX 报价不是身份凭证。"]
    };
  }

  try {
    const snapshot = input.network === "solana:mainnet"
      ? await fetchSolanaSnapshot(input.identity)
      : input.network === "xrpl:mainnet"
        ? await fetchXrplSnapshot(input.identity)
        : input.network === "stellar:mainnet"
          ? await fetchStellarSnapshot(input.identity)
          : await fetchEvmLikeSnapshot(input.network, input.identity);
    const assessment = {
      network: reference.network,
      status: "official-address-match" as const,
      riskLevel: "low" as const,
      isComplete: false as const,
      assetId: reference.assetId,
      issuer: reference.issuer,
      canonicalIdentity: reference.identity,
      sourceUrl: reference.sourceUrl,
      sourceReviewedAt: reference.sourceReviewedAt,
      metadataCollision: false,
      logoFingerprintCollision: false,
      marketEvidence: null,
      title: "官方地址匹配",
      summary: "地址已匹配发行方官方注册表。",
      evidence: [`网络：${reference.network}`]
    };
    return verifyOfficialTokenOnChain(assessment, snapshot, input.nowMs ?? Date.now());
  } catch (error) {
    return {
      status: "pending-live-check",
      riskLevel: "unknown",
      title: "实时核验暂不可用",
      summary: "当前公共 RPC 无法返回可靠数据。NOVA 不会把网络错误当成验证成功。",
      observedAt: null,
      evidence: [error instanceof Error ? error.message : "RPC_UNAVAILABLE", "请稍后重试，或使用钱包配置的可信 RPC 节点。"]
    };
  }
}

/**
 * Fetches public DEX pool context for display beside the authenticity result.
 * Liquidity, pool count and price are evidence only and never affect the
 * official-address decision.
 */
const TETHER_OFFICIAL_LOGO_URLS = [
  "https://tether.to/images/logoCircle.png",
  "https://tether.to/images/logoGreen.png"
] as const;

async function fetchImageSha256(url: string): Promise<string | undefined> {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:") return undefined;
    const response = await fetch(url);
    if (!response.ok) return undefined;
    const contentType = response.headers.get("content-type") ?? "";
    if (!contentType.startsWith("image/")) return undefined;
    const bytes = await response.arrayBuffer();
    if (bytes.byteLength === 0 || bytes.byteLength > 2_000_000) return undefined;
    const digest = await digestSha256(new Uint8Array(bytes));
    return Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join("");
  } catch {
    return undefined;
  }
}

/** Hashes issuer-supplied assets for exact-file logo impersonation detection. */
export async function fetchTetherOfficialLogoFingerprints(): Promise<readonly string[]> {
  const results = await Promise.all(TETHER_OFFICIAL_LOGO_URLS.map((url) => fetchImageSha256(url)));
  return results.filter((value): value is string => Boolean(value));
}

/** Hashes a token metadata image; the URL itself is never treated as proof. */
export async function fetchTokenLogoFingerprint(imageUrl: string): Promise<string | undefined> {
  return fetchImageSha256(imageUrl);
}

/**
 * Fetches public DEX pool context and the token metadata that DEX indexers report.
 * That metadata is only a spoofing signal; it is not accepted as an official source.
 */
export async function fetchDexMarketEvidence(
  network: TokenNetwork,
  tokenAddress: string
): Promise<DexMarketEvidence | undefined> {
  const chain = DEX_CHAIN_IDS[network];
  const url = `https://api.dexscreener.com/token-pairs/v1/${chain}/${encodeURIComponent(tokenAddress)}`;
  try {
    const response = await fetch(url);
    if (!response.ok) return undefined;
    const pairs = await response.json() as Array<{
      readonly priceUsd?: string;
      readonly liquidity?: { readonly usd?: number };
      readonly baseToken?: { readonly address?: string; readonly name?: string; readonly symbol?: string };
      readonly quoteToken?: { readonly address?: string; readonly name?: string; readonly symbol?: string };
      readonly info?: { readonly imageUrl?: string };
    }> | null;
    if (!Array.isArray(pairs) || pairs.length === 0) {
      return { poolCount: 0, source: "DexScreener", observedAt: new Date().toISOString() };
    }
    const bestLiquidityPair = [...pairs].sort(
      (left, right) => (right.liquidity?.usd ?? 0) - (left.liquidity?.usd ?? 0)
    )[0];
    const target = network.startsWith("eip155:") ? tokenAddress.toLowerCase() : tokenAddress;
    const baseIsTarget = (bestLiquidityPair?.baseToken?.address ?? "") === target ||
      (network.startsWith("eip155:") && (bestLiquidityPair?.baseToken?.address ?? "").toLowerCase() === target);
    const tokenMetadata = baseIsTarget ? bestLiquidityPair?.baseToken : bestLiquidityPair?.quoteToken;
    const result: DexMarketEvidence = {
      poolCount: pairs.length,
      source: "DexScreener",
      observedAt: new Date().toISOString(),
      ...(tokenMetadata?.name ? { tokenName: tokenMetadata.name } : {}),
      ...(tokenMetadata?.symbol ? { tokenSymbol: tokenMetadata.symbol } : {}),
      ...(baseIsTarget && bestLiquidityPair?.info?.imageUrl ? { logoUrl: bestLiquidityPair.info.imageUrl } : {})
    };
    return {
      ...result,
      ...(typeof bestLiquidityPair?.liquidity?.usd === "number" ? { liquidityUsd: bestLiquidityPair.liquidity.usd } : {}),
      ...(bestLiquidityPair?.priceUsd && Number.isFinite(Number(bestLiquidityPair.priceUsd))
        ? { priceUsd: Number(bestLiquidityPair.priceUsd) }
        : {})
    };
  } catch {
    return undefined;
  }
}
