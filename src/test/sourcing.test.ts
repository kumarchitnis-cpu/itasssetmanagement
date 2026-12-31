import { describe, expect, it } from "vitest";
import { canReviewSourcingResponses } from "@/lib/sourcing";

describe("sealed sourcing review access", () => {
  const today = new Date("2026-12-31T10:00:00.000Z");

  it("keeps a sealed event private through its deadline date", () => {
    expect(canReviewSourcingResponses({
      sealed_bidding: true,
      deadline: "2026-12-31",
      status: "Responses In",
    }, today)).toBe(false);
  });

  it("allows review after the deadline or when the event is closed", () => {
    expect(canReviewSourcingResponses({
      sealed_bidding: true,
      deadline: "2026-12-30",
      status: "Responses In",
    }, today)).toBe(true);
    expect(canReviewSourcingResponses({
      sealed_bidding: true,
      deadline: null,
      status: "Cancelled",
    }, today)).toBe(true);
  });
});
