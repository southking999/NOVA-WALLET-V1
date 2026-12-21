# NOVA Shield Frontend and Threat Telemetry Requirements

## Product requirement

NOVA Shield is an independent NOVA-owned security layer around the wallet. It must not replace, fork, or casually modify the upstream wallet's key derivation, private-key storage, encryption, or transaction-signing core. It observes and evaluates requests at NOVA-controlled boundaries and records its findings.

The approved visual direction is deep emerald green with bold gold borders and accents, high-contrast readable text, and unmistakable severity colors. This is a product requirement, not a claim that the UI or monitoring system is already implemented.

## Home screen

Show:
- Shield state: Active, Limited, or Unavailable, based on actual monitor availability.
- Latest verified security event and timestamp, if any.
- Counts for detected, warned, denied/intercepted, and requiring user review over a clearly stated time window.
- A direct entry to the Shield dashboard.

Never show invented balances, threat counts, blocked events, or monitoring uptime. When no event data exists, show an honest empty state such as "No verified events recorded" rather than a fabricated zero-risk claim.

## Shield dashboard: security assessment history

The dashboard must provide a searchable, filterable history of security assessments for items the wallet actually inspected. At minimum, support these record types when the corresponding monitor exists:

1. Website / URL / domain assessments: URL or normalized domain, navigation or connection source, check time, result, evidence, and whether the user proceeded.
2. DApp and WalletConnect assessments: DApp name and origin, requested permissions, chain/network, session or request identifier, assessment result, and user decision.
3. Chain / network and RPC assessments: chain name and chain ID, endpoint/provider identity (never credentials), endpoint health or integrity observations, check time, and evidence.
4. Token / contract assessments: chain plus canonical contract address or asset identifier, verification source, token/contract identity evidence, assessment result, and check time. Never infer legitimacy from token name, logo, price, liquidity, or popularity alone.
5. Transaction / signing assessments: chain, decoded operation, public sender/recipient/contract fields, approval/delegation scope where relevant, risk findings, and the final user/app outcome. Do not store secrets or unnecessary raw payloads.

Each assessment must carry a clear status, such as:
- Verified information available (not a guarantee of safety).
- No known adverse evidence found in the sources checked (not "safe").
- R1 caution / unknown or insufficient evidence.
- Elevated risk.
- High risk.
- Unable to assess / monitor unavailable.
- Stale assessment (the source or check is too old to rely on).

Never present a green "safe" result as a guarantee. Show the evidence source, last-checked time, confidence or evidence strength where supportable, and a short explanation of what was and was not checked. Unknown contracts receive the standard R1 caution unless stronger evidence supports a different rating.

## Risk alerts and interception records

Maintain a separate event history for risk warnings and actual interceptions. Each event should include:
- Timestamp and timezone.
- Source: URL/domain, DApp, WalletConnect request, chain/provider, token/contract, or transaction reference as applicable.
- Event category and severity (R1 caution, elevated, high).
- Evidence and reason for the classification.
- Outcome: informational only, warning shown, user acknowledged, user rejected, navigation denied, DApp connection denied, request denied, or broadcast prevented.
- Whether the outcome was automatic or user-initiated.
- The exact NOVA-controlled boundary where an interception occurred.
- A link to details and a clear way to dismiss/resolve the alert without erasing the audit record.

Do not label an event "blocked" or "intercepted" unless NOVA actually denied the relevant request before it completed. Distinguish detection, warning, user rejection, and automatic denial. A warning is not a block. A user rejection is not an automatic Shield block.

Shield may automatically deny clearly malicious navigation or a connection attempt at a NOVA-controlled boundary when the applicable policy supports that action. For wallet payments, receiving funds, transaction signing, and broadcasting, Shield must not silently prevent a user-authorized action. For a high-risk transaction, display the evidence and require an explicit, informed user decision; record whether the user proceeded or cancelled. Protocol validity failures and user authorization remain separate from Shield risk scoring.

## Monitoring scope and platform limits

NOVA Shield can monitor and enforce controls at boundaries owned by NOVA:
- DApp provider requests and wallet connection handshakes handled by NOVA.
- WalletConnect sessions and requests handled by NOVA.
- In-app web navigation / deep links that pass through NOVA-controlled handlers.
- Transaction construction, pre-sign review, local signing, and broadcast flows.
- RPC and indexer responses consumed by NOVA.
- Token and contract lookups performed by NOVA.

A normal mobile wallet cannot inspect all unrelated traffic or all applications on the device. It must not promise system-wide intrusion detection, antivirus, or firewall protection without a separately designed and platform-approved capability.

## Privacy and security

- Keep private keys, seed phrases, wallet passwords, unlock secrets, and API credentials out of telemetry.
- Do not upload full sensitive transaction payloads or personal identifiers by default.
- Prefer local event storage and redacted diagnostics.
- Any optional remote threat-intelligence service must be documented, minimized, and independently reviewed.
- Never send wallet secrets to NOVA servers, analytics, CI, crash logs, or support tooling.
- Public transaction hashes and addresses should be stored only when needed for the user's local history or an explicitly enabled diagnostic; do not silently upload them.

## Independence from wallet core

- Shield must use read-only inspection interfaces wherever possible.
- Shield must not access raw private keys or seed phrases.
- Shield must not change key derivation, vault encryption, signing algorithms, or transaction serialization merely to add risk checks.
- The wallet core remains responsible for protocol validity, local key custody, and signing.
- Shield is responsible for evidence-based risk assessment, clear warnings, and recording actions at NOVA-controlled boundaries.
- If Shield is unavailable, the UI must disclose that limitation; it must not falsely report protection as active. Core wallet access must not be silently disabled solely because an optional threat-intelligence source is unavailable.

## Acceptance criteria

- The home screen always exposes Shield status and entry point.
- The dashboard records URL/domain, DApp/connection, chain/RPC, token/contract, and transaction assessments only where the corresponding monitor is implemented.
- Each record shows its timestamp, source, status/severity, evidence, and actual outcome.
- The UI distinguishes "no adverse evidence found" from "verified safe", and distinguishes unknown, stale, and unavailable assessments.
- Detection, warning, user rejection, automatic denial, and broadcast prevention are distinct event types.
- Automated tests verify event timestamps, source attribution, evidence, status transitions, and that no event is falsely labeled blocked.
- Empty and unavailable states are clearly different.
- No UI claim of "active monitoring" is shown when the corresponding monitor is unavailable.
- Physical-device tests confirm the supported monitoring boundaries on Android and iOS.
