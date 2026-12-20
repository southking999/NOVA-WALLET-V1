import { describe, expect, it } from "vitest";
import {
  assessIncomingTokenAuthenticity,
  OFFICIAL_TOKEN_REGISTRY,
  verifyOfficialTokenOnChain
} from "./token-authenticity";

const ethUsdt = OFFICIAL_TOKEN_REGISTRY.find((token) => token.assetId === "tether-usdt-ethereum")!;
const tronUsdt = OFFICIAL_TOKEN_REGISTRY.find((token) => token.assetId === "tether-usdt-tron")!;
const solUsdt = OFFICIAL_TOKEN_REGISTRY.find((token) => token.assetId === "tether-usdt-solana")!;

describe("NOVA Shield official token identity", () => {
  it("recognizes official Ethereum USDT only by the issuer-published contract address", () => {
    const result = assessIncomingTokenAuthenticity({
      network: "eip155:1",
      identity: ethUsdt.identity,
      name: "Tether USD",
      symbol: "USDT"
    });
    expect(result.status).toBe("official-address-match");
    expect(result.issuer).toBe("Tether");
  });

  it("recognizes official TRON USDT by the canonical TRC-20 address", () => {
    const result = assessIncomingTokenAuthenticity({
      network: "tron:mainnet",
      identity: tronUsdt.identity
    });
    expect(result.status).toBe("official-address-match");
  });

  it("recognizes official Solana USDT by mint address, not metadata", () => {
    const result = assessIncomingTokenAuthenticity({
      network: "solana:mainnet",
      identity: solUsdt.identity,
      name: "Tether USDt",
      symbol: "USDT"
    });
    expect(result.status).toBe("official-address-match");
  });

  it("flags a fake Ethereum contract using the USDT name and symbol", () => {
    const result = assessIncomingTokenAuthenticity({
      network: "eip155:1",
      identity: "0x1111111111111111111111111111111111111111",
      name: "Tether USD",
      symbol: "USDT"
    });
    expect(result.status).toBe("impersonation-suspected");
    expect(result.riskLevel).toBe("high");
    expect(result.canonicalIdentity).toBe(ethUsdt.identity);
  });

  it("flags a fake TRC-20 token using the USDT symbol even when it has DEX liquidity and a $1 price", () => {
    const result = assessIncomingTokenAuthenticity({
      network: "tron:mainnet",
      identity: "TQ1234567890123456789012345678901234",
      name: "USD Tether",
      symbol: "USD₮",
      dex: { poolCount: 3, liquidityUsd: 250_000, priceUsd: 1.001, source: "DEX indexer" }
    });
    expect(result.status).toBe("impersonation-suspected");
    expect(result.riskLevel).toBe("high");
    expect(result.evidence.some((item) => item.includes("DEX 上线、流动性"))).toBe(true);
  });

  it("flags a copied official logo fingerprint even when the token uses a different name", () => {
    const result = assessIncomingTokenAuthenticity({
      network: "eip155:1",
      identity: "0x1111111111111111111111111111111111111111",
      name: "New DeFi Coin",
      symbol: "NDC",
      logoSha256: "aabbcc",
      officialLogoSha256s: ["aabbcc"]
    });
    expect(result.status).toBe("impersonation-suspected");
    expect(result.logoFingerprintCollision).toBe(true);
  });

  it("uses DEX-reported copied USDT metadata only as an impersonation signal", () => {
    const result = assessIncomingTokenAuthenticity({
      network: "eip155:1",
      identity: "0x1111111111111111111111111111111111111111",
      dex: { tokenName: "Tether USD", tokenSymbol: "USDT", poolCount: 2, liquidityUsd: 500000, priceUsd: 1 }
    });
    expect(result.status).toBe("impersonation-suspected");
    expect(result.metadataCollision).toBe(true);
    expect(result.riskLevel).toBe("high");
  });

  it("keeps unknown assets unverified rather than calling them fake or safe", () => {
    const result = assessIncomingTokenAuthenticity({
      network: "solana:mainnet",
      identity: "11111111111111111111111111111111",
      name: "Small Project Token",
      symbol: "SPT"
    });
    expect(result.status).toBe("unverified");
    expect(result.riskLevel).toBe("low");
  });

  it("requires a fresh live snapshot before a live-verified badge is returned", () => {
    const assessment = assessIncomingTokenAuthenticity({
      network: "solana:mainnet",
      identity: solUsdt.identity,
      name: "Tether USDt",
      symbol: "USDT"
    });
    const result = verifyOfficialTokenOnChain(assessment, {
      network: "solana:mainnet",
      identity: solUsdt.identity,
      accountExists: true,
      programOwner: "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA",
      decimals: 6,
      symbol: "USDT",
      observedAt: "2026-12-19T00:00:00.000Z"
    }, Date.parse("2026-12-19T00:00:30.000Z"));
    expect(result.status).toBe("verified-live");
  });

  it("does not live-verify a registry match if the RPC snapshot is stale", () => {
    const assessment = assessIncomingTokenAuthenticity({
      network: "eip155:1",
      identity: ethUsdt.identity
    });
    const result = verifyOfficialTokenOnChain(assessment, {
      network: "eip155:1",
      identity: ethUsdt.identity,
      accountExists: true,
      codePresent: true,
      decimals: 6,
      observedAt: "2026-12-19T00:00:00.000Z"
    }, Date.parse("2026-12-19T00:02:00.000Z"));
    expect(result.status).toBe("pending-live-check");
  });

  it("detects chain-state discrepancies on an official-address record", () => {
    const assessment = assessIncomingTokenAuthenticity({
      network: "tron:mainnet",
      identity: tronUsdt.identity
    });
    const result = verifyOfficialTokenOnChain(assessment, {
      network: "tron:mainnet",
      identity: tronUsdt.identity,
      accountExists: true,
      codePresent: true,
      decimals: 18,
      observedAt: "2026-12-19T00:00:30.000Z"
    }, Date.parse("2026-12-19T00:00:31.000Z"));
    expect(result.status).toBe("onchain-mismatch");
    expect(result.riskLevel).toBe("high");
  });

  it("does not verify a similar USDT address on the wrong chain", () => {
    const result = assessIncomingTokenAuthenticity({
      network: "eip155:1",
      identity: tronUsdt.identity,
      name: "USDT",
      symbol: "USDT"
    });
    expect(result.status).toBe("impersonation-suspected");
  });
  
  it("recognizes official Ethereum USDC by the Circle-published contract address", () => {
    const token = OFFICIAL_TOKEN_REGISTRY.find((item) => item.assetId === "circle-usdc-ethereum")!;
    const result = assessIncomingTokenAuthenticity({
      network: "eip155:1",
      identity: token.identity,
      name: "USD Coin",
      symbol: "USDC"
    });
    expect(result.status).toBe("official-address-match");
    expect(result.issuer).toBe("Circle");
  });

  it("recognizes official Solana USDC by the Circle-published mint address", () => {
    const token = OFFICIAL_TOKEN_REGISTRY.find((item) => item.assetId === "circle-usdc-solana")!;
    const result = assessIncomingTokenAuthenticity({
      network: "solana:mainnet",
      identity: token.identity,
      name: "USD Coin",
      symbol: "USDC"
    });
    expect(result.status).toBe("official-address-match");
    expect(result.issuer).toBe("Circle");
  });

  it("flags a fake Ethereum contract that copies the USDC name and symbol", () => {
    const result = assessIncomingTokenAuthenticity({
      network: "eip155:1",
      identity: "0x2222222222222222222222222222222222222222",
      name: "USD Coin",
      symbol: "USDC"
    });
    expect(result.status).toBe("impersonation-suspected");
    expect(result.riskLevel).toBe("high");
    expect(result.canonicalIdentity).toBe(
      OFFICIAL_TOKEN_REGISTRY.find((item) => item.assetId === "circle-usdc-ethereum")!.identity
    );
  });
  
    expect(result.issuer).toBe("Circle");
    expect(result.canonicalIdentity).toBe(token.identity);
  });

  it("does not trust an XRPL USDC lookalike issued by another account", () => {
    const token = OFFICIAL_TOKEN_REGISTRY.find((item) => item.assetId === "circle-usdc-xrpl")!;
    const currency = token.identity.split(".")[0];
    const result = assessIncomingTokenAuthenticity({
      network: "xrpl:mainnet",
      identity: `${currency}.rFakeIssuerAddress123456789012345`,
      name: "USD Coin",
      symbol: "USDC"
    });
    expect(result.status).toBe("impersonation-suspected");
    expect(result.riskLevel).toBe("high");
    expect(result.canonicalIdentity).toBe(token.identity);
  });

  it("recognizes official Stellar USDC by asset code and Circle issuer", () => {
    const token = OFFICIAL_TOKEN_REGISTRY.find((item) => item.assetId === "circle-usdc-stellar")!;
    const result = assessIncomingTokenAuthenticity({
      network: "stellar:mainnet",
      identity: token.identity,
      name: "USD Coin",
      symbol: "USDC"
    });
    expect(result.status).toBe("official-address-match");
    expect(result.issuer).toBe("Circle");
    expect(result.canonicalIdentity).toBe(token.identity);
  });

  it("does not trust a Stellar USDC lookalike from another issuer", () => {
    const result = assessIncomingTokenAuthenticity({
      network: "stellar:mainnet",
      identity: "USDC-GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5",
      name: "USD Coin",
      symbol: "USDC"
    });
    expect(result.status).toBe("impersonation-suspected");
    expect(result.riskLevel).toBe("high");
  });

  it("accepts a fresh XRPL issuer/currency snapshot without inventing fixed token decimals", () => {
    const token = OFFICIAL_TOKEN_REGISTRY.find((item) => item.assetId === "circle-usdc-xrpl")!;
    const assessment = assessIncomingTokenAuthenticity({
      network: "xrpl:mainnet",
      identity: token.identity
    });
    const verification = verifyOfficialTokenOnChain(assessment, {
      network: "xrpl:mainnet",
      identity: token.identity,
      accountExists: true,
      symbol: "USDC",
      observedAt: new Date().toISOString()
    });
    expect(verification.status).toBe("verified-live");
  });

  it("requires seven-decimal precision for the classic Stellar USDC asset", () => {
    const token = OFFICIAL_TOKEN_REGISTRY.find((item) => item.assetId === "circle-usdc-stellar")!;
    const assessment = assessIncomingTokenAuthenticity({
      network: "stellar:mainnet",
      identity: token.identity
    });
    const verification = verifyOfficialTokenOnChain(assessment, {
      network: "stellar:mainnet",
      identity: token.identity,
      accountExists: true,
      symbol: "USDC",
      decimals: 7,
      observedAt: new Date().toISOString()
    });
    expect(verification.status).toBe("verified-live");
  });

  
        identity: token.identity
      });
      const verification = verifyOfficialTokenOnChain(assessment, {
        network: token.network,
        identity: token.identity,
        accountExists: true,
        codePresent: true,
        decimals: 6,
        symbol: "USDC",
        observedAt: new Date().toISOString()
      });
      expect(verification.status, assetId).toBe("verified-live");
    }
  });

});
