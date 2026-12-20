import { describe, expect, it } from "vitest";
import { inspectEvmApprovalCall, inspectEvmTransaction, inspectTokenIdentity, inspectTronNativeTransfer, inspectTrc20ApprovalCall, inspectSolanaTokenInstruction, SOLANA_TOKEN_PROGRAM_ID } from "./shield";

const address = "0x1111111111111111111111111111111111111111";
const spender = "0x2222222222222222222222222222222222222222";
const word = (value: string) => value.toLowerCase().replace(/^0x/, "").padStart(64, "0");
const approveData = (amount: bigint) => `0x095ea7b3${word(spender)}${amount.toString(16).padStart(64, "0")}`;
const setApprovalData = (approved: boolean) => `0xa22cb465${word(spender)}${approved ? "1".padStart(64, "0") : "0".repeat(64)}`;

describe("NOVA Shield TRON transaction preflight", () => {
  const from = "TNPeeaaFB7K9cmo4uQpcU32zGK8G1NYqeL";
  const to = "TDp4x8kCJ6aHz8wnqZgkaVQAm2ajH1og3L";

  it("recognizes native TRX transfers as R1 advisory only", () => {
    const result = inspectTronNativeTransfer({ from, to, amountSun: 1_000_000n });
    expect(result.kind).toBe("native-transfer");
    expect(result.riskLevel).toBe("low");
    expect(result.isComplete).toBe(false);
    expect(result.toAddress).toBe(to);
    expect(result.amountSun).toBe("1000000");
    expect(result.summary).toContain("尚未核实");
    expect(result.evidence.some((item) => item.includes("R1"))).toBe(true);
  });

  it("returns an unknown advisory for malformed addresses without blocking payment", () => {
    const result = inspectTronNativeTransfer({ from: "invalid", to, amountSun: 1n });
    expect(result.kind).toBe("invalid");
    expect(result.riskLevel).toBe("unknown");
    expect(result.fromAddress).toBeNull();
  });
});

describe("NOVA Shield local checks", () => {
  it("uses chain ID + contract address as token identity", () => {
    const result = inspectTokenIdentity({ chainId: 1, contractAddress: address });
    expect(result.status).toBe("format-valid");
    expect(result.identityKey).toBe(`eip155:1/erc20:${address}`);
    expect(result.riskLevel).toBe("low");
    expect(result.isComplete).toBe(false);
  });

  it("rejects malformed token identity input", () => {
    expect(inspectTokenIdentity({ chainId: 0, contractAddress: "USDT" }).status).toBe("invalid");
  });

  it("flags an unlimited ERC-20 approval as high risk", () => {
    const result = inspectEvmApprovalCall({ targetAddress: address, calldata: approveData((1n << 256n) - 1n) });
    expect(result.kind).toBe("erc20-approve");
    expect(result.riskLevel).toBe("high");
    expect(result.spenderAddress).toBe(spender);
  });

  it("marks a finite ERC-20 approval for manual review", () => {
    const result = inspectEvmApprovalCall({ targetAddress: address, calldata: approveData(1000n) });
    expect(result.riskLevel).toBe("medium");
    expect(result.allowance).toBe("1000");
  });

  it("recognizes an NFT all-assets operator approval", () => {
    const result = inspectEvmApprovalCall({ targetAddress: address, calldata: setApprovalData(true) });
    expect(result.kind).toBe("nft-set-approval-for-all");
    expect(result.riskLevel).toBe("high");
  });

  it("labels malformed calldata to a valid contract as an R1 notice", () => {
    const result = inspectEvmApprovalCall({ targetAddress: address, calldata: "not-hex" });
    expect(result.kind).toBe("invalid");
    expect(result.riskLevel).toBe("low");
  });

  it("keeps unrecognized methods unknown, not safe", () => {
    const result = inspectEvmApprovalCall({ targetAddress: address, calldata: "0x12345678" });
    expect(result.kind).toBe("unknown");
    expect(result.riskLevel).toBe("low");
  });
});


