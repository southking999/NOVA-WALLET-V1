# NOVA V1 Open-Source Wallet Reuse Candidates

Date: 2026-12-21

## Executive decision

There is no single candidate found in this review that simultaneously offers (a) an advanced ready-to-ship multi-platform wallet, (b) broad reuse rights for a proprietary/commercial white-label NOVA product, (c) all seven NOVA chains with complete transfer/history/DApp parity, and (d) a proven security/reliability record that can be inherited without further audit.

For a closed-source or mixed-license commercial NOVA product, the most practical technical route is **NOVA-owned app and chain architecture plus Apache-2.0 Trust Wallet Core as a low-level cryptographic/signing component where it passes chain-specific testing**. It is not a complete wallet and must not be treated as one. For a reusable full native mobile starting point, **Edge is now the first candidate to validate** under an isolated branch because its mobile GUI and account-based chain plugins use BSD-3; its service dependencies and key-backup behavior remain blockers to acceptance.

For a mobile-only candidate that NOVA is willing to distribute under GPL-3.0-compatible terms, **Gem Wallet is the strongest alternative to investigate first**: native Kotlin/Compose Android, native SwiftUI iOS, shared Rust core, explicit chain-capability documentation, CI for Core/iOS/Android, and published CertiK/Cure53 audit reports. It has a meaningful integration gap for V1 DApp connectivity: its own feature matrix shows Bitcoin WalletConnect is TODO and XRP Ledger/Stellar do not have WalletConnect method sets.

**DOK Wallet** is a useful second full-app reference: React Native mobile plus a separate Next.js web wallet sharing its chain code, and its published supported-network list includes all seven NOVA chains. But it is GPL-3.0-only, does not provide a browser-extension DApp provider in the reviewed repositories, and its security policy explicitly says it trusts RPC providers for balances, history, fees, nonces and UTXOs rather than running a light client.

**OneKey is not approved for source reuse** despite its excellent multi-platform architecture: its O-SSL license restricts use to in-company read-only reference and excludes derivatives, distribution and ordinary commercial use.

**Unstoppable remains a research candidate only**: MIT licensing is permissive, but the current pinned TRON SDK contains a confirmed malformed-TRC20-input crash path and RPC/history reliability is not yet accepted.

## Candidate comparison

