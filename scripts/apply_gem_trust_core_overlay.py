#!/usr/bin/env python3
"""Apply the NOVA Trust Wallet Core signer overlay to the exact pinned Gem source.

The overlay is intentionally narrow: it replaces Gem's common secp256k1 and
Ed25519 private-key/signature implementation with the NOVA adapter backed by
the pinned Trust Wallet Core tw_keypair Rust crate. Transaction serialization,
chain metadata, fee models and public-key recovery remain in Gem.
"""
from __future__ import annotations

import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
GEM = ROOT / "third_party" / "gem-wallet"
EXPECTED_GEM_COMMIT = "49603a31d38a5139ff5a8937c464f7bfb4a7d6f9"

EXPECTED_BLOBS = {
    "core/crates/signer/Cargo.toml": "9770a9ade59aaf5c065b56c5ab0f1bee736e808c",
    "core/crates/signer/src/secp256k1.rs": "6dfe22406c1888f05ddc0f26e7ef940901be4277",
    "core/crates/signer/src/ed25519.rs": "f46904a505b80b3b50f28fa442919cedb177cf97",
    "core/crates/gem_solana/src/provider/transaction_mapper.rs": "bc672fe2827259bb9d1c8bc9c88723dd74be2750",
    "core/crates/gem_bitcoin/Cargo.toml": "7753e3dfc7b1b0bce980b3cbecba2754ed9a2bbc",
    "core/crates/gem_bitcoin/src/signer/transaction.rs": "c91b5a0b06c1706099388c0ad8e45041e6e4ed85",
    "core/gemstone/src/services/chain/rules.rs": "e0dbd913dcd595ecf4c0c09db406b7897ee347fa",
    "core/gemstone/src/services/chain/mod.rs": "7544fd65ed085a9c7bc8648b36527fcdaba7b208",
}


def fail(message: str) -> None:
    print(f"FAIL: {message}", file=sys.stderr)
    raise SystemExit(1)


def git(*args: str, cwd: Path = ROOT) -> str:
    try:
        return subprocess.check_output(
            ["git", *args], cwd=cwd, text=True, stderr=subprocess.STDOUT
        ).strip()
    except subprocess.CalledProcessError as exc:
        fail(f"Git command failed: {' '.join(args)}\n{exc.output}")
        raise AssertionError("unreachable")


def replace_once(source: str, old: str, new: str, label: str) -> str:
    count = source.count(old)
    if count != 1:
        fail(f"Expected one exact source anchor for {label}, found {count}")
    return source.replace(old, new, 1)


def write_text(path: Path, source: str) -> None:
    path.write_text(source, encoding="utf-8", newline="\n")


def verify_pins() -> None:
    if not GEM.is_dir():
        fail("Gem Wallet submodule is missing; initialize recursive submodules first")
    actual_commit = git("-C", str(GEM), "rev-parse", "HEAD")
    if actual_commit != EXPECTED_GEM_COMMIT:
        fail(
            "Gem Wallet source revision changed. Review the upstream diff and "
            f"refresh this overlay deliberately. Expected {EXPECTED_GEM_COMMIT}, got {actual_commit}"
        )

    for relative, expected_blob in EXPECTED_BLOBS.items():
        path = GEM / relative
        if not path.is_file():
            fail(f"Expected Gem signer source is missing: {relative}")
        actual_blob = git("hash-object", str(path))
        if actual_blob != expected_blob:
            text = path.read_text(encoding="utf-8")
            if relative.endswith("Cargo.toml") and "nova-trust-core" in text:
                continue
            if "TrustCorePrivateKey" in text:
                continue
            if "NOVA_V1_CHAIN_PROFILE" in text:
                continue
            if (
                relative.endswith("transaction_mapper.rs")
                and "(failed.transaction_type.clone(), failed.state," in text
            ):
                continue
            fail(
                f"Gem signer source changed at {relative}. "
                f"Expected blob {expected_blob}, got {actual_blob}; do not patch blindly."
            )


def apply_cargo_overlay() -> None:
    path = GEM / "core/crates/signer/Cargo.toml"
    source = path.read_text(encoding="utf-8")
    if "nova-trust-core" in source:
        return
    # Keep ed25519-dalek for Gem's legacy keypair import/export validation
    # helpers (private_key/chain.rs and private_key/encoding.rs). Production
    # Ed25519 signing and public-key derivation are routed through Trust Core.
    source = replace_once(
        source,
        'primitives = { path = "../primitives" }\n',
        'primitives = { path = "../primitives" }\n'
        'nova-trust-core = { path = "../../../../../packages/nova-trust-core" }\n',
        "add NOVA Trust Core signer adapter dependency",
    )
    write_text(path, source)


