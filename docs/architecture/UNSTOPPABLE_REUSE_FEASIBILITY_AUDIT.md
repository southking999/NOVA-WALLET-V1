# Unstoppable Reuse Feasibility Audit

Date: 2026-12-21

## Executive decision

**LEGAL REUSE: GO, subject to preserving notices and completing dependency/license review.** Both official upstream repositories publish MIT licenses. This permits commercial use, modification, redistribution and rebranding under the MIT conditions. It is not a warranty of merchantability, security certification, chain completeness, or freedom from third-party obligations.

**NATIVE FOUNDATION: GO.** The source is substantial enough to justify using the official Android Kotlin and iOS Swift apps as NOVA's native starting points rather than rebuilding wallet fundamentals from scratch.

**DIRECT COMMERCIAL RELEASE: NOT YET APPROVED.** The current source review identified concrete configuration/security items to fix and verify before a public NOVA release. The project can proceed immediately with the white-label engineering plan in an isolated NOVA branch; it must not be described as ready to custody real user funds until acceptance gates pass.

## Upstream revisions inspected

- Android repository: https://github.com/horizontalsystems/unstoppable-wallet-android
- Android inspected branch: master, tree SHA `c1ba4d41c70471a0634e50d7a5a984570881bd28`
- iOS repository: https://github.com/horizontalsystems/unstoppable-wallet-ios
- iOS inspected branch: master, tree SHA `9e9891264094c102394f5e1a4326771f9c517bd9`

These are source-inspection references. NOVA's existing gitlink pins are separate revisions and must be deliberately updated or retained after diff review.

## 1. Commercial-use and licensing assessment

### Confirmed
- Android LICENSE declares MIT, but its copyright line still contains the template placeholder `[year] [fullname]`. Do not copy that placeholder unchanged into a NOVA distribution. Preserve the upstream copyright attribution accurately using repository history/author records and legal review.
- iOS LICENSE declares MIT and identifies Copyright (c) 2020 Horizontal Systems.
- MIT permits commercial reuse, modification and distribution provided the required copyright and permission notice accompanies copies or substantial portions.
- The upstream repositories' MIT declaration does not automatically relicense third-party libraries, icons, fonts, datasets, API services or other bundled assets.

### Required before distribution
- Generate a complete dependency inventory/SBOM for Android Gradle and iOS Swift Package/CocoaPods dependencies.
- Verify each direct and transitive dependency license and any attribution obligations for icons, fonts, images, token metadata and datasets.
- Keep upstream LICENSE and applicable notices in the redistributed source and app's open-source notices screen.
- Remove Unstoppable name, logos, artwork, package/bundle identifiers, links, app metadata and brand-specific support channels. Do not imply upstream endorsement.
- Replace upstream app terms/privacy/support content with NOVA-reviewed documents; do not inherit claims that no longer describe NOVA's services.

## 2. Android source findings

### Architecture and chain modules
- Kotlin Android application using Jetpack Compose with legacy UI still present.
- settings.gradle.kts includes distinct modules for Bitcoin, EVM, TRON, XRP, Solana and Stellar, in addition to other chains; DApp core and optional WalletConnect modules are present.
- Upstream AGENTS.md documents adapter, chain-kit and send-transaction service patterns.
- Module presence is evidence of code integration, not proof every asset, token, signing mode, history path or mainnet edge case is production complete.

### Key storage and encryption observed
- KeyStoreManager uses AndroidKeyStore and creates an AES-GCM key with a 128-bit authentication tag.
- Key generation requires device authentication; the configured authentication validity duration is 86,400 seconds (24 hours), with biometric-strong or device-credential authenticators on supported Android versions.
- CipherWrapper retains a legacy AES-CBC decryption path for backward compatibility while new encryption uses AES/GCM/NoPadding.
- This is a credible local-key-storage foundation, but it is not sufficient by itself to certify NOVA's complete secret lifecycle. Review key lifecycle, app backup/restore, lock timeout, biometric invalidation, rooted/compromised device behavior, memory exposure, logging, export flows and every chain signer. Confirm whether keys are hardware-backed on actual target devices rather than assuming it.

### Release blockers/configuration findings
- app/build.gradle.kts contains upstream brand URLs, app identity, WalletConnect metadata, service endpoints and API credentials directly in build configuration, including explorer/provider/analytics-related values.
- The same file includes a committed test signing configuration with a fixed test keystore and embedded test passwords, plus debug-only bearer/API credentials.
- These are not NOVA production signing credentials and must never be reused. Remove upstream credential values from NOVA source/build output, use NOVA-owned provider configuration, restrict/rotate upstream credentials where appropriate, and ensure CI secrets are not embedded into public source or release artifacts.
- The committed upstream test keystore must not become NOVA's release signing key. Generate and protect NOVA release signing material outside the public repository and CI logs.
- Review network security configuration and every endpoint, including any explicitly permitted cleartext domains, before inheriting it into NOVA.

