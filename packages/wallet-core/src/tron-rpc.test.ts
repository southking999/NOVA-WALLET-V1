import { describe, expect, it } from "vitest";
import { sha256, type Hex } from "viem";
import {
  TRON_MAINNET_RPC,
  broadcastSignedTronTransfer,
  fetchTronAccountSnapshot,
  fetchTronTransactionConfirmation,
  estimateTronTransferFee,
  prepareTronTransfer,
  type TronFetch
} from "./tron-rpc";
import {
  deriveTronAddress,
  tronBase58ToHex,
  type UnsignedTronTransaction
} from "./tron";

const TEST_MNEMONIC = "test test test test test test test test test test test junk";

function response(value: unknown): Response {
  return new Response(JSON.stringify(value), {
    status: 200,
    headers: { "content-type": "application/json" }
  });
}
function concat(...parts: Uint8Array[]): Uint8Array {
  const size = parts.reduce((sum, item) => sum + item.length, 0);
  const output = new Uint8Array(size);
  let offset = 0;
  for (const part of parts) {
    output.set(part, offset);
    offset += part.length;
  }
  return output;
}
function varint(value: bigint): Uint8Array {
  const out: number[] = [];
  let remaining = value;
  while (remaining > 0x7fn) {
    out.push(Number(remaining & 0x7fn) | 0x80);
    remaining >>= 7n;
  }
  out.push(Number(remaining));
  return Uint8Array.from(out);
}
function fieldVarint(number: number, value: bigint): Uint8Array {
  return concat(varint(BigInt(number << 3)), varint(value));
}
function fieldBytes(number: number, value: Uint8Array): Uint8Array {
  return concat(varint(BigInt((number << 3) | 2)), varint(BigInt(value.length)), value);
}
function hexBytes(value: string): Uint8Array {
  const clean = value.replace(/^0x/i, "");
  return Uint8Array.from(clean.match(/.{2}/g) ?? [], part => Number.parseInt(part, 16));
}
function bytesHex(value: Uint8Array): string {
  return Array.from(value, byte => byte.toString(16).padStart(2, "0")).join("");
}
function makeUnsignedTransfer(now: number, amountSun = 10_000_000n) {
  const from = deriveTronAddress(TEST_MNEMONIC);
  const to = deriveTronAddress(TEST_MNEMONIC, 1);
  const fromHex = tronBase58ToHex(from);
  const toHex = tronBase58ToHex(to);
  const refBlockBytes = "1234";
  const refBlockHash = "0102030405060708";
  const refBlockNum = 123456n;
  const expiration = now + 60_000;
  const transfer = concat(
    fieldBytes(1, hexBytes(fromHex)),
    fieldBytes(2, hexBytes(toHex)),
    fieldVarint(3, amountSun)
  );
  const any = concat(
    fieldBytes(1, new TextEncoder().encode("type.googleapis.com/protocol.TransferContract")),
    fieldBytes(2, transfer)
  );
  const contract = concat(fieldVarint(1, 1n), fieldBytes(2, any));
  const rawData = concat(
    fieldBytes(1, hexBytes(refBlockBytes)),
    fieldVarint(3, refBlockNum),
    fieldBytes(4, hexBytes(refBlockHash)),
    fieldVarint(8, BigInt(expiration)),
    fieldBytes(11, contract),
    fieldVarint(14, BigInt(now))
  );
  const rawDataHex = bytesHex(rawData);
  const txID = sha256(("0x" + rawDataHex) as Hex).slice(2);
  const transaction: UnsignedTronTransaction = {
    txID,
    raw_data_hex: rawDataHex,
    raw_data: {
      ref_block_bytes: refBlockBytes,
      ref_block_num: Number(refBlockNum),
      ref_block_hash: refBlockHash,
      expiration,
      timestamp: now,
      contract: [{
        type: "TransferContract",
        parameter: {
          type_url: "type.googleapis.com/protocol.TransferContract",
          value: {
            owner_address: fromHex,
            to_address: toHex,
            amount: amountSun.toString()
          }
        }
      }]
    }
  };
  return { from, to, transaction };
}

