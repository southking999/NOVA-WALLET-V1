import type { ShieldRiskLevel } from "./shield";

export type NovaShieldLevel = "R1" | "R2" | "R3";

/** Unknown status and missing evidence remain ordinary R1; escalation needs positive evidence. */
export function toNovaShieldLevel(level: ShieldRiskLevel): NovaShieldLevel {
  switch (level) {
    case "medium": return "R2";
    case "high":
    case "critical": return "R3";
    case "unknown":
    case "low":
    default: return "R1";
  }
}

/**
 * Advisory-only policy projection. It deliberately has no transaction veto,
 * cancellation, mutation or signing/broadcast gate.
 */
export function createShieldAdvisory(level: ShieldRiskLevel) {
  return Object.freeze({
    level: toNovaShieldLevel(level),
    userMayProceed: true as const,
    mayModifyTransaction: false as const,
    mayBlockSigning: false as const,
    mayBlockBroadcast: false as const
  });
}
