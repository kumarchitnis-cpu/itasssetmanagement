export interface SourcingEventReviewState {
  sealed_bidding: boolean;
  deadline: string | null;
  status: string;
}

export function canReviewSourcingResponses(
  event: SourcingEventReviewState,
  today = new Date(),
): boolean {
  if (!event.sealed_bidding || event.status === "Awarded" || event.status === "Cancelled") {
    return true;
  }
  return !!event.deadline && today.toISOString().slice(0, 10) > event.deadline;
}