def apply_secp256k1_overlay() -> None:
    path = GEM / "core/crates/signer/src/secp256k1.rs"
    source = path.read_text(encoding="utf-8")

    source = replace_once(
        source,
        "use gem_crypto::random;\n",
        "use gem_crypto::random;\n"
        "use nova_trust_core::{KeyCurve, PublicKeyEncoding, TrustCorePrivateKey};\n",
        "import NOVA Trust Core key object",
    )
    source = replace_once(
        source,
        "use secp256k1::{Message, PublicKey, SECP256K1, SecretKey};\n",
        "use secp256k1::{Message, PublicKey, SECP256K1};\n",
        "remove independent production SecretKey signer",
    )
    source = replace_once(
        source,
        "const MIN_SECRET_KEY_LENGTH: usize = 24;\n",
        "",
        "remove duplicate short-key policy constant",
    )

    old_sign = '''pub(crate) fn sign_digest(digest: &[u8], private_key: &[u8]) -> Result<(Vec<u8>, u8), SignerError> {
    let message = Message::from_digest_slice(digest).map_err(|_| SignerError::signing_error("Secp256k1 digest must be 32 bytes"))?;
    with_secret_key(
        private_key,
        || SignerError::signing_error("Invalid Secp256k1 private key"),
        |secret_key| {
            let (recovery_id, signature) = SECP256K1.sign_ecdsa_recoverable(&message, secret_key).serialize_compact();
            (signature.to_vec(), recovery_id.to_i32() as u8)
        },
    )
}'''
    new_sign = '''pub(crate) fn sign_digest(digest: &[u8], private_key: &[u8]) -> Result<(Vec<u8>, u8), SignerError> {
    if digest.len() != 32 {
        return Err(SignerError::signing_error("Secp256k1 digest must be 32 bytes"));
    }
    let key = trust_core_key(private_key, || {
        SignerError::signing_error("Invalid Secp256k1 private key")
    })?;
    let signature = key
        .sign_secp256k1_recoverable(digest)
        .map_err(|_| SignerError::signing_error("Secp256k1 signing failed"))?;
    Ok((signature[..64].to_vec(), signature[64]))
}'''
    source = replace_once(source, old_sign, new_sign, "route secp256k1 signing through Trust Core")

    source = replace_once(
        source,
        '''pub fn public_key_from_private(private_key: &[u8]) -> Result<Vec<u8>, SignerError> {
    with_secret_key(private_key, invalid_private_key, |secret_key| PublicKey::from_secret_key(SECP256K1, secret_key).serialize().to_vec())
}''',
        '''pub fn public_key_from_private(private_key: &[u8]) -> Result<Vec<u8>, SignerError> {
    trust_core_key(private_key, invalid_private_key)?
        .public_key(PublicKeyEncoding::Secp256k1Compressed)
        .map_err(|_| invalid_private_key())
}''',
        "route compressed secp256k1 public-key derivation through Trust Core",
    )
    source = replace_once(
        source,
        '''pub fn uncompressed_public_key_from_private(private_key: &[u8]) -> Result<Vec<u8>, SignerError> {
    with_secret_key(private_key, invalid_private_key, |secret_key| PublicKey::from_secret_key(SECP256K1, secret_key).serialize_uncompressed().to_vec())
}''',
        '''pub fn uncompressed_public_key_from_private(private_key: &[u8]) -> Result<Vec<u8>, SignerError> {
    trust_core_key(private_key, invalid_private_key)?
        .public_key(PublicKeyEncoding::Secp256k1Uncompressed)
        .map_err(|_| invalid_private_key())
}''',
        "route uncompressed secp256k1 public-key derivation through Trust Core",
    )
    source = replace_once(
        source,
        '''pub(crate) fn validate_private_key(private_key: &[u8]) -> Result<(), SignerError> {
    with_secret_key(private_key, || SignerError::invalid_input("Invalid secp256k1 private key"), |_| ())
}''',
        '''pub(crate) fn validate_private_key(private_key: &[u8]) -> Result<(), SignerError> {
    trust_core_key(private_key, || SignerError::invalid_input("Invalid secp256k1 private key"))
        .map(|_| ())
}''',
        "route secp256k1 private-key validation through Trust Core",
    )

    old_helpers = '''fn with_secret_key<T>(private_key: &[u8], error: impl FnOnce() -> SignerError, run: impl FnOnce(&SecretKey) -> T) -> Result<T, SignerError> {
    let mut secret_key = parse_secret_key(private_key).ok_or_else(error)?;
    let result = run(&secret_key);
    secret_key.non_secure_erase();
    Ok(result)
}

fn parse_secret_key(private_key: &[u8]) -> Option<SecretKey> {
    if !(MIN_SECRET_KEY_LENGTH..=SECRET_KEY_LENGTH).contains(&private_key.len()) {
        return None;
    }
    let mut padded = Zeroizing::new([0u8; SECRET_KEY_LENGTH]);
    padded[SECRET_KEY_LENGTH - private_key.len()..].copy_from_slice(private_key);
    SecretKey::from_slice(padded.as_slice()).ok()
}

'''
    new_helper = '''fn trust_core_key(
    private_key: &[u8],
    error: impl FnOnce() -> SignerError,
) -> Result<TrustCorePrivateKey, SignerError> {
    TrustCorePrivateKey::from_zeroizing_secret(
        Zeroizing::new(private_key.to_vec()),
        KeyCurve::Secp256k1,
    )
    .map_err(|_| error())
}

'''
    source = replace_once(source, old_helpers, new_helper, "remove duplicate secp256k1 private-key implementation")
    write_text(path, source)


def apply_solana_copy_lint_fix() -> None:
    """Remove one redundant clone on a Copy transaction state in pinned Gem."""
    relative = "core/crates/gem_solana/src/provider/transaction_mapper.rs"
    path = GEM / relative
    source = path.read_text(encoding="utf-8")
    if "(failed.transaction_type.clone(), failed.state," in source:
        return
    source = replace_once(
        source,
        "(failed.transaction_type.clone(), failed.state.clone(),",
        "(failed.transaction_type.clone(), failed.state,",
        "remove upstream clone-on-Copy for TransactionState",
    )
    write_text(path, source)


