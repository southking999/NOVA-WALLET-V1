# Mainnet Commercial Release Requirements

## Release contract

NOVA Wallet's customer-facing release is a non-custodial wallet for real assets on real mainnets. It must not be presented as production-ready while it only creates an EVM address, reads a balance, parses a transaction offline, or monitors incoming transfers.

Required seven V1 mainnet targets:
- Bitcoin Mainnet
- Ethereum Mainnet
- BNB Smart Chain Mainnet
- TRON Mainnet
- XRP Ledger Mainnet
- Solana Mainnet
- Stellar Mainnet

Android is the first delivery client. The browser extension, web wallet and iOS client follow the shared wallet-core architecture. A network is not "supported" until its user-facing balance, receive, send, signature, broadcast, confirmation, history, backup/recovery and Shield integration have passed tests on that network.

## Current implementation snapshot

The active development branch currently contains:
- Local EVM wallet creation and BIP-39 phrase import.
- Password-encrypted vault storage and Android SecureStore persistence.
- Offline recovery phrase backup preparation / verification and persistent backup status.
- Ethereum Mainnet read-only native ETH balance lookup. The mobile app defaults to chain ID 1 and does not expose a test network. Reads query three public mainnet RPC services and require at least two to agree on chain identity, a common pinned block hash, and the balance at that exact block; this is a best-effort consistency check, not a production SLA.
- Initial EVM / TRC-20 / Solana authorization parsing and a limited official-token registry.
- Foreground incoming Ethereum ERC-20 transfer scanning.

It does **not** yet contain:
- A production-ready, fully reviewed EVM private-key signing and mainnet transaction send pipeline.
- Complete ERC-20 / NFT balance discovery, pricing, asset list, receive QR, transaction history and reliable confirmation/reorg handling.
- A complete EVM / BNB / TRON / Solana / Bitcoin mainnet transaction implementation.
- Contracted production RPC capacity, tested failover, uptime monitoring, alerting and support commitments for all mainnets.
- Full DApp connection and signing integrations.
- Full mainnet Shield advisory-only warning integration at the actual signing boundary. The user must retain final confirm/sign/send control at every risk level; NOVA Shield must never automatically block, cancel or disable a user-authorized action.
- Independent security assessment or commercial release approval.

Therefore, this branch is not yet safe for real funds. Do not fund it or use it for customer testing.

## Mainnet-only customer experience

The production customer build must:
- Default to real mainnet networks for every supported chain.
- Never expose testnet as an ordinary customer network or describe testnet transactions as production acceptance.
- Never display mock balances, fabricated transaction confirmations, or simulated success as real chain data.
- Show the exact chain, network, address, asset contract / mint, amount, decimal precision, recipient, fee, nonce / UTXO effects and transaction status before signing where applicable.
- Reject technically invalid transactions, verified network-identity mismatches and malformed RPC responses before signing. These are wallet correctness checks, not Shield risk vetoes. An unknown contract, incomplete metadata or undecoded instruction alone receives an R1 advisory and must not disable the user's confirm / sign / send / broadcast controls.
- Clearly label any unsupported chain or action as unavailable rather than pretending it works.

The current development preview remains clearly marked as a preview and must tell users not to send real assets to it. The product goal is mainnet-only; the temporary preview warning is a safety boundary, not a change to the agreed commercial target.

## Non-custodial security requirements

- Generate and derive wallet secrets locally from cryptographically secure entropy using documented derivation standards.
- Keep plaintext recovery phrases, private keys and passwords out of NOVA servers, logs, telemetry, crash reports, clipboard history and analytics.
- Use platform-backed secure storage where available and document the limits of the chosen platform. Password-based encryption must use a reviewed KDF and parameter policy.
- Require an explicit recovery phrase backup and recovery exercise; never silently claim a phrase is backed up.
- Provide clear lock, timeout, biometric unlock policy (as an additional local gate, not a replacement for the recovery secret), encrypted local storage and safe account deletion.
- Review memory exposure, screenshots / screen recording, clipboard use, app-switcher previews, backups, device compromise and root / jailbreak threat assumptions.
- Ensure every signing method uses the same audited wallet-core boundary; no server or third-party service may sign for the user.

