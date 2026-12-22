import { HDKey } from "@scure/bip32";
import { mnemonicToSeedSync } from "@scure/bip39";
import { privateKeyToAccount } from "viem/accounts";
import { sha256, toHex, type Hex } from "viem";
import { isValidRecoveryPhrase } from "./mnemonic";
import { decryptSecret, type EncryptedSecret } from "./vault";

const BASE58_ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
const TRON_HEX_PREFIX = "41";
const MAX_TRON_EXPIRATION_MS = 24 * 60 * 60 * 1000;

export interface TronTransferExpectation {
  readonly from: string;
  readonly to: string;
  readonly amountSun: bigint;
}

export interface TronTransferReview {
  readonly network: "tron-mainnet";
  readonly contractType: "TransferContract";
  readonly txID: string;
  readonly from: string;
  readonly to: string;
  readonly amountSun: bigint;
  readonly timestamp: number;
  readonly expiration: number;
  readonly rawDataHex: string;
  readonly refBlockBytes: string;
  readonly refBlockHash: string;
  readonly refBlockNum: number | null;
}

/** Converts bytes to lower-case hex without relying on Buffer or Node APIs. */
function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function hexToBytes(value: string): Uint8Array {
  const clean = value.startsWith("0x") ? value.slice(2) : value;
  if (!/^(?:[0-9a-fA-F]{2})+$/.test(clean)) throw new Error("INVALID_TRON_HEX");
  const result = new Uint8Array(clean.length / 2);
  for (let i = 0; i < clean.length; i += 2) {
    result[i / 2] = Number.parseInt(clean.slice(i, i + 2), 16);
  }
  return result;
}

/** Base58Check encodes a 21-byte TRON mainnet payload (0x41 + 20-byte account). */
export function tronHexToBase58(address: string): string {
  const clean = address.replace(/^0x/i, "").toLowerCase();
  if (!/^41[0-9a-f]{40}$/.test(clean)) throw new Error("INVALID_TRON_HEX_ADDRESS");
  const payload = ("0x" + clean) as Hex;
  const checksum = sha256(sha256(payload)).slice(2, 10);
  const bytes = hexToBytes(clean + checksum);
  let value = 0n;
  for (const byte of bytes) value = (value << 8n) | BigInt(byte);
  let encoded = "";
  while (value > 0n) {
    encoded = BASE58_ALPHABET[Number(value % 58n)] + encoded;
    value /= 58n;
  }
  let zeroes = 0;
  while (zeroes < bytes.length && bytes[zeroes] === 0) zeroes += 1;
  const result = "1".repeat(zeroes) + encoded;
  if (!result.startsWith("T") || result.length !== 34) throw new Error("TRON_ADDRESS_ENCODING_FAILED");
  return result;
}

/** Decodes and checksum-validates a user-facing TRON Base58Check address. */
export function tronBase58ToHex(address: string): string {
  if (!/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(address)) throw new Error("INVALID_TRON_ADDRESS");
  let value = 0n;
  for (const char of address) {
    const digit = BASE58_ALPHABET.indexOf(char);
    if (digit < 0) throw new Error("INVALID_TRON_ADDRESS");
    value = value * 58n + BigInt(digit);
  }
  let hex = value.toString(16);
  if (hex.length % 2) hex = "0" + hex;
  let bytes = hexToBytes(hex);
  let leading = 0;
  while (leading < address.length && address[leading] === "1") leading += 1;
  if (leading > 0) {
    const prefix = new Uint8Array(leading);
    bytes = new Uint8Array([...prefix, ...bytes]);
  }
  if (bytes.length !== 25) throw new Error("INVALID_TRON_ADDRESS_LENGTH");
  const payload = bytes.slice(0, 21);
  const receivedChecksum = bytesToHex(bytes.slice(21));
  const payloadHex = bytesToHex(payload);
  const expectedChecksum = sha256(sha256(("0x" + payloadHex) as Hex)).slice(2, 10);
  if (receivedChecksum !== expectedChecksum || payload[0] !== 0x41) {
    throw new Error("INVALID_TRON_ADDRESS_CHECKSUM");
  }
  return payloadHex;
}

