import { z } from "zod";

export const outcomeValues = [
  "found",
  "possible_match",
  "not_found",
  "closed",
  "voicemail",
  "refused",
  "follow_up_required",
  "unknown"
] as const;

export const targetSchema = z.object({
  id: z.string().min(1),
  venueName: z.string().trim().min(2).max(100),
  phoneE164: z.string().regex(/^\+[1-9]\d{7,14}$/, "Use E.164 format, such as +12025550123"),
  department: z.string().trim().max(80).default("Lost and Found"),
  visitedAt: z.string().trim().max(100),
  approved: z.literal(true)
});

export const missionSchema = z.object({
  id: z.string().min(1),
  itemType: z.string().trim().min(2).max(80),
  safeDescription: z.string().trim().min(8).max(500),
  privateProof: z.string().trim().max(500),
  lostWindow: z.string().trim().min(3).max(160),
  lastSeen: z.string().trim().min(2).max(160),
  disclosureAccepted: z.literal(true),
  targets: z.array(targetSchema).min(1).max(5)
});

export type MissionInput = z.infer<typeof missionSchema>;
export type TargetInput = z.infer<typeof targetSchema>;
export type Outcome = (typeof outcomeValues)[number];

export type CallResult = {
  targetId: string;
  venueName: string;
  status: "completed" | "failed";
  outcome: Outcome;
  departmentReached: string;
  claimReference: string;
  followUpInstructions: string;
  followUpRequired: boolean;
  confidence: "high" | "medium" | "low";
  evidence: string[];
  completedAt: string;
};

export const calleResultSchema = {
  type: "object",
  additionalProperties: false,
  required: [
    "outcome",
    "department_reached",
    "claim_reference",
    "follow_up_instructions",
    "follow_up_required"
  ],
  properties: {
    outcome: {
      type: "string",
      enum: [...outcomeValues]
    },
    department_reached: { type: "string" },
    claim_reference: { type: "string" },
    follow_up_instructions: { type: "string" },
    follow_up_required: { type: "boolean" }
  }
} as const;

const forbiddenDisclosurePatterns = [
  /\bserial\s*(number|no\.?|#)\b/i,
  /\bpasscode\b/i,
  /\bpassword\b/i,
  /\baccount\s*(number|no\.?|#)\b/i,
  /\bsocial security\b/i,
  /\bcredit card\b/i,
  /\bdriver'?s license\b/i
];

export function assertSafeDescription(description: string): void {
  const match = forbiddenDisclosurePatterns.find((pattern) => pattern.test(description));
  if (match) {
    throw new Error(
      "Safe description appears to contain private ownership proof. Move serial numbers, passcodes, account details, and hidden identifiers into the private proof field."
    );
  }
}

export function buildCallTask(mission: MissionInput, target: TargetInput): string {
  assertSafeDescription(mission.safeDescription);

  return [
    `Call ${target.venueName} at ${target.phoneE164}.`,
    "At the beginning, clearly say you are an AI assistant from FoundLine calling for someone who may have lost an item.",
    `Ask for ${target.department || "Lost and Found"}.`,
    `Ask whether a ${mission.itemType} matching this privacy-safe description was reported: ${mission.safeDescription}.`,
    `The item may have been lost ${mission.lostWindow}; it was last seen at ${mission.lastSeen}.`,
    "Do not claim to be the owner. Do not claim the item, arrange payment, shipping, pickup, or property transfer.",
    "Do not request or disclose serial numbers, passcodes, account details, exact contents, or other private ownership proof.",
    "If there may be a match, request a claim reference and instructions for the owner to follow up personally.",
    "If the venue asks not to receive automated calls, apologize, end the call, and record the refusal."
  ].join(" ");
}

export function makeIdempotencyKey(missionId: string, targetId: string): string {
  return `foundline_${missionId}_${targetId}`.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 120);
}

export function parseAllowedPhoneNumbers(value: string | undefined): Set<string> {
  return new Set(
    (value ?? "")
      .split(",")
      .map((phone) => phone.trim())
      .filter((phone) => /^\+[1-9]\d{7,14}$/.test(phone))
  );
}

export function normalizeCallResult(
  target: TargetInput,
  providerResult: Record<string, unknown>
): CallResult {
  const structured =
    providerResult.structuredResult && typeof providerResult.structuredResult === "object"
      ? (providerResult.structuredResult as Record<string, unknown>)
      : {};

  const rawOutcome = String(structured.outcome ?? "unknown");
  const outcome = outcomeValues.includes(rawOutcome as Outcome)
    ? (rawOutcome as Outcome)
    : "unknown";

  const confidenceValue = providerResult.completionConfidence;
  const confidenceLabel =
    confidenceValue && typeof confidenceValue === "object"
      ? String((confidenceValue as Record<string, unknown>).label ?? "low")
      : "low";

  return {
    targetId: target.id,
    venueName: target.venueName,
    status: providerResult.status === "failed" ? "failed" : "completed",
    outcome,
    departmentReached: String(structured.department_reached ?? ""),
    claimReference: String(structured.claim_reference ?? ""),
    followUpInstructions: String(structured.follow_up_instructions ?? ""),
    followUpRequired: Boolean(structured.follow_up_required),
    confidence:
      confidenceLabel === "high" || confidenceLabel === "medium" ? confidenceLabel : "low",
    evidence: Array.isArray(providerResult.evidence)
      ? providerResult.evidence.map(String).slice(0, 5)
      : [],
    completedAt: new Date().toISOString()
  };
}