def apply_ed25519_overlay() -> None:
    path = GEM / "core/crates/signer/src/ed25519.rs"
    source = path.read_text(encoding="utf-8")
    if "TrustCorePrivateKey" in source:
        return
    replacement = '''use nova_trust_core::{KeyCurve, PublicKeyEncoding, TrustCorePrivateKey};
use zeroize::Zeroizing;

use primitives::SignerError;

/// Byte value representing the Ed25519 scheme in on-chain serialization formats.
pub const ED25519_KEY_TYPE: u8 = 0;
pub const ED25519_PUBLIC_KEY_LENGTH: usize = 32;
pub const ED25519_SIGNATURE_LENGTH: usize = 64;

/// A Trust Core key object with public-only Debug output.
pub struct Ed25519KeyPair {
    signing_key: TrustCorePrivateKey,
    pub public_key_bytes: [u8; ED25519_PUBLIC_KEY_LENGTH],
}

impl std::fmt::Debug for Ed25519KeyPair {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        formatter
            .debug_struct("Ed25519KeyPair")
            .field("public_key_bytes", &self.public_key_bytes)
            .finish()
    }
}

impl Ed25519KeyPair {
    pub fn from_private_key(private_key: &[u8]) -> Result<Self, SignerError> {
        if private_key.len() != 32 {
            return Err(SignerError::invalid_input("Invalid Ed25519 private key length"));
        }
        let signing_key = TrustCorePrivateKey::from_zeroizing_secret(
            Zeroizing::new(private_key.to_vec()),
            KeyCurve::Ed25519,
        )
        .map_err(|_| SignerError::invalid_input("Invalid Ed25519 private key"))?;
        let public_key = signing_key
            .public_key(PublicKeyEncoding::Ed25519)
            .map_err(|_| SignerError::invalid_input("Invalid Ed25519 public key"))?;
        let public_key_bytes = public_key
            .try_into()
            .map_err(|_| SignerError::invalid_input("Invalid Ed25519 public key length"))?;
        Ok(Self {
            public_key_bytes,
            signing_key,
        })
    }

    /// A successfully constructed Ed25519 key object always has the matching
    /// curve and a validated 32-byte seed; Trust Core signing is infallible for
    /// an arbitrary message under those preconditions.
    pub fn sign(&self, digest: &[u8]) -> [u8; ED25519_SIGNATURE_LENGTH] {
        self.signing_key
            .sign_ed25519(digest)
            .expect("validated Trust Core Ed25519 key must sign arbitrary messages")
            .try_into()
            .expect("Trust Core Ed25519 signatures are exactly 64 bytes")
    }
}
'''
    write_text(path, replacement)



