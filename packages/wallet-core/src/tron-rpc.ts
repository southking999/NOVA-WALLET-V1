import {
  inspectUnsignedTronTransfer,
  normalizeTronAddress,
  tronBase58ToHex,
  type TronTransferExpectation,
  type TronTransferReview,
  type UnsignedTronTransaction
} from "./tron";

export const TRON_MAINNET_RPC = "https://api.trongrid.io";
export type TronFetch = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

export interface TronRpcOptions {
  readonly apiKey?: string;
  readonly endpoint?: string;
  readonly fetcher?: TronFetch;
  readonly timeoutMs?: number;
}
export interface TronAccountSnapshot {
  readonly network: "tron-mainnet";
  readonly address: string;
  readonly balanceSun: bigint;
  readonly accountActivated: boolean;
  readonly freeBandwidthRemaining: bigint;
  readonly stakedBandwidthRemaining: bigint;
  readonly energyRemaining: bigint;
  readonly checkedAt: string;
}
export type TronBandwidthPaymentSource =
  | "staked"
  | "free"
  | "burn"
  | "activation-staked"
  | "activation-burn";

export interface TronTransferFeeEstimate {
  readonly estimatedTransactionBytes: number;
  /** Largest single quota; free + staked are never summed for payment. */
  readonly availableBandwidth: bigint;
  readonly freeBandwidthRemaining: bigint;
  readonly stakedBandwidthRemaining: bigint;
  readonly bandwidthShortfall: bigint;
  readonly bandwidthPaymentSource: TronBandwidthPaymentSource;
  readonly bandwidthFeePerByteSun: bigint | null;
  readonly estimatedBandwidthFeeSun: bigint;
  readonly estimatedAccountActivationFeeSun: bigint;
  readonly estimatedTotalFeeSun: bigint;
  readonly recipientActivated: boolean;
  readonly activationFeeParameterSun: bigint | null;
  readonly note: string;
}
export interface PreparedTronTransfer {
  readonly network: "tron-mainnet";
  readonly transaction: UnsignedTronTransaction;
  readonly review: TronTransferReview;
  readonly account: TronAccountSnapshot;
  readonly feeEstimate: TronTransferFeeEstimate;
  readonly preparedAt: string;
}
export interface TronBroadcastResult {
  readonly transactionId: string;
  readonly acceptedByNode: true;
  readonly acceptedAt: string;
  readonly message: string;
}
export interface TronTransactionConfirmation {
  readonly transactionId: string;
  readonly solidified: boolean;
  readonly execution: "success" | "failed" | "unknown";
  readonly blockNumber: bigint | null;
  readonly feeSun: bigint | null;
  readonly checkedAt: string;
  readonly explanation: string;
}
type JsonRecord = Record<string, unknown>;

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function parseInteger(value: unknown, code: string): bigint {
  if (typeof value === "bigint") {
    if (value < 0n) throw new Error(code);
    return value;
  }
  if (typeof value === "number") {
    if (!Number.isSafeInteger(value) || value < 0) throw new Error(code);
    return BigInt(value);
  }
  if (typeof value === "string" && /^(?:0|[1-9]\d*)$/.test(value)) return BigInt(value);
  throw new Error(code);
}
function optionalInteger(record: JsonRecord, key: string, code: string): bigint {
  return record[key] === undefined || record[key] === null ? 0n : parseInteger(record[key], code);
}
function varintSize(value: number): number {
  if (!Number.isSafeInteger(value) || value < 0) throw new Error("TRON_TRANSACTION_SIZE_INVALID");
  let remaining = value;
  let bytes = 1;
  while (remaining > 0x7f) {
    remaining = Math.floor(remaining / 128);
    bytes += 1;
  }
  return bytes;
}
function estimatedSerializedTransactionBytes(rawDataHex: string): number {
  if (!/^(?:[0-9a-fA-F]{2})+$/.test(rawDataHex)) throw new Error("TRON_RAW_DATA_HEX_INVALID");
  const rawDataLength = rawDataHex.length / 2;
  // Transaction raw_data is field 1; one 65-byte signature is repeated field 2.
  return 1 + varintSize(rawDataLength) + rawDataLength + 1 + varintSize(65) + 65;
}
function validateOptions(options: TronRpcOptions) {
  let endpoint = options.endpoint ?? TRON_MAINNET_RPC;
  while (endpoint.endsWith("/")) endpoint = endpoint.slice(0, -1);
  let parsed: URL;
  try {
    parsed = new URL(endpoint);
  } catch {
    throw new Error("TRON_RPC_ENDPOINT_INVALID");
  }
  if (
    parsed.protocol !== "https:" ||
    parsed.hostname !== "api.trongrid.io" ||
    parsed.username ||
    parsed.password ||
    parsed.search ||
    parsed.hash
  ) {
    throw new Error("TRON_MAINNET_ENDPOINT_NOT_ALLOWED");
  }
  const apiKey = options.apiKey?.trim();
  if (
    apiKey &&
    (apiKey.length > 256 ||
      apiKey.includes(String.fromCharCode(10)) ||
      apiKey.includes(String.fromCharCode(13)))
  ) {
    throw new Error("TRON_API_KEY_INVALID");
  }
  const timeoutMs = options.timeoutMs ?? 12_000;
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1_000 || timeoutMs > 60_000) {
    throw new Error("TRON_RPC_TIMEOUT_INVALID");
  }
  return { endpoint, ...(apiKey ? { apiKey } : {}), fetcher: options.fetcher ?? fetch, timeoutMs };
}

