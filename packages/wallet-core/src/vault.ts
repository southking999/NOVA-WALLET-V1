import { gcm } from "@noble/ciphers/aes";
import { pbkdf2Async } from "@noble/hashes/pbkdf2";
import { sha256 } from "@noble/hashes/sha256";
import { secureRandomBytes } from "./random";

/**
 * Browser/mobile-compatible local secret envelope.
 *
 * AES-256-GCM and PBKDF2-HMAC-SHA-256 are implemented with Noble's audited
 * JavaScript primitives so Expo SDK 52 does not need a mismatched native
 * Nitro/WebCrypto shim. Mobile randomness is supplied by expo-crypto in
 * random.native.ts; browser/extension randomness comes from Web Crypto.
 *
 * This is a local encryption primitive, not a hardware-backed wallet vault
 * or an independent security audit.
 */
const FORMAT = "nova-vault-v1" as const;
const PBKDF2_ITERATIONS = 310_000;
const SALT_BYTES = 16;
const IV_BYTES = 12;
const KEY_BYTES = 32;
const AUTH_TAG_BYTES = 16;

export interface EncryptedSecret {
  readonly format: typeof FORMAT;
  readonly kdf: "PBKDF2-SHA-256";
  readonly iterations: number;
  readonly cipher: "AES-256-GCM";
  readonly salt: string;
  readonly iv: string;
  readonly ciphertext: string;
}

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function fromBase64(value: string): Uint8Array {
  if (!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value)) {
    throw new Error("INVALID_VAULT_ENCODING");
  }
  const binary = atob(value);
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

function associatedData(): Uint8Array {
  return new TextEncoder().encode(FORMAT);
}

async function deriveKey(password: string, salt: Uint8Array): Promise<Uint8Array> {
  if (!password) throw new Error("PASSWORD_REQUIRED");
  const passwordBytes = new TextEncoder().encode(password);
  try {
    return await pbkdf2Async(sha256, passwordBytes, salt, {
      c: PBKDF2_ITERATIONS,
      dkLen: KEY_BYTES,
      asyncTick: 8
    });
  } finally {
    passwordBytes.fill(0);
  }
}

/** Encrypts local secret text; the encrypted envelope must never be uploaded by default. */
export async function encryptSecret(plaintext: string, password: string): Promise<EncryptedSecret> {
  if (!plaintext) throw new Error("SECRET_REQUIRED");
  const salt = await secureRandomBytes(SALT_BYTES);
  const iv = await secureRandomBytes(IV_BYTES);
  const key = await deriveKey(password, salt);
  const encoded = new TextEncoder().encode(plaintext);
  try {
    const ciphertext = gcm(key, iv, associatedData()).encrypt(encoded);
    return {
      format: FORMAT,
      kdf: "PBKDF2-SHA-256",
      iterations: PBKDF2_ITERATIONS,
      cipher: "AES-256-GCM",
      salt: toBase64(salt),
      iv: toBase64(iv),
      ciphertext: toBase64(ciphertext)
    };
  } finally {
    key.fill(0);
    encoded.fill(0);
    salt.fill(0);
    iv.fill(0);
  }
}

/** Decrypts only the exact supported format; authentication errors are propagated. */
export async function decryptSecret(envelope: EncryptedSecret, password: string): Promise<string> {
  if (
    !envelope ||
    envelope.format !== FORMAT ||
    envelope.kdf !== "PBKDF2-SHA-256" ||
    envelope.iterations !== PBKDF2_ITERATIONS ||
    envelope.cipher !== "AES-256-GCM"
  ) {
    throw new Error("UNSUPPORTED_VAULT_FORMAT");
  }

  const salt = fromBase64(envelope.salt);
  const iv = fromBase64(envelope.iv);
  const ciphertext = fromBase64(envelope.ciphertext);
  if (salt.length !== SALT_BYTES || iv.length !== IV_BYTES || ciphertext.length < AUTH_TAG_BYTES) {
    throw new Error("INVALID_VAULT_ENVELOPE");
  }
  const key = await deriveKey(password, salt);
  let plaintextBytes: Uint8Array | undefined;
  try {
    plaintextBytes = gcm(key, iv, associatedData()).decrypt(ciphertext);
    return new TextDecoder("utf-8", { fatal: true }).decode(plaintextBytes);
  } finally {
    key.fill(0);
    salt.fill(0);
    iv.fill(0);
    ciphertext.fill(0);
    plaintextBytes?.fill(0);
  }
}
