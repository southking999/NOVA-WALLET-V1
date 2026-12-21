# NOVA V1 Native / Chain Feature Port Matrix

Status: source inventories pinned; feature migration is not yet complete.
This matrix is intended to prevent a module, icon or upstream demo from being mistaken for a completed NOVA capability.

## 1. One application, three source roles

| Area | Primary source | Reused assets | NOVA-owned replacement / boundary | Acceptance state |
| --- | --- | --- | --- | --- |
| Android app shell | Gem Wallet Android | Kotlin / Compose, navigation, app lifecycle, settings and native UI patterns | NOVA branding, NOVA navigation, NOVA text/copy, NOVA service config | Source pinned; not yet ported |
| iOS app shell | Gem Wallet iOS | SwiftUI app, navigation and native app architecture | NOVA branding, NOVA navigation, NOVA text/copy, NOVA service config | Source pinned; not yet ported |
| Shared application/core | Gemstone Rust | Wallet/session/asset/transaction orchestration and UniFFI structure | NOVA core interfaces, source/feature policy, one signer authority, NOVA Shield | Source pinned; not yet ported |
| Encrypted local vault | Gem Keystore v4 candidate | File format / Argon2id / AES-256-GCM / storage migration design | NOVA policy, local device integration, backup restrictions, zeroization and migration tests | Candidate only; not accepted |
| Canonical cryptography | Trust Wallet Core | HDWallet, derivation, public keys, key objects, message and transaction signing/compiler APIs | NOVA adapter, derivation-policy registry, compatibility vectors and signer tests | Source pinned; adapter not implemented |
| Chain sync / history / fee / RPC | Gem and Unstoppable | Chain-specific network adapters, nodes, account state, transaction history, fee logic, status/finality | NOVA provider registry, NOVA-owned credentials, multi-source health, bounded retry and truthful stale/unavailable UI | Source pinned; per-chain selection pending |
| NOVA Shield | Existing NOVA code + new hooks | Upstream parser/decoder data as input only | Advisory policy, evidence, R1 unknown default, explicit user authority | Existing EVM/selected TRON hooks; full native coverage pending |
| Browser extension | Existing NOVA extension | Protocol/API ideas only where licensed | NOVA-owned Manifest V3, EIP-1193 and supported chain providers, signing review | Separate client; not replaced by mobile source |
| Web Wallet | Existing NOVA web | Shared NOVA types/policies | NOVA-owned web UI and signer boundary | Existing scaffold; not a Gem mobile port |
| Optional services | Gem / Unstoppable references | Swaps, staking, NFTs, fiat ramps, prices, alerts where useful | NOVA contracts/accounts, fee beneficiary, privacy, provider replacement and modular feature switches | Not enabled by source import alone |

## 2. Required seven-network migration matrix

"Source pinned" means the source repository is present as a Git submodule at the documented commit. "Port pending" means the implementation still must be integrated into the NOVA application and pass NOVA acceptance tests.

| Network | Gem shared-core source | Unstoppable Android source | Trust Core baseline | Existing NOVA state | Port / validation focus |
| --- | --- | --- | --- | --- | --- |
| BTC | `core/crates/gem_bitcoin` | `walletkit-chain-bitcoin` | Coin 0; BIP84/44/86 derivation variants; UTXO signing v2 | Not yet a full NOVA native transaction workflow | Address/script type, UTXO discovery, coin selection, fee/change, RBF/CPFP, PSBT, broadcast and confirmation |
| ETH | `core/crates/gem_evm` | `walletkit-chain-evm` | Coin 60; EVM private-key-handle signing | NOVA Expo core has EVM read/sign/send building blocks; not yet migrated into Gem native shell | Nonce, EIP-1559, gas, chain id, ERC20, arbitrary calldata, receipt/finality, WalletConnect and full calldata preview |
| BNB Smart Chain | `core/crates/gem_bsc` / EVM components | `walletkit-chain-evm` | Trust registry Smart Chain coin id 20000714 with EVM path | NOVA Expo core has BNB/EVM read/send building blocks; not yet migrated into Gem native shell | Verify BSC chain ID 56, token standards, gas/nonce, EVM address compatibility and independent RPC/history fallback |
| TRON | `core/crates/gem_tron` | `walletkit-chain-tron` | Coin 195; TRON private-key-handle signing | NOVA has TRON mainnet address derivation, local TRX signing/broadcast lifecycle and Android send-flow work | Preserve Energy/Bandwidth, account activation, TRC10/TRC20, resource fee preview, TAPOS/expiration, solidified confirmation, history-source resilience; patch malformed TRC20 parser before using Unstoppable history code |
| XRP Ledger | `core/crates/gem_xrp` | `walletkit-chain-xrp` | Coin 144; external-signature compiler route | Not yet a full NOVA native transaction workflow | Destination tag, sequence, last-ledger-sequence, fee, trust lines/tokens, transaction encoding, preimage signing and metadata/confirmation |
| Solana | `core/crates/gem_solana` | `walletkit-chain-solana` | Coin 501; two derivation-path conventions to reconcile; private-key-handle signing | Not yet a full NOVA native transaction workflow | Account path compatibility, recent blockhash, message/versioned transaction, ATA/token program, priority fees, simulation and confirmation |
| Stellar | `core/crates/gem_stellar` | `walletkit-chain-stellar` | Coin 148; Ed25519 external-signature compiler route | Not yet a full NOVA native transaction workflow | SEP-5 import compatibility, network passphrase, sequence, reserve/account activation, memo, operations, preimage signing and ledger confirmation |

