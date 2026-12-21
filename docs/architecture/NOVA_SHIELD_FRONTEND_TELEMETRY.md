# NOVA Shield Frontend and Threat Telemetry Requirements

## Product requirement

NOVA Shield must be visible from the NOVA Wallet home screen and have a dedicated Shield dashboard. The approved visual direction is deep emerald green with restrained champagne-gold borders and accents, high-contrast readable text, and clear severity colors. This is a design direction, not a claim that the UI or monitoring system is already implemented.

## Home screen

Show:
- Shield state: Active, Limited, or Unavailable.
- Latest verified security event and timestamp, if any.
- Counts for detected, blocked, and requiring user review over a clearly stated time window.
- A direct entry to the Shield dashboard.

Never show invented balances, threat counts, blocked events, or monitoring uptime. When no event data exists, show an honest empty state such as "No verified events recorded" rather than a fabricated zero-risk claim.

## Shield dashboard

Provide event categories:
1. Unknown or untrusted DApp / WalletConnect connection requests.
2. Phishing or malicious domain warnings at app-controlled navigation and connection boundaries.
3. Suspicious transaction and signing requests.
4. Dangerous token approvals / delegated authority where the relevant chain parser is available.
5. Unexpected or rejected RPC / provider behavior, where observable by the app.

Each event should include:
- Timestamp and timezone.
- Source (DApp/domain, connection method, chain/provider, or transaction hash where applicable).
- Event category and severity (e.g. R1 caution, elevated, high).
- Evidence and reason for the classification.
- Action taken: warned, user rejected, app denied, provider blocked, or broadcast prevented.
- Whether the action was automatic or user-initiated.
- A link to details and a clear way to dismiss/resolve the alert.

Do not label an event "blocked" unless NOVA actually denied the relevant request before it completed. Distinguish detection, warning, user rejection, and automatic denial. Do not claim that a device-wide intrusion was blocked unless a platform security mechanism actually detected and prevented it.

## Monitoring scope and platform limits

NOVA Shield can monitor and enforce controls at boundaries owned by NOVA:
- DApp provider requests and wallet connection handshakes handled by NOVA.
- WalletConnect sessions and requests handled by NOVA.
- In-app web navigation / deep links that pass through NOVA-controlled handlers.
- Transaction construction, pre-sign review, local signing, and broadcast flows.
- RPC and indexer responses consumed by NOVA.

A normal mobile wallet cannot inspect all unrelated traffic or all applications on the device. It must not promise system-wide intrusion detection, antivirus, or firewall protection without a separately designed and platform-approved capability.

## Privacy and security

- Keep private keys, seed phrases, and wallet passwords out of telemetry.
- Do not upload full sensitive transaction payloads or personal identifiers by default.
- Prefer local event storage and redacted diagnostics.
- Any optional remote threat-intelligence service must be documented, minimized, and independently reviewed.
- Never send wallet secrets to NOVA servers, analytics, CI, crash logs, or support tooling.

## Shield policy

Shield is advisory and must not silently prevent a user-authorized receive, payment, signing, or broadcast. For a high-risk request, show clear evidence and require explicit user acknowledgement where appropriate; preserve the user's ability to proceed unless a separate protocol or legal restriction applies. Unknown contracts receive the standard R1 caution unless stronger evidence supports a different rating.

## Acceptance criteria

- The home screen always exposes Shield status and entry point.
- The Shield dashboard is backed by actual event instrumentation, not demo counters.
- Automated tests verify that detected, warned, denied, user-rejected, and broadcast-prevented states are distinguished correctly.
- Tests verify event timestamps, source attribution, severity, and evidence fields.
- Empty and unavailable states are clearly different.
- No UI claim of "active monitoring" is shown when the corresponding monitor is unavailable.
- Physical-device tests confirm the supported monitoring boundaries on Android and iOS.
