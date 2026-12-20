import { createContext, useContext } from "react";
import type { Bundle, Debate, Student, Team } from "../../lib/types";

export interface Teammate { student_id: string; display_name: string; online: boolean }
export interface StudentCtx {
  data: Bundle;
  debate: Debate;
  me: Student | undefined;
  team: Team | undefined;
  teammates: Teammate[];
  serverNow: () => number;
  online: boolean;
}
export const StudentContext = createContext<StudentCtx | null>(null);
export function useStudent(): StudentCtx {
  const v = useContext(StudentContext);
  if (!v) throw new Error("useStudent outside StudentApp");
  return v;
}
