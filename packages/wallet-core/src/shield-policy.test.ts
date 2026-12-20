import { describe, expect, it } from "vitest";
import { createShieldAdvisory, toNovaShieldLevel } from "./shield-policy";

describe("NOVA Shield advisory policy", () => {
  it("keeps unknown, low and incomplete evidence at ordinary R1", () => {
    expect(toNovaShieldLevel("unknown")).toBe("R1");
    expect(toNovaShieldLevel("low")).toBe("R1");
  });

  it("escalates only explicit additional risk evidence", () => {
    expect(toNovaShieldLevel("medium")).toBe("R2");
    expect(toNovaShieldLevel("high")).toBe("R3");
    expect(toNovaShieldLevel("critical")).toBe("R3");
  });

  it.each(["unknown", "low", "medium", "high", "critical"] as const)(
    "never blocks or mutates a user action at %s",
    (risk) => {
      expect(createShieldAdvisory(risk)).toEqual({
        level: toNovaShieldLevel(risk),
        userMayProceed: true,
        mayModifyTransaction: false,
        mayBlockSigning: false,
        mayBlockBroadcast: false
      });
    }
  );

  it("returns a frozen advisory object", () => {
    expect(Object.isFrozen(createShieldAdvisory("critical"))).toBe(true);
  });
});
