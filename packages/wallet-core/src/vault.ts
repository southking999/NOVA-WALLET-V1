/**
 * Browser-compatible encrypted secret container.
 *
 * This is a cryptographic primitive, not a complete wallet or audited key vault.
 * Callers must keep the password and plaintext in memory only as long as needed.
 */
const FORMAT = "nova-vault-v1" as const;
const PBKDF2_ITERATIONS = 310_000;
const SALT_BYTES = 16;
const IV_BYTES = 12;

export interface EncryptedSecret {
  readonly format: typeof FORMAT;
  readonly kdf: "PBKDF2-SHA-256";
  readonly iterations: number;
  readonly cipher: "AES-256-GCM";
  readonly salt: string;
  readonly iv: string;
  readonly ciphertext: string;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(copy).set(bytes);
  return copy;
}

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function fromBase64(value: string): Uint8Array {
  const binary = atob(value);
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

function assertCryptoAvailable(): Crypto {
  if (!globalThis.crypto?.subtle || !globalThis.crypto.getRandomValues) {
    throw new Error("WEB_CRYPTO_UNAVAILABLE");
  }
  return globalThis.crypto;
}

async function deriveKey(password: string, salt: Uint8Array): Promise<CryptoKey> {
  if (!password) throw new Error("PASSWORD_REQUIRED");
  const cryptoApi = assertCryptoAvailable();
  const passwordBytes = new TextEncoder().encode(password);
  try {
    const material = await cryptoApi.subtle.importKey(
      "raw",
      toArrayBuffer(passwordBytes),
      "PBKDF2",
      false,
      ["deriveKey"]
    );
    return await cryptoApi.subtle.deriveKey(
      { name: "PBKDF2", hash: "SHA-256", salt: toArrayBuffer(salt), iterations: PBKDF2_ITERATIONS },
      material,
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"]
    );
  } finally {
    passwordBytes.fill(0);
  }
}

/** Encrypts local secret text. Never send the returned envelope to a server by default. */
export async function encryptSecret(plaintext: string, password: string): Promise<EncryptedSecret> {
  if (!plaintext) throw new Error("SECRET_REQUIRED");
  const cryptoApi = assertCryptoAvailable();
  const salt = cryptoApi.getRandomValues(new Uint8Array(SALT_BYTES));
  const iv = cryptoApi.getRandomValues(new Uint8Array(IV_BYTES));
  const key = await deriveKey(password, salt);
  const encoded = new TextEncoder().encode(plaintext);

  try {
    const ciphertext = await cryptoApi.subtle.encrypt(
      { name: "AES-GCM", iv: toArrayBuffer(iv), additionalData: toArrayBuffer(new TextEncoder().encode(FORMAT)) },
      key,
      toArrayBuffer(encoded)
    );
    return {
      format: FORMAT,
      kdf: "PBKDF2-SHA-256",
      iterations: PBKDF2_ITERATIONS,
      cipher: "AES-256-GCM",
      salt: toBase64(salt),
      iv: toBase64(iv),
      ciphertext: toBase64(new Uint8Array(ciphertext))
    };
  } finally {
    encoded.fill(0);
  }
}

/** Decrypts only a supported NOVA envelope; authentication failures are not suppressed. */
export async function decryptSecret(envelope: EncryptedSecret, password: string): Promise<string> {
  if (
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
  if (salt.length !== SALT_BYTES || iv.length !== IV_BYTES || ciphertext.length < 16) {
    throw new Error("INVALID_VAULT_ENVELOPE");
  }

  const key = await deriveKey(password, salt);
  const plaintext = await assertCryptoAvailable().subtle.decrypt(
    { name: "AES-GCM", iv: toArrayBuffer(iv), additionalData: toArrayBuffer(new TextEncoder().encode(FORMAT)) },
    key,
    toArrayBuffer(ciphertext)
  );
  const bytes = new Uint8Array(plaintext);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } finally {
    bytes.fill(0);
  }
}