export function normalizeTronAddress(address: string): string {
  const value = address.trim();
  if (/^(?:0x)?41[0-9a-fA-F]{40}$/.test(value)) {
    return tronHexToBase58(value);
  }
  tronBase58ToHex(value);
  return value;
}

function parseAmount(value: string | number | bigint): bigint {
  if (typeof value === "bigint") return value;
  if (typeof value === "number") {
    if (!Number.isSafeInteger(value)) throw new Error("TRON_AMOUNT_OUT_OF_RANGE");
    return BigInt(value);
  }
  if (!/^(?:0|[1-9]\d*)$/.test(value)) throw new Error("TRON_AMOUNT_INVALID");
  return BigInt(value);
}

/** Parses TRX with six decimal places into integer SUN. */
export function parseTrxAmountToSun(input: string): bigint {
  const value = input.trim();
  if (!/^(?:0|[1-9]\d*)(?:\.\d{1,6})?$/.test(value)) {
    throw new Error("INVALID_TRX_AMOUNT_FORMAT");
  }
  const [whole = "0", fraction = ""] = value.split(".");
  const result = BigInt(whole) * 1_000_000n +
    BigInt((fraction + "000000").slice(0, 6));
  if (result <= 0n) throw new Error("TRX_AMOUNT_MUST_BE_POSITIVE");
  return result;
}

export function formatSunAsTrx(amountSun: bigint): string {
  if (amountSun < 0n) throw new Error("TRON_AMOUNT_INVALID");
  const whole = amountSun / 1_000_000n;
  const fraction = (amountSun % 1_000_000n).toString().padStart(6, "0").replace(/0+$/, "");
  return fraction ? whole.toString() + "." + fraction : whole.toString();
}

/**
 * Derives a TRON BIP-44 key using the SLIP-0044 coin type 195.
 * The BIP-32 seed and temporary HD key buffers are cleared after constructing
 * the in-memory signing account. The signer itself necessarily retains key
 * material for the duration of a signing operation; JS cannot guarantee
 * zeroization of immutable strings or library closures.
 */
function tronAccountFromPhrase(phrase: string, addressIndex: number) {
  const seed = mnemonicToSeedSync(phrase);
  const root = HDKey.fromMasterSeed(seed);
  let child: HDKey | undefined;
  let privateKeyBytes: Uint8Array | undefined;
  try {
    child = root.derive("m/44'/195'/0'/0/" + String(addressIndex));
    const key = child.privateKey;
    if (!key) throw new Error("TRON_PRIVATE_KEY_UNAVAILABLE");
    privateKeyBytes = key;
    return privateKeyToAccount(toHex(key));
  } finally {
    privateKeyBytes?.fill(0);
    child?.wipePrivateData();
    root.wipePrivateData();
    seed.fill(0);
  }
}

/** Derives the standard TRON mainnet account at m/44'/195'/0'/0/{addressIndex}. */
export function deriveTronAddress(recoveryPhrase: string, addressIndex = 0): string {
  const phrase = recoveryPhrase.trim().split(/\s+/).join(" ");
  if (!isValidRecoveryPhrase(phrase)) throw new Error("INVALID_RECOVERY_PHRASE");
  if (!Number.isSafeInteger(addressIndex) || addressIndex < 0) throw new Error("INVALID_TRON_ADDRESS_INDEX");
  const account = tronAccountFromPhrase(phrase, addressIndex);
  return tronHexToBase58(TRON_HEX_PREFIX + account.address.slice(2));
}

/** Derives only the public TRON address from a locally encrypted BIP-39 vault. */
export async function deriveEncryptedTronAddress(args: {
  readonly encryptedSecret: EncryptedSecret;
  readonly password: string;
  readonly addressIndex?: number;
}): Promise<string> {
  let recoveryPhrase = await decryptSecret(args.encryptedSecret, args.password);
  try {
    return deriveTronAddress(recoveryPhrase, args.addressIndex ?? 0);
  } finally {
    recoveryPhrase = "";
  }
}

