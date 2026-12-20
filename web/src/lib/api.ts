import { supabase } from "./supabase";

export class ApiError extends Error {
  code: string;
  status: number;
  extra?: Record<string, unknown>;
  constructor(code: string, status: number, extra?: Record<string, unknown>) {
    super(code);
    this.code = code;
    this.status = status;
    this.extra = extra;
  }
}

/** Calls a Supabase Edge Function as the signed-in user and converts failures to ApiError. */
export async function callFn<T>(name: string, body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke(name, { body });
  if (error) {
    const ctx = (error as { context?: unknown }).context;
    if (ctx instanceof Response) {
      let parsed: Record<string, unknown> = {};
      try { parsed = await ctx.json(); } catch { /* ignore */ }
      throw new ApiError(String(parsed.error ?? "request_failed"), ctx.status, parsed);
    }
    throw new ApiError("network_error", 0);
  }
  return data as T;
}

export interface TeacherCreate { action: "create"; email: string; full_name: string; password: string }
export const api = {
  login: (email: string, password: string) =>
    callFn<{ session: { access_token: string; refresh_token: string }; role: "manager" | "teacher" }>("auth-login", { email, password }),
  recover: (email: string) => callFn<{ ok: true }>("auth-recover", { email }),
  createTeacher: (t: Omit<TeacherCreate, "action">) => callFn<{ ok: true; teacher_id: string }>("teacher-admin", { action: "create", ...t }),
  setTeacherActive: (teacher_id: string, active: boolean) => callFn<{ ok: true }>("teacher-admin", { action: "set_active", teacher_id, active }),
  impersonate: (teacher_id: string) =>
    callFn<{ session: { access_token: string; refresh_token: string } }>("manager-impersonate", { teacher_id }),
  issueLink: (student_id: string, ttl_minutes?: number) =>
    callFn<{ student_id: string; token: string; expires_at: string }>("student-links", { action: "issue", student_id, ttl_minutes }),
  issueAllLinks: (debate_id: string, force = false, ttl_minutes?: number) =>
    callFn<{ links: { student_id: string; token: string; expires_at: string }[] }>("student-links", { action: "issue_all", debate_id, force, ttl_minutes }),
  revokeLinks: (student_id: string) => callFn<{ ok: true }>("student-links", { action: "revoke", student_id }),
  joinWithToken: (token: string) =>
    callFn<{ student_id: string; debate_id: string; display_name: string; expires_at: string }>("student-join", { token }),
  randomise: (debate_id: string) =>
    callFn<{ method: "ai" | "csprng_fallback"; provider: string | null; assignment: Record<string, string> }>("ai-randomise-teams", { debate_id, dry_run: true }),
  generateQuestions: (debate_id: string, count: number, guidance: string) =>
    callFn<{ questions: unknown[] }>("ai-questions", { action: "generate", debate_id, count, guidance }),
  refineQuestion: (question_id: string, instruction: string) =>
    callFn<{ suggestion: string }>("ai-questions", { action: "refine", question_id, instruction }),
  research: (messages: { role: "user" | "assistant"; content: string }[]) => callFn<{ reply: string }>("ai-research", { messages }),
};
