import type { RiskLevel as ShieldRiskLevel } from "./types";

export type TokenNetwork = "eip155:1" | "eip155:56" | "tron:mainnet" | "solana:mainnet" | "xrpl:mainnet" | "stellar:mainnet";

export interface OfficialTokenReference {
  readonly assetId: string;
  readonly issuer: string;
  readonly canonicalName: string;
  readonly canonicalSymbol: string;
  readonly network: TokenNetwork;
  readonly identity: string;
  readonly expectedDecimals?: number;
  readonly expectedProgramOwner?: string;
  readonly aliases: readonly string[];
  readonly sourceUrl: string;
  readonly sourceLabel: string;
  readonly sourceReviewedAt: string;
  readonly officialLogoSha256?: string;
}

/**
 * Seed registry is curated from issuer-published contract / mint addresses.
 * It is intentionally address-first: metadata and DEX data never establish
 * authenticity. Extend this registry only from issuer-controlled sources.
 */
export const OFFICIAL_TOKEN_REGISTRY: readonly OfficialTokenReference[] = [
  {
    assetId: "tether-usdt-ethereum",
    issuer: "Tether",
    canonicalName: "Tether USD",
    canonicalSymbol: "USDT",
    network: "eip155:1",
    identity: "0xdac17f958d2ee523a2206206994597c13d831ec7",
    expectedDecimals: 6,
    aliases: ["USDT", "USD₮", "USDt", "Tether USD", "Tether USDt"],
    sourceUrl: "https://tether.to/en/supported-protocols/",
    sourceLabel: "Tether official supported protocols",
    sourceReviewedAt: "2026-12-19"
  },
  {
    assetId: "tether-usdt-tron",
    issuer: "Tether",
    canonicalName: "Tether USD",
    canonicalSymbol: "USDT",
    network: "tron:mainnet",
    identity: "TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t",
    expectedDecimals: 6,
    aliases: ["USDT", "USD₮", "USDt", "Tether USD", "Tether USDt"],
    sourceUrl: "https://tether.to/en/supported-protocols/",
    sourceLabel: "Tether official supported protocols",
    sourceReviewedAt: "2026-12-19"
  },
  {
    assetId: "tether-usdt-solana",
    issuer: "Tether",
    canonicalName: "Tether USD",
    canonicalSymbol: "USDT",
    network: "solana:mainnet",
    identity: "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB",
    expectedDecimals: 6,
    expectedProgramOwner: "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA",
    aliases: ["USDT", "USD₮", "USDt", "Tether USD", "Tether USDt"],
    sourceUrl: "https://tether.to/en/supported-protocols/",
    sourceLabel: "Tether official supported protocols",
    sourceReviewedAt: "2026-12-19"
  },

  {
    assetId: "circle-usdc-ethereum",
    issuer: "Circle",
    canonicalName: "USD Coin",
    canonicalSymbol: "USDC",
    network: "eip155:1",
    identity: "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48",
    expectedDecimals: 6,
    aliases: ["USDC", "USD Coin", "USD Coin (USDC)"],
    sourceUrl: "https://www.circle.com/multi-chain-usdc/ethereum",
    sourceLabel: "Circle official USDC on Ethereum",
    sourceReviewedAt: "2026-12-19"
  },
  {
    assetId: "circle-usdc-solana",
    issuer: "Circle",
    canonicalName: "USD Coin",
    canonicalSymbol: "USDC",
    network: "solana:mainnet",
    identity: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
    expectedDecimals: 6,
    expectedProgramOwner: "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA",
    aliases: ["USDC", "USD Coin", "USD Coin (USDC)"],
    sourceUrl: "https://www.circle.com/multi-chain-usdc/solana",
    sourceLabel: "Circle official USDC on Solana",
    sourceReviewedAt: "2026-12-19"
  },
  {
    assetId: "circle-usdc-xrpl",
    issuer: "Circle",
    canonicalName: "USD Coin",
    canonicalSymbol: "USDC",
    network: "xrpl:mainnet",
    identity: "5553444300000000000000000000000000000000.rGm7WCVp9gb4jZHWTEtGUr4dd74z2XuWhE",
    aliases: ["USDC", "USD Coin", "USD Coin (USDC)"],
    sourceUrl: "https://www.circle.com/multi-chain-usdc/xrpl",
    sourceLabel: "Circle official USDC on XRP Ledger",
    sourceReviewedAt: "2026-12-19"
  },
  {
    assetId: "circle-usdc-stellar",
    issuer: "Circle",
    canonicalName: "USD Coin",
    canonicalSymbol: "USDC",
    network: "stellar:mainnet",
    identity: "USDC-GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN",
    expectedDecimals: 7,
    aliases: ["USDC", "USD Coin", "USD Coin (USDC)"],
    sourceUrl: "https://www.circle.com/multi-chain-usdc/stellar",
    sourceLabel: "Circle official USDC on Stellar",
    sourceReviewedAt: "2026-12-19"
  }
];

