import { describe, expect, it } from "vitest";
import { aggregateRisk } from "./risk";
import type { RiskFinding } from "./types";

const finding = (level: RiskFinding["level"]): RiskFinding => ({
  code: "TEST_FINDING",
  level,
  title: "Test finding",
  evidence: ["Synthetic test evidence"],
  observedAt: "2026-01-01T00:00:00.000Z"
});

describe("aggregateRisk", () => {
  it("does not interpret an empty scan as safe", () => {
    expect(aggregateRisk([], true).level).toBe("unknown");
    expect(aggregateRisk([], false).level).toBe("unknown");
  });

  it("returns the highest reported severity", () => {
    expect(aggregateRisk([finding("low"), finding("high")], true).level).toBe("high");
  });

  it("preserves the scan completeness flag", () => {
    expect(aggregateRisk([finding("medium")], false).isComplete).toBe(false);
  });
});
