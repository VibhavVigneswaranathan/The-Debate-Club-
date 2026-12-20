import { useCallback, useState } from "react";
import { humanError } from "../lib/errors";
import { useToast } from "../state/toasts";

/** Runs an async operation with a busy key, a success toast and a readable error toast. */
export function useAction() {
  const [busy, setBusy] = useState<string | null>(null);
  const { push } = useToast();
  const run = useCallback(async (key: string, fn: () => Promise<unknown>, success?: string): Promise<boolean> => {
    setBusy(key);
    try {
      await fn();
      if (success) push("success", success);
      return true;
    } catch (e) {
      push("error", humanError(e));
      return false;
    } finally {
      setBusy(null);
    }
  }, [push]);
  return { busy, run };
}