def apply_bitcoin_trust_core_overlay() -> None:
    """Route Bitcoin UTXO ECDSA signing through the opaque Trust Core key object."""
    cargo = GEM / "core/crates/gem_bitcoin/Cargo.toml"
    cargo_source = cargo.read_text(encoding="utf-8")
    if "nova-trust-core" not in cargo_source:
        cargo_source = replace_once(
            cargo_source,
            'signer = ["dep:bech32", "dep:bitcoin", "dep:gem_encoding", "dep:gem_hash"]',
            'signer = ["dep:bech32", "dep:bitcoin", "dep:gem_encoding", "dep:gem_hash", "dep:nova-trust-core", "dep:zeroize"]',
            "enable Trust Core for Bitcoin signer",
        )
        cargo_source = replace_once(
            cargo_source,
            'bitcoin = { workspace = true, optional = true }\n',
            'bitcoin = { workspace = true, optional = true }\n'
            'nova-trust-core = { path = "../../../../../packages/nova-trust-core", optional = true }\n'
            'zeroize = { workspace = true, optional = true }\n',
            "add Bitcoin Trust Core adapter dependencies",
        )
        write_text(cargo, cargo_source)

    path = GEM / "core/crates/gem_bitcoin/src/signer/transaction.rs"
    source = path.read_text(encoding="utf-8")
    if "NOVA_TRUST_CORE_BITCOIN_SIGNER" in source:
        return

    source = replace_once(
        source,
        'use primitives::{BitcoinChain, SignerError};\n',
        'use primitives::{BitcoinChain, SignerError};\n'
        'use nova_trust_core::{KeyCurve, PublicKeyEncoding, TrustCorePrivateKey};\n'
        'use zeroize::Zeroizing;\n',
        "import Trust Core Bitcoin key object",
    )
    source = replace_once(
        source,
        '''pub struct PlanSigningKey {
    secret_key: ZeroizedSecretKey,
    public_key: PublicKey,
}''',
        '''// NOVA_TRUST_CORE_BITCOIN_SIGNER
pub struct PlanSigningKey {
    // Legacy-only paths remain for non-NOVA chains such as Zcash/Bitcoin Cash.
    // Bitcoin, Litecoin and Dogecoin use only the opaque Trust Core key object.
    legacy_secret_key: Option<ZeroizedSecretKey>,
    trust_core_key: Option<TrustCorePrivateKey>,
    public_key: PublicKey,
}''',
        "store Bitcoin signing key as opaque Trust Core object",
    )
    source = replace_once(
        source,
        '''    pub fn new(chain: BitcoinChain, plan: &SpendPlan, private_key: &[u8]) -> Result<Self, SignerError> {
        let secret_key = ZeroizedSecretKey(SecretKey::from_slice(private_key).map_err(|_| SignerError::invalid_input(format!("invalid {} private key", chain.get_chain())))?);
        let public_key = PublicKey::new(Secp256k1PublicKey::from_secret_key(&Secp256k1::signing_only(), &secret_key.0));
        validate_chain_input_types(chain, plan)?;
        validate_public_key(chain, plan, &public_key)?;
        validate_plan_amounts(chain, plan)?;
        Ok(Self { secret_key, public_key })
    }

    pub fn secret_key(&self) -> &SecretKey {
        &self.secret_key.0
    }''',
        '''    pub fn new(chain: BitcoinChain, plan: &SpendPlan, private_key: &[u8]) -> Result<Self, SignerError> {
        let (legacy_secret_key, trust_core_key, public_key) = match chain {
            BitcoinChain::Bitcoin | BitcoinChain::Litecoin | BitcoinChain::Doge | BitcoinChain::Dash => {
                let key = TrustCorePrivateKey::from_zeroizing_secret(
                    Zeroizing::new(private_key.to_vec()),
                    KeyCurve::Secp256k1,
                )
                .map_err(|_| SignerError::invalid_input(format!("invalid {} private key", chain.get_chain())))?;
                let public_bytes = key
                    .public_key(PublicKeyEncoding::Secp256k1Compressed)
                    .map_err(|_| SignerError::invalid_input(format!("invalid {} public key", chain.get_chain())))?;
                let secp_public = Secp256k1PublicKey::from_slice(&public_bytes)
                    .map_err(|_| SignerError::invalid_input(format!("invalid {} public key", chain.get_chain())))?;
                (None, Some(key), PublicKey::new(secp_public))
            }
            BitcoinChain::BitcoinCash | BitcoinChain::Zcash => {
                let secret = ZeroizedSecretKey(SecretKey::from_slice(private_key).map_err(|_| SignerError::invalid_input(format!("invalid {} private key", chain.get_chain())))?);
                let public = PublicKey::new(Secp256k1PublicKey::from_secret_key(&Secp256k1::signing_only(), &secret.0));
                (Some(secret), None, public)
            }
        };
        validate_chain_input_types(chain, plan)?;
        validate_public_key(chain, plan, &public_key)?;
        validate_plan_amounts(chain, plan)?;
        Ok(Self { legacy_secret_key, trust_core_key, public_key })
    }

    pub fn secret_key(&self) -> &SecretKey {
        &self.legacy_secret_key.as_ref().expect("legacy secret key is only available for non-NOVA Bitcoin-family chains").0
    }

    pub fn trust_core_key(&self) -> &TrustCorePrivateKey {
        self.trust_core_key.as_ref().expect("Trust Core key is only available for NOVA Bitcoin-family chains")
    }''',
        "construct Trust Core key for Bitcoin-family signer",
    )
    source = replace_once(
        source,
        '''    let key = PlanSigningKey::new(chain, plan, private_key)?;
    let secp = Secp256k1::signing_only();

    let transaction = match chain {
        BitcoinChain::BitcoinCash => sign_bitcoin_cash(plan, key.secret_key(), key.public_key(), &secp)?,
        BitcoinChain::Bitcoin | BitcoinChain::Litecoin | BitcoinChain::Doge | BitcoinChain::Dash => sign_standard(plan, key.secret_key(), key.public_key(), &secp)?,
        BitcoinChain::Zcash => return SignerError::invalid_input_err("Zcash transactions are signed by gem_zcash"),
    };''',
        '''    let key = PlanSigningKey::new(chain, plan, private_key)?;

    let transaction = match chain {
        BitcoinChain::BitcoinCash => sign_bitcoin_cash(plan, key.secret_key(), key.public_key(), &Secp256k1::signing_only())?,
        BitcoinChain::Bitcoin | BitcoinChain::Litecoin | BitcoinChain::Doge | BitcoinChain::Dash => sign_standard(plan, key.trust_core_key(), key.public_key())?,
        BitcoinChain::Zcash => return SignerError::invalid_input_err("Zcash transactions are signed by gem_zcash"),
    };''',
        "route Bitcoin UTXO signing through Trust Core",
    )
    source = replace_once(
        source,
        '''fn sign_standard<C: Signing>(plan: &SpendPlan, secret_key: &SecretKey, public_key: &PublicKey, secp: &Secp256k1<C>) -> Result<Transaction, SignerError> {''',
        '''fn sign_standard(plan: &SpendPlan, signing_key: &TrustCorePrivateKey, public_key: &PublicKey) -> Result<Transaction, SignerError> {''',
        "remove raw secret from standard Bitcoin signer",
    )
    old_signature_call = 'der_signature(secp, secret_key, Message::from(sighash), EcdsaSighashType::All.to_u32() as u8)'
    if source.count(old_signature_call) != 2:
        fail(f"Expected two standard Bitcoin signature call sites, found {source.count(old_signature_call)}")
    source = source.replace(
        old_signature_call,
        'der_signature_trust_core(signing_key, Message::from(sighash), EcdsaSighashType::All.to_u32() as u8)?',
    )
    source = replace_once(
        source,
        '''pub fn der_signature<C: Signing>(secp: &Secp256k1<C>, secret_key: &SecretKey, message: Message, sighash_byte: u8) -> Vec<u8> {
    let signature = secp.sign_ecdsa(&message, secret_key);
    let mut bytes = signature.serialize_der().to_vec();
    bytes.push(sighash_byte);
    bytes
}''',
        '''/// Build a Bitcoin DER+sighash signature using the opaque Trust Core key.
pub fn der_signature_trust_core(key: &TrustCorePrivateKey, message: Message, sighash_byte: u8) -> Result<Vec<u8>, SignerError> {
    let recoverable = key
        .sign_secp256k1_recoverable(message.as_ref())
        .map_err(|_| SignerError::signing_error("Trust Core Bitcoin signature failed"))?;
    let signature = bitcoin::secp256k1::ecdsa::Signature::from_compact(&recoverable[..64])
        .map_err(|_| SignerError::signing_error("Trust Core returned an invalid Bitcoin signature"))?;
    let mut bytes = signature.serialize_der().to_vec();
    bytes.push(sighash_byte);
    Ok(bytes)
}

/// Legacy helper retained for non-NOVA Bitcoin-family transaction consumers.
pub fn der_signature<C: Signing>(secp: &Secp256k1<C>, secret_key: &SecretKey, message: Message, sighash_byte: u8) -> Vec<u8> {
    let signature = secp.sign_ecdsa(&message, secret_key);
    let mut bytes = signature.serialize_der().to_vec();
    bytes.push(sighash_byte);
    bytes
}''',
        "add Trust Core Bitcoin DER signature conversion",
    )
    write_text(path, source)


