export const REPORT_REASONS = [
  { id: "spam", label: "Спам" },
  { id: "abuse", label: "Оскорбления / травля" },
  { id: "nsfw", label: "Неуместный контент 18+" },
  { id: "spoiler", label: "Спойлеры без пометки" },
  { id: "illegal", label: "Незаконный контент" },
  { id: "other", label: "Другое" },
] as const;

export type ReportReasonId = (typeof REPORT_REASONS)[number]["id"];
export type ReportTargetType = "thread" | "comment" | "short";

export function isReportReason(v: string): v is ReportReasonId {
  return REPORT_REASONS.some((r) => r.id === v);
}

export function reasonLabel(id: string): string {
  return REPORT_REASONS.find((r) => r.id === id)?.label || id;
}
