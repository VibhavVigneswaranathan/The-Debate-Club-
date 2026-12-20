import { useCallback, useEffect, useState } from "react";
import { supabase } from "../../../lib/supabase";
import { api } from "../../../lib/api";
import { useAction } from "../../../hooks/useAction";
import { Badge, Banner, Button, Card, Empty, Modal, copyText } from "../../../components/ui";
import { fmtDateTime } from "../../../lib/format";
import { useDebate } from "../context";

interface LinkStatus { student_id: string; link_expires_at: string; redeemed_at: string | null; revoked_at: string | null }
interface Presence { student_id: string; online: boolean }
interface NewLink { student_id: string; token: string; expires_at: string }

export default function Students() {
  const d = useDebate();
  const { busy, run } = useAction();
  const [links, setLinks] = useState<LinkStatus[]>([]);
  const [presence, setPresence] = useState<Presence[]>([]);
  const [issued, setIssued] = useState<NewLink[] | null>(null);
  const [ttl, setTtl] = useState(1440);
  const can = d.can("can_manage_students") && !d.closed && d.online;
  const students = d.data.students;
  const teamName = (id: string | null) => d.data.teams.find((t) => t.id === id)?.name ?? "Unassigned";

  const refresh = useCallback(async () => {
    const [l, p] = await Promise.all([supabase.rpc("list_student_link_status", { p_debate: d.debateId }), supabase.rpc("list_presence", { p_debate: d.debateId })]);
    if (!l.error) setLinks((l.data ?? []) as LinkStatus[]);
    if (!p.error) setPresence((p.data ?? []) as Presence[]);
  }, [d.debateId]);
  useEffect(() => { void refresh(); }, [refresh, d.state.presenceTick, d.data.students.length]);
  useEffect(() => { const iv = window.setInterval(() => void refresh(), 20000); return () => window.clearInterval(iv); }, [refresh]);

  const statusOf = (id: string) => {
    const l = links.find((x) => x.student_id === id);
    if (!l) return <Badge>No link</Badge>;
    if (l.revoked_at) return <Badge tone="warn">Withdrawn</Badge>;
    if (new Date(l.link_expires_at) < new Date()) return <Badge tone="warn">Expired</Badge>;
    return <Badge tone={l.redeemed_at ? "good" : "neutral"}>{l.redeemed_at ? "Opened" : "Not opened"} · until {fmtDateTime(l.link_expires_at)}</Badge>;
  };
  const urlFor = (token: string) => `${window.location.origin}/join#t=${token}`;
  const nameOf = (id: string) => students.find((s) => s.id === id)?.display_name ?? id;

  const one = (id: string) => run(`l-${id}`, async () => { setIssued([await api.issueLink(id, ttl)]); await refresh(); });
  const all = () => run("all", async () => { const r = await api.issueAllLinks(d.debateId, false, ttl); if (r.links.length === 0) throw new Error("Every student already has an active link."); setIssued(r.links); await refresh(); });
  const revoke = (id: string) => run(`r-${id}`, async () => { await api.revokeLinks(id); await refresh(); }, "Link withdrawn");

  return (
    <div className="space-y-4">
      <Card title="Students" actions={
        <>
          <label className="flex items-center gap-1 text-xs text-muted">Valid for
            <select className="rounded border border-line bg-white px-1 py-1 text-sm" value={ttl} onChange={(e) => setTtl(Number(e.target.value))}>
              <option value={60}>1 hour</option><option value={240}>4 hours</option><option value={1440}>1 day</option><option value={10080}>7 days</option>
            </select></label>
          <Button disabled={!can || students.length === 0} loading={busy === "all"} onClick={() => void all()}>Generate links for everyone without one</Button>
        </>}>
        <p className="mb-3 text-sm text-muted">Each student gets their own link for this debate. It stops working when you remove the student, reissue it, or end the debate. Links are shown only once.</p>
        {students.length === 0 ? <Empty>Add students on the Team Randomisation page.</Empty> : (
          <ul className="divide-y divide-line">
            {students.map((s) => {
              const online = presence.find((p) => p.student_id === s.id)?.online;
              return (
                <li key={s.id} className="flex flex-wrap items-center gap-2 py-2">
                  <span className={`h-2.5 w-2.5 rounded-full ${online ? "bg-green-600" : "bg-black/20"}`} role="img" aria-label={online ? "Online" : "Offline"} />
                  <span className="min-w-0 flex-1"><span className="font-medium">{s.display_name}</span> <span className="text-sm text-muted">· {teamName(s.team_id)}</span></span>
                  {statusOf(s.id)}
                  <Button variant="secondary" disabled={!can} loading={busy === `l-${s.id}`} onClick={() => void one(s.id)}>{links.some((l) => l.student_id === s.id) ? "Reissue" : "Generate link"}</Button>
                  <Button variant="ghost" disabled={!can || !links.some((l) => l.student_id === s.id)} loading={busy === `r-${s.id}`} onClick={() => void revoke(s.id)}>Withdraw</Button>
                </li>
              );
            })}
          </ul>
        )}
        <p className="mt-3 text-xs text-muted">The dot shows whether a student's screen is currently connected. It is not an attendance record and nothing is stored over time.</p>
      </Card>
      {issued && (
        <Modal title={issued.length === 1 ? "Student link" : `${issued.length} student links`} onClose={() => setIssued(null)} wide>
          <Banner kind="warn">Copy these now. For security they can't be shown again; reissue a link if you lose it. Send each one only to that student.</Banner>
          <ul className="my-3 space-y-2">
            {issued.map((l) => (
              <li key={l.student_id} className="rounded-md border border-line p-2 text-sm">
                <p className="font-medium">{nameOf(l.student_id)}</p>
                <p className="break-all text-xs text-muted">{urlFor(l.token)}</p>
                <button className="mt-1 text-xs text-accent underline" onClick={() => void copyText(urlFor(l.token))}>Copy link</button>
              </li>
            ))}
          </ul>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => void copyText(issued.map((l) => `${nameOf(l.student_id)}: ${urlFor(l.token)}`).join("\n"))}>Copy all</Button>
            <Button onClick={() => setIssued(null)}>Done</Button>
          </div>
        </Modal>
      )}
    </div>
  );
}
