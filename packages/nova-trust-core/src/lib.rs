// SPDX-License-Identifier: GPL-3.0-or-later
//
// NOVA-owned adapter over Trust Wallet Core's Apache-2.0 tw_keypair crate.
// This crate exposes no API for exporting private-key bytes.

use std::fmt;
use tw_keypair::tw::{Curve as TrustCurve, PrivateKey as TrustPrivateKey, PublicKeyType};
use zeroize::Zeroizing;

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum KeyCurve {
    Secp256k1,
    Ed25519,
    Schnorr,
}

impl KeyCurve {
    fn trust_curve(self) -> TrustCurve {
        match self {
            Self::Secp256k1 => TrustCurve::Secp256k1,
            Self::Ed25519 => TrustCurve::Ed25519,
            Self::Schnorr => TrustCurve::Schnorr,
        }
    }
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum PublicKeyEncoding {
    Secp256k1Compressed,
    Secp256k1Uncompressed,
    Ed25519,
    Schnorr,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum CryptoError {
    InvalidPrivateKey,
    CurveMismatch,
    InvalidDigestLength,
    InvalidSignatureEncoding,
    SigningFailed,
    PublicKeyDerivationFailed,
}

impl fmt::Display for CryptoError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(match self {
            Self::InvalidPrivateKey => "invalid private key for requested curve",
            Self::CurveMismatch => "requested operation does not match key curve",
            Self::InvalidDigestLength => "secp256k1 and schnorr signing require a 32-byte digest",
            Self::InvalidSignatureEncoding => {
                "Trust Wallet Core returned an unexpected signature encoding"
            }
            Self::SigningFailed => "Trust Wallet Core signing failed",
            Self::PublicKeyDerivationFailed => "Trust Wallet Core public-key derivation failed",
        })
    }
}

impl std::error::Error for CryptoError {}

/// Opaque Trust Wallet Core private-key object. Not Clone and not Debug.
pub struct TrustCorePrivateKey {
    inner: TrustPrivateKey,
    curve: KeyCurve,
}

impl TrustCorePrivateKey {
    /// Consume a short-lived zeroizing buffer and move its allocation into
    /// Trust Core's ZeroizeOnDrop private-key object.
    pub fn from_zeroizing_secret(
        secret: Zeroizing<Vec<u8>>,
        curve: KeyCurve,
    ) -> Result<Self, CryptoError> {
        // Preserve Gem's legacy secp256k1 import behavior: keys from 24..32
        // bytes are interpreted as big-endian integers and left-padded to 32.
        // Ed25519 and Schnorr seeds must be exactly the curve's 32-byte size.
        let mut normalized_secret = match curve {
            KeyCurve::Secp256k1 => {
                if !(24..=32).contains(&secret.len()) {
                    return Err(CryptoError::InvalidPrivateKey);
                }
                let mut padded = Zeroizing::new(vec![0u8; 32]);
                padded[32 - secret.len()..].copy_from_slice(secret.as_slice());
                padded
            }
            KeyCurve::Ed25519 | KeyCurve::Schnorr => {
                if secret.len() != 32 {
                    return Err(CryptoError::InvalidPrivateKey);
                }
                secret
            }
        };

        if !TrustPrivateKey::is_valid(normalized_secret.as_slice(), curve.trust_curve()) {
            return Err(CryptoError::InvalidPrivateKey);
        }

        let owned_bytes = std::mem::take(&mut *normalized_secret);
        let inner =
            TrustPrivateKey::new(owned_bytes).map_err(|_| CryptoError::InvalidPrivateKey)?;
        Ok(Self { inner, curve })
    }

    pub fn curve(&self) -> KeyCurve {
        self.curve
    }

    /// Derive a public key only. No private-key export method exists here.
    pub fn public_key(&self, encoding: PublicKeyEncoding) -> Result<Vec<u8>, CryptoError> {
        let key_type = match (self.curve, encoding) {
            (KeyCurve::Secp256k1, PublicKeyEncoding::Secp256k1Compressed) => {
                PublicKeyType::Secp256k1
            }
            (KeyCurve::Secp256k1, PublicKeyEncoding::Secp256k1Uncompressed) => {
                PublicKeyType::Secp256k1Extended
            }
            (KeyCurve::Ed25519, PublicKeyEncoding::Ed25519) => PublicKeyType::Ed25519,
            (KeyCurve::Schnorr, PublicKeyEncoding::Schnorr) => PublicKeyType::Schnorr,
            _ => return Err(CryptoError::CurveMismatch),
        };
        self.inner
            .get_public_key_by_type(key_type)
            .map(|public_key| public_key.to_bytes())
            .map_err(|_| CryptoError::PublicKeyDerivationFailed)
    }