## Mainnet transaction requirements

For each chain:
- Validate the intended mainnet identity from independent chain properties (for example, chain ID / genesis identity) and verify the RPC endpoint response.
- Use at least two independent RPC providers or a reviewed fallback design for critical reads and broadcasts; avoid silently changing networks.
- Decode and render the full transaction intent before the user signs.
- Calculate and display network fees and any token / protocol fees; protect against stale or manipulated fee quotes.
- Handle nonce conflicts, replacement, dropped transactions, reorgs, partial failures, retries and idempotency.
- Verify broadcast responses and independently query the transaction from the intended mainnet.
- Persist transaction metadata safely without storing private signing material.
- Test address validation, token decimals, dust / UTXO behavior, memo / tag requirements, chain-specific account rent or resource rules, and edge cases for each supported chain.
- Keep unknown, malformed, unsupported or incompletely simulated operations explicitly labeled unknown and show the exact undecoded fields. NOVA Shield must not block, cancel or disable user-authorized receive, payment, transfer, signing or broadcast because of a risk score or missing risk intelligence. The wallet may still reject a structurally invalid transaction or a verified wrong-network transaction for protocol correctness; that decision must not be attributed to Shield.

## NOVA Shield release integration

The Shield must assess the exact transaction at every real signing path, not just provide a separate manual inspection page. Its output is advisory only and must never become a signing or broadcast gate:
- Token identity must be based on chain + issuer-published contract / mint address.
- Authorization checks must cover supported EVM, TRON and Solana permissions and the Bitcoin-specific transaction risks applicable to the implemented features.
- Token counterfeit, phishing, spender / delegate risk, approval changes and malicious contract / program warnings must be shown before signing.
- An unknown/unverified contract alone receives an ordinary R1 notice. Missing metadata, unknown identity and incomplete decoding default to R1; only separate concrete risk evidence may raise it to R2/R3. All three levels preserve the user's ability to continue. Shield must not block, cancel, freeze, reject, disable, rewrite or intercept a user-authorized action.
- Distinguish evidence, confidence and unknown information. DEX price / liquidity / logo are not proof of official token identity.

## Verification strategy: engineering tests versus real-money acceptance

Engineering tests and real-money acceptance serve different purposes:
- Unit, property, fuzz, regression and CI tests may use deterministic fixtures, mocks and local simulations. They must not generate uncontrolled value transfers.
- Mainnet integration tests and final customer acceptance must use real mainnet state and real mainnet transactions. They must not use testnet faucets or simulated transactions as substitutes.
- Real-money tests begin only after key management, signing, Shield preflight, recovery, RPC validation, threat model and independent security review have passed.
- Start with project-controlled wallets and tiny, capped amounts. Use a separate test wallet with no unrelated assets, verify the recipient and amount independently, and document success and failure cases before increasing exposure.
- Do not ask external customers to place funds into an unreleased build. Start customer beta only after a signed release decision, support process and incident response plan exist.

## Commercial release checklist

- [ ] Complete threat model, architecture decisions and data-flow review.
- [ ] Complete cryptographic and platform key-storage review.
- [ ] Complete physical Android-device backup, restore, lock and recovery acceptance.
- [ ] Complete mainnet balances, receive addresses / QR and transaction history for each advertised chain.
- [ ] Complete mainnet signing, fee estimation, transaction preview, broadcast, confirmation and recovery for each advertised chain.
- [ ] Integrate NOVA Shield with every production signing flow and prove with tests that R1/R2/R3 never disable the user's final action or mutate transaction bytes.
- [ ] Complete RPC failover, monitoring, rate limiting and incident runbooks.
- [ ] Complete automated test, fuzz / negative test and regression suites.
- [ ] Complete independent security audit and penetration test; resolve critical and high findings.
- [ ] Complete mainnet real-transaction acceptance with capped project-controlled funds on each advertised chain.
- [ ] Complete release signing, reproducible artifact, dependency / SBOM and update / rollback process.
- [ ] Complete privacy notice, terms, customer support, vulnerability disclosure and jurisdiction-specific legal review.
- [ ] Sign off the production release gate. Until this checklist is complete, the app remains a development preview and must not accept customer funds.
