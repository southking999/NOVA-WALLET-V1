# NOVA Wallet Delivery Roadmap

## Product release decision: Mainnet-first commercial wallet

The customer-facing NOVA Wallet release is a real, non-custodial mainnet wallet. It must not ship as a testnet wallet, demo wallet, simulated-balance product, or fake-transaction preview.

Required seven mainnet networks for the V1 commercial scope:
- Bitcoin Mainnet
- Ethereum Mainnet
- BNB Smart Chain Mainnet
- TRON Mainnet
- XRP Ledger Mainnet
- Solana Mainnet
- Stellar Mainnet

The product is not commercially complete until each advertised network supports its actual wallet operations and is covered by the release gates in [MAINNET_COMMERCIAL_RELEASE.md](./MAINNET_COMMERCIAL_RELEASE.md). A network must not be shown as supported merely because its token names, address format, or Shield parser exists.

Automated unit tests may use deterministic fixtures, mocks, and local simulations to avoid uncontrolled value transfer. These are engineering tests, not customer acceptance tests and not substitutes for mainnet validation. Real-money acceptance testing will use real mainnet transactions only after security gates have passed, with controlled wallets and tightly limited amounts.

## Phase 0 — foundation
- [x] Create repository and protected development workflow baseline.
- [x] Add monorepo workspace and security policy.
- [x] Add CI workflow and verify successful workspace checks.
- [x] Pin pnpm version consistently across CI and Vercel.
- [ ] Complete threat model and architecture decision records.
- [ ] Complete key-management and chain-network architecture reviews.
- [ ] Complete production RPC provider, failover and monitoring design.

## Phase 1 — EVM wallet foundation
- [x] Shared chain and account domain types.
- [x] BIP-39 English recovery phrase generation and validation primitives.
- [x] Public EVM address derivation for the standard BIP-44 path.
- [x] Versioned PBKDF2 + AES-256-GCM encrypted secret container.
- [x] Browser IndexedDB adapter for encrypted vault envelopes.
- [x] Android create/import onboarding and recovery phrase verification flow.
- [x] Android encrypted-vault persistence using Expo SecureStore.
- [x] Connect Android active EVM wallet address to Shield.
- [x] Android foreground Ethereum ERC-20 incoming-transfer scan.
- [x] Ethereum Mainnet read-only native ETH balance query with RPC chain-ID verification; Android defaults to Ethereum Mainnet and no longer exposes Sepolia in its customer-facing network picker.
- [ ] Verify Android APK installation and wallet recovery on physical devices.
- [ ] Complete EVM mainnet native/token balances, asset metadata, receive QR and reliable transaction history.
- [ ] Implement EVM transaction construction, fee estimation, nonce handling and human-readable transaction preview.
- [ ] Implement local EVM signing and mainnet broadcast with exact transaction validation and NOVA Shield advisory-only warnings at the signing boundary; the user always controls the final action.
- [ ] Implement EVM transaction status, replacement, cancellation and reorg-aware history.
- [ ] Add EVM DApp connectivity (EIP-1193 for extension; secure mobile connection flow).
- [ ] Run mainnet recovery and transaction acceptance with controlled wallets after security sign-off.

