// SPDX-License-Identifier: GPL-3.0-or-later
//! Chain-neutral signing contract shared by NOVA's wallet runtime and Trust Core.
//!
//! This crate intentionally has no dependency on Trust Wallet Core, Gemstone,
//! Unstoppable, platform FFI, or private-key representations. Handles are opaque
//! routing tokens only; the session implementation must validate their scope.

use core::fmt;

#[derive(Clone, Copy, Eq, Hash, PartialEq)]
pub struct SigningKeyHandle {
    session_id: u64,
    key_id: u64,
}

impl SigningKeyHandle {
    /// Construct a routing token. Implementations MUST validate both components
    /// against their own live session before performing any key operation.
    pub const fn new(session_id: u64, key_id: u64) -> Self {
        Self { session_id, key_id }
    }

    pub const fn session_id(self) -> u64 { self.session_id }
    pub const fn key_id(self) -> u64 { self.key_id }
}

impl fmt::Debug for SigningKeyHandle {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str("SigningKeyHandle([REDACTED])")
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
pub enum SigningOperation {
    /// 32-byte digest -> 65-byte RSV signature, recovery id 0 or 1.
    Secp256k1Recoverable,
    /// 32-byte digest -> 65-byte RSV signature, v normalized to 27 or 28.
    EthereumRecoverable,
    /// Arbitrary message/preimage -> 64-byte Ed25519 signature.
    Ed25519,
    /// 32-byte digest -> 64-byte Schnorr signature.
    Schnorr,
    /// 32-byte Bitcoin input sighash -> 64-byte compact r||s signature.
    BitcoinEcdsaCompact,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum SigningError {
    Locked,
    InvalidHandle,
    UnsupportedOperation,
    InvalidPayload,
    Failed,
}

impl fmt::Display for SigningError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(match self {
            Self::Locked => "signing session is locked",
            Self::InvalidHandle => "signing key handle is invalid or expired",
            Self::UnsupportedOperation => "signing operation is not supported by this session",
            Self::InvalidPayload => "signing payload has an invalid encoding or length",
            Self::Failed => "local signing operation failed",
        })
    }
}

impl std::error::Error for SigningError {}

/// Local session contract. Implementations must never export private-key bytes.
/// Implementations must reject stale/foreign handles and make every subsequent
/// operation fail after `lock` has revoked the owning session. Platform wrappers
/// are responsible for serializing lock/switch events against in-flight signing.
pub trait SigningSession {
    fn public_key(
        &self,
        handle: SigningKeyHandle,
        encoding: PublicKeyEncoding,
    ) -> Result<Vec<u8>, SigningError>;

    fn sign(
        &self,
        handle: SigningKeyHandle,
        operation: SigningOperation,
        payload: &[u8],
    ) -> Result<Vec<u8>, SigningError>;

    fn is_unlocked(&self) -> bool;
}


#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn handles_are_opaque_in_debug_but_retain_routing_identity() {
        let handle = SigningKeyHandle::new(41, 7);
        assert_eq!(handle.session_id(), 41);
        assert_eq!(handle.key_id(), 7);
        assert_eq!(format!("{handle:?}"), "SigningKeyHandle([REDACTED])");
    }

    #[test]
    fn operation_and_encoding_contracts_are_explicit() {
        assert_ne!(SigningOperation::Secp256k1Recoverable, SigningOperation::EthereumRecoverable);
        assert_ne!(PublicKeyEncoding::Secp256k1Compressed, PublicKeyEncoding::Ed25519);
    }
}
