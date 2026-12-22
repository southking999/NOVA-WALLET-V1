import * as SecureStore from "expo-secure-store";

const STORAGE_KEY = "nova.wallet.v1.trongrid-api-key";
const MAX_API_KEY_LENGTH = 256;

/** Stores the user's TronGrid application key only in this device's secure store. */
export async function loadTronGridApiKey(): Promise<string | null> {
  const value = await SecureStore.getItemAsync(STORAGE_KEY, {
    keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY
  });
  return value && value.length <= MAX_API_KEY_LENGTH ? value : null;
}

/** Never logs, transmits, or uploads the API key; callers send it only as a request header. */
export async function saveTronGridApiKey(value: string): Promise<void> {
  const apiKey = value.trim();
  if (!apiKey || apiKey.length > MAX_API_KEY_LENGTH ||
      apiKey.includes(String.fromCharCode(10)) ||
      apiKey.includes(String.fromCharCode(13))) {
    throw new Error("TRON_API_KEY_INVALID");
  }
  await SecureStore.setItemAsync(STORAGE_KEY, apiKey, {
    keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY
  });
}

export async function deleteTronGridApiKey(): Promise<void> {
  await SecureStore.deleteItemAsync(STORAGE_KEY);
}