export type TokenAuthenticityStatus =
  | "official-address-match"
  | "impersonation-suspected"
  | "unverified"
  | "invalid";

export interface DexMarketEvidence {
  readonly poolCount?: number;
  readonly liquidityUsd?: number;
  readonly priceUsd?: number;
  readonly observedAt?: string;
  readonly source?: string;
  readonly tokenName?: string;
  readonly tokenSymbol?: string;
  readonly logoUrl?: string;
}

export interface IncomingTokenIdentity {
  readonly network: TokenNetwork;
  readonly identity: string;
  readonly name?: string;
  readonly symbol?: string;
  /** SHA-256 of the fetched logo bytes, when available. Never trust logo URL alone. */
  readonly logoSha256?: string;
  readonly officialLogoSha256s?: readonly string[];
  readonly dex?: DexMarketEvidence;
}

export interface TokenAuthenticityAssessment {
  readonly network: TokenNetwork | null;
  readonly status: TokenAuthenticityStatus;
  readonly riskLevel: ShieldRiskLevel;
  readonly isComplete: false;
  readonly assetId: string | null;
  readonly issuer: string | null;
  readonly canonicalIdentity: string | null;
  readonly sourceUrl: string | null;
  readonly sourceReviewedAt: string | null;
  readonly metadataCollision: boolean;
  readonly logoFingerprintCollision: boolean;
  readonly marketEvidence: DexMarketEvidence | null;
  readonly title: string;
  readonly summary: string;
  readonly evidence: readonly string[];
}

export interface LiveTokenSnapshot {
  readonly network: TokenNetwork;
  readonly identity: string;
  readonly accountExists: boolean;
  readonly codePresent?: boolean;
  readonly programOwner?: string;
  readonly decimals?: number;
  readonly symbol?: string;
  readonly name?: string;
  readonly observedAt: string;
}

export type LiveTokenVerificationStatus =
  | "verified-live"
  | "onchain-mismatch"
  | "pending-live-check"
  | "not-official";

export interface LiveTokenVerification {
  readonly status: LiveTokenVerificationStatus;
  readonly riskLevel: ShieldRiskLevel;
  readonly title: string;
  readonly summary: string;
  readonly observedAt: string | null;
  readonly evidence: readonly string[];
}

function normalizeIdentity(network: TokenNetwork, identity: string): string {
  const trimmed = identity.trim();
  return network.startsWith("eip155:") ? trimmed.toLowerCase() : trimmed;
}

function normalizeLabel(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/₮/g, "T")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
}

function hasOfficialAlias(value: string | undefined, reference: OfficialTokenReference): boolean {
  if (!value) return false;
  const candidate = normalizeLabel(value);
  if (!candidate) return false;
  return reference.aliases.some((alias) => {
    const normalized = normalizeLabel(alias);
    return candidate === normalized ||
      candidate.startsWith(normalized) ||
      normalized.startsWith(candidate);
  });
}

