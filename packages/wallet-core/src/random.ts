/** Uses browser Web Crypto only; no insecure Math.random fallback is permitted. */
export async function secureRandomBytes(length: number): Promise<Uint8Array> {
  if (!Number.isSafeInteger(length) || length < 1 || length > 1024) {
    throw new Error("INVALID_RANDOM_BYTE_LENGTH");
  }
  const cryptoApi = globalThis.crypto;
  if (!cryptoApi?.getRandomValues) throw new Error("SECURE_RANDOM_UNAVAILABLE");
  return cryptoApi.getRandomValues(new Uint8Array(length));
}