def apply_nova_v1_chain_profile_overlay() -> None:
    """Expose and enforce NOVA's seven-chain profile in Gemstone chain selection."""
    rules_path = GEM / "core/gemstone/src/services/chain/rules.rs"
    source = rules_path.read_text(encoding="utf-8")
    if "NOVA_V1_CHAIN_PROFILE" not in source:
        source = replace_once(
            source,
            'use crate::services::collections::unique;\n',
            'use crate::services::collections::unique;\n\n'
            '// NOVA_V1_CHAIN_PROFILE: V1 ships exactly these seven mainnet families.\n'
            'const NOVA_V1_CHAINS: [Chain; 7] = [\n'
            '    Chain::Bitcoin,\n'
            '    Chain::Ethereum,\n'
            '    Chain::SmartChain,\n'
            '    Chain::Tron,\n'
            '    Chain::Xrp,\n'
            '    Chain::Solana,\n'
            '    Chain::Stellar,\n'
            '];\n\n'
            'pub fn nova_v1_chains() -> Vec<Chain> {\n'
            '    NOVA_V1_CHAINS.to_vec()\n'
            '}\n\n'
            'pub fn filter_nova_v1_chains(chains: Vec<Chain>) -> Vec<Chain> {\n'
            '    chains.into_iter().filter(|chain| NOVA_V1_CHAINS.contains(chain)).collect()\n'
            '}\n',
            "declare the NOVA V1 seven-chain allowlist",
        )
        source = replace_once(
            source,
            '''pub fn chains_by_rank() -> Vec<Chain> {
    let mut chains = Chain::all();
    chains.sort_by_key(|chain| Reverse(AssetId::from_chain(*chain).default_rank()));
    chains
}''',
            '''pub fn chains_by_rank() -> Vec<Chain> {
    let mut chains = nova_v1_chains();
    chains.sort_by_key(|chain| Reverse(AssetId::from_chain(*chain).default_rank()));
    chains
}''',
            "restrict the default chain selector to NOVA V1 networks",
        )
        source = replace_once(
            source,
            '''pub fn wallet_chains_by_rank(wallet: &Wallet) -> Vec<Chain> {
    let mut chains = unique(wallet.accounts.iter().map(|account| account.chain));
    chains.sort_by_key(|chain| Reverse(AssetId::from_chain(*chain).default_rank()));
    chains
}''',
            '''pub fn wallet_chains_by_rank(wallet: &Wallet) -> Vec<Chain> {
    let mut chains = filter_nova_v1_chains(unique(wallet.accounts.iter().map(|account| account.chain)));
    chains.sort_by_key(|chain| Reverse(AssetId::from_chain(*chain).default_rank()));
    chains
}''',
            "restrict wallet chain filters to NOVA V1 networks",
        )
        source = replace_once(
            source,
            '''        let wallet = Wallet::mock_with_accounts(Account::mock_chains(&[Chain::Doge, Chain::Ethereum, Chain::Doge, Chain::Bitcoin], "address"));
        assert_eq!(wallet_chains_by_rank(&wallet), vec![Chain::Bitcoin, Chain::Ethereum, Chain::Doge]);''',
            '''        let wallet = Wallet::mock_with_accounts(Account::mock_chains(&[Chain::Doge, Chain::Ethereum, Chain::SmartChain, Chain::Bitcoin], "address"));
        let mut expected = vec![Chain::Bitcoin, Chain::Ethereum, Chain::SmartChain];
        expected.sort_by_key(|chain| Reverse(AssetId::from_chain(*chain).default_rank()));
        assert_eq!(wallet_chains_by_rank(&wallet), expected);''',
            "update wallet chain profile test",
        )
        source = replace_once(
            source,
            '''        assert_eq!(chains.len(), Chain::all().len());
        let ranks: Vec<i32> = chains.iter().map(|chain| AssetId::from_chain(*chain).default_rank()).collect();''',
            '''        assert_eq!(chains.len(), 7);
        let mut filtered = filter_nova_v1_chains(Chain::all());
        let mut expected = nova_v1_chains();
        filtered.sort();
        expected.sort();
        assert_eq!(filtered, expected);
        let ranks: Vec<i32> = chains.iter().map(|chain| AssetId::from_chain(*chain).default_rank()).collect();''',
            "assert the seven-chain profile",
        )
        write_text(rules_path, source)

    mod_path = GEM / "core/gemstone/src/services/chain/mod.rs"
    mod_source = mod_path.read_text(encoding="utf-8")
    if "nova_v1_supported_chains" not in mod_source:
        mod_source = replace_once(
            mod_source,
            '''#[uniffi::export]
pub fn chain_row(chain: Chain) -> GemChainRow {
    chain_row_with_standard(chain, None)
}''',
            '''// NOVA_V1_CHAIN_PROFILE: exported for native clients and automated profile checks.
#[uniffi::export]
pub fn nova_v1_supported_chains() -> Vec<Chain> {
    rules::nova_v1_chains()
}

#[uniffi::export]
pub fn chain_row(chain: Chain) -> GemChainRow {
    chain_row_with_standard(chain, None)
}''',
            "export NOVA V1 chain profile to Android and iOS",
        )
    old_rows = '        rules::matching_chains(chains.unwrap_or_else(rules::chains_by_rank), &query).into_iter().map(chain_row).collect()'
    new_rows = '        let offered = rules::filter_nova_v1_chains(chains.unwrap_or_else(rules::chains_by_rank));\n        rules::matching_chains(offered, &query).into_iter().map(chain_row).collect()'
    if old_rows in mod_source:
        mod_source = mod_source.replace(old_rows, new_rows, 1)
    elif new_rows not in mod_source:
        fail("Gem chain_rows insertion point is missing or ambiguous")
    write_text(mod_path, mod_source)


