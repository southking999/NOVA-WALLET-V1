# Unstoppable Reuse Feasibility Audit

Date: 2026-12-21

## Executive decision — revised after runtime/reuse review (2026-12-21)

**LICENSE: CONDITIONAL GO.** The Unstoppable Android/iOS repositories declare MIT, which allows commercial reuse and modification subject to preserving notices and separately reviewing every dependency, asset, API service and credential. This is a copyright permission assessment, not an engineering acceptance.

**PRIMARY NATIVE FOUNDATION: HOLD / NOT APPROVED.** Do not merge this branch as the approved NOVA production-native foundation yet. The Android project is substantial and actively maintained, but a concrete TRON transaction-history parser defect is still present in the exact TRON SDK commit pinned by the inspected upstream branch. The user has also reproduced persistent TRON and Ethereum updating states in an installed Unstoppable APK. We have not obtained that APK's version/build fingerprint, so we cannot honestly claim to have reproduced the same binary; nevertheless, the pinned-source defect and repeated upstream sync reports are sufficient to block production adoption pending repair and device validation.

**ENGINEERING USE: RESEARCH / ISOLATED PATCHING ONLY.** Keep the upstream native repositories as a reference and optional candidate. Continue NOVA's independently implemented wallet core and signing flows. Do not let the Unstoppable base replace the current NOVA transaction pipeline until its provider reliability, malformed-history resilience, exact seven-chain capability matrix, Android/iOS clean builds and physical-device sync tests pass.

**DIRECT COMMERCIAL RELEASE: NOT APPROVED.** No native Unstoppable-derived build from this PR is approved for real-money use. Previous baseline workflow failures are not proof that upstream app code itself is broken; they are unresolved build/toolchain validation failures.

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

## 6. White-label decision and execution — superseded pending reliability gates

**Do not proceed with production adoption or merge this PR as an accepted native foundation yet.** MIT gives permission to evaluate and modify the upstream source, but the engineering acceptance gates below are not met. Continue isolated research/patching only; keep NOVA's existing wallet-core and transaction flows intact.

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


## 8. NOVA third-party retention and revenue ownership policy (user-approved)

**Commercial rule: a third-party integration may be retained only when it does not divert or compromise NOVA's legitimate revenue, customer relationship, data control or product independence.** Technical convenience alone is not sufficient.

### 8.1 Mandatory commercial ownership checks

For every inherited provider, quote source, swap route, aggregator, affiliate integration or referral channel, record:
- Contracting party and account owner (NOVA must use a NOVA-controlled account or a formally transferred/novated agreement).
- Referral / affiliate / integrator identifiers and the beneficiary of every rebate, commission, spread, fee share or incentive.
- Fee recipient address or settlement account, settlement currency, payment schedule, thresholds, deductions and chargebacks.
- Whether the provider can route NOVA users through an upstream Unstoppable account, tag, domain, API key or referral identifier.
- Whether the provider's terms permit NOVA branding, commercial redistribution, fee collection and the intended territories/customer types.
- Whether quote ranking, execution price, spread, routing priority or user data is affected by the commercial arrangement.
- Whether NOVA can independently audit completed orders and reconcile expected revenue against on-chain receipts/provider statements.

No provider is approved for commercial launch until its beneficiary and economics are documented and testable. A UI label or configuration rename is not proof that the revenue beneficiary has changed.

### 8.2 Swap and quote-channel decision rules

1. **Keep and re-contract/reconfigure:** A useful route can remain if NOVA obtains its own provider account and the provider supports a NOVA-owned affiliate/integrator identity, fee recipient or other permitted revenue arrangement. All revenue due from NOVA-originated traffic must accrue to NOVA, not the upstream Unstoppable account.
2. **Replace the commercial identity:** If the route is technically valuable but currently attributes rebates, commissions or integrator fees to Unstoppable, replace the upstream account/identifier/recipient with NOVA's own approved identity before enabling it in a NOVA release. Verify with a provider-side account record and a controlled fee-receipt/reconciliation test.
3. **Remove:** If the provider prohibits NOVA from becoming the beneficiary, insists that revenue from NOVA users is paid to Unstoppable or another unrelated party, or cannot disclose/verify the economics, do not ship that route. Select an alternative provider/DEX route.
4. **No revenue feature available:** A quote source that provides only price discovery and has no rebate, referral, integrator-fee or other commercial benefit may be retained only if it is free or economically justified, does not redirect an existing NOVA revenue opportunity, meets privacy/reliability requirements, and does not impose undisclosed user costs. It must not be represented as a revenue-generating integration.
5. **No hidden monetization:** Never worsen a quote, conceal a spread, silently change a recipient, or add an undisclosed fee to manufacture margin. Any NOVA fee must be explicit before signing, included in the transaction preview, supported by provider terms/protocol mechanics, and sent to a NOVA-controlled recipient.
6. **Keep ordinary wallet functions independent:** Removing or disabling a swap provider must not break balances, receive, send, signing, history or DApp connectivity. Swap remains optional and provider adapters remain replaceable.

