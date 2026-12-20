import { createContext, useContext } from "react";
import type { BundleState } from "../../hooks/useDebateBundle";
import type { Bundle, Debate, PermKey } from "../../lib/types";

export interface DebateCtx {
  debateId: string;
  userId: string;
  state: BundleState;
  data: Bundle; // last confirmed server data
  view: Bundle; // confirmed data + queued edits
  debate: Debate;
  serverNow: () => number;
  isPrimary: boolean;
  can: (p: PermKey) => boolean;
  closed: boolean; // ended or deleted: structure can no longer change
  online: boolean;
  update: (table: string, id: string, changes: Record<string, unknown>) => Promise<void>;
  insert: (table: string, values: Record<string, unknown>) => Promise<string>;
  remove: (table: string, id: string) => Promise<void>;
}
export const DebateContext = createContext<DebateCtx | null>(null);
export function useDebate(): DebateCtx {
  const v = useContext(DebateContext);
  if (!v) throw new Error("useDebate outside DebateScope");
  return v;
}
