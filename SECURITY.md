# Security Policy

## Scope and current status

NOVA is under active development. The current Android preview includes local EVM wallet creation / import, a password-encrypted recovery phrase vault, Android SecureStore persistence of the encrypted envelope, selected multi-chain authorization parsers, an issuer-backed token authenticity registry and a foreground Ethereum ERC-20 receipt monitor. It is not independently audited and is not safe for real funds. Do not use a development build to hold, receive or transfer real assets.

## Mainnet commercial release rule

The commercial customer release is mainnet-first and must operate with real assets on every network it advertises. A testnet-only wallet, mocked balance, simulated transaction or unverified success is not an acceptable commercial release. Current development builds are not authorized for real funds: Ethereum Mainnet is currently read-only, while transaction signing and broadcasting remain unimplemented.

No customer-fund or public beta release until the mainnet commercial release checklist in `docs/MAINNET_COMMERCIAL_RELEASE.md` is complete, including threat modeling, physical-device recovery tests, full transaction-path security checks, independent review and capped mainnet acceptance tests.

## Non-negotiable principles

- Recovery phrases and private keys remain on the user's device.
- Browser storage may contain only a versioned AES-256-GCM encrypted envelope; Android SecureStore may contain only the same encrypted envelope plus non-secret backup-status metadata.
- Wallet generation and recovery-phrase decryption / display must be local-only operations.
- The backup UI must ask users to enable Android airplane mode and disable Wi-Fi / hotspot before revealing the phrase; it must not claim that it verifies the OS radio state.
- Airplane mode is an extra precaution, not proof that no data can leave the device. It does not protect against malware, screen capture, a compromised operating system, or radios manually re-enabled by the user.
- Backup is not confirmed until the user acknowledges offline backup and verifies the complete phrase in order. Imported wallets default to not confirmed until the same flow succeeds.
- A missing or unreadable backup-status value must never be treated as confirmed.
- The wallet password and plaintext recovery phrase must never be transmitted or written to application logs.
- JavaScript strings cannot be reliably zeroized. This limitation must be considered in threat modeling.
- Signing requests must be decoded and shown to the user before approval.
- Unknown contract identity, missing metadata and incomplete Shield decoding default to an ordinary R1 advisory; they must never be described as safe or malicious solely because data is missing. Shield never blocks, cancels, freezes, rejects, disables or alters a user-authorized receive, payment, transfer, signing or broadcast. Separate protocol-correctness checks may reject malformed transaction serialization or a verified wrong-network transaction, but must not be implemented as Shield risk vetoes.
- Chain, network, contract / mint, spender, recipient, value and fees must be explicit where applicable.
- Current authorization parsers support selected EVM ERC-20 / NFT calls, selected TRC-20 allowance calls, and selected Solana SPL Token / Token-2022 delegate and authority instructions.
- The issuer registry is curated from issuer-controlled sources. Its initial seed contains Tether USDT on Ethereum, TRON and Solana; it is not a universal registry of every token.
- Token name, Symbol, Logo, DEX listing, liquidity and price are untrusted metadata / market evidence. Only a network + issuer-published contract or Mint identity can match an official asset.
- Exact logo SHA-256 comparison detects byte-identical images only. Re-encoded, resized or otherwise modified logos may evade exact-hash matching.
- A live-verified result requires a fresh matching public-RPC snapshot. RPC errors, stale data, missing contract code, mismatching decimals / program owner or unknown issuer records must remain pending, unknown or mismatched; never show a green result for unavailable data.
- DEX market data is not an authenticity oracle and must never promote a token to official status.
- The scheduled issuer source check runs every six hours and flags address-page changes for human review; it does not silently rewrite the registry.
- Automatic receipt scanning currently covers Ethereum ERC-20 only, while the Android app is running in the foreground. It is not a guarantee of OS-level push notifications or background execution. TRON / Solana automatic receipt scanning requires their wallet accounts to be connected.
- Unsupported Token-2022 extensions and other Solana programs remain unknown. The parsers are not a substitute for a complete transaction decoder or simulation.
- No production release without threat modeling, automated security tests, recovery testing, mainnet transaction acceptance and independent review.
- Mainnet support is not complete merely because an RPC read or address derivation works. Each chain must support validated mainnet identity, balance / receive, transaction preview, local signing, broadcast, confirmation and Shield checks before being advertised as supported.
- Unit and regression tests may use controlled mocks / fixtures. Mainnet transaction acceptance must use real mainnet state and capped project-controlled funds only after all prior security gates pass; do not invite customers to fund an unreleased build.

## Reporting

Do not publish exploitable vulnerabilities in public issues. Report them privately to the repository owner and include reproduction steps without real secrets or funds.