## 3. iOS source findings

### Architecture and chain evidence
- Native Swift application and WalletCore package are present.
- The inspected tree contains implementation paths for Bitcoin, EVM, Solana, Stellar, TRON and XRP, including chain adapters/managers and transaction converters. BNB Smart Chain is an EVM network and requires its own chain configuration and transaction validation.
- The inspected tree contains tests for EVM transaction validation, XRP send/destination-tag behavior, Stellar operation conversion, Solana raw signing and transaction parsing, and WalletConnect request parsing/verification.
- This is stronger evidence than logos alone, but it does not certify every send/receive/token/history/restore path or each required network configuration.

### Key storage observed
- KeychainStorage uses KeychainAccess and configures Keychain accessibility as `.whenPasscodeSetThisDeviceOnly`.
- This is a device-local protection choice and excludes migration to another device through normal Keychain backup. Verify expected behavior when no device passcode is configured, after passcode removal, device migration, restore and app reinstall. Confirm all sensitive wallet material—not merely selected values—uses the intended storage and is never logged.

### WalletConnect origin verification finding
- WCVerifyOriginVerifierTests explicitly expect valid origin to pass, but also expect unknown and missing verification context to pass.
- NOVA's policy requires unknown or insufficiently evidenced origins to receive an R1 caution, not a green/safe label. Integrate a NOVA policy layer that converts unknown/missing verification evidence into an explicit caution and records the evidence state; do not silently relabel it as verified.
- A third-party Android security assessment also reports a message-review UX issue in which the confirm control may be enabled before the complete message content has been opened or reviewed. Reproduce against the exact upstream revision and all supported signing methods. NOVA must require explicit review of the full signing payload before confirmation.

### Configuration
- Config.template.xcconfig lists many external API/service credentials, but the inspected template values are blank placeholders. Create NOVA-owned configuration, document required/optional services, and keep actual credentials out of source control and telemetry.
- Do not inherit provider/API dependencies by default. Every provider needs an owner, purpose, privacy review, availability plan, rate-limit/quotas review and fallback behavior.

## 4. NOVA seven-chain capability gate

NOVA's required chain set remains BTC, ETH, BNB Smart Chain, TRON, XRP Ledger, Solana and Stellar.

For each platform and chain, produce a capability matrix covering:
- create/import/restore and derivation paths;
- address format, network and destination validation;
- native balance and token balance;
- fee estimation and max-spend handling;
- transaction construction, local signing and broadcast;
- transaction receipt and history;
- memo/tag requirements where applicable;
- DApp/WalletConnect signing support and chain namespace;
- chain-specific edge cases, test vectors and error recovery.

Do not infer a complete feature from a module, asset icon, adapter class or unit test alone. The iOS tree has substantial code/test evidence for all seven chain families, while the Android module list includes all seven families; per-feature parity and mainnet behavior remain to be verified.

## 5. NOVA Shield integration boundary

Shield is a NOVA-owned independent layer, not a rewrite of the upstream cryptographic core:
1. Inspect incoming DApp / WalletConnect / deep-link requests at NOVA-controlled boundaries.
2. Parse transaction intent and approvals before signature.
3. Check suspicious destination/contract/domain signals using evidence-bearing rules and optional threat-intelligence providers.
4. Present a NOVA risk assessment alongside the exact transaction preview.
5. Record a local event only after the outcome is known: warned, user rejected, NOVA denied, signature withheld, or broadcast prevented.
6. Never display a blocked event unless NOVA actually denied the action before it completed.
7. Unknown contracts/origins receive R1 caution by default when evidence is missing or insufficient.
8. Keep seed phrases, private keys, passwords and decrypted key material out of telemetry, remote APIs, logs and analytics.

Shield cannot be represented as system-wide mobile antivirus or as monitoring all unrelated apps/network traffic. It can monitor NOVA's own provider, DApp, WalletConnect, signing, link and transaction boundaries.

## 6. White-label decision and execution

**Proceed with the NOVA white-label plan now.** Legal reuse is sufficiently supported by the upstream MIT declarations to begin engineering, subject to the licensing actions above. This is not authorization to publish an unreviewed build or claim commercial security readiness.