### 8.3 Apply the same review beyond swaps

- **RPC/node and explorer APIs:** Usually infrastructure rather than revenue channels. Retain when cost, privacy, reliability and terms are acceptable; use NOVA-owned accounts/quotas and avoid upstream credentials. If a provider charges fees or earns from referrals/data, document that separately. Do not remove essential network access solely because it has no affiliate commission.
- **WalletConnect and DApp connectivity:** Use NOVA's own project identity and credentials. Do not inherit upstream attribution or credentials. Retain only under terms that permit NOVA's independent app identity.
- **Market prices/token metadata:** Retain useful sources if they do not capture NOVA's monetization, impose hidden spreads, or require excessive data sharing. Keep them non-critical to signing and transaction execution.
- **Threat intelligence / Shield feeds:** Retain only with clear data provenance, permitted use, privacy minimization and NOVA control over the account. Remote feeds are supplementary; local Shield warnings must remain transparent and must not upload wallet secrets.
- **Affiliate/partner links and third-party quote widgets:** Treat every click-out and quote as a commercial attribution path. Remove upstream referral IDs and replace them with NOVA-owned identifiers where allowed; otherwise remove the integration.

### 8.4 Required provider register and release gate

Maintain a provider register with these fields: provider/service, platform, chain(s), technical purpose, required/optional, account owner, credential owner, referral/integrator ID owner, revenue beneficiary, fee/commission formula, user-visible costs, privacy/data sent, terms status, fallback, verification evidence, and decision (KEEP / NOVA-RECONTRACT / REPLACE / REMOVE).

A route is not commercially accepted until NOVA can demonstrate:
- a quote from the NOVA-configured route;
- the exact fee/commission terms and beneficiary in the provider account or contract;
- the user-visible quote and transaction preview disclose all costs;
- a controlled execution or provider-confirmed test demonstrates that the NOVA beneficiary receives the agreed revenue;
- settlement/reconciliation evidence matches the expected amount.

**Default decision:** preserve technically valuable third-party infrastructure where it is safe and economically sensible; transfer all eligible commercial attribution and fee rights to NOVA; remove any monetized channel that cannot be made NOVA-beneficial. This policy does not require replacing every underlying DEX or RPC provider with a NOVA-built service.

## 9. Runtime reliability findings added 2026-12-21

### 9.1 User field report and attribution boundary

The user reports that a personally installed Unstoppable Android APK frequently leaves TRON, Ethereum and other assets in an updating state and the wallet becomes unusable. The exact installed version, release channel, build SHA, device/OS, network and displayed sync/error details have not been captured. Therefore this report is a valid product-level failure signal, but it is not yet a binary-level reproduction tied to a particular release.

Unstoppable's own FAQ says a coin's syncing indicator means the app is still trying to synchronize with that blockchain; for Ethereum and BNB Smart Chain it explicitly identifies slow/delayed RPC-provider responses as a reason the state can persist. It also documents that the send button may be disabled while syncing and that synchronization runs only while the app remains open. This confirms that a persistent sync state is not merely a cosmetic loading animation: it can make the mainnet asset unusable in the UI. See https://unstoppable.money/faq.

### 9.2 Confirmed defect in the exact Android TRON SDK pin

The inspected Unstoppable Android branch develop at app tree SHA 7427c0698059bab3ce67f62b36dc79dab9f544e5 pins tronKit = 2118b16 in gradle/libs.versions.toml.

At exact TronKit commit 2118b166ef85a8fd58ea1f45b17ba209f5300568:

- ContractMethodFactories.createMethodFromInput() checks only that the complete input is at least 4 bytes (the selector), strips those four bytes and passes the remaining payload to the selected method factory.
- ApproveMethodFactory.createMethod() unconditionally calls copyOfRange(12, 32) and copyOfRange(32, 64). It does not first verify that the payload contains the complete 64-byte ABI argument block.
- TransferMethodFactory.createMethod() contains the same unguarded 12..32 and 32..64 slicing pattern.
- Trc20TransactionDecorator.decoration() invokes this parser while transaction records are decorated during synchronization.

Consequently, a malformed or short transaction input with a recognized TRC20 method selector can throw IndexOutOfBoundsException during history processing. This matches the failure mechanism documented in upstream issue #8541 (created 2025-10-21): an exception in ApproveMethodFactory propagates through Trc20TransactionDecorator, DecorationManager, TransactionManager.process and Syncer.syncLastBlockHeight. The current pinned SDK source still contains the unsafe slicing; the issue being closed is not proof this exact parser defect was fixed.

