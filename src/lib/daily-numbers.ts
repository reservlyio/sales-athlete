export type DailyCallRow = { call_date: string; result: string };

export function countDialsToday(calls: DailyCallRow[], today: string): number {
  return calls.filter((call) => call.call_date === today).length;
}

export function countOwnerConversations(calls: DailyCallRow[], weekStart: string, today: string): number {
  return calls.filter(
    (call) =>
      call.call_date >= weekStart &&
      call.call_date <= today &&
      (call.result === "Talked to owner" || call.result === "Transferred"),
  ).length;
}
