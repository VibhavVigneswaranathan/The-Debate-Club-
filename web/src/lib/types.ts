export type Role = "manager" | "teacher" | "student";
export type DebateState = "draft" | "scheduled" | "research" | "live" | "scoring" | "ended";
export type Subject = "english" | "hindi" | "combined_science" | "environmental_management" | "global_perspectives" | "extended_mathematics";
export type RoundKind = "opening" | "rebuttal" | "free_fire" | "cross_questioning" | "closing" | "research" | "break";
export type QuestionStatus = "draft" | "approved" | "released" | "archived";

export interface Profile { id: string; role: "manager" | "teacher"; full_name: string; email: string; is_active: boolean }
export interface Debate {
  id: string; title: string; motion: string; description: string; state: DebateState; primary_teacher_id: string;
  free_fire_enabled: boolean; cross_questioning_enabled: boolean; max_cross_questions_per_team: number | null;
  student_grace_minutes: number; subject: Subject | null; ended_at: string | null; deleted_at: string | null;
  version: number; created_at: string;
}
export interface Team { id: string; debate_id: string; name: string; side: "proposition" | "opposition" | null; version: number }
export interface Student { id: string; debate_id: string; display_name: string; team_id: string | null; removed_at: string | null; version: number }
export interface Round {
  id: string; debate_id: string; position: number; kind: RoundKind; title: string; duration_seconds: number;
  team_id: string | null; max_questions_per_team: number | null; version: number;
}
export interface Timer {
  id: string; round_id: string; debate_id: string; state: "idle" | "running" | "paused" | "finished";
  duration_ms: number; elapsed_ms: number; started_at: string | null; version: number;
}
export interface Schedule { id: string; debate_id: string; round_id: string | null; title: string; starts_at: string; ends_at: string; version: number }
export interface Question { id: string; debate_id: string; text: string; status: QuestionStatus; position: number; source: "teacher" | "ai"; version: number }
export interface Score { id: string; debate_id: string; round_id: string; team_id: string; points: number; version: number }
export interface Result { id: string; debate_id: string; winner_team_id: string | null; status: "draft" | "published"; published_at: string | null; version: number }
export interface ResultScore { result_id: string; debate_id: string; team_id: string; final_score: number; version: number }
export interface Permission {
  debate_id: string; teacher_id: string; can_edit_debate: boolean; can_manage_teams: boolean; can_manage_students: boolean;
  can_manage_schedule: boolean; can_manage_rounds: boolean; can_control_timers: boolean; can_manage_questions: boolean;
  can_score: boolean; can_publish_results: boolean;
}
export type PermKey = Exclude<keyof Permission, "debate_id" | "teacher_id">;
export interface AiConfig {
  id: string; purpose: "team_randomisation" | "student_research" | "question_management"; provider: "gemini" | "openai";
  model: string; enabled: boolean; system_instructions: string; temperature: number | null; max_output_tokens: number; version: number;
}
export interface AiMemory { id: string; purpose: AiConfig["purpose"] | null; content: string; is_active: boolean; position: number }
export interface StudentIdentity { student_id: string; debate_id: string; display_name: string; user_id: string }

export interface Bundle {
  debate: Debate | null; rounds: Round[]; timers: Timer[]; teams: Team[]; students: Student[]; schedules: Schedule[];
  questions: Question[]; scores: Score[]; result: Result | null; resultScores: ResultScore[]; permissions: Permission[];
}
export const EMPTY_BUNDLE: Bundle = {
  debate: null, rounds: [], timers: [], teams: [], students: [], schedules: [], questions: [], scores: [], result: null, resultScores: [], permissions: [],
};
