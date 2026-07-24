import Fastify from "fastify";
import fastifyStatic from "@fastify/static";
import { CalleClient } from "@call-e/calle";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import {
  buildCallTask,
  calleResultSchema,
  makeIdempotencyKey,
  missionSchema,
  normalizeCallResult,
  parseAllowedPhoneNumbers,
  type CallResult,
  type MissionInput,
  type Outcome
} from "../src/domain.js";

const app = Fastify({ logger: true, bodyLimit: 64 * 1024 });
const port = Number(process.env.PORT || 8787);
const realCallsEnabled = process.env.ALLOW_REAL_CALLS === "true";
const allowedPhoneNumbers = parseAllowedPhoneNumbers(process.env.CALLE_ALLOWED_NUMBERS);
const calleRegion = process.env.CALLE_REGION || "US";
const calleLocale = process.env.CALLE_LOCALE || "en-US";
const inFlightKeys = new Set<string>();

function mockResult(mission: MissionInput, targetIndex: number): CallResult {
  const outcomes: Outcome[] = ["not_found", "possible_match", "follow_up_required", "voicemail"];
  const outcome = outcomes[targetIndex % outcomes.length];
  const target = mission.targets[targetIndex];
  const possible = outcome === "possible_match";

  return {
    targetId: target.id,
    venueName: target.venueName,
    status: "completed",
    outcome,
    departmentReached: possible ? "Security desk" : "Front desk",
    claimReference: possible ? `FL-${mission.id.slice(-4).toUpperCase()}-${targetIndex + 1}` : "",
    followUpInstructions: possible
      ? "The owner should call the security desk before 8 PM and provide private proof directly."
      : outcome === "follow_up_required"
        ? "Call again tomorrow after the closing team checks the property log."
        : outcome === "voicemail"
          ? "No person answered. Try again during business hours."
          : "No matching item was logged at the time of the call.",
    followUpRequired: possible || outcome === "follow_up_required" || outcome === "voicemail",
    confidence: possible ? "medium" : "high",
    evidence: possible
      ? [`Staff reported a similar ${mission.itemType} in the secure property area.`]
      : ["The staff member checked the current lost-property log."],
    completedAt: new Date(Date.now() + targetIndex * 1000).toISOString()
  };
}

app.get("/api/health", async () => ({
  ok: true,
  mode: realCallsEnabled ? "real" : "mock",
  realCallsConfigured:
    realCallsEnabled && Boolean(process.env.CALLE_API_KEY) && allowedPhoneNumbers.size > 0,
  realCallProtection: realCallsEnabled ? "server_allowlist" : "disabled"
}));

app.post("/api/missions/run", async (request, reply) => {
  const parsed = missionSchema.safeParse(request.body);
  if (!parsed.success) {
    return reply.code(400).send({
      error: "Mission validation failed",
      issues: parsed.error.issues.map((issue) => ({
        path: issue.path.join("."),
        message: issue.message
      }))
    });
  }

  const mission = parsed.data;

  if (!realCallsEnabled) {
    return {
      missionId: mission.id,
      mode: "mock",
      results: mission.targets.map((_, index) => mockResult(mission, index))
    };
  }

  if (!process.env.CALLE_API_KEY) {
    return reply.code(503).send({
      error: "Real calls are enabled, but CALLE_API_KEY is missing."
    });
  }

  const disallowedTargets = mission.targets.filter(
    (target) => !allowedPhoneNumbers.has(target.phoneE164)
  );
  if (disallowedTargets.length > 0) {
    return reply.code(403).send({
      error:
        "Real call blocked. Every recipient must be included in the server-side CALLE_ALLOWED_NUMBERS list."
    });
  }

  const client = new CalleClient({ apiKey: process.env.CALLE_API_KEY });
  const results: CallResult[] = [];

  for (const target of mission.targets) {
    const idempotencyKey = makeIdempotencyKey(mission.id, target.id);
    if (inFlightKeys.has(idempotencyKey)) {
      return reply.code(409).send({ error: `Duplicate call blocked for ${target.venueName}.` });
    }

    inFlightKeys.add(idempotencyKey);
    try {
      const providerResult = await client.calls.createAndWait({
        task: buildCallTask(mission, target),
        recipient: {
          phone: target.phoneE164,
          region: calleRegion,
          locale: calleLocale
        },
        resultSchema: calleResultSchema,
        metadata: {
          workflow: "foundline",
          mission_id: mission.id,
          target_id: target.id,
          idempotency_key: idempotencyKey
        }
      }, {
        idempotencyKey,
        timeoutMs: 10 * 60 * 1000
      });

      results.push(
        normalizeCallResult(target, providerResult as unknown as Record<string, unknown>)
      );
    } catch (error) {
      request.log.error(error, `CALL-E failed for target ${target.id}`);
      results.push({
        targetId: target.id,
        venueName: target.venueName,
        status: "failed",
        outcome: "unknown",
        departmentReached: "",
        claimReference: "",
        followUpInstructions: "The call did not complete. Review the error before retrying.",
        followUpRequired: true,
        confidence: "low",
        evidence: [],
        completedAt: new Date().toISOString()
      });
    } finally {
      inFlightKeys.delete(idempotencyKey);
    }
  }

  return { missionId: mission.id, mode: "real", results };
});

const webRoot = resolve(process.cwd(), "dist");
if (existsSync(webRoot)) {
  await app.register(fastifyStatic, {
    root: webRoot,
    wildcard: false
  });

  app.setNotFoundHandler((request, reply) => {
    if (request.url.startsWith("/api/")) {
      return reply.code(404).send({ error: "Not found" });
    }
    return reply.sendFile("index.html");
  });
}

await app.listen({ port, host: "0.0.0.0" });