async function request(
  options: ReturnType<typeof validateOptions>,
  path: string,
  method: "GET" | "POST",
  body?: string
): Promise<unknown> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs);
  try {
    const headers: Record<string, string> = { accept: "application/json" };
    if (method === "POST") headers["content-type"] = "application/json";
    if (options.apiKey) headers["TRON-PRO-API-KEY"] = options.apiKey;
    const response = await options.fetcher(options.endpoint + path, {
      method, headers, ...(body !== undefined ? { body } : {}), signal: controller.signal
    });
    if (!response.ok) throw new Error("TRON_RPC_HTTP_" + response.status);
    const payload: unknown = await response.json();
    if (!isRecord(payload)) throw new Error("TRON_RPC_INVALID_RESPONSE");
    if (typeof payload.Error === "string" && payload.Error) throw new Error("TRON_RPC_NODE_ERROR");
    if (payload.result === false) {
      const code = typeof payload.code === "string" ? payload.code : "REJECTED";
      throw new Error("TRON_RPC_REJECTED_" + code);
    }
    return payload;
  } catch (cause) {
    if (cause instanceof Error && cause.name === "AbortError") throw new Error("TRON_RPC_TIMEOUT");
    if (cause instanceof Error && cause.message.startsWith("TRON_RPC_")) throw cause;
    throw new Error("TRON_RPC_UNAVAILABLE");
  } finally {
    clearTimeout(timeout);
  }
}
async function postJson(
  options: ReturnType<typeof validateOptions>,
  path: string,
  body: JsonRecord
): Promise<JsonRecord> {
  const payload = await request(options, path, "POST", JSON.stringify(body));
  if (!isRecord(payload)) throw new Error("TRON_RPC_INVALID_RESPONSE");
  return payload;
}
function parseAccountSnapshot(address: string, account: JsonRecord, resources: JsonRecord): TronAccountSnapshot {
  const freeLimit = optionalInteger(resources, "freeNetLimit", "TRON_RESOURCE_INVALID");
  const freeUsed = optionalInteger(resources, "freeNetUsed", "TRON_RESOURCE_INVALID");
  const netLimit = optionalInteger(resources, "NetLimit", "TRON_RESOURCE_INVALID");
  const netUsed = optionalInteger(resources, "NetUsed", "TRON_RESOURCE_INVALID");
  const energyLimit = optionalInteger(resources, "EnergyLimit", "TRON_RESOURCE_INVALID");
  const energyUsed = optionalInteger(resources, "EnergyUsed", "TRON_RESOURCE_INVALID");
  const activated = typeof account.address === "string" &&
    normalizeTronAddress(account.address) === normalizeTronAddress(address);
  return {
    network: "tron-mainnet",
    address: normalizeTronAddress(address),
    balanceSun: optionalInteger(account, "balance", "TRON_ACCOUNT_BALANCE_INVALID"),
    accountActivated: activated,
    freeBandwidthRemaining: freeLimit > freeUsed ? freeLimit - freeUsed : 0n,
    stakedBandwidthRemaining: netLimit > netUsed ? netLimit - netUsed : 0n,
    energyRemaining: energyLimit > energyUsed ? energyLimit - energyUsed : 0n,
    checkedAt: new Date().toISOString()
  };
}
async function fetchAccount(options: ReturnType<typeof validateOptions>, address: string): Promise<JsonRecord> {
  return postJson(options, "/wallet/getaccount", {
    address: tronBase58ToHex(normalizeTronAddress(address)), visible: false
  });
}
async function fetchResources(options: ReturnType<typeof validateOptions>, address: string): Promise<JsonRecord> {
  return postJson(options, "/wallet/getaccountresource", {
    address: tronBase58ToHex(normalizeTronAddress(address)), visible: false
  });
}
async function fetchChainParameters(options: ReturnType<typeof validateOptions>): Promise<Map<string, bigint>> {
  const payload = await request(options, "/wallet/getchainparameters", "GET");
  if (!isRecord(payload) || !Array.isArray(payload.chainParameter)) throw new Error("TRON_CHAIN_PARAMETERS_INVALID");
  const values = new Map<string, bigint>();
  for (const item of payload.chainParameter) {
    if (!isRecord(item) || typeof item.key !== "string") continue;
    values.set(item.key, optionalInteger(item, "value", "TRON_CHAIN_PARAMETER_INVALID"));
  }
  return values;
}

