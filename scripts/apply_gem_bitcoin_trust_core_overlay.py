#!/usr/bin/env python3
"""Apply the NOVA Trust Core signing adapter to Gem's Bitcoin/BCH signer.

The overlay changes only private-key validation, public-key derivation and
digest signing. Gem retains UTXO planning, sighash construction, script/witness
serialization, DER encoding, SIGHASH suffixes and transaction serialization.
"""
from __future__ import annotations

import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
GEM = ROOT / "third_party" / "gem-wallet"
EXPECTED_GEM_COMMIT = "49603a31d38a5139ff5a8937c464f7bfb4a7d6f9"
EXPECTED_BLOBS = {
    "core/crates/gem_bitcoin/Cargo.toml": "7753e3dfc7b1b0bce980b3cbecba2754ed9a2bbc",
    "core/crates/gem_bitcoin/src/signer/transaction.rs": "c91b5a0b06c1706099388c0ad8e45041e6e4ed85",
    "core/crates/gem_bitcoin/src/signer/bitcoin_cash.rs": "14d4b7cc3a05fe7c2c65713c233ec4132cef8a7b",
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


def replace_count(source: str, old: str, new: str, expected_count: int, label: str) -> str:
    count = source.count(old)
    if count != expected_count:
        fail(f"Expected {expected_count} exact source anchors for {label}, found {count}")
    return source.replace(old, new, expected_count)


def verify_pins() -> None:
    if not GEM.is_dir():
        fail("Gem Wallet submodule is missing; initialize recursive submodules first")
    actual = git("-C", str(GEM), "rev-parse", "HEAD")
    if actual != EXPECTED_GEM_COMMIT:
        fail(
            "Gem source revision changed; review the upstream diff before updating "
            f"this overlay. Expected {EXPECTED_GEM_COMMIT}, got {actual}"
        )

    for relative, expected in EXPECTED_BLOBS.items():
        path = GEM / relative
        if not path.is_file():
            fail(f"Missing pinned Gem Bitcoin source: {relative}")
        actual_blob = git("hash-object", str(path))
        if actual_blob != expected:
            text = path.read_text(encoding="utf-8")
            if relative.endswith("Cargo.toml") and "nova-trust-core" in text:
                continue
            if relative.endswith("transaction.rs") and "TrustCorePrivateKey" in text:
                continue
            if relative.endswith("bitcoin_cash.rs") and "TrustCorePrivateKey" in text:
                continue
            fail(
                f"Gem Bitcoin source changed at {relative}. "
                f"Expected {expected}, got {actual_blob}; refusing blind patch."
            )


def apply_cargo_overlay() -> None:
    path = GEM / "core/crates/gem_bitcoin/Cargo.toml"
    source = path.read_text(encoding="utf-8")
    if "nova-trust-core" in source:
        return

    source = replace_once(
        source,
        'signer = ["dep:bech32", "dep:bitcoin", "dep:gem_encoding", "dep:gem_hash", "dep:nova-trust-core", "dep:zeroize"]\n',
        'signer = ["dep:bech32", "dep:bitcoin", "dep:gem_encoding", "dep:gem_hash", "dep:nova-trust-core"]\n',
        "enable NOVA Trust Core adapter with Bitcoin signer feature",
    )
    source = replace_once(
        source,
        'bitcoin = { workspace = true, optional = true }\n'
        'nova-trust-core = { path = "../../../../../packages/nova-trust-core", optional = true }\n'
        'zeroize = { workspace = true, optional = true }\n',
        'bitcoin = { workspace = true, optional = true }\n'
        'nova-trust-core = { path = "../../../../../packages/nova-trust-core", optional = true }\n',
        "add optional NOVA Trust Core dependency",
    )
    write_text(path, source)


def apply_transaction_overlay() -> None:
    path = GEM / "core/crates/gem_bitcoin/src/signer/transaction.rs"
    source = path.read_text(encoding="utf-8")
    if "TrustCorePrivateKey" in source:
        return

    source = replace_once(
        source,
        'use primitives::hex;\n',
        'use nova_trust_core::{KeyCurve, PublicKeyEncoding, TrustCorePrivateKey};\n'
        'use primitives::hex;\n'
        'use zeroize::Zeroizing;\n',
        "import Trust Core private-key object",
    )
    old_wrapper = '''/// Wipes the secp256k1 \`SecretKey\` on drop (it is not \`ZeroizeOnDrop\`), covering early-return paths.
struct ZeroizedSecretKey(SecretKey);

impl Drop for ZeroizedSecretKey {
    fn drop(&mut self) {
        self.0.non_secure_erase();
    }
}

'''
    source = replace_once(source, old_wrapper, "", "remove local libsecp SecretKey wrapper")

    source = replace_once(
        source,
        '''pub struct PlanSigningKey {
    secret_key: ZeroizedSecretKey,
    public_key: PublicKey,
}''',
        '''pub struct PlanSigningKey {
    private_key: TrustCorePrivateKey,
    public_key: PublicKey,
}''',
        "store Trust Core key object in Bitcoin signing plan",
    )

    source = replace_once(
        source,
        '''        let secret_key = ZeroizedSecretKey(SecretKey::from_slice(private_key).map_err(|_| SignerError::invalid_input(format!("invalid {} private key", chain.get_chain())))?);
        let public_key = PublicKey::new(Secp256k1PublicKey::from_secret_key(&Secp256k1::signing_only(), &secret_key.0));''',
        '''        let private_key = TrustCorePrivateKey::from_zeroizing_secret(
            Zeroizing::new(private_key.to_vec()),
            KeyCurve::Secp256k1,
        )
        .map_err(|_| SignerError::invalid_input(format!("invalid {} private key", chain.get_chain())))?;
        let public_key_bytes = private_key
            .public_key(PublicKeyEncoding::Secp256k1Compressed)
            .map_err(|_| SignerError::invalid_input(format!("invalid {} public key", chain.get_chain())))?;
        let secp_public_key = Secp256k1PublicKey::from_slice(&public_key_bytes)
            .map_err(|_| SignerError::invalid_input(format!("invalid {} public key", chain.get_chain())))?;
        let public_key = PublicKey::new(secp_public_key);''',
        "derive Bitcoin public key from Trust Core object",
    )
    source = replace_once(
        source,
        '''        Ok(Self { secret_key, public_key })
    }

    pub fn secret_key(&self) -> &SecretKey {
        &self.secret_key.0
    }''',
        '''        Ok(Self { private_key, public_key })
    }

    pub fn private_key(&self) -> &TrustCorePrivateKey {
        &self.private_key
    }''',
        "retain Trust Core key handle in plan signing state",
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
        BitcoinChain::BitcoinCash => sign_bitcoin_cash(plan, key.private_key(), key.public_key())?,
        BitcoinChain::Bitcoin | BitcoinChain::Litecoin | BitcoinChain::Doge | BitcoinChain::Dash => sign_standard(plan, key.private_key(), key.public_key())?,
        BitcoinChain::Zcash => return SignerError::invalid_input_err("Zcash transactions are signed by gem_zcash"),
    };''',
        "route BTC/BCH signing through Trust Core",
    )

    source = replace_once(
        source,
        '''fn sign_standard<C: Signing>(plan: &SpendPlan, secret_key: &SecretKey, public_key: &PublicKey, secp: &Secp256k1<C>) -> Result<Transaction, SignerError> {''',
        '''fn sign_standard(plan: &SpendPlan, private_key: &TrustCorePrivateKey, public_key: &PublicKey) -> Result<Transaction, SignerError> {''',
        "remove local secp signing context from standard transaction signer",
    )

    source = replace_count(
        source,
        '''                    let signature = der_signature(secp, secret_key, Message::from(sighash), EcdsaSighashType::All.to_u32() as u8);''',
        '''                    let signature = private_key
                        .sign_bitcoin_digest_rs(&sighash.to_byte_array())
                        .map_err(|_| SignerError::signing_error("Trust Core Bitcoin signature failed"))?;
                    let signature = der_signature_from_compact(signature, EcdsaSighashType::All.to_u32() as u8)?;''',
        2,
        "route legacy and SegWit v0 Bitcoin signing through Trust Core",
    )

    source = replace_once(
        source,
        '''pub fn der_signature<C: Signing>(secp: &Secp256k1<C>, secret_key: &SecretKey, message: Message, sighash_byte: u8) -> Vec<u8> {
    let signature = secp.sign_ecdsa(&message, secret_key);
    let mut bytes = signature.serialize_der().to_vec();
    bytes.push(sighash_byte);
    bytes
}''',
        '''pub fn der_signature_from_compact(signature: [u8; 64], sighash_byte: u8) -> Result<Vec<u8>, SignerError> {
    let signature = bitcoin::secp256k1::ecdsa::Signature::from_compact(&signature)
        .map_err(|e| SignerError::signing_error(e.to_string()))?;
    let mut bytes = signature.serialize_der().to_vec();
    bytes.push(sighash_byte);
    Ok(bytes)
}''',
        "DER-encode Trust Core compact signature without local signing",
    )

    source = replace_once(
        source,
        'use bitcoin::{\n',
        'use bitcoin::{\n    hashes::Hash as _,\n',
        "import Bitcoin hash digest serialization",
    )
    source = replace_once(
        source,
        '    secp256k1::{Message, PublicKey as Secp256k1PublicKey, Secp256k1, SecretKey, Signing},\n',
        '    secp256k1::PublicKey as Secp256k1PublicKey,\n',
        "remove local Bitcoin signing primitives",
    )
    write_text(path, source)


def apply_bitcoin_cash_overlay() -> None:
    path = GEM / "core/crates/gem_bitcoin/src/signer/bitcoin_cash.rs"
    source = path.read_text(encoding="utf-8")
    if "TrustCorePrivateKey" in source:
        return

    source = replace_once(
        source,
        '''use bitcoin::{
    PublicKey, Transaction,
    blockdata::script::Builder,
    consensus::encode::serialize,
    secp256k1::{Message, Secp256k1, SecretKey, Signing},
};''',
        '''use bitcoin::{PublicKey, Transaction, blockdata::script::Builder, consensus::encode::serialize};
use nova_trust_core::TrustCorePrivateKey;''',
        "remove local Bitcoin Cash secret signer dependency",
    )
    source = replace_once(
        source,
        '''        transaction::{build_unsigned_transaction, der_signature, signature_push_bytes},''',
        '''        transaction::{build_unsigned_transaction, der_signature_from_compact, signature_push_bytes},''',
        "use Trust Core compact-signature DER encoder",
    )
    source = replace_once(
        source,
        '''pub(crate) fn sign_plan<C: Signing>(plan: &SpendPlan, secret_key: &SecretKey, public_key: &PublicKey, secp: &Secp256k1<C>) -> Result<Transaction, SignerError> {''',
        '''pub(crate) fn sign_plan(plan: &SpendPlan, private_key: &TrustCorePrivateKey, public_key: &PublicKey) -> Result<Transaction, SignerError> {''',
        "route Bitcoin Cash plan through Trust Core key object",
    )
    source = replace_once(
        source,
        '''        let signature = der_signature(secp, secret_key, Message::from_digest(sighash), SIGHASH_ALL_FORKID as u8);''',
        '''        let compact_signature = private_key
            .sign_bitcoin_digest_rs(&sighash)
            .map_err(|_| SignerError::signing_error("Trust Core Bitcoin Cash signature failed"))?;
        let signature = der_signature_from_compact(compact_signature, SIGHASH_ALL_FORKID as u8)?;''',
        "sign Bitcoin Cash fork-id sighash using Trust Core",
    )
    write_text(path, source)


def main() -> None:
    verify_pins()
    cargo_path = GEM / "core/crates/gem_bitcoin/Cargo.toml"
    transaction_path = GEM / "core/crates/gem_bitcoin/src/signer/transaction.rs"
    bitcoin_cash_path = GEM / "core/crates/gem_bitcoin/src/signer/bitcoin_cash.rs"

    already_applied = (
        "nova-trust-core" in cargo_path.read_text(encoding="utf-8")
        and "TrustCorePrivateKey" in transaction_path.read_text(encoding="utf-8")
        and "TrustCorePrivateKey" in bitcoin_cash_path.read_text(encoding="utf-8")
    )
    if already_applied:
        print("OK: Gem Bitcoin Trust Core overlay is already applied.")
        return

    for path in (cargo_path, transaction_path, bitcoin_cash_path):
        status = git("-C", str(GEM), "status", "--short", "--", str(path.relative_to(GEM)))
        if status:
            fail(f"Gem Bitcoin signer file already has local changes: {path.relative_to(GEM)}")

    apply_cargo_overlay()
    apply_transaction_overlay()
    apply_bitcoin_cash_overlay()

    subprocess.run(
        ["cargo", "fmt", "--manifest-path", str(GEM / "core/Cargo.toml")],
        cwd=ROOT,
        check=True,
    )
    print("PASS: Gem BTC/BCH ECDSA digest signatures now use Trust Core.")
    print("NOTE: transaction planning, P2PKH/P2WPKH sighash, DER, SIGHASH suffix and serialization remain Gem code.")
    print("NOTE: P2WSH, Taproot key tweaking/Schnorr transaction signing and script-path spends are still unsupported by this pinned Gem flow.")


if __name__ == "__main__":
    main()
