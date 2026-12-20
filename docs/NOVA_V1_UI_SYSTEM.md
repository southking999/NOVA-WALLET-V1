# NOVA V1 UI system

## Visual direction

Follow the user's latest dark emerald NOVA reference: near-black forest background, deep emerald surfaces, luminous jade/teal accents, delicate green borders, soft radial glow, rounded cards, restrained gradients, and crisp high-contrast typography. The interface should feel like a premium non-custodial wallet, not a generic starter template.

Core palette:
- Background: near-black green (#03120d to #061b13).
- Surfaces: deep emerald (#082319, #0b2b1e).
- Accent: jade / neon mint (#36e3a9, #78ffd0).
- Secondary text: muted sage (#94b9a8).
- Status: amber for pending/unknown; red only for evidence-backed serious risks.

## V1 information architecture

Only these product areas appear in the initial customer-facing UI:
1. Wallet overview.
2. Seven-chain asset list: BTC, ETH, BNB, TRX, XRP, SOL and XLM.
3. NOVA Shield.
4. Settings and local account security.

Do not place future product lines or confidential concepts in V1 screens, menus, marketing, help text or public previews.

## Screen composition

### Desktop web wallet

- Persistent left navigation for Overview, Assets, Shield and Settings.
- Top bar with a clearly visible Preview label and mainnet-target context.
- Primary emerald portfolio card, with a truthful empty/value-pending state until real asset and pricing data is implemented.
- Four shortcut tiles for Send, Receive, DApp and More. Unimplemented actions remain disabled and visibly unavailable.
- Seven-chain list showing actual integration status for each chain.
- Right-side account state, Shield status, and local-key assurance panels.

### Mobile wallet

- Compact branded header, large emerald portfolio card, four circular shortcuts, and seven-chain asset rows.
- The Ethereum balance panel may display the existing real read-only mainnet result only when RPC quorum verification succeeds.
- Remaining chains show status text rather than invented balances.
- Bottom navigation retains Home, Wallet, Assets, Shield and Settings.

### Browser extension

- A compact Manifest V3 popup with the same emerald identity.
- Show local wallet state/address, the seven-chain status list, and Shield advisory status.
- Keep unavailable send, receive and DApp functionality disabled until real connection and signing paths pass acceptance.

## Interaction and truthful status rules

- Never invent balance, price, PnL, transaction history, market chart or security score.
- Use “— — —”, “Not connected”, “Read-only”, or “Integration pending” where live data is not yet implemented.
- Distinguish a local address being derived from a chain being fully supported.
- Preview builds must warn users not to deposit real funds.
- Wallet protocol errors (invalid transaction, malformed payload, wrong network) may block invalid operations. Shield risk scores remain advisory and must not disable a user-authorized action.
- Recovery phrases are shown only during the local backup flow and must never be logged, transmitted or embedded in screenshots/analytics.
- Keep all visible text consistent in Simplified Chinese, with familiar English product labels where useful.

## Acceptance

A UI change is accepted only after:
- Web TypeScript/build passes.
- Manifest V3 extension TypeScript/build passes.
- React Native TypeScript passes.
- Android/iOS native base tests/builds remain green for the seven-chain scope.
- Screens are visually reviewed at desktop width and common phone widths.