def apply_gemstone_key_session_overlay() -> None:
    """Create an on-device, one-wallet-unlock Trust Core key session from Gem's Vault."""
    cargo = GEM / "core/gemstone/Cargo.toml"
    cargo_source = cargo.read_text(encoding="utf-8")
    dependency_marker = "# NOVA_GEMSTONE_TRUST_CORE_KEY_SESSION"
    dependency = 'nova-trust-core = { path = "../../../../packages/nova-trust-core" } ' + dependency_marker
    if dependency_marker in cargo_source:
        if dependency not in cargo_source:
            fail("Gemstone Trust Core dependency marker has unexpected contents")
    else:
        cargo_source = replace_once(
            cargo_source,
            'gem_keystore = { path = "../crates/gem_keystore", features = ["v3"] }\n',
            'gem_keystore = { path = "../crates/gem_keystore", features = ["v3"] }\n'
            + dependency + '\n',
            "add Trust Core dependency to Gemstone",
        )
        write_text(cargo, cargo_source)

    path = GEM / "core/gemstone/src/keystore/keystore.rs"
    source = path.read_text(encoding="utf-8")
    if "NOVA_GEM_KEY_SESSION" not in source:
        source = replace_once(
            source,
            "use primitives::hex;\nuse std::path::PathBuf;\nuse std::sync::Arc;\n",
            "use primitives::hex;\n"
            "use std::collections::HashMap;\n"
            "use std::path::PathBuf;\n"
            "use std::sync::{Arc, Mutex};\n"
            "use nova_trust_core::{KeyCurve, PublicKeyEncoding, TrustCoreKeyHandle, TrustCoreKeySession};\n",
            "import local Trust Core session types",
        )
        session_types = r'''// NOVA_GEM_KEY_SESSION
const NOVA_V1_KEY_CHAINS: [Chain; 7] = [
    Chain::Bitcoin,
    Chain::Ethereum,
    Chain::SmartChain,
    Chain::Tron,
    Chain::Xrp,
    Chain::Solana,
    Chain::Stellar,
];

fn nova_curve_for_chain(chain: Chain) -> Result<KeyCurve, GemstoneError> {
    match chain {
        Chain::Bitcoin | Chain::Ethereum | Chain::SmartChain | Chain::Tron | Chain::Xrp => Ok(KeyCurve::Secp256k1),
        Chain::Solana | Chain::Stellar => Ok(KeyCurve::Ed25519),
        _ => Err(GemstoneError::from(format!("chain {chain} is not part of the NOVA V1 key profile"))),
    }
}

/// An on-device unlock session. Handles never cross UniFFI and private-key bytes
/// are consumed by Trust Core as zeroizing buffers before this object is returned.
#[derive(uniffi::Object)]
pub struct GemWalletKeySession {
    inner: Mutex<TrustCoreKeySession>,
    handles: HashMap<Chain, TrustCoreKeyHandle>,
}

impl GemWalletKeySession {
    pub(crate) fn with_key<T>(
        &self,
        chain: Chain,
        operation: impl FnOnce(&TrustCoreKeySession, TrustCoreKeyHandle) -> Result<T, GemstoneError>,
    ) -> Result<T, GemstoneError> {
        let session = self.inner.lock().map_err(|_| GemstoneError::from("Trust Core wallet key session is unavailable"))?;
        let handle = *self.handles.get(&chain).ok_or_else(|| GemstoneError::from(format!("no unlocked Trust Core key for {chain}")))?;
        operation(&session, handle)
    }
}

#[uniffi::export]
impl GemWalletKeySession {
    /// Clear all key objects and invalidate every handle in this unlock session.
    pub fn lock(&self) {
        let mut session = self.inner.lock().unwrap_or_else(std::sync::PoisonError::into_inner);
        session.lock();
    }

    pub fn is_unlocked(&self) -> bool {
        let session = self.inner.lock().unwrap_or_else(std::sync::PoisonError::into_inner);
        session.is_unlocked()
    }
}

impl Drop for GemWalletKeySession {
    fn drop(&mut self) {
        self.inner.get_mut().unwrap_or_else(std::sync::PoisonError::into_inner).lock();
    }
}

'''
        source = replace_once(
            source,
            "#[derive(uniffi::Object)]\npub struct GemKeystore {\n",
            session_types + "#[derive(uniffi::Object)]\npub struct GemKeystore {\n",
            "add local Trust Core wallet key session type",
        )
        unlock_method = r'''    /// Unlock the local encrypted Vault and transfer all requested V1 derived keys
    /// directly into Trust Core. No mnemonic or private key is returned to callers.
    pub fn unlock_key_session(
        &self,
        keystore_id: String,
        password: Vec<u8>,
        chains: Vec<Chain>,
    ) -> Result<Arc<GemWalletKeySession>, GemstoneError> {
        let password = Zeroizing::new(password);
        let mut requested = Vec::new();
        for chain in chains {
            if !NOVA_V1_KEY_CHAINS.contains(&chain) {
                return Err(GemstoneError::from(format!("chain {chain} is not part of the NOVA V1 key profile")));
            }
            if !requested.contains(&chain) {
                requested.push(chain);
            }
        }
        if requested.is_empty() {
            return Err(GemstoneError::from("at least one NOVA V1 chain is required to unlock a key session"));
        }

        let mut session = TrustCoreKeySession::new_unlocked();
        let mut handles = HashMap::with_capacity(requested.len());
        match self.inner.decrypt_mnemonic(&keystore_id, &password) {
            Ok(phrase) => {
                // Both the decrypted Vault phrase and its normalized copy contain
                // the complete recovery secret. Zeroize both on every exit path.
                let phrase = Zeroizing::new(phrase);
                let cleaned = Zeroizing::new(gem_keystore::Mnemonic::clean(phrase.as_str())?);
                for chain in requested {
                    let derived = derive_private_key_from_mnemonic(cleaned.as_str(), chain)?;
                    let handle = session
                        .insert_derived_key(derived, nova_curve_for_chain(chain)?)
                        .map_err(|error| GemstoneError::from(error.to_string()))?;
                    handles.insert(chain, handle);
                }
            }
            Err(KeystoreError::CorruptFile(message)) if message == "stored secret is not a mnemonic" => {
                if requested.len() != 1 {
                    return Err(GemstoneError::from("a single-chain private-key Vault can unlock only its selected chain"));
                }
                let chain = requested[0];
                let private_key = self.inner.decrypt_private_key(&keystore_id, &password)?;
                let handle = session
                    .insert_derived_key(private_key, nova_curve_for_chain(chain)?)
                    .map_err(|error| GemstoneError::from(error.to_string()))?;
                handles.insert(chain, handle);
            }
            Err(error) => return Err(error.into()),
        }

        Ok(Arc::new(GemWalletKeySession {
            inner: Mutex::new(session),
            handles,
        }))
    }

'''
        source = replace_once(
            source,
            "    pub fn create_store(&self, import: GemImportType, password: Vec<u8>) -> Result<GemStoredWallet, GemstoneError> {\n",
            unlock_method + "    pub fn create_store(&self, import: GemImportType, password: Vec<u8>) -> Result<GemStoredWallet, GemstoneError> {\n",
            "add Vault-to-Trust-Core unlock and derivation flow",
        )
        write_text(path, source)
    elif "unlock_key_session" not in source:
        fail("Gemstone key-session marker exists but unlock_key_session is missing")

    tests_path = GEM / "core/gemstone/src/keystore/keystore.rs"
    test_source = tests_path.read_text(encoding="utf-8")
    test_marker = "mod nova_trust_core_session_tests"
    if test_marker not in test_source:
        tests = r'''

#[cfg(test)]
mod nova_trust_core_session_tests {
    use super::*;
    use primitives::testkit::ABANDON_PHRASE;
    use primitives::testkit::temp_dir::TempDir;
    use signer::{Ed25519KeyPair, Signer};

    const PASSWORD: &[u8] = b"nova-fixed-vector-password";
    const DIGEST: [u8; 32] = [7u8; 32];
    const MESSAGE: &[u8] = b"NOVA V1 local key-session fixed mnemonic vector";

    fn all_v1_chains() -> Vec<Chain> {
        NOVA_V1_KEY_CHAINS.to_vec()
    }

    #[test]
    fn fixed_mnemonic_derives_seven_v1_addresses_and_signatures_inside_trust_core() {
        let dir = TempDir::new().unwrap();
        let keystore = GemKeystore::new(dir.path().to_string_lossy().to_string()).unwrap();
        let words = ABANDON_PHRASE.split_whitespace().map(ToString::to_string).collect();
        let stored = keystore
            .create_store(GemImportType::MulticoinPhrase { words, chains: all_v1_chains() }, PASSWORD.to_vec())
            .unwrap();

        let session = keystore.unlock_key_session(stored.keystore_id, PASSWORD.to_vec(), all_v1_chains()).unwrap();
        assert!(session.is_unlocked());

        let expected_addresses = [
            (Chain::Bitcoin, "bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu"),
            (Chain::Ethereum, "0x9858EfFD232B4033E47d90003D41EC34EcaEda94"),
            (Chain::SmartChain, "0x9858EfFD232B4033E47d90003D41EC34EcaEda94"),
            (Chain::Tron, "TUEZSdKsoDHQMeZwihtdoBiN46zxhGWYdH"),
            (Chain::Xrp, "rHsMGQEkVNJmpGWs8XUBoTBiAAbwxZN5v3"),
            (Chain::Solana, "HAgk14JpMQLgt6rVgv7cBQFJWFto5Dqxi472uT3DKpqk"),
            (Chain::Stellar, "GB3JDWCQJCWMJ3IILWIGDTQJJC5567PGVEVXSCVPEQOTDN64VJBDQBYX"),
        ];

        for (chain, expected_address) in expected_addresses {
            session.with_key(chain, |trust, handle| {
                let derived = derive_private_key_from_mnemonic(ABANDON_PHRASE, chain)?;
                let account = derive_account_from_private_key(&derived, chain)?;
                assert_eq!(account.address, expected_address, "fixed {chain} derivation vector");

                match nova_curve_for_chain(chain)? {
                    KeyCurve::Secp256k1 => {
                        let public_key = trust.public_key(handle, PublicKeyEncoding::Secp256k1Uncompressed)
                            .map_err(|error| GemstoneError::from(error.to_string()))?;
                        assert_eq!(public_key.len(), 65, "{chain} public key length");
                        let expected_signature = Signer::sign_ethereum_digest(&DIGEST, derived.as_slice())?;
                        let signature = trust.sign_ethereum_digest(handle, &DIGEST)
                            .map_err(|error| GemstoneError::from(error.to_string()))?;
                        assert_eq!(signature.as_slice(), expected_signature.as_slice(), "{chain} fixed secp256k1 signature vector");
                        let recovered = Signer::recover_ethereum_address(&DIGEST, &signature)?;
                        let evm_account = derive_account_from_private_key(&derived, Chain::Ethereum)?;
                        assert_eq!(recovered, evm_account.address, "{chain} recovered signer identity");
                    }
                    KeyCurve::Ed25519 => {
                        let public_key = trust.public_key(handle, PublicKeyEncoding::Ed25519)
                            .map_err(|error| GemstoneError::from(error.to_string()))?;
                        assert_eq!(public_key.len(), 32, "{chain} public key length");
                        let expected_key = Ed25519KeyPair::from_private_key(derived.as_slice())?;
                        assert_eq!(public_key.as_slice(), expected_key.public_key_bytes.as_slice());
                        let expected_signature = expected_key.sign(MESSAGE);
                        let signature = trust.sign_ed25519(handle, MESSAGE)
                            .map_err(|error| GemstoneError::from(error.to_string()))?;
                        assert_eq!(signature.as_slice(), expected_signature.as_slice(), "{chain} fixed Ed25519 signature vector");
                        assert_eq!(signature.len(), 64);
                    }
                    KeyCurve::Schnorr => unreachable!("the NOVA V1 chain profile does not use Schnorr keys"),
                }
                Ok(())
            }).unwrap();
        }

        session.lock();
        assert!(!session.is_unlocked());
        assert!(session.with_key(Chain::Ethereum, |trust, handle| {
            trust.public_key(handle, PublicKeyEncoding::Secp256k1Uncompressed)
                .map_err(|error| GemstoneError::from(error.to_string()))
                .map(|_| ())
        }).is_err(), "wallet lock invalidates old session handles");
    }

    #[test]
    fn vault_unlock_rejects_an_empty_or_non_v1_chain_selection() {
        let dir = TempDir::new().unwrap();
        let keystore = GemKeystore::new(dir.path().to_string_lossy().to_string()).unwrap();
        let words = ABANDON_PHRASE.split_whitespace().map(ToString::to_string).collect();
        let stored = keystore
            .create_store(GemImportType::MulticoinPhrase { words, chains: vec![Chain::Ethereum] }, PASSWORD.to_vec())
            .unwrap();

        assert!(keystore.unlock_key_session(stored.keystore_id.clone(), PASSWORD.to_vec(), vec![]).is_err());
        assert!(keystore.unlock_key_session(stored.keystore_id, PASSWORD.to_vec(), vec![Chain::Dogе]).is_err());
    }
}
'''
        # Replace a visually confusable character before writing the generated source.
        tests = tests.replace("Chain::Dogе", "Chain::Doge")
        test_source += tests
        write_text(tests_path, test_source)