    /// Ed25519 message/preimage signing for Solana and Stellar.
    pub fn sign_ed25519(&self, message: &[u8]) -> Result<Vec<u8>, CryptoError> {
        if self.curve != KeyCurve::Ed25519 {
            return Err(CryptoError::CurveMismatch);
        }
        let signature = self
            .inner
            .sign(message, TrustCurve::Ed25519)
            .map_err(|_| CryptoError::SigningFailed)?;
        if signature.len() != 64 {
            return Err(CryptoError::InvalidSignatureEncoding);
        }
        Ok(signature)
    }

    /// Secp256k1 digest signature in RSV format, with recovery id 0 or 1.
    pub fn sign_secp256k1_recoverable(&self, digest: &[u8]) -> Result<[u8; 65], CryptoError> {
        if self.curve != KeyCurve::Secp256k1 {
            return Err(CryptoError::CurveMismatch);
        }
        if digest.len() != 32 {
            return Err(CryptoError::InvalidDigestLength);
        }
        let signature = self
            .inner
            .sign(digest, TrustCurve::Secp256k1)
            .map_err(|_| CryptoError::SigningFailed)?;
        let signature: [u8; 65] = signature
            .try_into()
            .map_err(|_| CryptoError::InvalidSignatureEncoding)?;
        if signature[64] > 1 {
            return Err(CryptoError::InvalidSignatureEncoding);
        }
        Ok(signature)
    }

    /// Ethereum/BNB/TRON-compatible RSV signature with v in 27 or 28.
    pub fn sign_ethereum_digest(&self, digest: &[u8]) -> Result<[u8; 65], CryptoError> {
        let mut signature = self.sign_secp256k1_recoverable(digest)?;
        signature[64] = signature[64]
            .checked_add(27)
            .ok_or(CryptoError::InvalidSignatureEncoding)?;
        Ok(signature)
    }

    /// XRP external-signature flow. Trust Core's TransactionCompiler
    /// accepts the same 65-byte recoverable signature returned by PrivateKey::sign;
    /// it constructs the chain-specific DER signature and transaction envelope.
    pub fn sign_xrp_digest(&self, digest: &[u8]) -> Result<[u8; 65], CryptoError> {
        self.sign_secp256k1_recoverable(digest)
    }

    /// Bitcoin per-input SIGHASH signing: raw compact RS only.
    /// This is not a complete Bitcoin transaction signature. NOVA's Bitcoin
    /// adapter must encode the required DER signature plus SIGHASH suffix and
    /// validate scripts/witnesses, fee, change and the final transaction.
    pub fn sign_bitcoin_digest_rs(&self, digest: &[u8]) -> Result<[u8; 64], CryptoError> {
        let signature = self.sign_secp256k1_recoverable(digest)?;
        let mut compact = [0u8; 64];
        compact.copy_from_slice(&signature[..64]);
        Ok(compact)
    }

