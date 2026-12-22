# NOVA Integrated Wallet Foundation — Trust Wallet Core + Gem Wallet + Unstoppable

Status: approved engineering direction; integration and release validation are pending.
Decision date: 2026-12-21.

## 1. Decision

NOVA V1 will use three upstream codebases as complementary sources, not as three competing wallet applications:

1. **Trust Wallet Core** is the canonical cryptographic/derivation/signing baseline behind a NOVA-owned `NOVA Crypto Adapter` interface. It does not provide wallet UI, RPC, balances, indexing or transaction history.
2. **Gem Wallet** is the primary native Android/iOS application and UX foundation, including its Kotlin/Compose Android app, SwiftUI iOS app, shared Rust/Gemstone layer, account/wallet lifecycle, native UI, feature modules and suitable service/client code.
3. **Unstoppable Wallet Android and iOS** are complete native source baselines and feature/chain-integration assets. Port the relevant chain modules, sync/history implementations, network settings, token/transaction handling, DApp/WalletConnect and other useful wallet capabilities into NOVA's unified application. Do not ship two separate wallet apps or duplicate screens merely to preserve upstream folder structures.

The resulting product is one NOVA Wallet experience with a single account model, one local encrypted vault, one canonical key/signing boundary, one chain registry and one NOVA Shield review boundary. Gem and Unstoppable may supply alternative network/history adapters for a chain, but no chain may have two competing signing authorities.

## 2. Pinned upstream source snapshots

| Component | Upstream source | Pinned revision | License declared by upstream | Role |
| --- | --- | --- | --- | --- |
| Trust Wallet Core | https://github.com/trustwallet/wallet-core | `71059267f03eaf5f4024da36aa9717857ebdadc7` (`master`) | Apache-2.0 | Canonical crypto and transaction-signing baseline |
| Gem Wallet | https://github.com/gemwalletcom/wallet | `49603a31d38a5139ff5a8937c464f7bfb4a7d6f9` (`main`) | GPL-3.0 at repo root, with some separately licensed components | Primary native clients and application framework |
| Unstoppable Android | https://github.com/horizontalsystems/unstoppable-wallet-android | `12f51833051b9616f5788dd1c0fad83faec2ad76` (`develop`) | MIT | Full Android app and chain-module source baseline |
| Unstoppable iOS | https://github.com/horizontalsystems/unstoppable-wallet-ios | `9e9891264094c102394f5e1a4326771f9c517bd9` (`master`) | MIT | Full iOS app and chain-module source baseline |

These SHAs are reproducible source pins, not evidence that the apps build, run or pass NOVA acceptance tests. Upstream updates must be reviewed, pinned intentionally and revalidated before use. Existing Unstoppable Android submodule pointer on `main` was older (`7427c069...`) and is to be advanced to the current inspected source revision in this integration branch.

## 3. Unified architecture and ownership
API-level signing implementation details are maintained separately in [TRUST_WALLET_CORE_SEVEN_CHAIN_SIGNING.md](TRUST_WALLET_CORE_SEVEN_CHAIN_SIGNING.md). That specification maps the private-key-handle signer and external-signature compiler route for each of the seven chains; it explicitly avoids passing XRP/Stellar private keys inside protobuf SigningInput fields. The detailed Gem/Unstoppable source mapping, NOVA state and per-platform acceptance matrix is in [NOVA_SEVEN_CHAIN_FEATURE_PORT_MATRIX.md](NOVA_SEVEN_CHAIN_FEATURE_PORT_MATRIX.md).

### 3.1 Native clients and product shell

- Use Gem's native Android Kotlin/Compose and iOS SwiftUI applications as the primary V1 mobile shell.
- Rebrand every visible identity to NOVA: package/bundle identifiers, app name, icons, splash, color system, typography, wallet onboarding, help/support, URLs, WalletConnect metadata and privacy disclosures. Preserve upstream copyright/license notices in legal notices, not upstream product branding.
- Port relevant Unstoppable screens and features into the NOVA/Gem navigation and design system. Do not expose Unstoppable or Gem branding, and do not maintain parallel navigation stacks in the shipped app.
- A browser extension is a separate NOVA deliverable. Neither Gem's mobile app nor Unstoppable's native app automatically satisfies the required Chrome/Edge/Brave Manifest V3 injected DApp provider. Keep the extension's provider API and transaction-review implementation independent but backed by the same NOVA core contracts.