| Candidate | Product shape | Seven NOVA chains | License / commercial fit | Main gaps / concerns | NOVA recommendation |
| --- | --- | --- | --- | --- | --- |
| [Trust Wallet Core](https://github.com/trustwallet/wallet-core) | Cross-platform low-level C++ core, Swift and Kotlin/Java bindings; not a wallet UI/app or indexer | Core registry includes BTC, ETH, BNB, TRON, XRP, Solana and Stellar coin types | Apache-2.0; generally suitable as a reusable component with required notices and third-party review | No app UI, wallet lifecycle, RPC/history/indexing, account sync, DApp session manager or NOVA Shield | **Best permissive core component candidate** |
| [Gem Wallet](https://github.com/gemwalletcom/wallet) | Native Android Kotlin/Compose + native iOS SwiftUI + shared Rust core | Its capability matrix lists BTC, ETH, BNB, TRON, XRP, Solana and Stellar | GPL-3.0; distribution of combined/derivative covered software requires source-code and license compliance. Separate commercial licensing would need written agreement | Mobile focus; its feature matrix marks Bitcoin WalletConnect TODO and XRP/Stellar have no WalletConnect method set; provider/backend and operational dependencies need replacement/review | **Best full mobile candidate only under GPL-compatible release plan** |
| [DOK Wallet mobile app](https://github.com/KM-opensource-crypto-wallet/mobile_app) + [shared blockchains](https://github.com/KM-opensource-crypto-wallet/blockchains) + [web wallet](https://github.com/KM-opensource-crypto-wallet/web_wallet) | React Native mobile app, separate Next.js web wallet, shared blockchain submodule | Published network list includes all seven | GPL-3.0-only across reviewed app and chain repositories | No first-party browser extension located; WalletConnect chain-method coverage differs by chain; trusts RPC provider outputs; third-party services/backups/reports need full review | **Second full-app reference if GPL is acceptable** |
| [OneKey App Monorepo](https://github.com/OneKeyHQ/app-monorepo) | Mobile, browser extension, desktop, web and shared packages in a sophisticated monorepo | Project README claims BTC, ETH, SOL, TRON, BNB and more; verify exact XRP/Stellar paths separately | O-SSL, not permissive OSS. Current license permits only limited read-only in-company Reference Use; excludes derivatives, distribution and normal commercial use | Strongest overall client architecture but no general right to fork, rebrand or ship a derivative | **Architecture reference only; no source copying without a separate written license** |
| [Unstoppable Android](https://github.com/horizontalsystems/unstoppable-wallet-android) + [iOS](https://github.com/horizontalsystems/unstoppable-wallet-ios) | Native Kotlin Android and separate Swift iOS clients with chain-specific kits | Modules exist for all seven target families; module presence is not end-to-end acceptance | MIT declarations allow reuse subject to notices and separate dependency/asset review | Persistent updating observed by user; pinned TRON SDK parser defect; independent history-source dependency; iOS/Android baseline CI not yet green in NOVA migration branch | **Hold; do not merge as accepted production base** |

## Candidate detail

### 1. Trust Wallet Core — strongest commercially compatible reusable component

The upstream project declares Apache-2.0 and describes itself as a mobile-focused low-level cross-chain cryptographic wallet library, with C++ core, strict C interfaces and Swift / Java-Kotlin bindings. Its current registry includes the seven NOVA target coin families: Bitcoin (0), Ethereum (60), Binance (and Smart Chain variants), XRP (144), Stellar (148), Tron (195) and Solana (501).

What it can contribute:
- Deterministic key derivation, address generation and cryptographic primitives for supported chains.
- Transaction signing/serialization building blocks that can be wrapped by NOVA's local key boundary.
- Native Android/iOS integration options.

What it does not provide:
- A finished wallet app, account database, RPC selection/health logic, indexer/history service, token registry, network failover, DApp user experience or Shield risk engine.
- Proof that the exact seven NOVA derivation paths and transaction formats match NOVA's chosen wallet-import compatibility requirements. Those require test vectors and independent checks.

Integration rule: use it as an isolated adapter behind NOVA's wallet-core interfaces. Pin a known version, build from source, inspect dependencies/audits, compare output against independent reference vectors, fuzz parsers, and keep all seed/private-key handling local. Do not replace existing NOVA flows wholesale just because a library supports the coin type.

### 2. Gem Wallet — strongest native mobile application candidate

The repository contains native iOS and Android applications and a shared Rust core. Its own chain feature matrix lists all seven NOVA chains, with provider-backed address history for them. It publishes Core, iOS and Android CI workflows. The project documents the GPL-3.0 license and published security audits.

The October 2026 Cure53 report describes a white-box review of the Rust core and mobile apps. It reports no critical/high-severity issues, and states that all medium findings were fixed or mitigated and rechecked. The audit did not include Gem's backend/API. This is meaningful third-party evidence, not a blanket guarantee or a transferable audit of a NOVA fork.

Important DApp gap: its own feature matrix marks Bitcoin WalletConnect as TODO; XRP Ledger and Stellar currently have no WalletConnect method sets in the reviewed core. The core can be a high-value mobile baseline only if the distribution plan accepts GPL-3.0 obligations and NOVA separately fills the chain-specific DApp gap, reviews backend/RPC use, and conducts its own fork audit.

### 3. DOK Wallet — broad chain/mobile/web reference

The DOK repositories document a React Native mobile app, a Next.js web wallet and a shared blockchain repository consumed by both. The mobile package declares GPL-3.0-only. Its documented network list includes BTC, ETH, BNB Smart Chain, TRON, XRP, Solana and Stellar.

The project's SECURITY.md describes device-local seed/key handling and an encrypted vault. It also explicitly says balances, history, fees, nonces and UTXOs come from RPC providers or an RPC proxy, and that the app does not run a light client. This is an important provider-trust limitation that NOVA would need to address through a more robust provider strategy and transaction cross-checks.

The mobile code documents WalletConnect with per-chain request previews, but the reviewed project set did not show a browser extension with an EIP-1193 injected provider. A web wallet is not the same thing as a browser extension. It is a useful second reference, not yet an approved replacement.

### 4. Edge Wallet — strongest permissive full-mobile candidate to validate next

[EdgeApp/edge-react-gui](https://github.com/EdgeApp/edge-react-gui) is a mature React Native Android/iOS wallet with a companion modular currency-plugin architecture. The GUI repository uses BSD 3-Clause, and the account-based currency plugin repository also declares BSD 3-Clause. Its published mobile-network list explicitly includes Bitcoin, Ethereum, XRP, TRON, Solana and Stellar; the account-based plugin source includes a Binance Smart Chain configuration with chain ID 56. This makes Edge a more relevant full-mobile commercial reuse candidate than the GPL-only app choices, subject to checking all bundled components and their individual licenses.

However, it is not an all-platform NOVA foundation: the reviewed repositories are mobile-first, and no first-party Chrome/Edge/Brave injected wallet extension was identified. Its README requires an Edge API key for production because the built-in public key is severely rate-limited. NOVA would need to review and replace/contract every Edge-operated backend and provider dependency, and determine whether any account, encrypted-backup, telemetry, or recovery design moves secret material off-device. A zero-knowledge or split-key encrypted backup is still disallowed under NOVA's strict rule that no mnemonic/private-key/key material leaves the device, even when encrypted. The complete BNB/TRON/XRP/Stellar transaction, token, history and WalletConnect paths also require a capability matrix and device tests rather than inference from the currency plugin list.

**Recommendation:** elevate Edge to the first full-mobile source-code candidate for an isolated proof-of-build and security/configuration review. Do not adopt it yet; isolate its key vault and transaction signers, remove any cloud key-backup path, verify API ownership and all seven chain paths, and keep NOVA's own extension/Shield architecture.

### 4. OneKey — strongest architecture, not legally reusable under current terms

The repository is a large multi-platform monorepo with mobile, extension, desktop and web apps. The README documents support for Bitcoin, Ethereum, Solana, TRON, BNB Smart Chain and additional networks.

However, the current LICENSE.md is the OneKey Standard Source License (O-SSL) v1.1. It grants only a limited read-only Reference Use within the licensee's company for debugging, maintaining or interoperability purposes. It expressly excludes making derivative works, distributing or sublicensing the software, and ordinary commercial use beyond Reference Use. It also restricts use for competing products and AI/ML training without written permission. Therefore NOVA may study its public architecture and public documentation but must not copy/fork/rebrand/distribute its code without separate written authorization from OneKey.

### 6. Cosmos Pay Wallet — broadest app/extension surface, not reusable or approved yet

[CosmosPay/CosmosPay-Wallet](https://github.com/CosmosPay/CosmosPay-Wallet) is unusually broad for a small repository: Astro/React and Tauri, Android/iOS, desktop, web, and a Manifest V3 extension for Chrome/Edge/Firefox with popup and side panel. Its README claims 35 networks including the NOVA target families and documents a dApp provider. On surface coverage alone it is worth monitoring as an architecture reference.

It is **not cleared for source reuse**: no root LICENSE file or package license grant was found in the reviewed repository; its package metadata is marked private. Public GitHub visibility is not a license to copy or distribute. Obtain explicit written permission or a clear license before any code reuse.

It also conflicts with NOVA's key-custody boundary. The current README describes a cloud backup/recovery key split across two servers, where both servers together can reconstruct the key, and documents optional account-based recovery paths. Even if an individual server holds only one share, NOVA's rule is stricter: no seed, private key, key share, or recovery-enabling secret material may be sent to any server. It also explicitly advises users to test thoroughly on Testnet before handling real funds on Mainnet, and its public repository has a very small adoption footprint (1 star / 12 forks at the inspected snapshot). It has no verified independent audit in this review.

**Recommendation:** architecture study only. Do not fork, import code, connect real wallet keys, or treat it as production-ready. The UI/extension separation and signer-review concepts may inspire NOVA-owned clean-room implementations.

### 5. Unstoppable — useful native reference, not approved as a production base

The Android project is MIT-licensed and substantial. Its code has chain-specific native modules and a TRON RPC Auto-Select design. However, its current pinned TRON SDK has the unguarded TRC20 ABI parser described in the separate reuse audit. TRON RPC reachability is probed separately from the TronGrid transaction-history source; the former does not prove the latter works. Its Ethereum defaults also rely on external RPC endpoints.

The exact APK the user installed has not been tied to a version/hash, so the source review cannot claim the same APK was reproduced. The confirmed dependency defect and repeated upstream sync reports are nevertheless sufficient to block adoption pending repair and physical-device validation.

## Recommended NOVA approach

1. Keep NOVA's existing repository, product rules, wallet-core abstraction, local encrypted key boundary and signing-review UI as the source of truth.
2. Run an isolated Edge native Android build/reuse assessment first, focusing on whether Edge API services and any backup/recovery code can be removed without breaking wallet create/import/send/sign/history. No key material or shares may leave the device.
3. Evaluate Trust Wallet Core as a low-level Apache-2.0 component for derivation/signing behind per-chain NOVA adapters; do not migrate all app logic to it.
4. Run a focused Gem Wallet mobile build/architecture evaluation only if NOVA is prepared to publish the covered source under GPL-3.0 or obtain separate commercial terms. Measure all seven chains and DApp protocol gaps.
5. Keep DOK as a second GPL reference for shared chain-code organization between mobile/web; do not equate its Next.js web wallet with a browser extension.
6. Do not copy OneKey code or accept Unstoppable as the production native foundation under the current evidence.
7. Maintain NOVA's own Chrome/Edge/Brave Manifest V3 extension and DApp-provider requirement; none of the evaluated mobile-first candidates removes that deliverable automatically.
8. Do not test a wallet with real user funds just to prove an APK works. Use known test vectors, watch-only mainnet addresses for balance/history checks and mocked/offline transaction signing tests; any mainnet send test requires explicit separate approval and a deliberately controlled amount.

## Primary references

- Trust Wallet Core repository and Apache-2.0 license: https://github.com/trustwallet/wallet-core
- Trust Wallet Core supported registry: https://github.com/trustwallet/wallet-core/blob/master/docs/registry.md
- Gem Wallet repository: https://github.com/gemwalletcom/wallet
- Gem Wallet feature matrix: https://github.com/gemwalletcom/wallet/blob/main/docs/FEATURES.md
- Gem Wallet GPLv3 FAQ: https://docs.gemwallet.com/faq/open-source/
- Gem Wallet Cure53 audit summary: https://gemwallet.com/learn/gem-wallet-completes-cure53-security-audit/
- DOK Wallet mobile: https://github.com/KM-opensource-crypto-wallet/mobile_app
- DOK Wallet shared blockchain source: https://github.com/KM-opensource-crypto-wallet/blockchains
- DOK Wallet web wallet: https://github.com/KM-opensource-crypto-wallet/web_wallet
- OneKey monorepo: https://github.com/OneKeyHQ/app-monorepo
- OneKey O-SSL license: https://github.com/OneKeyHQ/app-monorepo/blob/master/LICENSE.md
- Edge mobile GUI (BSD-3): https://github.com/EdgeApp/edge-react-gui
- Edge account-based chain plugins (BSD-3; includes BNB Smart Chain chainId 56): https://github.com/EdgeApp/edge-currency-accountbased
- Edge public API key / production setup instructions: https://github.com/EdgeApp/edge-react-gui#add-api-key-in-keysjson
- Cosmos Pay wallet repository: https://github.com/CosmosPay/CosmosPay-Wallet
- Unstoppable Android: https://github.com/horizontalsystems/unstoppable-wallet-android
- Unstoppable TRON SDK pinned parser: https://github.com/horizontalsystems/tron-kit-android/blob/2118b166ef85a8fd58ea1f45b17ba209f5300568/tronkit/src/main/java/io/horizontalsystems/tronkit/contracts/trc20/ApproveMethodFactory.kt
- Unstoppable sync FAQ: https://unstoppable.money/faq