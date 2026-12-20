import { describe, expect, it } from "vitest";
import { sha256 } from "viem";
import {
  deriveTronAddress,
  formatSunAsTrx,
  inspectUnsignedTronTransfer,
  parseTrxAmountToSun,
  signTronTransfer,
  tronBase58ToHex,
  tronHexToBase58,
  type UnsignedTronTransaction
} from "./tron";

const TEST_MNEMONIC = "test test test test test test test test test test test junk";

function concat(...parts: Uint8Array[]): Uint8Array {
  const size = parts.reduce((total, part) => total + part.length, 0);
  const output = new Uint8Array(size);
  let offset = 0;
  for (const part of parts) {
    output.set(part, offset);
    offset += part.length;
  }
  return output;
}

function varint(value: bigint): Uint8Array {
  const bytes: number[] = [];
  let remaining = value;
  while (remaining > 0x7fn) {
    bytes.push(Number(remaining & 0x7fn) | 0x80);
    remaining >>= 7n;
  }
  bytes.push(Number(remaining));
  return Uint8Array.from(bytes);
}

function fieldVarint(number: number, value: bigint): Uint8Array {
  return concat(varint(BigInt((number << 3) | 0)), varint(value));
}

function fieldBytes(number: number, value: Uint8Array): Uint8Array {
  return concat(
    varint(BigInt((number << 3) | 2)),
    varint(BigInt(value.length)),
    value
  );
}

function hexToBytes(value: string): Uint8Array {
  return Uint8Array.from(value.match(/.{2}/g) ?? [], (part) => Number.parseInt(part, 16));
}