describe("TRON mainnet Bandwidth payment rules", () => {
  const base = {
    transactionBytes: 300,
    getTransactionFeeSun: 1_000n,
    getCreateNewAccountFeeSun: 1_000_000n,
    getCreateAccountFeeSun: 100_000n,
    getCreateNewAccountBandwidthRate: 1n
  };

  it("does not combine free and staked quotas for an ordinary transfer", () => {
    const estimate = estimateTronTransferFee({
      ...base,
      recipientActivated: true,
      freeBandwidthRemaining: 200n,
      stakedBandwidthRemaining: 200n
    });
    expect(estimate.availableBandwidth).toBe(200n);
    expect(estimate.bandwidthPaymentSource).toBe("burn");
    expect(estimate.bandwidthShortfall).toBe(300n);
    expect(estimate.estimatedBandwidthFeeSun).toBe(300_000n);
    expect(estimate.estimatedAccountActivationFeeSun).toBe(0n);
    expect(estimate.estimatedTotalFeeSun).toBe(300_000n);
  });

  it("uses free bandwidth only when it independently covers the full transfer", () => {
    const estimate = estimateTronTransferFee({
      ...base,
      recipientActivated: true,
      freeBandwidthRemaining: 600n,
      stakedBandwidthRemaining: 200n
    });
    expect(estimate.bandwidthPaymentSource).toBe("free");
    expect(estimate.bandwidthShortfall).toBe(0n);
    expect(estimate.estimatedTotalFeeSun).toBe(0n);
  });

  it("uses staked bandwidth when it independently covers the full transfer", () => {
    const estimate = estimateTronTransferFee({
      ...base,
      recipientActivated: true,
      freeBandwidthRemaining: 200n,
      stakedBandwidthRemaining: 600n
    });
    expect(estimate.bandwidthPaymentSource).toBe("staked");
    expect(estimate.estimatedTotalFeeSun).toBe(0n);
  });

  it("uses the account activation fixed fee and ignores free bandwidth on an unactivated recipient", () => {
    const estimate = estimateTronTransferFee({
      ...base,
      recipientActivated: false,
      freeBandwidthRemaining: 10_000n,
      stakedBandwidthRemaining: 100n
    });
    expect(estimate.bandwidthPaymentSource).toBe("activation-burn");
    expect(estimate.estimatedBandwidthFeeSun).toBe(100_000n);
    expect(estimate.estimatedAccountActivationFeeSun).toBe(1_000_000n);
    expect(estimate.estimatedTotalFeeSun).toBe(1_100_000n);
  });

  it("uses staked bandwidth for activation only when it covers the multiplied requirement", () => {
    const estimate = estimateTronTransferFee({
      ...base,
      recipientActivated: false,
      freeBandwidthRemaining: 10_000n,
      stakedBandwidthRemaining: 300n
    });
    expect(estimate.bandwidthPaymentSource).toBe("activation-staked");
    expect(estimate.estimatedBandwidthFeeSun).toBe(0n);
    expect(estimate.estimatedAccountActivationFeeSun).toBe(1_000_000n);
  });

  it("refuses fee estimates when required dynamic parameters are unavailable", () => {
    expect(() => estimateTronTransferFee({
      ...base,
      recipientActivated: true,
      freeBandwidthRemaining: 0n,
      stakedBandwidthRemaining: 0n,
      getTransactionFeeSun: null
    })).toThrow("TRON_BANDWIDTH_FEE_UNKNOWN");
    expect(() => estimateTronTransferFee({
      ...base,
      recipientActivated: false,
      freeBandwidthRemaining: 0n,
      stakedBandwidthRemaining: 0n,
      getCreateAccountFeeSun: null
    })).toThrow("TRON_ACCOUNT_ACTIVATION_BANDWIDTH_FEE_UNKNOWN");
  });
});