/**
 * Applies TRON mainnet Bandwidth payment order exactly:
 * - For an already activated recipient, one quota (staked OR free) must cover
 *   the complete serialized transaction; quotas are not combined.
 * - A direct TransferContract to an unactivated recipient uses the special
 *   account-creation rule: staked/delegated Bandwidth must cover the full
 *   transaction × activation multiplier, otherwise the fixed getCreateAccountFee
 *   applies. Free Bandwidth cannot cover this special path.
 * - Dynamic parameters are read from the node; missing values are not guessed.
 */
export function estimateTronTransferFee(input: {
  readonly transactionBytes: number;
  readonly freeBandwidthRemaining: bigint;
  readonly stakedBandwidthRemaining: bigint;
  readonly recipientActivated: boolean;
  readonly getTransactionFeeSun: bigint | null;
  readonly getCreateNewAccountFeeSun: bigint | null;
  readonly getCreateAccountFeeSun: bigint | null;
  readonly getCreateNewAccountBandwidthRate: bigint | null;
}): TronTransferFeeEstimate {
  if (!Number.isSafeInteger(input.transactionBytes) || input.transactionBytes <= 0) {
    throw new Error("TRON_TRANSACTION_SIZE_INVALID");
  }
  for (const value of [
    input.freeBandwidthRemaining,
    input.stakedBandwidthRemaining
  ]) {
    if (value < 0n) throw new Error("TRON_RESOURCE_INVALID");
  }
  const bytes = BigInt(input.transactionBytes);
  const availableBandwidth = input.freeBandwidthRemaining > input.stakedBandwidthRemaining
    ? input.freeBandwidthRemaining
    : input.stakedBandwidthRemaining;
  let bandwidthShortfall = 0n;
  let bandwidthPaymentSource: TronBandwidthPaymentSource;
  let estimatedBandwidthFeeSun = 0n;
  let estimatedAccountActivationFeeSun = 0n;
  let activationFeeParameterSun = input.getCreateNewAccountFeeSun;

  if (input.recipientActivated) {
    if (input.stakedBandwidthRemaining >= bytes) {
      bandwidthPaymentSource = "staked";
    } else if (input.freeBandwidthRemaining >= bytes) {
      bandwidthPaymentSource = "free";
    } else {
      bandwidthPaymentSource = "burn";
      bandwidthShortfall = bytes;
      if (input.getTransactionFeeSun === null) {
        throw new Error("TRON_BANDWIDTH_FEE_UNKNOWN");
      }
      estimatedBandwidthFeeSun = bytes * input.getTransactionFeeSun;
    }
  } else {
    if (input.getCreateNewAccountFeeSun === null) {
      throw new Error("TRON_ACCOUNT_ACTIVATION_FEE_UNKNOWN");
    }
    if (input.getCreateNewAccountBandwidthRate === null) {
      throw new Error("TRON_ACCOUNT_ACTIVATION_BANDWIDTH_RATE_UNKNOWN");
    }
    estimatedAccountActivationFeeSun = input.getCreateNewAccountFeeSun;
    const requiredStakedBandwidth = bytes * input.getCreateNewAccountBandwidthRate;
    if (input.stakedBandwidthRemaining >= requiredStakedBandwidth) {
      bandwidthPaymentSource = "activation-staked";
    } else {
      bandwidthPaymentSource = "activation-burn";
      bandwidthShortfall = requiredStakedBandwidth > input.stakedBandwidthRemaining
        ? requiredStakedBandwidth - input.stakedBandwidthRemaining
        : 0n;
      if (input.getCreateAccountFeeSun === null) {
        throw new Error("TRON_ACCOUNT_ACTIVATION_BANDWIDTH_FEE_UNKNOWN");
      }
      estimatedBandwidthFeeSun = input.getCreateAccountFeeSun;
    }
    if (activationFeeParameterSun === 0n) {
      // A zero-value parameter is still a known value; it is not treated as missing.
      activationFeeParameterSun = 0n;
    }
  }

  return {
    estimatedTransactionBytes: input.transactionBytes,
    availableBandwidth,
    freeBandwidthRemaining: input.freeBandwidthRemaining,
    stakedBandwidthRemaining: input.stakedBandwidthRemaining,
    bandwidthShortfall,
    bandwidthPaymentSource,
    bandwidthFeePerByteSun: input.getTransactionFeeSun,
    estimatedBandwidthFeeSun,
    estimatedAccountActivationFeeSun,
    estimatedTotalFeeSun: estimatedBandwidthFeeSun + estimatedAccountActivationFeeSun,
    recipientActivated: input.recipientActivated,
    activationFeeParameterSun,
    note: input.recipientActivated
      ? bandwidthPaymentSource === "burn"
        ? "免费带宽与质押带宽均不足以各自覆盖整笔交易；按当前 getTransactionFee 对整笔交易估算燃烧 TRX。两种额度不会相加抵扣。"
        : bandwidthPaymentSource === "staked"
          ? "质押/代理带宽单独足以覆盖整笔交易，预计不燃烧带宽费。"
          : "免费带宽单独足以覆盖整笔交易，预计不燃烧带宽费。"
      : bandwidthPaymentSource === "activation-staked"
        ? "收款账户未激活：预计支付动态账户创建费；质押/代理带宽单独足以覆盖特殊激活带宽需求，免费带宽不参与此规则。"
        : "收款账户未激活：预计支付动态账户创建费及 getCreateAccountFee 固定费用；免费带宽不参与特殊激活计费。"
  };
}

