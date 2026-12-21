# Trust Wallet Core — NOVA Seven-Chain Signing Contract

Status: source-level integration design, not yet wired into Gemstone or NOVA runtime.
Pinned Trust Wallet Core source: `71059267f03eaf5f4024da36aa9717857ebdadc7`.

## 1. Canonical key lifecycle

The production signing path must use Trust Wallet Core's opaque key objects, not raw private-key bytes copied into transaction payloads.

1. Create/import a BIP-39 wallet locally using `TWHDWalletCreate` or `TWHDWalletCreateWithMnemonic` inside the on-device trusted boundary.
2. Persist the encrypted recovery material in the single NOVA local vault (Gem Keystore v4 is the initial candidate after migration tests). The Trust Core HDWallet pointer is process memory only; it must be destroyed when no longer needed.
3. Derive each account with an explicitly approved NOVA derivation-path record. Do not blindly accept the Trust Core default path for every imported wallet.
4. Obtain the signing key via `TWHDWalletGetKey(wallet, coinType, derivationPath)`. Retain it as an opaque `TWPrivateKey*` object; do not call `TWPrivateKeyData` to extract bytes except where a separately reviewed protocol requires it.
5. Sign locally, then immediately delete the `TWPrivateKey*` and wallet object using their documented delete functions. Trust Core's `PrivateKey::cleanup` zeroizes its owned byte buffer; NOVA must still avoid unnecessary copies in bridge code.
6. Return only public key/address/signature/signed-transaction data. Never return seed or raw private key material to app UI code, analytics, backend, logs, crash reports, RPC providers or CI.

Relevant C API:
- `TWHDWalletCreate`, `TWHDWalletCreateWithMnemonic`, `TWHDWalletGetKey`: https://github.com/trustwallet/wallet-core/blob/71059267f03eaf5f4024da36aa9717857ebdadc7/include/TrustWalletCore/TWHDWallet.h
- `TWPrivateKeyDelete`, `TWPrivateKeySign`, `TWPrivateKeyGetPublicKey`: https://github.com/trustwallet/wallet-core/blob/71059267f03eaf5f4024da36aa9717857ebdadc7/include/TrustWalletCore/TWPrivateKey.h
- `TWAnySignerSignWithPrivateKey`: https://github.com/trustwallet/wallet-core/blob/71059267f03eaf5f4024da36aa9717857ebdadc7/include/TrustWalletCore/TWAnySigner.h

## 2. Seven-chain signing route

| NOVA network | Trust Core coin type | Derivation candidates to verify | Canonical signing route | Conditions |
| --- | --- | --- | --- | --- |
| Bitcoin | `TWCoinTypeBitcoin` (0) | BIP84 SegWit `m/84'/0'/0'/0/0`; legacy BIP44 and Taproot BIP86 must remain import-compatible where selected | `TWAnySignerSignWithPrivateKey` | Bitcoin SigningInput must use `signing_v2` and name the same coin type; UTXO, fee and change outputs must be previewed/validated |
| Ethereum | `TWCoinTypeEthereum` (60) | `m/44'/60'/0'/0/0` with account/address index handling | `TWAnySignerSignWithPrivateKey` | Check chainId, nonce, gas, value, calldata and EIP-1559 fields against the reviewed preview |
| BNB Smart Chain | Trust registry `smartchain` (coin id 20000714) | Registry uses the EVM path `m/44'/60'/0'/0/0`; do not substitute legacy Binance Chain coin 714 | `TWAnySignerSignWithPrivateKey` as EVM | Verify chainId 56 and all BSC transaction details; preserve Ethereum/BSC address compatibility |
| TRON | `TWCoinTypeTron` (195) | `m/44'/195'/0'/0/0` | `TWAnySignerSignWithPrivateKey` | Validate TRON protobuf, TAPOS/expiration, fee/energy/bandwidth and TRC10/TRC20 semantics before signing |
| Solana | `TWCoinTypeSolana` (501) | Verify both Trust registry conventions `m/44'/501'/0'` and `m/44'/501'/0'/0'` against Gem, Unstoppable and NOVA wallet imports | `TWAnySignerSignWithPrivateKey` | Verify recent blockhash, fee payer, account metas, instructions, token program and all message bytes against the review |
| XRP Ledger | `TWCoinTypeXRP` (144) | `m/44'/144'/0'/0/0` | **TransactionCompiler external-signature flow** | Do not place private bytes in `Ripple.SigningInput.private_key`; precompute hashes, sign the complete 65-byte recoverable signature with the opaque key object, compile with signature + public key. Trust Core's XRP compiler consumes this 65-byte representation |
| Stellar | `TWCoinTypeStellar` (148) | `m/44'/148'/0'` (also validate SEP-5 import compatibility) | **TransactionCompiler external-signature flow** | Do not place private bytes in `Stellar.SigningInput.private_key`; preserve Stellar network passphrase, sequence, fee, memo and operation list |

These are derivation candidates and API routes, not proof that the whole NOVA flow is implemented. Derivation path selection must be a versioned compatibility policy, verified with independent golden vectors from NOVA, Gem, Unstoppable and mainstream wallet imports before production create/import is enabled.

## 3. Why XRP and Stellar use a different path