describe("TRON mainnet RPC lifecycle", () => {
  it("uses only the official HTTPS mainnet origin and sends TronGrid key in a header", async () => {
    const address = deriveTronAddress(TEST_MNEMONIC);
    const calls: Array<{ url: string; headers: HeadersInit; body: string }> = [];
    const fetcher: TronFetch = async (input, init) => {
      calls.push({
        url: String(input),
        headers: init?.headers ?? {},
        body: String(init?.body ?? "")
      });
      return String(input).endsWith("/wallet/getaccount")
        ? response({ address: tronBase58ToHex(address), balance: "123456789" })
        : response({
            freeNetLimit: 600, freeNetUsed: 200,
            NetLimit: 1000, NetUsed: 250,
            EnergyLimit: 900, EnergyUsed: 300
          });
    };
    const snapshot = await fetchTronAccountSnapshot(address, {
      apiKey: "restricted-test-key",
      fetcher
    });
    expect(snapshot.network).toBe("tron-mainnet");
    expect(snapshot.balanceSun).toBe(123456789n);
    expect(snapshot.freeBandwidthRemaining).toBe(400n);
    expect(snapshot.stakedBandwidthRemaining).toBe(750n);
    expect(snapshot.energyRemaining).toBe(600n);
    expect(calls).toHaveLength(2);
    expect(calls.every(call => call.url.startsWith(TRON_MAINNET_RPC))).toBe(true);
    expect(calls.every(call => (call.headers as Record<string, string>)["TRON-PRO-API-KEY"] === "restricted-test-key")).toBe(true);
    expect(calls.every(call => !call.body.includes(TEST_MNEMONIC))).toBe(true);
  });

  it("rejects non-mainnet endpoints before making a request", async () => {
    const fetcher: TronFetch = async () => { throw new Error("must not be called"); };
    await expect(fetchTronAccountSnapshot(deriveTronAddress(TEST_MNEMONIC), {
      endpoint: "https://api.shasta.trongrid.io",
      fetcher
    })).rejects.toThrow("TRON_MAINNET_ENDPOINT_NOT_ALLOWED");
  });

  it("prepares exact SUN transfer JSON and returns a live bandwidth and activation warning", async () => {
    const now = 1_800_000_000_000;
    const fixture = makeUnsignedTransfer(now);
    const calls: Array<{ path: string; body: string; method: string }> = [];
    const fetcher: TronFetch = async (input, init) => {
      const url = new URL(String(input));
      const body = String(init?.body ?? "");
      calls.push({ path: url.pathname, body, method: String(init?.method) });
      if (url.pathname === "/wallet/createtransaction") return response(fixture.transaction);
      if (url.pathname === "/wallet/getaccount") {
        const requested = JSON.parse(body) as { address: string };
        if (requested.address.toLowerCase() === tronBase58ToHex(fixture.from).toLowerCase()) {
          return response({ address: requested.address, balance: "1000000000" });
        }
        return response({});
      }
      if (url.pathname === "/wallet/getaccountresource") {
        return response({ freeNetLimit: 0, freeNetUsed: 0, NetLimit: 0, NetUsed: 0 });
      }
      if (url.pathname === "/wallet/getchainparameters") {
        return response({ chainParameter: [
          { key: "getTransactionFee", value: "1000" },
          { key: "getCreateNewAccountFeeInSystemContract", value: "1000000" },
          { key: "getCreateAccountFee", value: "100000" },
          { key: "getCreateNewAccountBandwidthRate", value: "1" }
        ] });
      }
      throw new Error("unexpected request " + url.pathname);
    };
    const prepared = await prepareTronTransfer({
      from: fixture.from,
      to: fixture.to,
      amountSun: 10_000_000n,
      now,
      rpc: { fetcher, apiKey: "test-key" }
    });
    const creation = calls.find(call => call.path === "/wallet/createtransaction");
    expect(creation).toBeDefined();
    expect(creation?.method).toBe("POST");
    expect(creation?.body).toContain('"amount":10000000');
    expect(prepared.review.amountSun).toBe(10_000_000n);
    expect(prepared.feeEstimate.bandwidthPaymentSource).toBe("activation-burn");
    expect(prepared.feeEstimate.bandwidthShortfall).toBeGreaterThan(0n);
    expect(prepared.feeEstimate.estimatedBandwidthFeeSun).toBe(100_000n);
    expect(prepared.feeEstimate.estimatedAccountActivationFeeSun).toBe(1_000_000n);
    expect(prepared.feeEstimate.estimatedTotalFeeSun).toBe(1_100_000n);
    expect(prepared.feeEstimate.recipientActivated).toBe(false);
    expect(prepared.feeEstimate.activationFeeParameterSun).toBe(1_000_000n);
    expect(prepared.feeEstimate.note).toContain("未激活");
  });

  it("records node broadcast acceptance without claiming the transfer succeeded", async () => {
    const id = "ab".repeat(32);
    let receivedBody = "";
    const fetcher: TronFetch = async (_input, init) => {
      receivedBody = String(init?.body ?? "");
      return response({ result: true, txid: id });
    };
    const result = await broadcastSignedTronTransfer({
      transaction: {
        txID: id,
        raw_data_hex: "00",
        raw_data: {},
        signature: ["11".repeat(65)]
      },
      expectedTransactionId: id,
      rpc: { fetcher, apiKey: "test-key" }
    });
    expect(result.acceptedByNode).toBe(true);
    expect(result.transactionId).toBe(id);
    expect(result.message).toContain("不代表交易已上链");
    expect(receivedBody).toContain('"signature"');
    expect(receivedBody).not.toContain("privateKey");
  });

  it("distinguishes solidified successful, failed and pending transactions", async () => {
    const id = "cd".repeat(32);
    const makeFetcher = (body: unknown, receipt: unknown): TronFetch => async (input) => {
      const path = new URL(String(input)).pathname;
      return response(path.endsWith("gettransactionbyid") ? body : receipt);
    };
    const success = await fetchTronTransactionConfirmation({
      transactionId: id,
      rpc: {
        fetcher: makeFetcher({ txID: id }, {
          id, blockNumber: "1234", fee: "500",
          ret: [{ contractRet: "SUCCESS" }]
        })
      }
    });
    expect(success.solidified).toBe(true);
    expect(success.execution).toBe("success");
    expect(success.feeSun).toBe(500n);
    expect(success.blockNumber).toBe(1234n);

    const failed = await fetchTronTransactionConfirmation({
      transactionId: id,
      rpc: {
        fetcher: makeFetcher({ txID: id }, {
          id, result: "FAILED", fee: "500",
          receipt: { result: "REVERT" }
        })
      }
    });
    expect(failed.solidified).toBe(true);
    expect(failed.execution).toBe("failed");

    const pending = await fetchTronTransactionConfirmation({
      transactionId: id,
      rpc: { fetcher: makeFetcher({}, {}) }
    });
    expect(pending.solidified).toBe(false);
    expect(pending.execution).toBe("unknown");
    expect(pending.explanation).toContain("尚未返回");
  });
});
