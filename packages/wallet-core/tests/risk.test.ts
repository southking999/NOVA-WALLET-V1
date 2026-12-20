import { describe, expect, it } from "vitest";
import { aggregateRisk } from "../src/risk";

describe("aggregateRisk", () => {
  it("keeps an empty assessment unknown, even when complete", () => {
    expect(aggregateRisk([], true).level).toBe("unknown");
  });

  it("preserves the highest reported severity", () => {
    const result = aggregateRisk([
      { code: "LOW_SIGNAL", level: "low", title: "Low signal", evidence: [], observedAt: "2026-12-19T00:00:00.000Z" },
      { code: "UNLIMITED_APPROVAL", level: "high", title: "Unlimited approval", evidence: ["spender can transfer an unrestricted amount"], observedAt: "2026-12-19T00:00:00.000Z" }
    ], true);
    expect(result.level).toBe("high");
  });

  it("retains incompleteness so callers cannot present a clean bill of health", () => {
    const result = aggregateRisk([], false);
    expect(result.level).toBe("unknown");
    expect(result.isComplete).toBe(false);
  });
});