describe("NOVA Shield EVM transaction preflight", () => {
  it("recognizes native ETH/BNB transfers and keeps them at advisory R1", () => {
    const result = inspectEvmTransaction({ recipient: address, value: 123n, calldata: "0x" });
    expect(result.kind).toBe("native-transfer");
    expect(result.transactionType).toBe("native-transfer");
    expect(result.riskLevel).toBe("low");
    expect(result.targetAddress).toBe(address);
    expect(result.summary).toContain("身份与用途");
  });

  it("sends contract calldata through the approval parser", () => {
    const result = inspectEvmTransaction({ recipient: address, value: 0n, calldata: approveData((1n << 256n) - 1n) });
    expect(result.kind).toBe("erc20-approve");
    expect(result.transactionType).toBe("contract-call");
    expect(result.riskLevel).toBe("high");
  });

  it("keeps unknown contract methods at R1 and never asserts safety", () => {
    const result = inspectEvmTransaction({ recipient: address, value: 0n, calldata: "0x12345678" });
    expect(result.kind).toBe("unknown");
    expect(result.riskLevel).toBe("low");
    expect(result.summary).toContain("不会把未知调用判定为安全");
  });
});

const tronTarget = `41${"11".repeat(20)}`;
const tronSpender = "22".repeat(20);
const tronApproveData = (amount: bigint) => `0x095ea7b3${tronSpender.padStart(64, "0")}${amount.toString(16).padStart(64, "0")}`;

const base58Alphabet = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
function encodeBase58(bytes: Uint8Array): string {
  let value = 0n;
  for (const byte of bytes) value = (value << 8n) | BigInt(byte);
  let encoded = "";
  while (value > 0n) {
    encoded = base58Alphabet[Number(value % 58n)] + encoded;
    value /= 58n;
  }
  let zeroes = 0;
  while (zeroes < bytes.length && bytes[zeroes] === 0) zeroes += 1;
  return "1".repeat(zeroes) + encoded;
}
const pubkey = (byte: number) => encodeBase58(new Uint8Array(32).fill(byte));
function solanaData(bytes: number[]): string {
  return encodeBase58(Uint8Array.from(bytes));
}
function u64le(value: bigint): number[] {
  const bytes: number[] = [];
  for (let i = 0; i < 8; i += 1) bytes.push(Number((value >> BigInt(i * 8)) & 0xffn));
  return bytes;
}


describe("NOVA Shield TRC-20 checks", () => {
  it("flags a very large TRC-20 approve allowance", () => {
    const result = inspectTrc20ApprovalCall({
      targetAddress: tronTarget,
      calldata: tronApproveData((1n << 256n) - 1n)
    });
    expect(result.kind).toBe("trc20-approve");
    expect(result.riskLevel).toBe("high");
    expect(result.spenderAddress).toBe(`41${tronSpender}`);
  });

  it("keeps a normal TRC-20 approval at manual-review level", () => {
    const result = inspectTrc20ApprovalCall({
      targetAddress: tronTarget,
      calldata: tronApproveData(500n).slice(2)
    });
    expect(result.riskLevel).toBe("medium");
    expect(result.allowance).toBe("500");
  });

  it("recognizes zero-amount TRC-20 revoke-style approval", () => {
    const result = inspectTrc20ApprovalCall({
      targetAddress: tronTarget,
      calldata: tronApproveData(0n)
    });
    expect(result.riskLevel).toBe("low");
    expect(result.allowance).toBe("0");
  });

  it("recognizes TRC-20 increaseAllowance as a permission increase", () => {
    const result = inspectTrc20ApprovalCall({
      targetAddress: tronTarget,
      calldata: "0x39509351" + tronSpender.padStart(64, "0") + (100n).toString(16).padStart(64, "0")
    });
    expect(result.kind).toBe("trc20-increase-allowance");
    expect(result.riskLevel).toBe("medium");
  });

  it("recognizes TRC-20 decreaseAllowance as reducing permission", () => {
    const result = inspectTrc20ApprovalCall({
      targetAddress: tronTarget,
      calldata: "0xa457c2d7" + tronSpender.padStart(64, "0") + (100n).toString(16).padStart(64, "0")
    });
    expect(result.kind).toBe("trc20-decrease-allowance");
    expect(result.riskLevel).toBe("low");
  });

  it("labels malformed TRC-20 data to a valid contract as an R1 notice", () => {
    const result = inspectTrc20ApprovalCall({ targetAddress: tronTarget, calldata: "not-hex" });
    expect(result.kind).toBe("invalid");
    expect(result.riskLevel).toBe("low");
  });

  it("does not infer safety for an unrecognized TRC-20 selector", () => {
    const result = inspectTrc20ApprovalCall({ targetAddress: tronTarget, calldata: "0x12345678" });
    expect(result.kind).toBe("unknown");
    expect(result.riskLevel).toBe("low");
  });
});