Implementation sequence:
1. Preserve and pin upstream source revisions; compare NOVA gitlinks against inspected upstream revisions.
2. Import/fork native source into NOVA-controlled Android and iOS app directories while retaining attribution and a documented upstream sync path.
3. Remove upstream brand identity and provider credentials; establish NOVA package/bundle identifiers, app signing, app links, WalletConnect metadata, privacy/support links and emerald/gold theme.
4. Build and run the unmodified upstream baseline first, then the rebranded baseline, so regressions are attributable.
5. Add Shield through narrow read-only inspection interfaces and pre-sign request hooks. Avoid changes to key derivation, encryption and signing internals unless a separately reviewed defect requires one.
6. Complete dependency/license inventory, chain capability matrix, automated tests, physical-device tests and independent security review before production release.

## 7. Release acceptance gates

A public-money release requires:
- reproducible signed release builds and protected NOVA signing keys;
- dependency/SBOM and license review;
- no upstream secrets, test signing keys or private data in source, artifacts or logs;
- key backup/recovery, lock timeout, biometric invalidation and device migration tests;
- full transaction-preview and signing-message review tests;
- per-chain mainnet transaction test vectors and controlled low-value mainnet transactions explicitly authorized by the user;
- Android and iOS physical-device tests;
- Shield detection/warning/user-rejection/automatic-denial event tests;
- privacy, app-store and operational support review.

A branded preview or internal alpha is not a production wallet and must be labeled accordingly.

## References
- Android repository: https://github.com/horizontalsystems/unstoppable-wallet-android
- Android LICENSE: https://github.com/horizontalsystems/unstoppable-wallet-android/blob/master/LICENSE
- Android settings: https://github.com/horizontalsystems/unstoppable-wallet-android/blob/master/settings.gradle.kts
- Android KeyStoreManager: https://github.com/horizontalsystems/unstoppable-wallet-android/blob/master/walletkit/src/main/java/io/horizontalsystems/walletkit/security/KeyStoreManager.kt
- Android CipherWrapper: https://github.com/horizontalsystems/unstoppable-wallet-android/blob/master/walletkit/src/main/java/io/horizontalsystems/walletkit/security/CipherWrapper.kt
- Android app build config: https://github.com/horizontalsystems/unstoppable-wallet-android/blob/master/app/build.gradle.kts
- iOS repository: https://github.com/horizontalsystems/unstoppable-wallet-ios
- iOS LICENSE: https://github.com/horizontalsystems/unstoppable-wallet-ios/blob/master/LICENSE
- iOS KeychainStorage: https://github.com/horizontalsystems/unstoppable-wallet-ios/blob/master/packages/WalletCore/Sources/WalletCore/Core/Storage/KeychainStorage.swift
- iOS WalletConnect origin verifier test: https://github.com/horizontalsystems/unstoppable-wallet-ios/blob/master/Unstoppable/Tests/WalletConnect/WCVerifyOriginVerifierTests.swift
- iOS configuration template: https://github.com/horizontalsystems/unstoppable-wallet-ios/blob/master/Unstoppable/Unstoppable/Configuration/Config.template.xcconfig
- Third-party Android signing-review assessment: https://wallets.coinspect.com/reports/unstoppable-wallet-android/


## 6. NOVA white-label remediation policy (approved direction)

The remediation objective is **preserve wallet usability while removing inherited NOVA-inappropriate configuration and strengthening review boundaries**. Do not remove a chain, signer, key format, or transaction path merely to make the white-label change easier.

### 6.1 Changes that should not require wallet-core redesign

- Replace app name, package/bundle identifiers, URLs, support contacts, social links, WalletConnect metadata and app icons with NOVA-owned values.
- Remove upstream test signing configurations and fixed test keystores from distributable build paths. Create NOVA release signing outside the public repository; CI must use protected signing material and must not print it.
- Remove inherited upstream API credentials and endpoints from NOVA build configuration. Introduce typed NOVA provider configuration with explicit required/optional status, per-environment values, quota/availability notes and fallback behavior.
- Keep provider credentials out of Git. Assume any credential compiled into a public mobile binary can be extracted; use public, restricted client identifiers only where unavoidable, and route secret-bearing operations through a controlled service where architecture requires it.
- Keep the chain adapters, address derivation, transaction serialization and signing implementations unchanged unless a separate defect is reproduced and covered by tests.

### 6.2 Keychain and Android Keystore compatibility gates

- Do not change the existing wallet encryption format or key derivation path as part of branding/config cleanup.
- Before changing Keychain accessibility, write migration tests for existing installations and explicit recovery behavior for devices without a passcode, passcode removal, reinstall and device replacement.
- If an accessibility change is necessary, implement a versioned migration with a tested recovery route; never silently delete or overwrite a keychain item when access fails.
- Android Keystore changes must preserve existing encrypted-wallet unlock and restore compatibility. Verify authentication timeout, biometric enrollment changes, device credential fallback, backup/restore and hardware-backed status on representative devices.
- Acceptance requires old-wallet unlock, new-wallet create/import, address derivation parity, signing test vectors and no secret-bearing logs.

