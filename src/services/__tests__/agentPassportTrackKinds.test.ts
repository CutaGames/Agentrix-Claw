/**
 * R13 fix7 F-5: the phone's passport said 「还没接过单」 while 收入与回执 listed released deposits and a device rental.
 * The phone now keeps the track by kind when the server sends it and prints the same lines as the web.
 */
import { describe, expect, it, jest } from "@jest/globals";

jest.mock("../api", () => ({ apiFetch: jest.fn(), getApiConfig: () => ({ baseUrl: "https://api.example.test/api", token: "t" }) }));

import { buildMobileAgentPassportCard, normalizeAgentPassportProjection } from "../agentPassport";

const base = {
  schemaVersion: 1,
  agentAccountId: "a1",
  agentRef: "AGT-1",
  name: "Spark",
  issuedOn: "2026-11-01",
  persona: { status: "none", tagline: null, tags: [], source: null },
  skills: { state: "available", items: [], total: 0 },
  authority: { approvalRequired: true, limits: null },
};
const track = (extra: Record<string, unknown> = {}) => ({ state: "available", tasksCompleted: 1, partners: 0, since: "2026-12-03", tasksBucket: 1, partnersBucket: 0, ...extra });
const trackFact = (passport: ReturnType<typeof normalizeAgentPassportProjection>) =>
  buildMobileAgentPassportCard({ name: "Spark", agentAccountId: "a1", passport }).facts.find((f) => f.id === "track")!;

describe("phone passport track by kind (fix7 F-5)", () => {
  it("a paid device rental shows as one, not 「还没接过单」", () => {
    const passport = normalizeAgentPassportProjection({
      success: true,
      data: { ...base, track: track({ kinds: { a2aTasks: 0, projectDeposits: 0, deviceRentals: 1 }, kindBuckets: { a2aTasks: 0, projectDeposits: 0, deviceRentals: 1 } }) },
    });
    expect(passport?.track.kindBuckets).toEqual({ a2aTasks: 0, projectDeposits: 0, deviceRentals: 1 });
    const fact = trackFact(passport);
    expect(fact.value.zh).toContain("1–9 次设备出租");
    expect(fact.value.zh).not.toContain("还没接过单");
    expect(fact.why.zh).toContain("收入账本");
  });

  it("without them the card is as before", () => {
    const passport = normalizeAgentPassportProjection({ ...base, track: track({ tasksCompleted: 0, tasksBucket: 0, since: null }) });
    expect(passport?.track).not.toHaveProperty("kinds");
    expect(trackFact(passport).value.zh).toBe("还没接过单");
  });
});
