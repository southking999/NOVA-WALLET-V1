# NOVA Trust Core Rust Crypto Adapter

This crate is the first executable Trust Wallet Core integration pilot for NOVA.

- It uses the exact pinned Trust Wallet Core tw_keypair Rust crate from the repository submodule.
- It consumes Zeroizing<Vec<u8>> key buffers into Trust Core's ZeroizeOnDrop private-key object.
- It exposes public-key and signing operations only; there is no private-key export method.
- It provides secp256k1 recoverable signatures, Ethereum/BNB/TRON v normalization, the 65-byte recoverable signature format consumed by Trust Core's XRP TransactionCompiler, Ed25519 for Solana/Stellar, and a distinct Schnorr API.
- Tests include a Trust Wallet Core secp256k1 vector and RFC 8032 Ed25519 vectors.

Scope limits: this is a leaf-key cryptographic adapter only. It does not derive BIP-39/BIP-32 accounts, encrypt/store the recovery phrase, construct or validate transaction payloads, estimate fees, broadcast, sync history, or integrate into Gemstone's current ChainTransactionSigner. The Bitcoin helper returns only compact r||s as an intermediate; it does not yet serialize the DER signature plus SIGHASH suffix or build a transaction. Those are separate next-stage tasks. Do not call this a complete Trust Core wallet kernel.
