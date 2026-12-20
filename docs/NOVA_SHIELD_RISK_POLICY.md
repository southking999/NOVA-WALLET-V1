# NOVA Shield Risk Warning Policy

**Status:** Binding product and engineering requirement  
**Applies to:** Android, iOS, Web, browser extension and every supported chain  
**Core rule:** Shield informs; the user decides. Shield never blocks money movement.

## 1. Non-interference invariant

No Shield score, detection result, missing metadata, parser uncertainty or risk category may automatically:
- prevent an incoming transfer or hide/disable the receive address or QR;
- reject, cancel, freeze, pause or stop an outgoing payment or transfer;
- disable the user's final confirm/sign/send action;
- prevent transaction broadcast after the user confirms;
- blacklist an address or token in a way that prevents the user from proceeding;
- rewrite or silently substitute transaction fields.

The user may voluntarily cancel after reading a warning. That is the user's choice, not an automated Shield action.

## 2. Risk levels

| Level | Label | Examples | UI treatment |
|---|---|---|---|
| R1 | Notice | Unknown/unverified token or contract; missing metadata; unfamiliar contract without additional risk evidence | Ordinary inline notice: “Unknown / Unverified”; show chain, contract and available evidence |
| R2 | Elevated | Broad approval; suspicious spender behavior backed by evidence; delegate/authority change with material impact; unusual amount/route supported by evidence | Prominent review with exact permission scope, affected asset and evidence |
| R3 | Critical | High-confidence malicious contract/phishing; unlimited or high-impact approval; authority takeover pattern; demonstrable hidden transaction effects with supporting evidence; known drainer indicators | Strong, separate warning layer with evidence, confidence, potential consequence and explicit user-controlled continue/cancel |

R3 is not a stop instruction. No level is allowed to disable the final user action.

## 3. Unknown asset and contract behavior

- Identify assets by chain + canonical contract/mint/issuer identity, not symbol, logo or name.
- Missing metadata or an unrecognized contract means **Unverified / Unknown, R1 Notice**. This alone must never raise the assessment to R2 or R3, and must never be described as safe or malicious.
- The wallet must continue to show the valid receive address and QR.
- The user can still send or interact. Show a risk notice and explain that an unknown token may not display correctly or may be unrecoverable by the wallet.
- Never infer maliciousness from missing liquidity, price or logo alone.

## 4. Approval and permission review

Every supported approval/permission request should explain, where available:
1. Chain and asset/program identity.
2. Spender/delegate/authority identity and verification status.
3. Exact allowance, scope, duration, affected accounts and revocation implications.
4. R1-R3 rating, evidence, confidence and data timestamp.
5. User-controlled continue/cancel choice.

No default consent, deceptive button hierarchy, forced wait, or automated rejection.

## 5. Transaction review

- Parse and display destination, amount, asset, fee, memo/tag, nonce/sequence and known program/contract effects.
- If a contract is unknown or unverified, show R1. If a field or instruction cannot be decoded, explain exactly what is unknown and use R1 as the baseline; raise to R2/R3 only when separate, concrete risk evidence justifies it.
- Do not silently alter the payload.
- Refresh the risk assessment against the exact bytes the user is about to sign; this refresh may update the warning but may not veto signing.
- Preserve the exact user-confirmed payload through local signing and broadcast.

## 6. Required automated tests

For every native client and chain, tests must prove:
- R1, R2 and R3 warnings render with the right content.
- The final confirm/sign/send action remains enabled for each risk level.
- Unknown token metadata does not disable receive/send.
- Unknown or partially decoded contract payloads show uncertainty and remain user-actionable.
- Shield never mutates destination, amount, fee, memo, nonce, calldata or serialized bytes.
- No hidden network request or server-side risk response can stop a locally confirmed transaction.

A build is not accepted if a Shield warning is wired to a blocking return, disabled button, exception, cancellation path or broadcast veto.