### 3.2 Canonical secret and signing boundary

**One vault; one signer authority.**

- Use Gem Keystore v4 as the initial local encrypted-vault candidate after NOVA-specific verification. The upstream as-built design stores one encrypted secret file per wallet, uses Argon2id and AES-256-GCM, authenticates metadata, rejects unknown fields, uses atomic file updates and zeroizes sensitive intermediates. Mobile apps still supply the platform file, password/authentication and secure-storage adapters. Do not assume these properties transfer automatically to every NOVA platform or device.
- Use Trust Wallet Core through a NOVA-owned cross-platform adapter for canonical BIP-39/HD derivation, public-key/address derivation and supported transaction/message signing. The Trust Wallet Core API is low-level; it does not own balances, node connections, history or broadcasting.
- A signing request from Gem, Unstoppable, WalletConnect, QR/deep link, or NOVA's extension must resolve to the same `NOVA Crypto Adapter` and the same user-approved transaction preview. No feature may bypass this path.
- Unstoppable's AndroidKeyStore/KeyStoreManager and iOS Keychain implementations are valuable security references, but must not create a second active vault. Port selected controls only after lifecycle and migration tests; do not copy a second independent secret store.
- Gem's existing `gem_derivation` and per-chain `gem_*` signers, and Unstoppable's per-chain signers, are not allowed to sign directly once the canonical adapter is wired. Retain them only as reference/test implementations or temporarily behind an explicit migration gate; all production requests go through the one adapter.
- Trust Wallet Core does not handle mnemonic encryption/secure storage. The NOVA vault must decrypt only into short-lived, zeroized on-device memory; raw seeds/private keys must never be persisted in application databases, logs, telemetry, analytics, crash reports, RPC requests, CI variables or backend APIs.

### 3.3 Chain and data-service layer

- Use Gemstone/Rust and Unstoppable's modular wallet kits/adapters as source assets for chain RPC, network parameters, balance queries, transaction history, token metadata, fee estimation, transaction construction and broadcast lifecycle.
- Port Unstoppable modules as adapters under one NOVA `ChainRegistry`. Android modules of particular relevance include `walletkit-chain-bitcoin`, `walletkit-chain-evm`, `walletkit-chain-tron`, `walletkit-chain-xrp`, `walletkit-chain-solana` and `walletkit-chain-stellar`; inspect the matching iOS implementations and packages rather than inferring parity.
- Assign one authoritative read/history adapter per chain in the registry. A secondary provider may be used for independent verification or failover, with explicit source identity and bounded retries. Do not show indefinite `updating`; expose current, stale, retrying, unavailable and last-successful-time states separately.
- Never let an RPC or history provider determine or change the private key or signed payload. Provider data is untrusted input and transaction details must be locally validated before signing.
- All providers, explorer credentials, WalletConnect project IDs, price/indexing APIs, analytics and swap accounts must be NOVA-owned or deliberately selected as public endpoints. No upstream credentials, referral identifiers, support channels, URLs or commercial account identities may remain in the NOVA release.
- Swap, market data, staking, NFTs, alerts and other optional feature modules remain modular. Their outage must not break normal create/import, receive, balance, send, signing, history or DApp connection flows. Any NOVA commercial fee must be explicit before signing and accrue to NOVA-controlled recipients.

### 3.4 Seven required networks

NOVA V1 keeps all seven networks: BTC, ETH, BNB Smart Chain, TRON, XRP Ledger, Solana and Stellar. Do not silently drop a chain because one upstream implementation fails a test.

Trust Wallet Core's current registry contains entries for all seven, including these registry coin IDs: Bitcoin 0, Ethereum 60, Smart Chain 20000714, Tron 195, XRP 144, Solana 501 and Stellar 148. The registry lists differing derivation conventions, including multiple Bitcoin paths and more than one Solana path. The Smart Chain entry currently uses an Ethereum-style derivation path even though its registry coin ID is 20000714.

