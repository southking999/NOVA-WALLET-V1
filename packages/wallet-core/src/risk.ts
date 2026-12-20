import type { RiskAssessment, RiskFinding, RiskLevel } from "./types";

const rank: Record<RiskLevel, number> = {
  unknown: 0,
  low: 1,
  medium: 2,
  high: 3,
  critical: 4
};

/**
 * Conservative aggregation: an empty result is unknown, even when the scan
 * completed. Absence of detected findings is not a safety guarantee.
 */
export function aggregateRisk(
  findings: readonly RiskFinding[],
  isComplete: boolean
): RiskAssessment {
  const highest = findings.reduce<RiskLevel>(
    (current, finding) => rank[finding.level] > rank[current] ? finding.level : current,
    "unknown"
  );

  return { level: highest, findings, isComplete };
}