Primary source references:
- Pinned TronKit parser: https://github.com/horizontalsystems/tron-kit-android/blob/2118b166ef85a8fd58ea1f45b17ba209f5300568/tronkit/src/main/java/io/horizontalsystems/tronkit/contracts/trc20/ApproveMethodFactory.kt
- Pinned generic parser: https://github.com/horizontalsystems/tron-kit-android/blob/2118b166ef85a8fd58ea1f45b17ba209f5300568/tronkit/src/main/java/io/horizontalsystems/tronkit/contracts/ContractMethodFactories.kt
- Pinned TRC20 decorator: https://github.com/horizontalsystems/tron-kit-android/blob/2118b166ef85a8fd58ea1f45b17ba209f5300568/tronkit/src/main/java/io/horizontalsystems/tronkit/decoration/trc20/Trc20TransactionDecorator.kt
- Upstream issue #8541: https://github.com/horizontalsystems/unstoppable-wallet-android/issues/8541

**Required fix before adoption:** validate ABI argument length before slicing; malformed inputs must produce an undecorated/unknown transaction record rather than crashing the sync loop. Add unit tests for empty, short, exactly-64-byte and oversized payloads, and add a transaction-history regression test proving one malformed transaction does not prevent later records from synchronizing. Keep the unknown transaction visible as unknown; do not fabricate a transfer or approval.

### 9.3 TRON and EVM provider-path findings

- TRON kit creation in the inspected Android source gets its RPC endpoints from the selected source plus the Auto-Select failover list. TRON transaction history is separately configured through TronGrid. Thus a healthy RPC endpoint does not by itself prove the history endpoint is healthy, and an RPC failover does not remove every history-provider dependency.
- The current TronSourcePinger probes wallet/getnowblock with a 5-second connect/read/call timeout and compares reported heights. This is useful reachability/lag checking, but it is not an end-to-end check of account history, TRC20 events, transaction decoration, or long-running synchronization.
- Ethereum defaults include an Unstoppable-configured blocksDecodedEthereumRpc endpoint and LlamaNodes as another source. This is not equivalent to a NOVA-owned, independently monitored multi-provider RPC service with proven failover.
- Upstream issue history includes TRON sync failures (#7662, #8541), Ethereum/ERC-20 sync failures (#6838), and a case where changing Ethereum RPC left transactions in a syncing state (#6654). These reports are historical signals, not proof every current release is broken.
- An upstream 2025 report (#8627) described one unsupported EVM blockchain configuration throwing and preventing the overall chain-settings list from loading. This illustrates insufficient isolation of per-chain configuration failures.

### 9.4 Required engineering remediation

1. Do not merge the current native-adoption PR as an accepted production base.
2. Patch the pinned TRON SDK parser or maintain a narrowly scoped NOVA patch/fork, with the regression tests above; upstream contribution should be offered where possible.
3. Make TRON history availability independently visible from RPC reachability. Use separately monitored primary/secondary history endpoints, bounded retries and a clear stale/unavailable state.
4. For EVM, use NOVA-owned provider credentials/endpoints, independently probe chain ID and latest block, verify monotonic block progress and exercise actual balance/history calls before declaring a provider healthy.
5. A provider failure must transition out of indefinite updating into a truthful retryable error/stale state with source diagnostics. It must not disable unrelated chains or prevent receive/address display. Do not silently report stale balances as current.
6. Add instrumented, privacy-minimized diagnostics containing chain, provider identity, request class, response/error category, last successful block height/time and sync duration. Do not log wallet secrets, full addresses, transaction calldata or user-specific payloads.
7. Complete repeatable device tests on physical Android and iOS devices: fresh wallet, imported wallet, long-idle resume, provider outage, provider rate limit, malformed history data, switching RPC source, switching networks and recovery. Use public addresses / watch-only accounts and controlled test fixtures; never require the user to expose a seed phrase or private key.

### 9.5 Acceptance status

| Area | Current evidence | Decision |
| --- | --- | --- |
| Android source architecture | Large Kotlin/Compose app, distinct chain modules | Promising, not accepted |
| TRON RPC failover | Auto-Select and multiple sources present | Partial; not end-to-end proof |
| TRON history resilience | Separate TronGrid transaction source; unsafe TRC20 parsing remains in pinned SDK | **Blocker** |
| Ethereum RPC reliability | Default Unstoppable RPC plus LlamaNodes | Unproven under user-reported failure |
| User-reported APK sync | Persistent TRON/ETH updating observed by user; binary version unknown | Requires exact-version device reproduction |
| Android/iOS baseline CI | Existing PR #25 native jobs failed in SDK/SPM setup | Not passed |
| Production adoption | No full seven-chain device matrix / no independent NOVA security audit | **Not approved** |