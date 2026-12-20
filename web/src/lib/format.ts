export function fmtClock(ms: number): string {
  const total = Math.ceil(Math.max(0, ms) / 1000);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}
export function fmtDateTime(iso: string): string {
  return new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}
/** ISO -> value for <input type="datetime-local"> in the user's timezone. */
export function toLocalInput(iso: string): string {
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}
export function fromLocalInput(v: string): string {
  return new Date(v).toISOString();
}
export function fmtDuration(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return s ? `${m}m ${s}s` : `${m}m`;
}
export const STATE_LABEL: Record<string, string> = {
  draft: "Draft", scheduled: "Scheduled", research: "Research", live: "Live", scoring: "Scoring", ended: "Ended",
};
export const KIND_LABEL: Record<string, string> = {
  opening: "Opening", rebuttal: "Rebuttal", free_fire: "Free Fire", cross_questioning: "Cross-questioning", closing: "Closing", research: "Research", break: "Break",
};
