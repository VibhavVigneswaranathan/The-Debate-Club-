import { ApiError } from "./api";

const MESSAGES: Record<string, string> = {
  version_conflict: "Someone else changed this at the same time. The latest version has been loaded; please try again.",
  forbidden: "You don't have permission to do that.",
  debate_closed: "This debate has ended or been deleted, so it can no longer be changed.",
  invalid_state_transition: "That isn't a valid next step for this debate.",
  free_fire_not_enabled: "Enable Free Fire in the debate settings first.",
  cross_questioning_not_enabled: "Enable cross-questioning in the debate settings first.",
  exceeds_debate_cross_question_limit: "That is above the debate's cross-question limit.",
  scoring_not_open: "Scores can be entered once the debate is live.",
  debate_not_running: "Timers can only run while the debate is in research or live.",
  timer_not_idle: "That timer has already been started.",
  results_incomplete: "Choose a winner and enter a final score for every team before publishing.",
  results_not_ready: "Results can be published once the debate reaches scoring.",
  removed_student_cannot_be_reinstated: "Removed students can't be reinstated. Add them again as a new student.",
  account_locked: "Too many failed attempts. Try again later.",
  invalid_credentials: "Email or password is incorrect.",
  account_inactive: "This account has been deactivated. Contact the System Manager.",
  ai_unavailable: "The AI service isn't available. The System Manager may need to enable it or add its API key.",
  ai_provider_error: "The AI provider returned an error. Please try again shortly.",
  ai_bad_response: "The AI returned something unusable. Please try again.",
  not_research_phase: "The Research Portal is only open during the research phase.",
  rate_limited: "You're sending messages too quickly. Wait a moment and try again.",
  invalid_link: "This link is invalid, has expired or has been withdrawn.",
  need_at_least_two_teams: "Create at least two teams first.",
  not_enough_students: "Add at least one student per team first.",
  transfer_debates_first: "This teacher still owns active debates. Transfer them first.",
  email_unavailable: "That email can't be used.",
};

export function humanError(e: unknown): string {
  if (e instanceof ApiError) {
    if (e.code === "account_locked") {
      const mins = Math.max(1, Math.ceil(Number((e.extra as { retry_after_seconds?: number } | undefined)?.retry_after_seconds ?? 900) / 60));
      return `Too many failed attempts. Try again in about ${mins} minute${mins === 1 ? "" : "s"}.`;
    }
    return MESSAGES[e.code] ?? (e.status === 0 ? "Can't reach the server. Check your connection." : "Something went wrong. Please try again.");
  }
  const err = e as { message?: string; code?: string } | null;
  const msg = err?.message ?? "";
  for (const k of Object.keys(MESSAGES)) if (msg.includes(k)) return MESSAGES[k];
  if (err?.code === "PT403" || err?.code === "42501") return MESSAGES.forbidden;
  if (err?.code === "23P01") return "That time overlaps another scheduled item.";
  if (err?.code === "23505") return "That already exists.";
  if (/fetch|network|failed to load/i.test(msg)) return "Can't reach the server. Check your connection.";
  return msg || "Something went wrong. Please try again.";
}
export const isNetworkError = (e: unknown): boolean => /fetch|network|failed to load/i.test((e as { message?: string })?.message ?? "");
