import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { api, ApiError } from "../../lib/api";
import { humanError } from "../../lib/errors";
import { Banner, Button, Card, Spinner, Textarea } from "../../components/ui";
import { useStudent } from "./context";

type Msg = { role: "user" | "assistant"; content: string };

/**
 * Privacy: the conversation exists ONLY in this component's memory. It is never written to
 * IndexedDB, localStorage or the database, and leaving this page (or the research phase
 * ending) discards it. The server receives it with each request and does not keep it.
 */
export default function Research() {
  const { debate, online } = useStudent();
  const open = debate.state === "research";
  const [messages, setMessages] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => { if (!open) { setMessages([]); setText(""); } }, [open]);
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [messages, busy]);

  async function send(e: FormEvent) {
    e.preventDefault();
    const content = text.trim();
    if (!content || busy) return;
    const next: Msg[] = [...messages, { role: "user", content }];
    setMessages(next); setText(""); setBusy(true); setError(null);
    try {
      const { reply } = await api.research(next);
      setMessages([...next, { role: "assistant", content: reply }]);
    } catch (err) {
      setError(humanError(err));
      if (err instanceof ApiError && err.code === "rate_limited") setMessages(next);
    } finally { setBusy(false); }
  }

  if (!open) {
    return (
      <Card title="Research Portal">
        <p className="text-sm text-muted">The Research Portal is only open while your teacher has the debate in its research phase.</p>
        <Link to="/s" className="mt-3 inline-block text-sm text-accent underline">Back to the Debate Portal</Link>
      </Card>
    );
  }
  return (
    <Card title="Research Portal" actions={messages.length > 0 ? <Button variant="ghost" onClick={() => { setMessages([]); setError(null); }}>Clear conversation</Button> : undefined}>
      <Banner>Private to you. This conversation is not saved anywhere and your teacher can't see it. Leaving this page clears it. Check any facts you plan to use.</Banner>
      <p className="mt-3 text-sm text-muted">Motion: <span className="text-ink">{debate.motion || debate.title}</span></p>
      <div className="mt-3 max-h-[50vh] min-h-40 space-y-3 overflow-y-auto rounded-md border border-line bg-paper p-3" aria-live="polite">
        {messages.length === 0 && <p className="text-sm text-muted">Ask for arguments, evidence, counter-arguments or ways to structure your points.</p>}
        {messages.map((m, i) => (
          <div key={i} className={m.role === "user" ? "ml-8 rounded-lg bg-accent px-3 py-2 text-sm text-white" : "mr-8 whitespace-pre-wrap rounded-lg border border-line bg-white px-3 py-2 text-sm"}>
            <span className="sr-only">{m.role === "user" ? "You: " : "Assistant: "}</span>{m.content}
          </div>
        ))}
        {busy && <p className="flex items-center gap-2 text-sm text-muted"><Spinner /> Thinking…</p>}
        <div ref={end} />
      </div>
      {error && <div className="mt-3"><Banner kind="error">{error}</Banner></div>}
      <form onSubmit={send} className="mt-3 flex gap-2">
        <Textarea rows={2} maxLength={2000} className="flex-1" placeholder="Ask a question…" value={text} disabled={!online}
          onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); e.currentTarget.form?.requestSubmit(); } }} />
        <Button type="submit" disabled={!text.trim() || !online} loading={busy}>Send</Button>
      </form>
      {!online && <p className="mt-2 text-xs text-muted">Research needs an internet connection.</p>}
    </Card>
  );
}
