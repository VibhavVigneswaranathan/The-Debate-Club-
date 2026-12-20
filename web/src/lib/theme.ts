import type { Subject } from "./types";

// Exact accent colours supplied for the platform. Do not alter.
export const MANAGER_ACCENT = "#80634D";
export const SUBJECT_ACCENT: Record<Subject, string> = {
  english: "#945B64",
  hindi: "#B66B4F",
  combined_science: "#718C72",
  environmental_management: "#496F58",
  global_perspectives: "#548C8A",
  extended_mathematics: "#647D9B",
};
export const SUBJECT_LABEL: Record<Subject, string> = {
  english: "English",
  hindi: "Hindi",
  combined_science: "Combined Science",
  environmental_management: "Environmental Management",
  global_perspectives: "Global Perspectives",
  extended_mathematics: "Extended Mathematics",
};
export const SUBJECTS = Object.keys(SUBJECT_LABEL) as Subject[];
export const NEUTRAL_ACCENT = "#3d4651"; // used only where no subject is set (teacher/student without a subject)

export function accentFor(subject: Subject | null | undefined): string {
  return subject ? SUBJECT_ACCENT[subject] : NEUTRAL_ACCENT;
}
export function applyAccent(color: string): void {
  document.documentElement.style.setProperty("--accent", color);
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", color);
}
