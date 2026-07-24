import { describe, expect, it } from "vitest";
import {
  assertSafeDescription,
  buildCallTask,
  makeIdempotencyKey,
  missionSchema,
  normalizeCallResult,
  parseAllowedPhoneNumbers
} from "../src/domain";

const mission = missionSchema.parse({
  id: "mission-123",
  itemType: "black over-ear headphones",
  safeDescription: "Black over-ear headphones with a small silver hinge.",
  privateProof: "The serial number ends in 4821.",
  lostWindow: "yesterday between 6 PM and 10 PM",
  lastSeen: "Harbor Hotel lobby",
  disclosureAccepted: true,
  targets: [
    {
      id: "target-1",
      venueName: "Harbor Hotel",
      phoneE164: "+12025550123",
      department: "Security",
      visitedAt: "Yesterday at 8 PM",
      approved: true
    }
  ]
});

describe("FoundLine mission safety", () => {
  it("accepts a valid approved mission", () => {
    expect(mission.targets).toHaveLength(1);
  });

  it("rejects a target without approval", () => {
    const invalid = {
      ...mission,
      targets: [{ ...mission.targets[0], approved: false }]
    };
    expect(missionSchema.safeParse(invalid).success).toBe(false);
  });

  it("blocks private ownership proof in the safe description", () => {
    expect(() => assertSafeDescription("Serial number is ABC-123")).toThrow(
      /private ownership proof/i
    );
  });

  it("builds a disclosed, bounded call task", () => {
    const task = buildCallTask(mission, mission.targets[0]);
    expect(task).toContain("AI assistant from FoundLine");
    expect(task).toContain("Do not claim to be the owner");
    expect(task).not.toContain("4821");
  });

  it("creates stable safe idempotency keys", () => {
    expect(makeIdempotencyKey("mission 1", "target/1")).toBe(
      "foundline_mission_1_target_1"
    );
  });

  it("parses only valid E.164 numbers into the server allowlist", () => {
    expect(
      [...parseAllowedPhoneNumbers(" +12025550123,invalid,+442071838750 ")]
    ).toEqual(["+12025550123", "+442071838750"]);
  });

  it("normalizes provider output", () => {
    const result = normalizeCallResult(mission.targets[0], {
      status: "completed",
      structuredResult: {
        outcome: "possible_match",
        department_reached: "Security",
        claim_reference: "H-12",
        follow_up_instructions: "Call before 8 PM",
        follow_up_required: true
      },
      completionConfidence: { label: "high" },
      evidence: ["A similar item was logged."]
    });

    expect(result.outcome).toBe("possible_match");
    expect(result.claimReference).toBe("H-12");
    expect(result.confidence).toBe("high");
  });
});
