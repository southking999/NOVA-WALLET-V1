import * as SecureStore from "expo-secure-store";

const STORAGE_KEY = "nova.wallet.v1.etherscan-api-key";
const MAX_KEY_LENGTH = 256;

/** Stores the user's Etherscan V2 API key only in this device's SecureStore. */
export async function loadEtherscanApiKey(): Promise<string | null> {
  const value = await SecureStore.getItemAsync(STORAGE_KEY, {
    keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY
  });
  return value && value.length <= MAX_KEY_LENGTH ? value : null;
}

/**
 * Etherscan V2 key is sent directly to api.etherscan.io by the client.
 * It is never sent through NOVA backend, written to GitHub or logged.
 */
export async function saveEtherscanApiKey(value: string): Promise<void> {
  const apiKey = value.trim();
  if (!apiKey || apiKey.length > MAX_KEY_LENGTH ||
      apiKey.includes(String.fromCharCode(10)) ||
      apiKey.includes(String.fromCharCode(13))) {
    throw new Error("EVMSCAN_API_KEY_INVALID");
  }
  await SecureStore.setItemAsync(STORAGE_KEY, apiKey, {
    keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY
  });
}

export async function deleteEtherscanApiKey(): Promise<void> {
  await SecureStore.deleteItemAsync(STORAGE_KEY);
}