### 6.3 Signing review and DApp origin handling

- Require full transaction/message payload review before enabling the final confirmation action. The review must include decoded intent and raw/unknown data where applicable.
- Missing or unknown DApp origin verification is not a verified-safe result. Display an R1 caution with the evidence state; do not silently mark safe.
- Do not change the user's final authority: Shield warnings and any narrowly scoped authorization reminder remain advisory. Protocol-invalid transactions are handled by the wallet core as protocol errors, not by Shield behavior restrictions.

## 7. Third-party service inventory and NOVA ownership policy

The upstream Android build configuration and iOS configuration template expose multiple categories of external dependencies. These are not all "swap services":

1. **Blockchain RPC / node access:** Ethereum/EVM RPC, Alchemy, TronGrid, FastNear and chain-specific endpoints. These provide blockchain reads/broadcast transport. NOVA must select and own its provider accounts/endpoints, support user-configurable RPC where feasible, and maintain fallbacks. RPC operators can observe network metadata and queried public addresses; no private key or mnemonic is sent.
2. **Explorer / transaction-history APIs:** Etherscan, BscScan, Blockscout and chain-specific explorer APIs. Used for history, metadata or verification—not custody. NOVA must use NOVA-owned credentials or public endpoints with quotas and clear fallback behavior.
3. **WalletConnect infrastructure:** project identifier / relay connectivity for DApp sessions. This is a connectivity service, not a swap venue. NOVA must create its own project identity and app metadata; it must not reuse upstream project credentials.
4. **Market, token metadata and analytics:** BlocksDecoded/market endpoints, cryptocurrency metadata feeds, rate sources and similar services. These are optional presentation/indexing dependencies, not wallet-core requirements. Replace with NOVA-selected providers or clearly mark unavailable; do not make transaction signing depend on price/market APIs.
5. **Swap / routing / liquidity integrations:** upstream code/config includes a USwap API service and provider integrations/metadata for DEX and routing venues such as 1inch, Uniswap, PancakeSwap, Jupiter, LI.FI, THORChain and other chain-specific venues. The exact active provider set is platform/version/config dependent; do not assume every listed provider is enabled on every chain.
6. **Threat intelligence / domain reputation / risk data:** examples in the iOS template include security and domain reputation API configuration. These may support NOVA Shield but must be optional, evidence-attributed and never receive secrets.

### 7.1 NOVA Swap commercial requirement

NOVA must not simply ship the upstream USwap backend/account, upstream API keys, or upstream-branded swap routing as its commercial swap product.

Target architecture:
- NOVA owns the swap entry point, quote orchestration, fee policy, provider selection, user disclosure and transaction review.
- Liquidity may still come from independent decentralized protocols/venues (e.g. Uniswap, PancakeSwap, Jupiter or THORChain) where appropriate. Replacing the venue with a NOVA-owned smart contract is not automatically safer or more profitable and requires separate audits and chain-specific deployment.
- Add a transparent NOVA service fee / integrator fee only where the selected protocol or router supports it and where legally/commercially permitted. Show the fee, recipient, route, minimum received, price impact, network fee and any approval transaction before signing.
- Fee recipient contracts/addresses must be NOVA-controlled, chain-specific, reviewed and tested. Never silently alter the destination or transaction payload.
- No fee is collected on wallet transfers or ordinary receives. Swap is an optional separate feature.
- Build a provider adapter interface so venues can be added/removed without changing wallet key storage or signing core. Quote service downtime must not break ordinary wallet send/receive.
- Before enabling revenue collection, verify provider terms, affiliate/integrator fee support, routing economics, legal obligations, slippage/MEV exposure and user disclosure. Do not promise revenue until a real executed route and fee receipt are independently verified.

### 7.2 Remediation sequence and acceptance

A. Inventory every Android/iOS endpoint, credential name, SDK, permission and provider; classify as core-required, optional, or remove.
B. Replace brand metadata and provider configuration with NOVA-owned values; remove upstream test signing keys and inherited credentials from NOVA release builds.
C. Implement NOVA-owned swap orchestration/fee architecture as an isolated optional module; retain audited third-party DEX liquidity venues behind adapters rather than embedding an unreviewed NOVA exchange contract.
D. Add compatibility tests before touching key storage, signing or chain adapters.
E. Build Android and iOS release candidates; run chain-by-chain regression and verify old-wallet recovery, DApp review, RPC failover and swap fee disclosure.
F. Keep production release blocked until security, license/SBOM, signing-key custody, mainnet transaction and privacy acceptance gates pass.