function bytesToHex(value: Uint8Array): string {
  return Array.from(value, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function makeUnsignedTransfer(now: number, amountSun = 10_000_000n): {
  transaction: UnsignedTronTransaction;
  from: string;
  to: string;
} {
  const from = deriveTronAddress(TEST_MNEMONIC);
  const to = tronHexToBase58("41" + "11".repeat(20));
  const ownerBytes = hexToBytes(tronBase58ToHex(from));
  const toBytes = hexToBytes(tronBase58ToHex(to));
  const refBlockBytes = Uint8Array.from([0x12, 0x34]);
  const refBlockHash = Uint8Array.from([1, 2, 3, 4, 5, 6, 7, 8]);
  const refBlockNum = 123456n;
  const timestamp = now;
  const expiration = now + 60_000;

  const transferContract = concat(
    fieldBytes(1, ownerBytes),
    fieldBytes(2, toBytes),
    fieldVarint(3, amountSun)
  );
  const any = concat(
    fieldBytes(1, new TextEncoder().encode("type.googleapis.com/protocol.TransferContract")),
    fieldBytes(2, transferContract)
  );
  const contract = concat(
    fieldVarint(1, 1n),
    fieldBytes(2, any)
  );
  const rawDataBytes = concat(
    fieldBytes(1, refBlockBytes),
    fieldVarint(3, refBlockNum),
    fieldBytes(4, refBlockHash),
    fieldVarint(8, BigInt(expiration)),
    fieldBytes(11, contract),
    fieldVarint(14, BigInt(timestamp))
  );
  const rawDataHex = bytesToHex(rawDataBytes);
  const rawData = {
    ref_block_bytes: bytesToHex(refBlockBytes),
    ref_block_num: Number(refBlockNum),
    ref_block_hash: bytesToHex(refBlockHash),
    expiration,
    timestamp,
    contract: [{
      type: "TransferContract",
      parameter: {
        type_url: "type.googleapis.com/protocol.TransferContract",
        value: {
          owner_address: from,
          to_address: to,
          amount: amountSun.toString()
        }
      }
    }]
  };
  return {
    from,
    to,
    transaction: {
      txID: sha256(("0x" + rawDataHex) as `0x${string}`).slice(2),
      raw_data_hex: rawDataHex,
      raw_data: rawData
    }
  };
}

describe("TRON mainnet local transaction primitives", () => {
  it("derives BIP-44 TRON addresses and round-trips Base58Check", () => {
    const address = deriveTronAddress(TEST_MNEMONIC);
    expect(address).toMatch(/^T[1-9A-HJ-NP-Za-km-z]{33}$/);
    const hex = tronBase58ToHex(address);
    expect(hex).toMatch(/^41[0-9a-f]{40}$/);
    expect(tronHexToBase58(hex)).toBe(address);
    expect(deriveTronAddress(TEST_MNEMONIC)).toBe(address);
    expect(deriveTronAddress(TEST_MNEMONIC, 1)).not.toBe(address);
  });

  it("parses decimal TRX to SUN without floating-point rounding", () => {
    expect(parseTrxAmountToSun("1")).toBe(1_000_000n);
    expect(parseTrxAmountToSun("0.000001")).toBe(1n);
    expect(parseTrxAmountToSun("123.450006")).toBe(123_450_006n);
    expect(formatSunAsTrx(123_450_006n)).toBe("123.450006");
    expect(() => parseTrxAmountToSun("0.0000001")).toThrow("INVALID_TRX_AMOUNT_FORMAT");
    expect(() => parseTrxAmountToSun("0")).toThrow("TRX_AMOUNT_MUST_BE_POSITIVE");
  });

  it("validates the signed hash bytes against the exact TransferContract before review", () => {
    const now = 1_800_000_000_000;
    const fixture = makeUnsignedTransfer(now);
    const review = inspectUnsignedTronTransfer({
      transaction: fixture.transaction,
      expected: { from: fixture.from, to: fixture.to, amountSun: 10_000_000n },
      now
    });
    expect(review.network).toBe("tron-mainnet");
    expect(review.contractType).toBe("TransferContract");
    expect(review.from).toBe(fixture.from);
    expect(review.to).toBe(fixture.to);
    expect(review.amountSun).toBe(10_000_000n);
    expect(review.expiration).toBe(now + 60_000);
  });

  it("rejects a tampered JSON preview even when the protobuf remains unchanged", () => {
    const now = 1_800_000_000_000;
    const fixture = makeUnsignedTransfer(now);
    const raw = fixture.transaction.raw_data as Record<string, unknown>;
    const contract = (raw.contract as Array<Record<string, unknown>>)[0]!;
    const parameter = contract.parameter as Record<string, unknown>;
    const value = parameter.value as Record<string, unknown>;
    const tampered: UnsignedTronTransaction = {
      ...fixture.transaction,
      raw_data: {
        ...raw,
        contract: [{
          ...contract,
          parameter: {
            ...parameter,
            value: { ...value, amount: "999999999" }
          }
        }]
      }
    };
    expect(() => inspectUnsignedTronTransfer({
      transaction: tampered,
      expected: { from: fixture.from, to: fixture.to, amountSun: 10_000_000n },
      now
    })).toThrow("TRON_JSON_PROTOBUF_MISMATCH");
  });

  it("rejects non-transfer contracts, stale transactions, mismatched recipients and extra fields", () => {
    const now = 1_800_000_000_000;
    const fixture = makeUnsignedTransfer(now);
    expect(() => inspectUnsignedTronTransfer({
      transaction: fixture.transaction,
      expected: { from: fixture.from, to: tronHexToBase58("41" + "22".repeat(20)), amountSun: 10_000_000n },
      now
    })).toThrow("TRON_RECIPIENT_MISMATCH");
    expect(() => inspectUnsignedTronTransfer({
      transaction: fixture.transaction,
      expected: { from: fixture.from, to: fixture.to, amountSun: 9_000_000n },
      now
    })).toThrow("TRON_AMOUNT_MISMATCH");
    expect(() => inspectUnsignedTronTransfer({
      transaction: fixture.transaction,
      expected: { from: fixture.from, to: fixture.to, amountSun: 10_000_000n },
      now: now + 61_000
    })).toThrow("TRON_TRANSACTION_EXPIRED_OR_INVALID_WINDOW");
    expect(() => inspectUnsignedTronTransfer({
      transaction: { ...fixture.transaction, raw_data_hex: fixture.transaction.raw_data_hex + "00" },
      expected: { from: fixture.from, to: fixture.to, amountSun: 10_000_000n },
      now
    })).toThrow("TRON_TXID_RAW_DATA_MISMATCH");
    expect(() => inspectUnsignedTronTransfer({
      transaction: { ...fixture.transaction, raw_data: { ...fixture.transaction.raw_data, scripts: "0x" } },
      expected: { from: fixture.from, to: fixture.to, amountSun: 10_000_000n },
      now
    })).toThrow("TRON_RAW_DATA_UNREVIEWED_FIELD");
  });

  it("signs only locally after checking the BIP-44 sender and emits a 65-byte signature", async () => {
    const now = 1_800_000_000_000;
    const fixture = makeUnsignedTransfer(now);
    const result = await signTronTransfer({
      recoveryPhrase: TEST_MNEMONIC,
      transaction: fixture.transaction,
      expected: { from: fixture.from, to: fixture.to, amountSun: 10_000_000n },
      now
    });
    expect(result.signedTransaction.signature).toHaveLength(1);
    expect(result.signedTransaction.signature[0]).toMatch(/^[0-9a-f]{130}$/);
    expect(["00", "01"]).toContain(result.signedTransaction.signature[0]?.slice(-2));
    expect(result.review.txID).toBe(fixture.transaction.txID);
  });
});