At the pinned Trust Core source revision, `TWAnySignerSignWithPrivateKey` explicitly documents private-key-handle signing support for EVM, Bitcoin-family SigningInput v2, TRON and Solana. XRP and Stellar's protobuf `SigningInput` schemas contain a raw `private_key` byte field, so NOVA must not use the ordinary `AnySigner.sign(input)` flow with a populated private-key field.

Trust Core provides a safer external-signature interface:

1. Build and validate a chain-specific `SigningInput` protobuf with no private key bytes.
2. Call `TWTransactionCompilerPreImageHashes(coinType, inputData)` and decode its `PreSigningOutput`. Reject any non-OK error or missing/empty preimage.
3. Use `TWHDWalletGetKey` to obtain the opaque `TWPrivateKey*` object and obtain the public key with `TWPrivateKeyGetPublicKey`.
4. Sign each exact preimage hash with the opaque Trust Core private-key object using the chain's required curve (XRP: secp256k1 and a 65-byte recoverable signature; Stellar: Ed25519 and a 64-byte signature).
5. Call `TWTransactionCompilerCompileWithSignatures` (or its explicit-public-key-type variant) with the original input, signature(s) and matching public key(s).
6. Decode the resulting chain-specific `SigningOutput`; verify the encoded transaction matches the exact input that was previewed. Delete key, public-key, data and vector objects on every success/error path.

Trust Core contains source tests for this external-signature flow:
- Stellar: https://github.com/trustwallet/wallet-core/blob/71059267f03eaf5f4024da36aa9717857ebdadc7/tests/chains/Stellar/TransactionCompilerTests.cpp
- XRP: https://github.com/trustwallet/wallet-core/blob/71059267f03eaf5f4024da36aa9717857/tests/chains/XRP/TransactionCompilerTests.cpp

The test vectors prove that the library has the compiler route; the XRP compiler test uses the full 65-byte recoverable signature returned by `PrivateKey::sign`, then serializes the final transaction's DER signature itself. NOVA still needs adapter tests using only the on-device opaque key object and no private-key bytes in serialized protobuf, plus malformed-input, mismatched-key, empty-preimage, signature-count and wrong-network tests.

## 4. Canonical NOVA adapter interface

Gemstone/native app code will call one NOVA-owned interface, not chain-specific Gem/Unstoppable signers directly:

- `createWallet` / `importWallet` / `restoreWallet`: local vault + Trust Core wallet/key lifecycle.
- `derivePublicAccount`: chain family, network, account index, address index, explicit derivation path -> address + public key.
- `prepareSigning`: validates network identity, canonicalizes the unsigned transaction and computes the exact review digest.
- `signReviewedTransaction`: consumes an internal local vault handle and the same transaction/review digest the user approved; returns only signed bytes, never the key.
- `signMessage`: chain-specific message prefix and signing rules.
- `lock` / `unlock` / `destroy`: local-only lifecycle.

The adapter must refuse unknown chain identifiers, missing derivation policy, malformed protobuf/JSON/transaction payloads, wrong-network fields and a digest mismatch. These are protocol/data-integrity checks, not Shield risk blocks. Shield remains advisory and cannot veto a user-authorized transaction.

## 5. Integration/build packaging policy

- Android: Trust Core provides Kotlin/Java bindings. The published Android packages are hosted in GitHub Packages and require package-read authentication in build environments. Never embed a GitHub token, PAT or package credential in the app, source files, Gradle properties committed to Git, CI artifact or logs. Prefer reproducible source builds from the pinned submodule or a signed NOVA-controlled artifact built from that exact SHA.
- iOS: Trust Core supports Swift bindings, Swift Package Manager and CocoaPods. The checked-in `Package.swift` at the selected source revision references prebuilt binary artifacts at version 4.2.9; that binary version must not be assumed to be bit-for-bit equivalent to the pinned source commit. Prefer a NOVA-controlled source build / reproducible XCFramework from the pinned SHA, or use only an upstream binary whose version-to-source mapping and checksums are verified.
- The Kotlin Multiplatform source exposes Android, JVM, JS and iOS targets, C interop and an `AnySigner.signWithPrivateKey` API whose documented route avoids copying key bytes into Kotlin. It is a candidate for a shared mobile wrapper, but its actual iOS framework packaging, ABI compatibility, toolchain and physical-device runtime must be verified before selection.
- Do not load both Gem/Unstoppable signer implementations as active alternatives after migration. Keep old implementations only as temporary reference/test or rollback fixtures, then remove production bypasses after the seven-chain parity tests pass.

Primary sources:
- Trust Core C API HD wallet: `include/TrustWalletCore/TWHDWallet.h`
- Trust Core C API private key: `include/TrustWalletCore/TWPrivateKey.h`
- Trust Core C API signer: `include/TrustWalletCore/TWAnySigner.h`
- Trust Core C API transaction compiler: `include/TrustWalletCore/TWTransactionCompiler.h`
- Trust Core Kotlin Multiplatform API and build: `kotlin/wallet-core-kotlin`
- Trust Core Android package guide: https://github.com/trustwallet/developer/blob/master/wallet-core/android-guide.md
- Trust Core iOS package guide: https://github.com/trustwallet/developer/blob/master/wallet-core/ios-guide.md