type ProtoField = {
  readonly number: number;
  readonly wireType: number;
  readonly integer?: bigint;
  readonly bytes?: Uint8Array;
};

function readVarint(data: Uint8Array, start: number): { value: bigint; next: number } {
  let value = 0n;
  let shift = 0n;
  let offset = start;
  while (offset < data.length && shift <= 63n) {
    const byte = data[offset]!;
    value |= BigInt(byte & 0x7f) << shift;
    offset += 1;
    if ((byte & 0x80) === 0) return { value, next: offset };
    shift += 7n;
  }
  throw new Error("TRON_PROTOBUF_VARINT_INVALID");
}

function readFields(data: Uint8Array): ProtoField[] {
  const fields: ProtoField[] = [];
  let offset = 0;
  while (offset < data.length) {
    const tag = readVarint(data, offset);
    offset = tag.next;
    const number = Number(tag.value >> 3n);
    const wireType = Number(tag.value & 7n);
    if (number <= 0) throw new Error("TRON_PROTOBUF_FIELD_INVALID");
    if (wireType === 0) {
      const field = readVarint(data, offset);
      offset = field.next;
      fields.push({ number, wireType, integer: field.value });
    } else if (wireType === 2) {
      const length = readVarint(data, offset);
      offset = length.next;
      if (length.value > BigInt(data.length - offset)) throw new Error("TRON_PROTOBUF_LENGTH_INVALID");
      const size = Number(length.value);
      fields.push({ number, wireType, bytes: data.slice(offset, offset + size) });
      offset += size;
    } else if (wireType === 1) {
      if (offset + 8 > data.length) throw new Error("TRON_PROTOBUF_FIELD_TRUNCATED");
      fields.push({ number, wireType, bytes: data.slice(offset, offset + 8) });
      offset += 8;
    } else if (wireType === 5) {
      if (offset + 4 > data.length) throw new Error("TRON_PROTOBUF_FIELD_TRUNCATED");
      fields.push({ number, wireType, bytes: data.slice(offset, offset + 4) });
      offset += 4;
    } else {
      throw new Error("TRON_PROTOBUF_WIRE_TYPE_UNSUPPORTED");
    }
  }
  return fields;
}

function exactlyOne(fields: readonly ProtoField[], number: number, wireType: number): ProtoField {
  const found = fields.filter((field) => field.number === number && field.wireType === wireType);
  if (found.length !== 1) throw new Error("TRON_PROTOBUF_REQUIRED_FIELD_INVALID_" + number);
  return found[0]!;
}

function optionalOne(fields: readonly ProtoField[], number: number, wireType: number): ProtoField | undefined {
  const found = fields.filter((field) => field.number === number && field.wireType === wireType);
  if (found.length > 1) throw new Error("TRON_PROTOBUF_DUPLICATE_FIELD_" + number);
  return found[0];
}

function assertOnlyFields(fields: readonly ProtoField[], allowed: Readonly<Record<number, number>>): void {
  if (fields.some((field) => allowed[field.number] !== field.wireType)) {
    throw new Error("TRON_TRANSFER_UNSUPPORTED_PROTOBUF_FIELD");
  }
}

function bytesField(fields: readonly ProtoField[], number: number): Uint8Array {
  const field = exactlyOne(fields, number, 2);
  if (!field.bytes) throw new Error("TRON_PROTOBUF_FIELD_INVALID_" + number);
  return field.bytes;
}

function integerField(fields: readonly ProtoField[], number: number): bigint {
  const field = exactlyOne(fields, number, 0);
  if (field.integer === undefined) throw new Error("TRON_PROTOBUF_FIELD_INVALID_" + number);
  return field.integer;
}

