import { Platform } from "react-native";
import { install } from "react-native-quick-crypto";

// Install the native WebCrypto implementation before wallet-core encrypts any secret.
// Web uses the browser's native WebCrypto and does not need this native package.
if (Platform.OS !== "web") {
  install();
}
