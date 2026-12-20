import { useEffect, useRef, useState, type FormEvent } from "react";
import { supabase } from "../../lib/supabase";
import { Banner, Button, Card, Input } from "../../components/ui";
import { useStudent } from "./context";

interface Chat { id: string; from: string; text: string; mine: boolean }

/**
 * Ephemeral room for one team. Messages and typing signals travel over a private Realtime
 * channel that only members of this team may join; this app never writes them anywhere and
 * teachers have no access. Sender names come from the sender's own device, so treat the
 * room as informal. Messages exist only while this page is open.
 */
export default function TeamRoom() {
  const { debate, me, team, teammates, data } = useStudent();
  const [chat, setChat] = useState<Chat[]>([]);
  const [text, setText] = useState("");
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [typing, setTyping] = useState<Record<string, number>>({});
  const channel = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const lastTyping = useRef(0);
  const end = useRef<HTMLDivElement>(null);
  const nameOf = (id: string) => data.students.find((s) => s.id === id)?.display_name ?? "Teammate";

  useEffect(() => {
    if (!team || !me) return;
    const ch = supabase.channel(`team:${debate.id}:${team.id}`, { config: { private: true, broadcast: { self: false } } });
    ch.on("broadcast", { event: "msg" }, ({ payload }) => {
      const p = payload as { id: string; from: string; text: string };
      if (typeof p?.text !== "string" || p.from === me.id) return;
      setChat((c) => [...c.slice(-199), { id: p.id, from: p.from, text: p.text.slice(0, 1000), mine: false }]);
      setTyping((t) => { const n = { ...t }; delete n[p.from]; return n; });
    }).on("broadcast", { event: "typing" }, ({ payload }) => {
      const from = (payload as { from?: string })?.from;
      if (from && from !== me.id) setTyping((t) => ({ ...t, [from]: Date.now() }));
    }).subscribe((status) => {
      setReady(status === "SUBSCRIBED");
      setFailed(status === "CHANNEL_ERROR" || status === "TIMED_OUT");
    });
    channel.current = ch;
    return () => { channel.current = null; void supabase.removeChannel(ch); setReady(false); };
  }, [debate.id, team?.id, me?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // typing indicators expire after 3 seconds without a new signal
  useEffect(() => {
    const iv = window.setInterval(() => setTyping((t) => {
      const now = Date.now();
      const keep = Object.fromEntries(Object.entries(t).filter(([, at]) => now - at < 3000));
      return Object.keys(keep).length === Object.keys(t).length ? t : keep;
    }), 1000);
    return () => window.clearInterval(iv);
  }, []);
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [chat]);

  const onType = (v: string) => {
    setText(v);
    const now = Date.now();
    if (v && ready && me && now - lastTyping.current > 2000) {
      lastTyping.current = now;
      void channel.current?.send({ type: "broadcast", event: "typing", payload: { from: me.id } });
    }
  };
  async function send(e: FormEvent) {
    e.preventDefault();
    const t = text.trim();
    if (!t || !ready || !me) return;
    const msg = { id: crypto.randomUUID(), from: me.id, text: t.slice(0, 1000) };
    setText("");
    setChat((c) => [...c.slice(-199), { ...msg, mine: true }]);
    await channel.current?.send({ type: "broadcast", event: "msg", payload: msg });
  }

  if (!team) return <Card title="Team Room"><p className="text-sm text-muted">You'll be able to talk with your team here once your teacher has placed you in one.</p></Card>;
  const typers = Object.keys(typing).map(nameOf);
  return (
    <Card title={`Team Room · ${team.name}`}>
      <div className="mb-3 flex flex-wrap gap-3 text-sm">
        {teammates.map((m) => (
          <span key={m.student_id} className="inline-flex items-center gap-1.5">
            <span className={`h-2.5 w-2.5 rounded-full ${m.online ? "bg-green-600" : "bg-black/20"}`} role="img" aria-label={m.online ? "Online" : "Offline"} />{m.display_name}
          </span>
        ))}
      </div>
      {failed && <div className="mb-3"><Banner kind="error">Couldn't connect to the team room. It will keep retrying; check your connection.</Banner></div>}
      <div className="max-h-[45vh] min-h-40 space-y-2 overflow-y-auto rounded-md border border-line bg-paper p-3" aria-live="polite">
        {chat.length === 0 && <p className="text-sm text-muted">Only your team can see this room. Messages aren't saved and disappear when you leave.</p>}
        {chat.map((c) => (
          <div key={c.id} className={c.mine ? "ml-10 rounded-lg bg-accent px-3 py-2 text-sm text-white" : "mr-10 rounded-lg border border-line bg-white px-3 py-2 text-sm"}>
            {!c.mine && <p className="text-xs font-medium text-muted">{nameOf(c.from)}</p>}{c.text}
          </div>
        ))}
        <div ref={end} />
      </div>
      <p className="mt-1 h-5 text-xs text-muted" aria-live="polite">{typers.length > 0 && `${typers.join(", ")} ${typers.length === 1 ? "is" : "are"} typing…`}</p>
      <form onSubmit={send} className="flex gap-2">
        <Input className="flex-1" maxLength={1000} placeholder={ready ? "Message your team" : "Connecting…"} value={text} disabled={!ready} onChange={(e) => onType(e.target.value)} />
        <Button type="submit" disabled={!ready || !text.trim()}>Send</Button>
      </form>
    </Card>
  );
}