/** Reads the live TRON mainnet account balance and resource counters. */
export async function fetchTronAccountSnapshot(
  address: string,
  rpcOptions: TronRpcOptions = {}
): Promise<TronAccountSnapshot> {
  const options = validateOptions(rpcOptions);
  const normalized = normalizeTronAddress(address);
  const [account, resources] = await Promise.all([
    fetchAccount(options, normalized), fetchResources(options, normalized)
  ]);
  if (typeof account.Error === "string" || !account.address) throw new Error("TRON_ACCOUNT_NOT_ACTIVATED");
  return parseAccountSnapshot(normalized, account, resources);
}

/**
 * Builds a plain native TRX transfer with the mainnet node, verifies protobuf
 * bytes against the JSON preview, and returns a live resource estimate.
 * No signing or broadcast occurs here.
 */
export async function prepareTronTransfer(args: {
  readonly from: string;
  readonly to: string;
  readonly amountSun: bigint;
  readonly rpc?: TronRpcOptions;
  readonly now?: number;
}): Promise<PreparedTronTransfer> {
  if (args.amountSun <= 0n || args.amountSun > 9_223_372_036_854_775_807n) {
    throw new Error("TRON_AMOUNT_OUT_OF_RANGE");
  }
  const from = normalizeTronAddress(args.from);
  const to = normalizeTronAddress(args.to);
  if (from === to) throw new Error("TRON_SELF_TRANSFER_NOT_ALLOWED");
  const options = validateOptions(args.rpc ?? {});
  if (!options.apiKey) throw new Error("TRON_PRODUCTION_API_KEY_REQUIRED");
  const amountLiteral = args.amountSun.toString();
  // amount is serialized as a decimal JSON integer, never rounded via Number().
  const body =
    "{" +
    '"owner_address":' + JSON.stringify(tronBase58ToHex(from)) + "," +
    '"to_address":' + JSON.stringify(tronBase58ToHex(to)) + "," +
    '"amount":' + amountLiteral + "," +
    '"visible":false' +
    "}";
  const created = await request(options, "/wallet/createtransaction", "POST", body);
  if (!isRecord(created) || typeof created.txID !== "string" ||
      typeof created.raw_data_hex !== "string" || !isRecord(created.raw_data)) {
    throw new Error("TRON_CREATE_TRANSACTION_INVALID");
  }
  const transaction = created as unknown as UnsignedTronTransaction;
  const expected: TronTransferExpectation = { from, to, amountSun: args.amountSun };
  const review = inspectUnsignedTronTransfer({
    transaction, expected, ...(args.now !== undefined ? { now: args.now } : {})
  });
  const [senderAccount, senderResources, receiverAccount, parameters] = await Promise.all([
    fetchAccount(options, from),
    fetchResources(options, from),
    fetchAccount(options, to),
    fetchChainParameters(options)
  ]);
  if (!senderAccount.address) throw new Error("TRON_SENDER_ACCOUNT_NOT_ACTIVATED");
  const account = parseAccountSnapshot(from, senderAccount, senderResources);
  if (account.balanceSun < args.amountSun) throw new Error("TRON_INSUFFICIENT_BALANCE");
  const estimatedBytes = estimatedSerializedTransactionBytes(review.rawDataHex);
  const freeBandwidthRemaining = account.freeBandwidthRemaining;
  const stakedBandwidthRemaining = account.stakedBandwidthRemaining;
  const feePerByte = parameters.get("getTransactionFee") ?? null;
  const activationFee =
    parameters.get("getCreateNewAccountFeeInSystemContract") ??
    parameters.get("getCreateAccountFee") ??
    null;
  const accountCreateBandwidthFee = parameters.get("getCreateAccountFee") ?? null;
  const activationBandwidthRate = parameters.get("getCreateNewAccountBandwidthRate") ?? null;
  const recipientActivated = typeof receiverAccount.address === "string" &&
    normalizeTronAddress(receiverAccount.address) === to;
  const feeEstimate = estimateTronTransferFee({
    transactionBytes: estimatedBytes,
    freeBandwidthRemaining,
    stakedBandwidthRemaining,
    recipientActivated,
    getTransactionFeeSun: feePerByte,
    getCreateNewAccountFeeSun: activationFee,
    getCreateAccountFeeSun: accountCreateBandwidthFee,
    getCreateNewAccountBandwidthRate: activationBandwidthRate
  });
  if (account.balanceSun < args.amountSun + feeEstimate.estimatedTotalFeeSun) {
    throw new Error("TRON_INSUFFICIENT_BALANCE_FOR_AMOUNT_AND_FEE");
  }
  return {
    network: "tron-mainnet", transaction, review, account,
    feeEstimate,
    preparedAt: new Date().toISOString()
  };
}

