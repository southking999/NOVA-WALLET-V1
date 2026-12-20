# ADR-0001: Local secret encryption boundary

Status: Accepted for the initial browser implementation; subject to security review.

## Decision
- Secret material is encrypted on the client using Web Crypto AES-256-GCM.
- A password-derived key uses PBKDF2-HMAC-SHA-256 with a versioned, fixed work factor and a fresh random salt.
- Each encryption uses a fresh 96-bit nonce (IV). The envelope is versioned and authenticated with format metadata.
- Plaintext byte buffers created by the module are cleared after use where JavaScript permits it.

## Explicit limitations
- JavaScript strings cannot be reliably zeroized; garbage collection and browser memory behavior are outside this module's control.
- PBKDF2 is an initial compatibility choice, not a claim that the complete vault is independently audited.
- This module does not generate BIP-39 phrases, derive chain keys, store envelopes, protect against compromised devices/extensions, or implement hardware-backed storage.
- The envelope must remain local by default. A future storage adapter must use extension-local storage or platform secure storage and must never sync secrets to NOVA servers.
- Production release requires threat modeling, dependency review, recovery tests, and independent security assessment.
