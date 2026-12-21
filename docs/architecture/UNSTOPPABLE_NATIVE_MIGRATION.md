# NOVA Native Wallet Migration Decision

Status: HOLD — upstream native code is under further evaluation; it is not approved as NOVA's production foundation. See UNSTOPPABLE_REUSE_FEASIBILITY_AUDIT.md for confirmed TRON parser and RPC/sync blockers.

## Decision

Keep the Horizontal Systems Unstoppable Android/iOS repositories as a research candidate only. Do not replace NOVA's existing wallet-core or transaction flows with this base until the TRON parser defect is fixed, RPC/history providers are independently validated, clean native builds pass, and the complete seven-chain physical-device matrix passes. The Expo prototype is not accepted as the long-term native architecture either; continue evaluating native and modular alternatives without declaring a base accepted prematurely.

Upstream repositories:
- Android: https://github.com/horizontalsystems/unstoppable-wallet-android
- iOS: https://github.com/horizontalsystems/unstoppable-wallet-ios

The upstream projects state that they are available under the MIT License. Preserve upstream copyright and license notices and include required third-party notices in redistributed builds. Do not reuse Unstoppable trademarks, logos, store assets, or imply endorsement.

## Product direction

- Android: native Kotlin application based on the upstream Android project.
- iOS: native Swift application based on the upstream iOS project.
- Rebrand the application as NOVA Wallet: app name, icons, splash/launch assets, package/bundle identifiers, theme, typography, navigation, screens, and user-facing copy.
- Redesign the UI architecture and visual hierarchy as needed, while preserving proven wallet-engine and security components unless an explicit review justifies changing them.
- Integrate NOVA Shield as a separate advisory security layer. Shield warnings must not silently block a user-authorized receive, payment, signing, or broadcast. Unknown contracts receive the standard R1 caution unless stronger evidence supports a different rating.
- Keep Android and iOS feature parity visible in a capability matrix; do not infer support on one platform from the other platform's source.

## Required technical audit before production use

1. Pin exact upstream commit SHAs and record the upstream license files and all transitive dependency licenses.
2. Build both upstream apps unchanged in clean CI environments before applying NOVA changes.
3. Inventory chain modules and verify each target V1 chain separately: BTC, ETH, BNB Smart Chain, TRON, XRP Ledger, Solana, and Stellar. Module presence alone is not proof of complete account, signing, broadcasting, and history support.
4. Inventory remote services, RPC endpoints, API keys, analytics, crash reporting, price feeds, token metadata, and other network calls. Remove or replace any service that violates NOVA's privacy, reliability, or commercial requirements.
5. Review mnemonic generation/import, derivation paths, key storage, encryption, backup/restore, memory handling, signing, transaction previews, and clipboard/logging behavior. Private keys and recovery phrases must never leave the device or enter CI, logs, analytics, support systems, or NOVA servers.
6. Verify transaction details shown before signing and verify broadcast behavior per chain. Do not send real mainnet funds during CI or without explicit user authorization.
7. Implement and test NOVA Shield integration independently from transaction protocol validity. Shield is advisory, not a custody or transaction gate.
8. Remove or disable upstream features outside NOVA V1 only after checking dependency impact. Keep public V1 materials limited to NOVA Wallet and NOVA Shield.
9. Produce Android and iOS release candidates, test on physical devices, and complete security and release checks before any production claim.

## Migration safeguards

- Keep the existing Expo prototype and its history intact during migration; do not delete or overwrite it until native parity and migration acceptance are demonstrated.
- Keep the existing NOVA repository and default branch protected through feature branches and reviewed pull requests.
- The existing browser extension is a separate deliverable; native source reuse does not establish extension compatibility.
- Do not claim that a build, chain, feature, or security property is complete until verified by reproducible tests and documented evidence.

## Immediate execution sequence (revised hold)

1. Record upstream source pins and license notices.
2. Build the unmodified Android and iOS upstream apps.
3. Create NOVA native application shells and brand overlays.
4. Build a platform-by-platform, chain-by-chain capability matrix.
5. Integrate NOVA Shield through explicit interfaces and tests.
6. Migrate approved wallet features and user data flows incrementally.
7. Complete physical-device, security, and release validation.