/**
 * Broadcasts a transaction already signed locally after the review step.
 * Positive response means only that this node accepted the broadcast call.
 */
export async function broadcastSignedTronTransfer(args: {
  readonly transaction: UnsignedTronTransaction & { readonly signature: readonly string[] };
  readonly expectedTransactionId: string;
  readonly rpc?: TronRpcOptions;
}): Promise<TronBroadcastResult> {
  if (!/^[0-9a-fA-F]{64}$/.test(args.expectedTransactionId)) throw new Error("TRON_TXID_INVALID");
  if (!Array.isArray(args.transaction.signature) || args.transaction.signature.length !== 1) {
    throw new Error("TRON_SIGNATURE_MISSING");
  }
  if (args.transaction.txID.toLowerCase() !== args.expectedTransactionId.toLowerCase()) {
    throw new Error("TRON_BROADCAST_TXID_MISMATCH");
  }
  const options = validateOptions(args.rpc ?? {});
  if (!options.apiKey) throw new Error("TRON_PRODUCTION_API_KEY_REQUIRED");
  const response = await postJson(options, "/wallet/broadcasttransaction", args.transaction as JsonRecord);
  if (response.result !== true) throw new Error("TRON_BROADCAST_REJECTED");
  const responseId = typeof response.txid === "string"
    ? response.txid.toLowerCase() : args.expectedTransactionId.toLowerCase();
  if (responseId !== args.expectedTransactionId.toLowerCase()) throw new Error("TRON_BROADCAST_TXID_MISMATCH");
  return {
    transactionId: responseId,
    acceptedByNode: true,
    acceptedAt: new Date().toISOString(),
    message: "节点已接受广播请求；这不代表交易已上链或执行成功。"
  };
}

