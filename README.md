# NOVA Wallet V1

NOVA Wallet is a public development project for a non-custodial multi-chain wallet. This repository is the clean V1 workspace for the wallet and its wallet-safety components.

## V1 network scope

The intended V1 network scope is limited to these seven mainnets:

- Bitcoin (BTC)
- Ethereum (ETH)
- BNB Smart Chain (BNB)
- TRON (TRX)
- XRP Ledger (XRP)
- Solana (SOL)
- Stellar (XLM)

This is a product scope, not a claim that every network is already fully implemented. Network support must be assessed feature by feature and documented only after verifiable implementation and tests.

## Current development status

This repository is an early development preview, not a production-ready wallet.

- The project contains an Android-first Expo/React Native prototype and initial wallet-core modules.
- Web and browser-extension clients are scaffolds.
- The seven networks are the target scope; complete end-to-end account, transaction construction, local signing, broadcasting, and history support across all seven networks has not been established.
- Pinned Android and iOS upstream source references are included as Git submodules; their NOVA overlays and native validation are engineering baselines, not NOVA release builds.
- Do not use this preview to store or transact real funds.

Features that are incomplete, unavailable, or not verified must remain clearly identified as such in the application.

## Security principles

- Wallet private keys and recovery phrases must remain under the user's control and must never be uploaded to project servers, CI, logs, analytics, or support systems.
- Transaction signing is intended to happen locally on the user's device.
- Security analysis provides warnings and context. It must not silently take custody of assets or misrepresent an advisory risk rating as proof that a transaction is malicious.
- Unknown contracts receive a standard caution notice unless stronger evidence supports a more specific assessment.
- Never display fabricated balances, prices, transaction history, or security results.

## Development

The repository is organized as a TypeScript workspace with client applications and shared wallet-core packages. Consult each package manifest for its available scripts. Build and test status should be taken from actual CI results, not inferred from source files.

## License and third-party notices

NOVA-authored source code is licensed under **GPL-3.0**. The combined NOVA application is intended to comply with GPL-3.0, including the source-code obligations for distributed binaries.

Third-party source remains under its own license. The current pinned foundation includes Trust Wallet Core (Apache-2.0), Gem Wallet (GPL-3.0 at repository root) and Unstoppable Android/iOS (MIT). Preserve every upstream copyright, license and NOTICE file; individual dependencies and assets require a complete SBOM/license review before distribution.

Clone the repository with its source baselines:

```sh
git clone --recurse-submodules https://github.com/southking999/NOVA-WALLET-V1.git
git submodule update --init --recursive
```

See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) and [the integrated foundation plan](docs/architecture/NOVA_INTEGRATED_WALLET_FOUNDATION.md).

## Responsible disclosure

Please do not publish vulnerabilities that could put users or funds at risk in public issues. Coordinate security-sensitive reports privately with the maintainers.