**Compatibility gate:** create an explicit derivation-path matrix for existing NOVA wallets, Gem, Unstoppable, Trust Wallet Core and mainstream wallet imports. Do not use coin ID alone to select the path. Verify addresses against published vectors and independently generated fixtures before enabling import/create. In particular, verify BTC legacy/SegWit/Taproot, BNB Smart Chain's chosen EVM account path, Solana account/index paths, XRP address derivation and Stellar SEP-5/SLIP-0010 behavior.

For every target chain, prove create/import/restore, address, native/token balances, receive QR, fees, send construction, local signing, broadcast, receipt/finality, history, WalletConnect/DApp methods, unknown transaction handling and error recovery on both Android and iOS. Module presence or a coin registry entry is not proof of transaction readiness.

## 4. Porting policy: full capability, single implementation

"Full migration" means porting and validating the useful wallet capabilities of both Gem and Unstoppable into the single NOVA application, while consolidating duplicate implementations—not maintaining both apps side by side.

Inventory and integrate the following capability groups from both sources:

- Wallet lifecycle: create/import/restore, multiple wallets/accounts, backup verification, local lock/biometrics, address book and account/network switching.
- Chain adapters: all seven required network families, token standards, fee models, balances, receive QR, transaction creation, signing, broadcasting, confirmation, activity/history and node/RPC settings.
- DApp: WalletConnect session management, connect/disconnect, chain switching, request decoding, message signing and transaction review. Fill Gem's documented Bitcoin WalletConnect TODO and missing XRP/Stellar WalletConnect method sets where supported by the applicable protocol; do not advertise unsupported methods.
- Wallet utilities: QR scan, external links, transaction detail, token/asset management, local transaction cache, contacts, privacy controls and relevant portfolio/market displays.
- Optional services/features: swaps, staking, NFTs, on/off ramps, analytics, price alerts and other upstream features only after NOVA service ownership, provider contracts, account credentials, user fees and privacy review. Keep optional modules replaceable.

Do not include an upstream feature solely because its screen exists. Every migrated feature needs a named owner, platform scope, chain scope, local/remote data classification, tests, provider terms, and a decision of KEEP / REWORK / DISABLE. The seven required chains remain mandatory even when their feature sets differ.

## 5. Required upstream defect handling

The inspected Unstoppable Android source pin still depends on TronKit `2118b16`. Its TRC20 approve and transfer method factories slice fixed ABI ranges without first requiring the complete 64-byte argument payload, while the generic parser checks only the 4-byte selector. An exceptional malformed input can therefore crash transaction decoration during history synchronization, matching upstream issue #8541.

Before any Unstoppable TRON history implementation is enabled in NOVA:

1. Add exact argument-length checks before decoding approve/transfer.
2. Convert malformed input to an `Unknown`/undecorated transaction record, not a fabricated approval/transfer.
3. Prove a malformed transaction cannot stop later records or the sync loop.
4. Add unit, property/fuzz and history-regression tests.
5. Independently test the TRON history endpoint and the RPC endpoints; an RPC height ping is not evidence that the account-history source works.

The user has also observed long-running TRON and ETH `updating` states in an installed Unstoppable APK. Its exact binary version/hash is not yet known, so this is recorded as a user-observed failure signal, not a reproduced failure tied to a known APK. Any migrated provider design must leave indefinite loading states behind and expose bounded, truthful stale/unavailable states.

## 6. GPL-3.0 and third-party license policy

NOVA's own combined/distributed wallet source is to be published under **GPL-3.0-or-later only where NOVA owns the copyright or has the right to license that code**. The Gem upstream repository is GPL-3.0 at its root and states that distributed derivatives must remain open source under the same license. This matches the user's explicit choice to open source the complete NOVA product.

Trust Wallet Core is Apache-2.0 and the Unstoppable Android/iOS repositories declare MIT. Apache-2.0 is compatible with GPLv3 for inclusion in a GPLv3 covered work; MIT is permissive and can be included with its conditions. Do not delete, rewrite or misattribute upstream notices. Keep component-specific `LICENSE`, `NOTICE`, copyright headers, generated-code notices and third-party license texts. Audit submodules, nested dependencies, SDKs, fonts, icons, token datasets, assets and provider terms separately before redistribution.