function parseTransferContract(rawData: Uint8Array): {
  from: string; to: string; amountSun: bigint; timestamp: number;
  expiration: number; refBlockBytes: string; refBlockHash: string; refBlockNum: number | null;
} {
  const rawFields = readFields(rawData);
  // Only accept the standard fields used by a plain TRX TransferContract.
  // This prevents unreviewed scripts, memos, permissions or extra operations.
  assertOnlyFields(rawFields, { 1: 2, 3: 0, 4: 2, 8: 0, 11: 2, 14: 0 });
  const refBlockBytes = bytesField(rawFields, 1);
  const refBlockHash = bytesField(rawFields, 4);
  if (refBlockBytes.length !== 2 || refBlockHash.length !== 8) throw new Error("TRON_TAPOS_REFERENCE_INVALID");
  const timestamp = integerField(rawFields, 14);
  const expiration = integerField(rawFields, 8);
  const refBlockNumField = optionalOne(rawFields, 3, 0);
  const refBlockNum = refBlockNumField?.integer ?? null;
  const contracts = rawFields.filter((field) => field.number === 11 && field.wireType === 2);
  if (contracts.length !== 1 || !contracts[0]?.bytes) throw new Error("TRON_TRANSACTION_MUST_HAVE_ONE_CONTRACT");
  const contractFields = readFields(contracts[0].bytes);
  assertOnlyFields(contractFields, { 1: 0, 2: 2 });
  const contractType = integerField(contractFields, 1);
  if (contractType !== 1n) throw new Error("TRON_CONTRACT_NOT_TRANSFER");
  const anyFields = readFields(bytesField(contractFields, 2));
  assertOnlyFields(anyFields, { 1: 2, 2: 2 });
  const typeUrl = String.fromCharCode(...bytesField(anyFields, 1));
  if (typeUrl !== "type.googleapis.com/protocol.TransferContract") {
    throw new Error("TRON_TRANSFER_TYPE_URL_INVALID");
  }
  const transferFields = readFields(bytesField(anyFields, 2));
  assertOnlyFields(transferFields, { 1: 2, 2: 2, 3: 0 });
  const ownerBytes = bytesField(transferFields, 1);
  const toBytes = bytesField(transferFields, 2);
  if (ownerBytes.length !== 21 || ownerBytes[0] !== 0x41 || toBytes.length !== 21 || toBytes[0] !== 0x41) {
    throw new Error("TRON_TRANSFER_ADDRESS_INVALID");
  }
  const amountSun = integerField(transferFields, 3);
  if (amountSun <= 0n || amountSun > 9_223_372_036_854_775_807n) {
    throw new Error("TRON_AMOUNT_OUT_OF_RANGE");
  }
  if (timestamp > BigInt(Number.MAX_SAFE_INTEGER) || expiration > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new Error("TRON_TIMESTAMP_OUT_OF_RANGE");
  }
  return {
    from: tronHexToBase58(bytesToHex(ownerBytes)),
    to: tronHexToBase58(bytesToHex(toBytes)),
    amountSun,
    timestamp: Number(timestamp),
    expiration: Number(expiration),
    refBlockBytes: bytesToHex(refBlockBytes),
    refBlockHash: bytesToHex(refBlockHash),
    refBlockNum: refBlockNum === null ? null : Number(refBlockNum)
  };
}

export interface UnsignedTronTransaction {
  readonly txID: string;
  readonly raw_data_hex: string;
  readonly raw_data: Record<string, unknown>;
  readonly signature?: readonly string[];
  readonly [key: string]: unknown;
}