def main() -> None:
    verify_pins()
    cargo_path = GEM / "core/crates/signer/Cargo.toml"
    secp_path = GEM / "core/crates/signer/src/secp256k1.rs"
    ed_path = GEM / "core/crates/signer/src/ed25519.rs"
    targets = [cargo_path, secp_path, ed_path]
    bitcoin_cargo_path = GEM / "core/crates/gem_bitcoin/Cargo.toml"
    bitcoin_signer_path = GEM / "core/crates/gem_bitcoin/src/signer/transaction.rs"

    markers = [
        "nova-trust-core" in cargo_path.read_text(encoding="utf-8"),
        "TrustCorePrivateKey" in secp_path.read_text(encoding="utf-8"),
        "TrustCorePrivateKey" in ed_path.read_text(encoding="utf-8"),
    ]
    if not all(markers) and any(markers):
        fail("Gem shared signer overlay is partially applied; inspect the worktree before continuing.")

    if not all(markers):
        for path in targets:
            status = git("-C", str(GEM), "status", "--short", "--", str(path.relative_to(GEM)))
            if status:
                fail(f"Gem signer file already has local changes: {path.relative_to(GEM)}")
        apply_cargo_overlay()
        apply_secp256k1_overlay()
        apply_ed25519_overlay()
        apply_solana_copy_lint_fix()

    if "NOVA_TRUST_CORE_BITCOIN_SIGNER" not in bitcoin_signer_path.read_text(encoding="utf-8"):
        status = git("-C", str(GEM), "status", "--short", "--", str(bitcoin_signer_path.relative_to(GEM)))
        if status:
            fail(f"Gem Bitcoin signer file already has local changes: {bitcoin_signer_path.relative_to(GEM)}")
    if "nova-trust-core" not in bitcoin_cargo_path.read_text(encoding="utf-8"):
        status = git("-C", str(GEM), "status", "--short", "--", str(bitcoin_cargo_path.relative_to(GEM)))
        if status:
            fail(f"Gem Bitcoin Cargo manifest already has local changes: {bitcoin_cargo_path.relative_to(GEM)}")
    apply_bitcoin_trust_core_overlay()
    apply_nova_v1_chain_profile_overlay()
    apply_gemstone_key_session_overlay()

    # Respect Gem's own rustfmt configuration (max width and style options)
    # so this overlay does not impose NOVA's formatting on upstream source.
    subprocess.run(
        ["cargo", "fmt", "--manifest-path", str(GEM / "core/Cargo.toml")],
        cwd=ROOT,
        check=True,
    )
    print("PASS: Gem secp256k1, Ed25519 and Bitcoin UTXO signing use the NOVA Trust Core adapter.")
    print("NOTE: XRP and Stellar transaction serialization remains in Gem, with leaf signing routed through Trust Core; chain-specific transaction tests remain acceptance gates.")


if __name__ == "__main__":
    main()
