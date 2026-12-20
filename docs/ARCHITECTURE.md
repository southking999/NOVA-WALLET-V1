# NOVA Wallet Architecture

## Commercial product contract

NOVA is being built as a non-custodial commercial wallet for real mainnet assets. Every customer-facing chain, account, balance, fee quote, transaction and confirmation must refer to a verified production mainnet.

Required V1 mainnet targets:
- Ethereum Mainnet (EVM)
- BNB Smart Chain Mainnet (EVM)
- TRON Mainnet
- Solana Mainnet
- Bitcoin Mainnet

No test network, faucet asset, demo balance, simulated transaction or fabricated confirmation may be exposed as a working NOVA customer feature. An unfinished chain or action must be visibly unavailable and must not be described as supported.

## Monorepo boundaries

- `packages/wallet-core`: chain-neutral wallet domain, key derivation, local signing boundary, transaction validation, network identity and chain adapters.
- `apps/mobile`: Android-first mobile client, followed by iOS.
- `apps/web`: web wallet client.
- `apps/extension`: browser extension with a production DApp provider boundary.
- Future server infrastructure may provide public chain reads, RPC routing, risk intelligence and notification delivery, but must never receive recovery phrases or private keys.

## Network trust and RPC reliability

Every chain adapter must:
- Pin the expected mainnet identity (EVM chain ID, Solana genesis identity, Bitcoin network / genesis identity, and TRON mainnet network identity).
- Validate the RPC endpoint identity before accepting reads or broadcasts.
- For critical operations, use at least two independent production RPC providers or a reviewed self-hosted node / gateway strategy. The current Android Ethereum read-only path queries three public mainnet RPC services and requires a 2-of-3 quorum on chain ID, a common pinned block hash, and the account balance. These public endpoints are best-effort and do not constitute a commercial SLA; production must use contracted capacity or independently operated infrastructure with monitoring, failover drills, and incident support.
- Fail closed on chain mismatch, inconsistent critical response, stale data, malformed JSON-RPC response, provider outage or unavailable transaction preflight.
- Never silently fall back to a different chain or network.
- Keep provider selection and failover observable for diagnostics without exposing user secrets.

Free shared public RPC endpoints are not considered an acceptable production reliability commitment by themselves. Production RPC providers, rate limits, failover, monitoring and support commitments must be selected and verified before release.

## Key custody and signing

The client owns secrets and local signing. The server may relay already-signed transactions and serve public chain data, but must never be given a seed phrase or private key. All clients must use the same reviewed signing boundary. Unknown or undecodable transaction payloads must never be labelled safe.

## Transaction lifecycle

For every supported mainnet chain, the wallet must implement:
1. Read and verify the active mainnet account state.
2. Construct the exact chain-native transaction.
3. Calculate fees and resource costs from fresh mainnet data.
4. Decode and display recipient, asset, amount, network, fee and execution effects.
5. Run Shield and chain-specific preflight checks.
6. Obtain explicit local user authorization and sign locally.
7. Broadcast the signed transaction to the correct mainnet.
8. Independently verify the transaction hash, inclusion, confirmation and final status.
9. Store reliable transaction history and recover gracefully from dropped, replaced, failed or reorganized transactions.

A screen that only derives an address, queries a balance or parses pasted transaction data does not constitute a completed wallet.

## Current verified implementation boundaries

- Android EVM wallet creation / import and local encrypted vault onboarding exist.
- Ethereum Mainnet is the only EVM network configured in the current mobile wallet core; the read-only RPC path verifies chain ID 1.
- The current Ethereum read path uses one shared public RPC endpoint and is not a production-grade provider redundancy strategy.
- Mainnet transaction construction, fee estimation, local signing, broadcast, confirmation and complete transaction history are not yet implemented.
- BNB, TRON, Solana and Bitcoin have not yet been completed as mainnet wallet adapters.
- Existing TRON / Solana Shield parsers and token identity checks do not mean those networks have working wallet operations.
- Web and extension clients remain previews and are not yet commercial mainnet wallets.

See [MAINNET_COMMERCIAL_RELEASE.md](./MAINNET_COMMERCIAL_RELEASE.md) for the binding delivery and acceptance checklist.