function parseJsonRawData(
  transaction: UnsignedTronTransaction,
  decoded: ReturnType<typeof parseTransferContract>
): void {
  const raw = transaction.raw_data;
  if (!raw || typeof raw !== "object") throw new Error("TRON_RAW_DATA_MISSING");
  const allowedRawKeys = ["ref_block_bytes", "ref_block_num", "ref_block_hash", "expiration", "contract", "timestamp"];
  if (Object.keys(raw).some((key) => !allowedRawKeys.includes(key))) throw new Error("TRON_RAW_DATA_UNREVIEWED_FIELD");
  if (
    (decoded.refBlockNum !== null && Number(raw.ref_block_num) !== decoded.refBlockNum) ||
    (decoded.refBlockNum === null && raw.ref_block_num !== undefined)
  ) {
    throw new Error("TRON_JSON_PROTOBUF_MISMATCH");
  }
  const contracts = raw.contract;
  if (!Array.isArray(contracts) || contracts.length !== 1) throw new Error("TRON_TRANSACTION_MUST_HAVE_ONE_CONTRACT");
  const contract = contracts[0] as Record<string, unknown>;
  if (Object.keys(contract).some((key) => !["type", "parameter"].includes(key))) throw new Error("TRON_CONTRACT_UNREVIEWED_FIELD");
  if (contract.type !== "TransferContract") throw new Error("TRON_CONTRACT_NOT_TRANSFER");
  const parameter = contract.parameter as Record<string, unknown> | undefined;
  if (!parameter || Object.keys(parameter).some((key) => !["type_url", "value"].includes(key))) {
    throw new Error("TRON_TRANSFER_PARAMETERS_MISSING");
  }
  const value = parameter.value as Record<string, unknown> | undefined;
  if (!value || Object.keys(value).some((key) => !["owner_address", "to_address", "amount"].includes(key))) {
    throw new Error("TRON_TRANSFER_PARAMETERS_MISSING");
  }
  const from = normalizeTronAddress(String(value.owner_address ?? ""));
  const to = normalizeTronAddress(String(value.to_address ?? ""));
  const amount = parseAmount(value.amount as string | number | bigint);
  if (from !== decoded.from || to !== decoded.to || amount !== decoded.amountSun) {
    throw new Error("TRON_JSON_PROTOBUF_MISMATCH");
  }
  if (Number(raw.timestamp) !== decoded.timestamp || Number(raw.expiration) !== decoded.expiration) {
    throw new Error("TRON_JSON_PROTOBUF_MISMATCH");
  }
  if (String(raw.ref_block_bytes ?? "").toLowerCase() !== decoded.refBlockBytes ||
      String(raw.ref_block_hash ?? "").toLowerCase() !== decoded.refBlockHash) {
    throw new Error("TRON_JSON_PROTOBUF_MISMATCH");
  }
  const typeUrl = String(parameter?.type_url ?? "");
  if (typeUrl !== "type.googleapis.com/protocol.TransferContract") {
    throw new Error("TRON_TRANSFER_TYPE_URL_INVALID");
  }
}

/**
 * Validates the final transaction bytes and the corresponding decoded JSON
 * before the confirmation screen. The protobuf payload must contain exactly
 * one plain TRX TransferContract and no unreviewed operations.
 */
export function inspectUnsignedTronTransfer(args: {
  readonly transaction: UnsignedTronTransaction;
  readonly expected: TronTransferExpectation;
  readonly now?: number;
}): TronTransferReview {
  const { transaction, expected } = args;
  if (transaction.signature && transaction.signature.length > 0) throw new Error("TRON_TRANSACTION_ALREADY_SIGNED");
  if (!/^[0-9a-fA-F]{64}$/.test(transaction.txID)) throw new Error("TRON_TXID_INVALID");
  const rawHex = transaction.raw_data_hex.replace(/^0x/i, "");
  const rawBytes = hexToBytes(rawHex);
  if (sha256(("0x" + rawHex) as Hex).slice(2).toLowerCase() !== transaction.txID.toLowerCase()) {
    throw new Error("TRON_TXID_RAW_DATA_MISMATCH");
  }
  const decoded = parseTransferContract(rawBytes);
  parseJsonRawData(transaction, decoded);
  const from = normalizeTronAddress(expected.from);
  const to = normalizeTronAddress(expected.to);
  if (decoded.from !== from) throw new Error("TRON_SENDER_MISMATCH");
  if (decoded.to !== to) throw new Error("TRON_RECIPIENT_MISMATCH");
  if (decoded.amountSun !== expected.amountSun) throw new Error("TRON_AMOUNT_MISMATCH");
  const now = args.now ?? Date.now();
  if (!Number.isSafeInteger(now) || decoded.timestamp > now + 30_000 ||
      decoded.expiration <= now || decoded.expiration <= decoded.timestamp ||
      decoded.expiration - decoded.timestamp > MAX_TRON_EXPIRATION_MS ||
      decoded.expiration - now > MAX_TRON_EXPIRATION_MS) {
    throw new Error("TRON_TRANSACTION_EXPIRED_OR_INVALID_WINDOW");
  }
  return {
    network: "tron-mainnet",
    contractType: "TransferContract",
    txID: transaction.txID.toLowerCase(),
    from: decoded.from,
    to: decoded.to,
    amountSun: decoded.amountSun,
    timestamp: decoded.timestamp,
    expiration: decoded.expiration,
    rawDataHex: rawHex.toLowerCase(),
    refBlockBytes: decoded.refBlockBytes,
    refBlockHash: decoded.refBlockHash,
    refBlockNum: decoded.refBlockNum
  };
}