function marketEvidenceText(dex: DexMarketEvidence | undefined): string[] {
  if (!dex) return [];
  const evidence: string[] = [];
  if (typeof dex.poolCount === "number") evidence.push(`DEX 池数量：${dex.poolCount}`);
  if (typeof dex.liquidityUsd === "number") evidence.push(`DEX 显示流动性：约 ${dex.liquidityUsd.toLocaleString("en-US")}`);
  if (typeof dex.priceUsd === "number") evidence.push(`DEX 显示价格：${dex.priceUsd}`);
  if (evidence.length) {
    evidence.push("DEX 上线、流动性和接近 $1 的报价均不能证明发行方身份；这些数据仅作为市场线索。");
    if (dex.source) evidence.push(`市场数据来源：${dex.source}`);
    if (dex.observedAt) evidence.push(`市场数据时间：${dex.observedAt}`);
  }
  return evidence;
}

/**
 * Called whenever a wallet discovers or receives a token.
 * Exact issuer-published identity wins. Matching metadata on a different
 * address is a high-risk impersonation signal, never proof of counterfeiting.
 */
export function assessIncomingTokenAuthenticity(
  input: IncomingTokenIdentity,
  registry: readonly OfficialTokenReference[] = OFFICIAL_TOKEN_REGISTRY
): TokenAuthenticityAssessment {
  const identity = input.identity.trim();
  if (!identity) {
    return {
      network: input.network,
      status: "invalid",
      riskLevel: "unknown",
      isComplete: false,
      assetId: null,
      issuer: null,
      canonicalIdentity: null,
      sourceUrl: null,
      sourceReviewedAt: null,
      metadataCollision: false,
      logoFingerprintCollision: false,
      marketEvidence: input.dex ?? null,
      title: "资产身份无效",
      summary: "没有提供 Token 合约地址或 Mint 地址，无法核验资产身份。",
      evidence: ["不能用名称、图标或价格代替链和合约地址。", ...marketEvidenceText(input.dex)]
    };
  }

  const networkTokens = registry.filter((token) => token.network === input.network);
  const exact = networkTokens.find(
    (token) => normalizeIdentity(token.network, token.identity) === normalizeIdentity(input.network, identity)
  );

  if (exact) {
    return {
      network: input.network,
      status: "official-address-match",
      riskLevel: "low",
      isComplete: false,
      assetId: exact.assetId,
      issuer: exact.issuer,
      canonicalIdentity: exact.identity,
      sourceUrl: exact.sourceUrl,
      sourceReviewedAt: exact.sourceReviewedAt,
      metadataCollision: false,
      logoFingerprintCollision: false,
      marketEvidence: input.dex ?? null,
      title: `${exact.issuer} 官方地址匹配`,
      summary: `该地址与 ${exact.issuer} 官方公布的 ${exact.canonicalSymbol} 地址一致。实时链上状态仍需进一步核验。`,
      evidence: [
        `网络：${exact.network}`,
        `官方身份：${exact.canonicalSymbol} / ${exact.canonicalName}`,
        `官方地址：${exact.identity}`,
        `官方来源：${exact.sourceLabel}`,
        `来源复核日期：${exact.sourceReviewedAt}`,
        "地址匹配是身份核验的首要依据；本步骤尚未读取当前链上合约代码或 Mint 状态。",
        ...marketEvidenceText(input.dex)
      ]
    };
  }

  const candidateSymbol = input.symbol ?? input.dex?.tokenSymbol;
  const candidateName = input.name ?? input.dex?.tokenName;
  const aliasMatch = networkTokens.find((token) =>
    hasOfficialAlias(candidateSymbol, token) || hasOfficialAlias(candidateName, token)
  );
  const logoMatch = networkTokens.find((token) =>
    Boolean(input.logoSha256 && (
      (token.officialLogoSha256 && input.logoSha256.toLowerCase() === token.officialLogoSha256.toLowerCase()) ||
      input.officialLogoSha256s?.some((fingerprint) =>
        fingerprint.toLowerCase() === input.logoSha256!.toLowerCase()
      )
    ))
  );

  if (aliasMatch || logoMatch) {
    const matched = aliasMatch ?? logoMatch!;
    const collisions = [
      candidateSymbol && hasOfficialAlias(candidateSymbol, matched)
        ? `代币符号“${candidateSymbol}”与官方资产名称相同或相似。`
        : "",
      candidateName && hasOfficialAlias(candidateName, matched)
        ? `代币名称“${candidateName}”与官方资产名称相同或相似。`
        : "",
      logoMatch ? "Logo 文件指纹与官方品牌资产指纹匹配。" : "",
      "但当前合约地址 / Mint 地址不在该发行方公布的此网络官方地址列表中。"
    ].filter(Boolean);

    return {
      network: input.network,
      status: "impersonation-suspected",
      riskLevel: "high",
      isComplete: false,
      assetId: null,
      issuer: matched.issuer,
      canonicalIdentity: matched.identity,
      sourceUrl: matched.sourceUrl,
      sourceReviewedAt: matched.sourceReviewedAt,
      metadataCollision: Boolean(aliasMatch),
      logoFingerprintCollision: Boolean(logoMatch),
      marketEvidence: input.dex ?? null,
      title: "疑似仿冒官方资产",
      summary: `该 Token 使用了与 ${matched.issuer} ${matched.canonicalSymbol} 相同或相似的身份信息，但合约地址不是该网络的官方地址。`,
      evidence: [
        ...collisions,
        `官方 ${matched.canonicalSymbol} 地址：${matched.identity}`,
        `当前检测地址：${identity}`,
        "即使它有 DEX 流动性池或报价接近 $1，也不能因此视为官方资产。",
        ...marketEvidenceText(input.dex)
      ]
    };
  }

  return {
    network: input.network,
    status: "unverified",
    riskLevel: "low",
    isComplete: false,
    assetId: null,
    issuer: null,
    canonicalIdentity: null,
    sourceUrl: null,
    sourceReviewedAt: null,
    metadataCollision: false,
    logoFingerprintCollision: false,
    marketEvidence: input.dex ?? null,
    title: "未收录 / 尚未验证",
    summary: "当前地址不在 NOVA 已收录的官方资产注册表中。它可能是普通项目代币，也可能存在仿冒风险；不能判定为官方资产。",
    evidence: [
      `网络：${input.network}`,
      `资产身份：${identity}`,
      "没有找到可核验的发行方官方地址记录。",
      "未知不等于安全；在发行方地址得到确认前，不要把它当作 USDT 或其他官方资产。",
      ...marketEvidenceText(input.dex)
    ]
  };
}

