import { getRandomBytesAsync } from "expo-crypto";

/** Uses Expo's native secure random generator on iOS/Android. */
export async function secureRandomBytes(length: number): Promise<Uint8Array> {
  if (!Number.isSafeInteger(length) || length < 1 || length > 1024) {
    throw new Error("INVALID_RANDOM_BYTE_LENGTH");
  }
  return getRandomBytesAsync(length);
}