function signatureToTronFormat(signature: string): string {
  const clean = signature.replace(/^0x/i, "").toLowerCase();
  if (!/^[0-9a-f]{130}$/.test(clean)) throw new Error("TRON_SIGNATURE_LENGTH_INVALID");
  const v = Number.parseInt(clean.slice(128, 130), 16);
  const recovery = v === 27 || v === 28 ? v - 27 : v;
  if (recovery !== 0 && recovery !== 1) throw new Error("TRON_SIGNATURE_RECOVERY_INVALID");
  return clean.slice(0, 128) + recovery.toString(16).padStart(2, "0");
}

/** Signs only the exact, pre-reviewed raw_data_hex locally. No network access. */
export async function signTronTransfer(args: {
  readonly recoveryPhrase: string;
  readonly transaction: UnsignedTronTransaction;
  readonly expected: TronTransferExpectation;
  readonly addressIndex?: number;
  readonly now?: number;
}): Promise<{ readonly review: TronTransferReview; readonly signedTransaction: UnsignedTronTransaction & { readonly signature: readonly string[] } }> {
  const phrase = args.recoveryPhrase.trim().split(/\s+/).join(" ");
  if (!isValidRecoveryPhrase(phrase)) throw new Error("INVALID_RECOVERY_PHRASE");
  const review = inspectUnsignedTronTransfer({
    transaction: args.transaction,
    expected: args.expected,
    ...(args.now !== undefined ? { now: args.now } : {})
  });
  const addressIndex = args.addressIndex ?? 0;
  if (!Number.isSafeInteger(addressIndex) || addressIndex < 0) throw new Error("INVALID_TRON_ADDRESS_INDEX");
  const account = tronAccountFromPhrase(phrase, addressIndex);
  const derivedAddress = tronHexToBase58(TRON_HEX_PREFIX + account.address.slice(2));
  if (derivedAddress !== review.from) throw new Error("TRON_SENDER_DERIVATION_MISMATCH");
  const signature = signatureToTronFormat(await account.sign({ hash: ("0x" + review.txID) as Hex }));
  return {
    review,
    signedTransaction: {
      ...args.transaction,
      signature: [signature]
    }
  };
}

/** Decrypts the local vault, signs, then drops the phrase reference. */
export async function signEncryptedTronTransfer(args: {
  readonly encryptedSecret: EncryptedSecret;
  readonly password: string;
  readonly transaction: UnsignedTronTransaction;
  readonly expected: TronTransferExpectation;
  readonly addressIndex?: number;
  readonly now?: number;
}): Promise<{
  readonly review: TronTransferReview;
  readonly signedTransaction: UnsignedTronTransaction & { readonly signature: readonly string[] };
}> {
  let recoveryPhrase = await decryptSecret(args.encryptedSecret, args.password);
  try {
    return await signTronTransfer({
      recoveryPhrase,
      transaction: args.transaction,
      expected: args.expected,
      ...(args.addressIndex !== undefined ? { addressIndex: args.addressIndex } : {}),
      ...(args.now !== undefined ? { now: args.now } : {})
    });
  } finally {
    recoveryPhrase = "";
  }
}