describe("NOVA Shield Solana SPL Token checks", () => {
  const source = pubkey(1);
  const delegate = pubkey(2);
  const owner = pubkey(3);

  it("flags a maximum SPL delegate approval", () => {
    const result = inspectSolanaTokenInstruction({
      programId: SOLANA_TOKEN_PROGRAM_ID,
      instructionData: solanaData([4, ...u64le((1n << 64n) - 1n)]),
      accounts: [source, delegate, owner]
    });
    expect(result.kind).toBe("spl-approve");
    expect(result.riskLevel).toBe("high");
    expect(result.delegateAddress).toBe(delegate);
  });

  it("parses a finite SPL approveChecked delegate amount", () => {
    const mint = pubkey(4);
    const result = inspectSolanaTokenInstruction({
      programId: SOLANA_TOKEN_PROGRAM_ID,
      instructionData: solanaData([13, ...u64le(250n), 6]),
      accounts: [source, mint, delegate, owner]
    });
    expect(result.kind).toBe("spl-approve-checked");
    expect(result.riskLevel).toBe("medium");
    expect(result.amount).toBe("250");
  });

  it("recognizes SPL Revoke as removal of delegate permission", () => {
    const result = inspectSolanaTokenInstruction({
      programId: SOLANA_TOKEN_PROGRAM_ID,
      instructionData: solanaData([5]),
      accounts: [source, owner]
    });
    expect(result.kind).toBe("spl-revoke");
    expect(result.riskLevel).toBe("low");
  });

  it("flags an AccountOwner SetAuthority change as critical", () => {
    const newOwnerBytes = new Uint8Array(32).fill(7);
    const result = inspectSolanaTokenInstruction({
      programId: SOLANA_TOKEN_PROGRAM_ID,
      instructionData: solanaData([6, 2, 1, ...newOwnerBytes]),
      accounts: [source, owner]
    });
    expect(result.kind).toBe("spl-set-authority");
    expect(result.riskLevel).toBe("critical");
    expect(result.delegateAddress).toBe(encodeBase58(newOwnerBytes));
  });


  it("flags Token-2022 permanent delegate changes as critical", () => {
    const newDelegateBytes = new Uint8Array(32).fill(9);
    const result = inspectSolanaTokenInstruction({
      programId: "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb",
      instructionData: solanaData([6, 8, 1, ...newDelegateBytes]),
      accounts: [pubkey(6), owner]
    });
    expect(result.kind).toBe("spl-set-authority");
    expect(result.riskLevel).toBe("critical");
    expect(result.delegateAddress).toBe(encodeBase58(newDelegateBytes));
  });

  it("labels malformed instructions for a recognized token program as an R1 notice", () => {
    const result = inspectSolanaTokenInstruction({
      programId: SOLANA_TOKEN_PROGRAM_ID,
      instructionData: "0",
      accounts: [source, owner]
    });
    expect(result.kind).toBe("invalid");
    expect(result.riskLevel).toBe("low");
  });

  it("keeps unrecognized Solana token instructions unknown", () => {
    const result = inspectSolanaTokenInstruction({
      programId: SOLANA_TOKEN_PROGRAM_ID,
      instructionData: solanaData([99]),
      accounts: [source, owner]
    });
    expect(result.kind).toBe("unknown");
    expect(result.riskLevel).toBe("low");
  });

  it("does not parse instructions from an unknown Solana program as SPL approvals", () => {
    const result = inspectSolanaTokenInstruction({
      programId: pubkey(5),
      instructionData: solanaData([4, ...u64le(1000n)]),
      accounts: [source, delegate, owner]
    });
    expect(result.kind).toBe("unknown");
    expect(result.riskLevel).toBe("low");
  });
});