    /// Taproot Schnorr digest signing.
    pub fn sign_schnorr_digest(&self, digest: &[u8]) -> Result<Vec<u8>, CryptoError> {
        if self.curve != KeyCurve::Schnorr {
            return Err(CryptoError::CurveMismatch);
        }
        if digest.len() != 32 {
            return Err(CryptoError::InvalidDigestLength);
        }
        let signature = self
            .inner
            .sign(digest, TrustCurve::Schnorr)
            .map_err(|_| CryptoError::SigningFailed)?;
        if signature.len() != 64 {
            return Err(CryptoError::InvalidSignatureEncoding);
        }
        Ok(signature)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use tw_hash::sha3::keccak256;

    #[allow(clippy::chunks_exact_to_as_chunks)] // Keep the test helper compatible with the workspace MSRV.
    fn decode_hex(value: &str) -> Vec<u8> {
        assert_eq!(value.len() % 2, 0);
        value
            .as_bytes()
            .chunks_exact(2)
            .map(|pair| {
                let high = (pair[0] as char).to_digit(16).unwrap();
                let low = (pair[1] as char).to_digit(16).unwrap();
                ((high << 4) | low) as u8
            })
            .collect()
    }

    fn encode_hex(value: &[u8]) -> String {
        value.iter().map(|byte| format!("{byte:02x}")).collect()
    }

    #[test]
    fn secp256k1_matches_pinned_trust_core_signature_vector() {
        let secret = decode_hex("afeefca74d9a325cf1d6b6911d61a65c32afa8e02bd5e78e2e4ac2910bab45f5");
        let key =
            TrustCorePrivateKey::from_zeroizing_secret(Zeroizing::new(secret), KeyCurve::Secp256k1)
                .unwrap();
        let digest = keccak256(b"hello");
        let signature = key.sign_secp256k1_recoverable(&digest).unwrap();
        assert_eq!(encode_hex(&signature), "8720a46b5b3963790d94bcc61ad57ca02fd153584315bfa161ed3455e336ba624d68df010ed934b8792c5b6a57ba86c3da31d039f9612b44d1bf054132254de901");
    }

    #[test]
    fn ethereum_v_is_normalized_and_xrp_keeps_full_recoverable_signature() {
        let secret = decode_hex("afeefca74d9a325cf1d6b6911d61a65c32afa8e02bd5e78e2e4ac2910bab45f5");
        let key =
            TrustCorePrivateKey::from_zeroizing_secret(Zeroizing::new(secret), KeyCurve::Secp256k1)
                .unwrap();
        let digest = keccak256(b"hello");
        let eth = key.sign_ethereum_digest(&digest).unwrap();
        assert!(matches!(eth[64], 27 | 28));
        let xrp = key.sign_xrp_digest(&digest).unwrap();
        assert_eq!(xrp.len(), 65);
        assert!(matches!(xrp[64], 0 | 1));
        assert_eq!(&eth[..64], &xrp[..64]);
    }

    #[test]
    fn ed25519_matches_rfc8032_vector() {
        let secret = decode_hex("9d61b19deffd5a60ba844af492ec2cc44449c5697b326919703bac031cae7f60");
        let key =
            TrustCorePrivateKey::from_zeroizing_secret(Zeroizing::new(secret), KeyCurve::Ed25519)
                .unwrap();
        assert_eq!(
            encode_hex(&key.public_key(PublicKeyEncoding::Ed25519).unwrap()),
            "d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a"
        );
        assert_eq!(
            encode_hex(&key.sign_ed25519(b"").unwrap()),
            "e5564300c360ac729086e2cc806e828a84877f1eb8e5d974d873e065224901555fb8821590a33bacc61e39701cf9b46bd25bf5f0595bbe24655141438e7a100b"
        );
    }

    #[test]
    fn secp256k1_preserves_gem_left_padded_key_compatibility() {
        let short = vec![1u8; 24];
        let mut full = vec![0u8; 8];
        full.extend_from_slice(&short);
        let short_key =
            TrustCorePrivateKey::from_zeroizing_secret(Zeroizing::new(short), KeyCurve::Secp256k1)
                .unwrap();
        let full_key =
            TrustCorePrivateKey::from_zeroizing_secret(Zeroizing::new(full), KeyCurve::Secp256k1)
                .unwrap();
        let digest = [7u8; 32];
        assert_eq!(
            short_key.sign_secp256k1_recoverable(&digest).unwrap(),
            full_key.sign_secp256k1_recoverable(&digest).unwrap()
        );
    }

    #[test]
    fn invalid_key_and_wrong_curve_are_rejected() {
        assert_eq!(
            TrustCorePrivateKey::from_zeroizing_secret(
                Zeroizing::new(vec![0u8; 31]),
                KeyCurve::Secp256k1
            )
            .err(),
            Some(CryptoError::InvalidPrivateKey)
        );
        let secret = decode_hex("afeefca74d9a325cf1d6b6911d61a65c32afa8e02bd5e78e2e4ac2910bab45f5");
        let key =
            TrustCorePrivateKey::from_zeroizing_secret(Zeroizing::new(secret), KeyCurve::Secp256k1)
                .unwrap();
        assert_eq!(key.sign_ed25519(b"nope"), Err(CryptoError::CurveMismatch));
    }
}