/**
 * Queries both the SolidityNode transaction body and execution receipt.
 * Empty responses mean not yet solidified/available, not transaction failure.
 */
export async function fetchTronTransactionConfirmation(args: {
  readonly transactionId: string;
  readonly rpc?: TronRpcOptions;
}): Promise<TronTransactionConfirmation> {
  if (!/^[0-9a-fA-F]{64}$/.test(args.transactionId)) throw new Error("TRON_TXID_INVALID");
  const options = validateOptions(args.rpc ?? {});
  const id = args.transactionId.toLowerCase();
  const [body, receipt] = await Promise.all([
    postJson(options, "/walletsolidity/gettransactionbyid", { value: id }),
    postJson(options, "/walletsolidity/gettransactioninfobyid", { value: id })
  ]);
  const solidified = typeof body.txID === "string" && body.txID.toLowerCase() === id;
  if (!solidified) {
    return {
      transactionId: id, solidified: false, execution: "unknown",
      blockNumber: null, feeSun: null, checkedAt: new Date().toISOString(),
      explanation: "SolidityNode 尚未返回已固化交易正文；交易可能仍在待打包、传播或确认中。"
    };
  }
  const feeSun = receipt.fee === undefined ? null : parseInteger(receipt.fee, "TRON_RECEIPT_FEE_INVALID");
  const blockNumber = receipt.blockNumber === undefined
    ? null : parseInteger(receipt.blockNumber, "TRON_RECEIPT_BLOCK_INVALID");
  const rows = Array.isArray(receipt.ret) ? receipt.ret.filter(isRecord) : [];
  const contractResult = rows[0]?.contractRet;
  const receiptResult = isRecord(receipt.receipt) ? receipt.receipt.result : undefined;
  const failed = receipt.result === "FAILED" ||
    contractResult === "REVERT" || contractResult === "FAILED" ||
    receiptResult === "REVERT" || receiptResult === "FAILED";
  const succeeded = !failed && (
    contractResult === "SUCCESS" || receiptResult === "SUCCESS" || receipt.result === "SUCCESS"
  );
  const execution = failed ? "failed" : succeeded ? "success" : "unknown";
  return {
    transactionId: id, solidified: true, execution, blockNumber, feeSun,
    checkedAt: new Date().toISOString(),
    explanation: execution === "success"
      ? "交易已进入 SolidityNode 已固化区块，回执明确显示执行成功。"
      : execution === "failed"
        ? "交易已进入已固化区块，但执行回执明确显示失败；仍可能产生手续费。"
        : "交易已固化，但回执未提供可识别的成功/失败状态；NOVA 不会将其误报为成功。"
  };
}
