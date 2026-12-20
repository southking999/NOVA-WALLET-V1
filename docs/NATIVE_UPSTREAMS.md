# Native baseline sources

NOVA uses pinned upstream native source trees for engineering baseline evaluation. They are external Git submodules, not copied into this repository.

- Android: [Horizontal Systems Unstoppable Wallet Android](https://github.com/horizontalsystems/unstoppable-wallet-android), pinned at `7427c0698059bab3ce67f62b36dc79dab9f544e5`.
- iOS: [Horizontal Systems Unstoppable Wallet iOS](https://github.com/horizontalsystems/unstoppable-wallet-ios), pinned at `9e9891264094c102394f5e1a4326771f9c517bd9`.

The iOS upstream repository provides an MIT license notice with a named copyright holder. The Android upstream repository's MIT notice currently contains placeholder copyright year/name fields; confirm proper attribution with the upstream maintainer before redistributing any modified Android derivative. Both source trees remain external submodules here, not vendored copies. Preserve their license files. The NOVA overlay is revision-pinned and fails closed if the source revision changes.

The Android overlay blanks upstream provider API-key fields and test-signing credentials before any reference build. Do not copy upstream credentials into NOVA configuration or ship the upstream-branded reference application.

The native CI output is an upstream reference build for chain/module compatibility testing only. It is not a NOVA-branded release, not a production wallet, and not evidence of full seven-chain transaction signing or real-funds readiness.