## Phase 2 — NOVA Shield
- [x] EVM token identity key based on chain ID + contract address.
- [x] EVM ERC-20 approve calldata parsing and large-allowance warning.
- [x] EVM NFT setApprovalForAll parsing and full-operator warning.
- [x] TRC-20 approve, increaseAllowance and decreaseAllowance parsing.
- [x] Solana SPL Token / Token-2022 Approve, ApproveChecked and Revoke parsing.
- [x] Solana base SetAuthority subset, including AccountOwner and Token-2022 PermanentDelegate changes.
- [x] Unknown or unsupported authorization instructions remain unknown, never safe.
- [x] Initial issuer-address registry for Tether USDT on Ethereum, TRON and Solana.
- [x] Name / Symbol impersonation detection and exact official-logo SHA-256 comparison.
- [x] Fresh public-RPC verification for matching official USDT addresses.
- [x] DEX market evidence integration without treating price / liquidity as proof of authenticity.
- [x] Scheduled issuer-source monitor for the seeded USDT addresses.
- [x] Automatic foreground incoming ERC-20 monitoring for the active Ethereum wallet.
- [ ] Expand issuer-controlled official-token registry beyond the initial USDT entries.
- [ ] Add perceptual logo matching for resized / recompressed copies.
- [ ] Add automatic incoming-token monitoring for TRON and Solana after their wallet account support is connected.
- [ ] Add resilient background monitoring / local notifications.
- [ ] Add live token reputation and phishing intelligence.
- [ ] Add on-chain approval discovery, monitoring and revocation flow.
- [ ] Integrate transaction decoding and risk prompts into actual wallet signing.
- [ ] Add transaction simulation and fail-closed signing checks.
- [ ] Expand Token-2022 extension coverage and other Solana program authority models.
- [ ] Verify every Shield warning against actual mainnet transaction flows; unknown/unverified contracts default to R1, undecoded payloads default to R1 unless concrete evidence justifies escalation, and no Shield level may block, cancel or disable user-authorized signing/broadcast.

## Phase 3 — mobile-first clients
- [x] Android Expo application shell with NOVA Wallet visual design.
- [x] Connect Android wallet onboarding to shared wallet core.
- [x] Add Android native encrypted-vault storage adapter.
- [ ] Complete cloud Android debug-APK build and physical-device validation.
- [ ] Complete Android commercial mainnet wallet experience end to end.
- [ ] iOS client using the shared mobile codebase.
- [ ] Shared wallet core integration across mobile, web and extension.
- [ ] Prepare signed release builds, app-store materials, privacy notice, terms, support and incident process.

## Phase 4 — additional chain wallet operations

All listed networks are mainnet targets; testnet-only implementations do not satisfy release acceptance.

- [ ] BNB Smart Chain Mainnet adapter and account operations.
- [ ] TRON Mainnet wallet adapter, TRX / TRC-20 balances, transaction signing and broadcast.
- [ ] Solana Mainnet wallet adapter, SOL / SPL / Token-2022 balances, transaction signing and broadcast.
- [ ] Bitcoin Mainnet adapter, UTXO selection, fee estimation, PSBT construction, signing and broadcast.
- [ ] Multi-chain address derivation, backup/recovery and account management consistency.
- [ ] Mainnet network identity verification and independent RPC fallback for every supported chain.

## Release gates

NOVA must not accept customer real funds in a development preview. A production or customer beta release may use real mainnet funds only when all of the following are complete and signed off:

1. Non-custodial key management: generation, derivation, local signing, secure storage, backup/recovery, lock/unlock and no plaintext secret transmission or logging.
2. Mainnet correctness: chain/network identity verification, correct addresses and derivation paths, nonce or UTXO management, fee estimation, token decimals, transaction status and reorg/error handling.
3. Transaction safety: complete transaction decoding, clear recipient / asset / amount / fee display, simulation or equivalent preflight checks where supported, phishing / malicious contract checks, and fail-closed handling of unknown payloads.
4. Shield integration: relevant warnings appear in the real transaction-signing path, not only in a separate manual parser screen.
5. Reliability: independent RPC providers or a documented fallback strategy, rate-limit handling, timeout handling, monitoring and incident response.
6. Security validation: threat model, code review, dependency and supply-chain checks, recovery tests, fuzzing / negative tests, Android physical-device validation, network-traffic review, penetration testing and independent wallet security assessment.
7. Commercial operations: signed and reproducible release artifacts, update and rollback plan, privacy notice, terms, customer support, vulnerability disclosure and jurisdiction-specific legal review for each distribution market.
8. Mainnet acceptance: after the preceding gates, use controlled company / project wallets and small, capped real amounts to verify receive, balance, send, confirmation, failure and recovery scenarios on each advertised mainnet.

No testnet switch, faucet balance, mock transaction or simulated success may appear in the customer-facing commercial build. Engineering tests may use mocks / deterministic fixtures; final integration and acceptance evidence must include real mainnet results.

Never enter a real recovery phrase into development previews, issue trackers, chat, CI logs or analytics. Do not ask customers to deposit funds into an unreleased or unaudited build.