Release compliance must include:

- A root GPL-3.0 license for NOVA-owned combined application code plus a clear list of independently licensed components.
- A `THIRD_PARTY_NOTICES` / SBOM inventory with name, exact version/commit, SPDX license, source URL, modifications, notices and build inclusion.
- Complete corresponding source for every distributed NOVA binary, including build scripts and the source revisions of integrated upstream components.
- GPLv3 installation information where Section 6 requires it for a distributed User Product. Review iOS/App Store and other locked-device distribution rules before deciding on a store-delivery model.
- No upstream Gem, Unstoppable or Trust Wallet logos, names, trade dress, support addresses, referral links or implied endorsements. Open-source licenses do not grant trademark rights.
- No relicense of third-party code whose own license is not GPL-compatible. Where a dependency is incompatible or has no license, replace it, isolate it without creating a derivative combined work only after legal review, or obtain written permission.

GPL-3.0 does not by itself give NOVA the right to use upstream brand assets or commercial API accounts. It also does not eliminate the need for privacy, consumer, payment, sanctions, app-store or financial-services legal review.

## 7. NOVA Shield and key privacy

Shield remains a local-wallet, decentralized auxiliary advisory layer. It parses and assesses transaction/DApp/signing requests at NOVA-controlled boundaries, attaches evidence and R1-or-higher risk information, and warns the user. It does not silently rewrite transactions, block ordinary wallet behavior, prevent a user-authorized receive/payment/sign/broadcast or take custody. The user's explicit confirmation remains final. Any disclosed 30-second reminder for permanent full-scope authorization remains only a narrow reminder, not a general transaction lock.

Any upstream risk, phishing or contract metadata module is optional input to NOVA Shield. Missing evidence is shown as unknown/R1 rather than safe. Shield events are reported only when the corresponding warning/decision actually occurred. No seed phrase, private key, decrypted key, password or key share leaves the device.

## 8. Engineering sequence and gates

### Stage A — source pinning and untouched baselines

- Pin all four upstream revisions as recursive submodules, with a reproducible source manifest.
- Build Gem Android/iOS unchanged, Unstoppable Android/iOS unchanged and Trust Wallet Core's Android/iOS libraries independently before combining them.
- Preserve baseline failures separately from integration failures. Existing NOVA Unstoppable baseline workflow had unresolved Android SDK setup and iOS Swift Package macOS deployment-target failures; those must be repaired and rerun rather than treated as passes.
- Capture dependency trees, submodule SHAs, build toolchains, licenses, CI artifacts and test reports.

### Stage B — legal/security/source inventory

- Generate a full dependency SBOM across Gem apps/core/backend, Unstoppable Android/iOS and Trust Wallet Core.
- Search for embedded API credentials, upstream test signing keys, production endpoints, analytics/crash reporting, backup, telemetry and referral attribution.
- Rebuild all secrets/configuration from NOVA-owned values; do not copy upstream API credentials or signing keystores.
- Map each secret-bearing code path, including import/export, encrypted vault, memory, logs, clipboard, crash reports, backup/restore and biometrics.

### Stage C — Trust Wallet Core canonical adapter

- Implement a typed `NOVA Crypto Adapter` over Trust Wallet Core; integrate its C ABI/official Kotlin and Swift bindings behind Gemstone/native interfaces.
- Implement key generation/import, derivation, address and public-key functions, message signing and chain-specific transaction signing for the seven networks.
- Preserve exact address/derivation compatibility and add independent golden vectors for every account type/network path.
- Ensure all production signers call the adapter and return a deterministic structured result; remove bypass paths before release.
- Use short-lived, zeroized key buffers. Trust Wallet Core remains a cryptographic library only; it does not become an RPC, history or custody backend.

### Stage D — Gem application shell and Unstoppable capability migration

- Build a single NOVA native app from Gem's native Android/iOS structure.
- Integrate the unified key/signing adapter and NOVA vault.
- Port Unstoppable's seven-chain modules, transaction/history/fee/network/DApp capabilities into the same ChainRegistry; consolidate duplicate Gem equivalents and document the chosen implementation per feature.
- Port all accepted user-facing features into NOVA navigation and theme. Do not expose upstream brands or unsupported chain buttons.
- Preserve a complete Android/iOS capability matrix and keep the browser extension as a separate NOVA client.