The table deliberately does not mark any network "complete" based on repository presence. The seven networks remain mandatory; a failed upstream module is fixed or replaced, not silently dropped.

## 3. Per-network source choice rule

Both Gem and Unstoppable provide overlapping chain logic. NOVA must not merge both implementations into one execution path without an explicit reason.

For each network, run the same deterministic fixture suite against:
- Gem chain code and node/history clients;
- Unstoppable chain code and node/history clients;
- existing NOVA chain code where present;
- Trust Core derivation, public key, address and signature outputs.

Record one selected NOVA read/history/fee/transaction-construction adapter per chain. Secondary providers can be kept for independent verification/failover, but have unique source identities, timeouts, freshness and retry rules. Keep a second upstream implementation only as a test oracle or failover if it provides distinct value and does not create conflicting transaction state.

## 4. Shared wallet and signer migration

### 4.1 Current Gem signer seam

At the pinned Gem commit, `core/gemstone/src/signer/chain.rs` defines `ChainTransactionSigner`. It maps chain types to chain-specific signer objects (including Bitcoin, EVM, Solana, TRON, Stellar and XRP) and its `sign_input` method currently receives a `Zeroizing<Vec<u8>>` private-key buffer.

This is the concrete integration seam for replacing Gem's current production signer implementation with the NOVA Trust Core adapter. The refactor must prevent chain handlers from independently deriving or owning raw private-key bytes. Keep serialization/fee/chain-specific intent logic where needed, while the actual private-key operation uses the Trust Core private-key object or approved external-signature compiler path. Do not make the existing raw-byte interface the permanent adapter contract.

### 4.2 Unstoppable signer seam

Unstoppable has its own chain-kit/signing layers. They are source assets for transaction/network/history behavior, not a second production wallet or vault. Port only required code and route all actual signing through the same NOVA adapter. Never wire an Unstoppable screen directly to an Unstoppable signer once the NOVA adapter is active.

### 4.3 Vault boundary

Only one encrypted local wallet vault may be active. Gem Keystore v4 is the initial candidate. Unstoppable AndroidKeyStore and iOS Keychain patterns remain references for hardware-backed storage, invalidation and device lifecycle. They must not become parallel stores with independent mnemonic/seed copies.

## 5. Global release acceptance matrix

For each of the seven chains and for both Android and iOS, acceptance must include:

- Create wallet, import wallet, restore the same wallet, verify the same address vectors, multiple account indices and lock/unlock.
- Native coin balance, token balance, receive address, QR/network encoding and address validation.
- Fee estimation, max-spend, chain-specific memo/tag/resource/gas/UTXO requirements.
- Transaction build, exact review payload, local Trust Core signing, signed transaction decode/verify, broadcast and duplicate/uncertain handling.
- Receipt/finality, full recent history, pagination/long history, stale-state and history provider outage recovery.
- WalletConnect / DApp request review where the relevant chain protocol defines it; do not expose unsupported methods as available.
- Unknown/malformed transaction resilience. A malformed transaction must never crash synchronization or be converted into a fabricated transfer/approval.
- NOVA Shield risk/evidence display and advisory-only behavior; user can still take final action after the disclosed risk warning.
- No secrets in app database, backup, analytics, crash reports, logs, clipboard after timeout, backend requests or CI output.
- Physical-device install/upgrade/import/restore tests and power/network lifecycle tests.

Additionally:
- Android and iOS must use compatible derivation/signing golden vectors.
- Browser extension must independently pass EIP-1193 injection, WalletConnect and per-chain signing preview tests.
- A release SBOM, license audit and full corresponding source must be published for the exact distributed binary.

## 6. Status vocabulary

- `SOURCE_PINNED`: exact upstream code revision is present.
- `INVENTORIED`: code path and upstream ownership are identified.
- `PORT_IN_PROGRESS`: NOVA-owned integration code is being written.
- `INTEGRATED`: running inside the NOVA app through the approved boundary.
- `TESTED`: required automated and physical-device tests pass.
- `RELEASE_ACCEPTED`: source/license, security, provider, privacy, UX and commercial gates all pass.

No feature may advance to a later state based on source presence alone.
