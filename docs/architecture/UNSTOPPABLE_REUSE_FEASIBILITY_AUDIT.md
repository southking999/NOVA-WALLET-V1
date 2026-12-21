# Unstoppable Reuse Feasibility Audit (Initial)

Date: 2026-12-21

## Executive decision

**GO: use the official Unstoppable Android and iOS repositories as the primary native starting points for NOVA Wallet V1.** Their public repositories state MIT licensing and explicitly invite reuse. Preserve upstream copyright/license notices and audit all transitive dependency licenses. Remove Unstoppable product branding/assets and use NOVA-owned identity; do not imply endorsement.

**NO-GO: do not equate source reuse + logo replacement + a Shield screen with a commercially ready wallet.** The source is a substantial native wallet foundation, not a pre-certified NOVA release. Chain behavior, provider/API dependencies, key handling, build reproducibility, and security must be verified on each platform.

## Confirmed from upstream source metadata

### Android
- Official source: https://github.com/horizontalsystems/unstoppable-wallet-android
- README declares MIT.
- Kotlin Android application; upstream project guidance describes Jetpack Compose (with legacy UI still present).
- settings.gradle.kts includes separate wallet-kit modules for Bitcoin, EVM, Solana, Stellar, XRP, TRON, plus other chains; it also includes DApp core and optional WalletConnect module.
- Upstream AGENTS.md documents app adapters and send-transaction services, but module presence is not proof of every transaction path being complete.
- Upstream guidance requires translation updates across locales when strings change.

### iOS
- Official source: https://github.com/horizontalsystems/unstoppable-wallet-ios
- README declares MIT and Swift implementation.
- Current source tree contains a full native app, tests, widgets, assets and configuration templates.
- Config.template.xcconfig lists numerous external service/API credentials (including explorers, risk intelligence, RPC/provider services and WalletConnect project key). These must be inventoried; no upstream secret or NOVA secret may be copied into the public repo. Build configuration and provider choices must be made deliberately.
- Chain logos/assets in the iOS tree are not evidence of full send/sign/broadcast/history support. Each required NOVA chain needs code-path and test-vector verification.

## NOVA's seven-chain target

Target chains remain BTC, ETH, BNB Smart Chain, TRON, XRP Ledger, Solana and Stellar.

Android module declarations visibly include all seven families (BTC, EVM, TRON, XRP, Solana, Stellar), but each capability still needs a transaction-level matrix:
- create/import/restore and derivation paths
- address and network validation
- native asset balance and token balances
- fee estimation and max-spend handling
- transaction construction, local signing and broadcast
- transaction receipt/history
- memo/tag requirements (where applicable)
- chain-specific edge cases and regression vectors

For iOS, no seven-chain implementation claim is made from the README or asset catalog. Audit the actual Swift integration, dependencies, transaction services and tests before marking any chain complete.

## NOVA Shield integration boundary

Shield should be a NOVA-owned layer integrated at app-controlled boundaries, not a cosmetic page and not an unreviewed patch to cryptographic code:
1. Inspect incoming DApp / WalletConnect / deep-link requests where those surfaces exist.
2. Parse transaction intent and approvals before signature.
3. Check suspicious destination/contract/domain signals using evidence-bearing rules and optional threat-intelligence providers.
4. Present a NOVA risk assessment alongside the exact transaction preview.
5. Record a local event only after the outcome is known: warned, user rejected, NOVA denied, signature withheld, or broadcast prevented.
6. Never display a blocked event unless NOVA actually denied the action before it completed.
7. Do not silently block user-authorized receive, payment, signing or broadcast. Unknown contracts remain advisory R1 by default.
8. Keep seed phrases, private keys, passwords and decrypted key material out of telemetry, remote APIs, logs and analytics.

Shield cannot be represented as system-wide mobile antivirus or as monitoring all unrelated apps/network traffic. It can monitor NOVA's own provider, DApp, WalletConnect, signing, link and transaction boundaries.

## Two-day delivery target (not a promise of commercial certification)

A realistic accelerated 48-hour target is a native branded preview / internal alpha candidate, subject to CI and device access:
- Day 1: pin upstream revisions; make Android and iOS projects buildable in NOVA workspace; replace visible app identity, icons, app names, package/bundle identifiers, theme tokens and first-run branding; inventory provider credentials and dependencies; produce chain-by-chain capability matrix.
- Day 2: add the first Shield integration seam and visible dashboard with honest event states; wire only the threat checks that can be evidenced at the signing/request boundary; build Android artifact; run automated tests and available device smoke checks; record iOS build status and blockers.

A two-day public-money launch is not an acceptance criterion. Before commercial release require reproducible signed release builds, physical-device tests, recovery/backup tests, per-chain mainnet transaction test vectors and controlled low-value transactions authorized by the user, dependency/license review, security review, privacy review, crash/error handling, app-store compliance and operational support.

## Current NOVA repository state

- .gitmodules already references both official upstream repositories.
- Current gitlink pins on this branch:
  - Android: 7427c0698059bab3ce67f62b36dc79dab9f544e5
  - iOS: 9e9891264094c102394f5e1a4326771f9c517bd9
- These pins are recorded; no claim is made here that the submodules have been built or fully audited.
- Existing Expo prototype remains preserved and is not the native production foundation.
- Browser extension remains a separate deliverable.

## References
- Android README and LICENSE: https://github.com/horizontalsystems/unstoppable-wallet-android
- Android project modules: https://github.com/horizontalsystems/unstoppable-wallet-android/blob/master/settings.gradle.kts
- Android project guidance: https://github.com/horizontalsystems/unstoppable-wallet-android/blob/master/AGENTS.md
- iOS README and LICENSE: https://github.com/horizontalsystems/unstoppable-wallet-ios
- iOS configuration template: https://github.com/horizontalsystems/unstoppable-wallet-ios/blob/master/Unstoppable/Unstoppable/Configuration/Config.template.xcconfig