/**
 * Second-stage live check. A registry match alone is not described as a
 * live-confirmed token. RPC/indexer data must be fresh and agree with the
 * network-specific account/program expectations.
 */
export function verifyOfficialTokenOnChain(
  assessment: TokenAuthenticityAssessment,
  snapshot: LiveTokenSnapshot | null,
  nowMs = Date.now(),
  maxAgeMs = 60_000
): LiveTokenVerification {
  if (assessment.status !== "official-address-match" || !assessment.canonicalIdentity || !snapshot) {
    return {
      status: "not-official",
      riskLevel: assessment.riskLevel,
      title: assessment.title,
      summary: "当前资产未通过官方地址匹配，不能进入官方资产实时确认流程。",
      observedAt: snapshot?.observedAt ?? null,
      evidence: assessment.evidence
    };
  }

  const expectedNetwork = assessment.network ?? undefined;
  const observedAtMs = Date.parse(snapshot.observedAt);
  const stale = !Number.isFinite(observedAtMs) || nowMs - observedAtMs > maxAgeMs || observedAtMs > nowMs + 5_000;
  const addressMatches = snapshot.network === expectedNetwork &&
    normalizeIdentity(snapshot.network, snapshot.identity) === normalizeIdentity(snapshot.network, assessment.canonicalIdentity);

  if (!addressMatches || stale) {
    return {
      status: "pending-live-check",
      riskLevel: "unknown",
      title: "等待实时链上核验",
      summary: stale
        ? "链上数据缺失或已过期，暂时不能给出实时官方确认。"
        : "链上查询返回的网络或资产身份与官方地址记录不一致，正在等待重新核对。",
      observedAt: snapshot.observedAt,
      evidence: [
        stale ? "最新 RPC / indexer 观察时间超过允许时效。" : "RPC / indexer 返回的网络或地址与官方注册表不一致。",
        "在获得新鲜、匹配的链上快照前，不显示实时已验证标识。"
      ]
    };
  }

  if (!snapshot.accountExists) {
    return {
      status: "onchain-mismatch",
      riskLevel: "high",
      title: "链上账户核验失败",
      summary: "官方注册表中存在该地址，但当前链上查询未找到对应合约 / Mint 账户。",
      observedAt: snapshot.observedAt,
      evidence: ["请勿仅凭本地名单显示而把该资产标记为实时已验证。"]
    };
  }

  const checks: string[] = [];
  const expectedReference = OFFICIAL_TOKEN_REGISTRY.find((token) => token.assetId === assessment.assetId);
  if (!expectedReference) {
    return { status: "pending-live-check", riskLevel: "unknown", title: "等待实时链上核验", summary: "官方参考记录不存在或已更新，暂不能确认。", observedAt: snapshot.observedAt, evidence: ["请更新官方 Token Registry 后重新核验。"] };
  }
  if (expectedReference.expectedDecimals !== undefined &&
      (snapshot.decimals === undefined || snapshot.decimals !== expectedReference.expectedDecimals)) {
    checks.push(`链上 decimals 为 ${snapshot.decimals ?? "未提供"}，而官方参考值为 ${expectedReference.expectedDecimals}。`);
  }
  if (snapshot.network.startsWith("eip155:") && snapshot.codePresent !== true) {
    checks.push("EVM 官方 Token 地址未返回合约代码。");
  }
  if (snapshot.network === "tron:mainnet" && snapshot.codePresent !== true) {
    checks.push("TRON 官方 Token 地址未返回合约代码。");
  }
  if (snapshot.network === "solana:mainnet" &&
      snapshot.programOwner !== expectedReference.expectedProgramOwner) {
    checks.push("Solana Mint 的链上 program owner 与官方注册信息不一致。");
  }
  if (snapshot.symbol && !hasOfficialAlias(snapshot.symbol, expectedReference)) {
    checks.push(`链上符号“${snapshot.symbol}”与官方资产预期不一致。`);
  }
  if (snapshot.network !== "solana:mainnet" && !snapshot.symbol) {
    checks.push("EVM / TRON 链上 symbol() 查询未返回结果。");
  }

  if (checks.length) {
    return {
      status: "onchain-mismatch",
      riskLevel: "high",
      title: "官方地址的链上状态异常",
      summary: "当前链上数据与官方资产参考信息不一致，需要暂停显示官方已验证标识。",
      observedAt: snapshot.observedAt,
      evidence: checks
    };
  }

  return {
    status: "verified-live",
    riskLevel: "low",
    title: "官方资产 · 实时核验通过",
    summary: "资产地址、网络和最新链上账户 / 合约信息与 NOVA 的官方发行方记录一致。",
    observedAt: snapshot.observedAt,
    evidence: [
      `官方地址：${assessment.canonicalIdentity}`,
      `链上观察时间：${snapshot.observedAt}`,
      "DEX 价格或流动性没有参与官方身份判定。"
    ]
  };
}

/** Utility used by a receipt/indexing layer before showing a newly discovered token. */
export function inspectReceivedToken(
  input: IncomingTokenIdentity
): TokenAuthenticityAssessment {
  return assessIncomingTokenAuthenticity(input);
}