### Stage E — Shield and validation

- Put Shield review before signing in every local send, WalletConnect, dApp, QR, deep-link, message and extension request path.
- Test advisory behavior, unknown/R1, malicious/invalid inputs, malformed transaction parsing, provider outage, offline recovery and explicit user confirmation.
- Run deterministic tests, parser fuzzing, dependency vulnerability scans, full Android/iOS builds, extension tests and physical-device regression.
- Use public read-only/watch-only mainnet addresses for balance/history checks and offline/mock signing fixtures. Never test with customer wallets or real funds in CI. A controlled mainnet send test requires a separate explicit authorization.

### Release gate

A feature is accepted only when its code is integrated, its tests pass, the relevant Android and iOS builds pass, the physical-device flow is verified, the source/provider/secret handling is audited, and the UI does not misrepresent the result. No chain or feature is `100%` merely because its upstream source is present.

## 9. Current status (honest baseline)
### Upstream CI evidence at the pinned commits (checked 2026-12-21)

- Gem Wallet commit `49603a31d38a5139ff5a8937c464f7bfb4a7d6f9`: upstream GitHub Actions reported Android CI, iOS CI, Core CI and Repo Checks all completed with `success` (run numbers 8644, 8320, 5890 and 4315 respectively).
- Trust Wallet Core commit `71059267f03eaf5f4024da36aa9717857ebdadc7`: upstream GitHub Actions reported Android CI, iOS CI, Kotlin CI, Rust CI, Kotlin Multiplatform CI, Codegen-v2 Tests, Linux CI, Linux CI SonarCloud, Linux SampleApps CI, Wasm CI and Docker CI completed with `success` at the inspected runs.
- Unstoppable Android source moved from `7427c069...` to `12f51833051b9616f5788dd1c0fad83faec2ad76`; GitHub compare showed only two commits ahead, changing unused UI components, screenshots/metadata, Detekt baseline and a documentation line. None of the files touched by NOVA's seven-chain overlay changed. The overlay revision guard and Android workflow pin have been updated to the new SHA.
- This evidence is upstream-only. NOVA has not yet run the combined submodule build on its own PR, and no cross-project ABI/derivation parity or physical-device validation has been completed.

- NOVA's existing main branch already has substantive local EVM (ETH/BNB) and TRON implementation work, including local signing/send lifecycle components; those are retained until equivalent integrated paths are verified.
- The current main branch already records Unstoppable Android and iOS as git submodules, but the Android pointer is behind the inspected upstream head. This integration branch adds Gem and Trust Wallet Core source references and advances the Android source pin.
- This decision document and source pins are architecture/source-integration work only. They do not prove that any merged app is built, rebranded, feature-complete, safe for real funds or production-ready.
- Do not remove existing NOVA flows until the replacement path has passed the same acceptance tests.

## 10. Primary sources

- Gem Wallet repository and license: https://github.com/gemwalletcom/wallet
- Gem GPL-3.0 reuse explanation: https://docs.gemwallet.com/faq/open-source/
- Gem Keystore v4 implementation contract: https://github.com/gemwalletcom/wallet/blob/main/docs/KEYSTORE_V4.md
- Gem capability matrix: https://github.com/gemwalletcom/wallet/blob/main/docs/FEATURES.md
- Unstoppable Android: https://github.com/horizontalsystems/unstoppable-wallet-android
- Unstoppable iOS: https://github.com/horizontalsystems/unstoppable-wallet-ios
- Trust Wallet Core and registry: https://github.com/trustwallet/wallet-core
- Trust Wallet Core security/architecture guide: https://github.com/trustwallet/tw-agent-skills/blob/main/skills/sdk/references/wallet-core.md
- Apache-2.0 / GPL-3 compatibility: https://www.apache.org/licenses/GPL-compatibility
- GPLv3: https://www.gnu.org/licenses/gpl-3.0.html
- Unstoppable TRON parser issue #8541: https://github.com/horizontalsystems/unstoppable-wallet-android/issues/8541