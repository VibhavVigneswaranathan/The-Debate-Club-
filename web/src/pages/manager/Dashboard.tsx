import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "../../lib/supabase";
import { api, ApiError } from "../../lib/api";
import { humanError } from "../../lib/errors";
import { useAuth } from "../../state/auth";
import { useAction } from "../../hooks/useAction";
import { Badge, Banner, Button, Card, Empty, Field, FullPageSpinner, Input, Modal, Select, Textarea, Toggle, useConfirm, copyText } from "../../components/ui";
import { StateBadge } from "../../components/Shared";
import { SUBJECT_ACCENT, SUBJECT_LABEL } from "../../lib/theme";
import type { AiConfig, AiMemory, Debate, Profile } from "../../lib/types";

const PURPOSE_LABEL = { team_randomisation: "Team randomisation", student_research: "Student research", question_management: "Question management" } as const;

function generatePassword(): string {
  const sets = ["ABCDEFGHJKLMNPQRSTUVWXYZ", "abcdefghijkmnopqrstuvwxyz", "23456789", "!@#$%^&*?"];
  const all = sets.join("");
  const pick = (s: string) => s[crypto.getRandomValues(new Uint32Array(1))[0] % s.length];
  const chars = [...sets.map(pick), ...Array.from({ length: 12 }, () => pick(all))];
  for (let i = chars.length - 1; i > 0; i--) { const j = crypto.getRandomValues(new Uint32Array(1))[0] % (i + 1); [chars[i], chars[j]] = [chars[j], chars[i]]; }
  return chars.join("");
}

export default function ManagerDashboard() {
  const { profile, signOut, startImpersonation } = useAuth();
  const nav = useNavigate();
  const { busy, run } = useAction();
  const [confirm, confirmDialog] = useConfirm();
  const [teachers, setTeachers] = useState<Profile[] | null>(null);
  const [debates, setDebates] = useState<Debate[] | null>(null);
  const [configs, setConfigs] = useState<AiConfig[] | null>(null);
  const [memory, setMemory] = useState<AiMemory[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [created, setCreated] = useState<{ email: string; password: string } | null>(null);
  const [transfer, setTransfer] = useState<Debate | null>(null);

  const load = useCallback(async () => {
    const [t, d, c, m] = await Promise.all([
      supabase.from("profiles").select("id,role,full_name,email,is_active").eq("role", "teacher").order("full_name"),
      supabase.from("debates").select("*").order("created_at", { ascending: false }),
      supabase.from("ai_configurations").select("*").order("purpose"),
      supabase.from("ai_memory_entries").select("*").order("position"),
    ]);
    const err = t.error ?? d.error ?? c.error ?? m.error;
    if (err) { setLoadError(humanError(err)); return; }
    setLoadError(null);
    setTeachers(t.data as Profile[]); setDebates(d.data as Debate[]);
    setConfigs((c.data as AiConfig[]).map((x) => ({ ...x, temperature: x.temperature === null ? null : Number(x.temperature) })));
    setMemory(m.data as AiMemory[]);
  }, []);
  useEffect(() => { void load(); }, [load]);

  if (loadError) return <div className="mx-auto max-w-3xl p-6"><Banner kind="error">{loadError}</Banner><Button className="mt-3" onClick={() => void load()}>Retry</Button></div>;
  if (!teachers || !debates || !configs || !memory) return <FullPageSpinner />;
  const nameOf = (id: string) => teachers.find((t) => t.id === id)?.full_name ?? "Unknown teacher";

  async function createTeacher(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const form = e.currentTarget;
    const t = { full_name: String(f.get("name")), email: String(f.get("email")), password: String(f.get("password")) };
    const ok = await run("create", () => api.createTeacher(t), "Teacher account created");
    if (ok) { setCreated({ email: t.email, password: t.password }); form.reset(); await load(); }
  }

  async function setActive(t: Profile, active: boolean) {
    if (!active && !(await confirm({ title: `Deactivate ${t.full_name}?`, body: "They will be signed out of every device and can no longer sign in. Their debates must be transferred first.", confirmLabel: "Deactivate", danger: true }))) return;
    const ok = await run(`active-${t.id}`, async () => {
      try { await api.setTeacherActive(t.id, active); } catch (e) {
        if (e instanceof ApiError && e.code === "transfer_debates_first") {
          const titles = ((e.extra?.debates ?? []) as { title: string }[]).map((d) => d.title).join(", ");
          throw new Error(`${t.full_name} still owns: ${titles}. Use "Transfer ownership" below first.`);
        }
        throw e;
      }
    }, active ? "Teacher reactivated" : "Teacher deactivated");
    if (ok) await load();
  }

  async function openAs(teacherId: string, to: string) {
    await run(`open-${teacherId}`, async () => { await startImpersonation(teacherId); nav(to); });
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6 p-4 sm:p-6">
      {confirmDialog}
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-4">
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-accent">System Manager</p>
          <h1 className="text-2xl font-semibold">Administration</h1>
          <p className="text-sm text-muted">{profile?.full_name}</p>
        </div>
        <Button variant="secondary" onClick={() => void signOut()}>Sign out</Button>
      </header>

      <Card title="Teachers" actions={<Badge>{teachers.length}</Badge>}>
        <form onSubmit={createTeacher} className="mb-4 grid gap-3 rounded-md bg-paper p-3 sm:grid-cols-4">
          <Field label="Full name"><Input name="name" required maxLength={120} /></Field>
          <Field label="Email"><Input name="email" type="email" required /></Field>
          <Field label="Initial password" hint="Min. 12 chars, mixed case, digit, symbol.">
            <div className="flex gap-1"><Input name="password" id="mgr-pw" required minLength={12} />
              <Button variant="secondary" onClick={() => { const el = document.getElementById("mgr-pw") as HTMLInputElement; el.value = generatePassword(); }}>Generate</Button></div>
          </Field>
          <div className="flex items-end"><Button type="submit" className="w-full" loading={busy === "create"}>Create teacher</Button></div>
        </form>
        {created && (
          <div className="mb-4"><Banner kind="success">
            Account created for {created.email}. Share this initial password securely; it is not shown again:{" "}
            <code className="rounded bg-white px-1">{created.password}</code>{" "}
            <button className="underline" onClick={() => void copyText(created.password)}>Copy</button>{" "}
            <button className="underline" onClick={() => setCreated(null)}>Dismiss</button>
          </Banner></div>
        )}
        {teachers.length === 0 ? <Empty>No teachers yet. Create the first account above.</Empty> : (
          <ul className="divide-y divide-line">
            {teachers.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                <div>
                  <p className="font-medium">{t.full_name} {!t.is_active && <Badge tone="warn">Deactivated</Badge>}</p>
                  <p className="text-sm text-muted">{t.email}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button variant="secondary" disabled={!t.is_active} loading={busy === `open-${t.id}`} onClick={() => void openAs(t.id, "/t")}>Open teacher interface</Button>
                  <Button variant={t.is_active ? "ghost" : "secondary"} loading={busy === `active-${t.id}`} onClick={() => void setActive(t, !t.is_active)}>{t.is_active ? "Deactivate" : "Reactivate"}</Button>
                </div>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-3 text-xs text-muted">Opening a teacher's interface gives you a session as that teacher without their password. Forgotten passwords are reset by the teacher from the sign-in page.</p>
      </Card>

      <Card title="Debates and student access links">
        <p className="mb-3 text-sm text-muted">Access links are issued from a debate's Students tab. "Manage access links" opens it as the debate's primary teacher.</p>
        {debates.length === 0 ? <Empty>No debates yet.</Empty> : (
          <ul className="divide-y divide-line">
            {debates.map((d) => {
              const primary = teachers.find((t) => t.id === d.primary_teacher_id);
              return (
                <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                  <div className="flex items-start gap-3">
                    <span className="mt-1.5 h-3 w-3 rounded-full" style={{ background: d.subject ? SUBJECT_ACCENT[d.subject] : "#c9c5bd" }} title={d.subject ? SUBJECT_LABEL[d.subject] : "No subject"} />
                    <div>
                      <p className="font-medium">{d.title} <StateBadge state={d.state} /> {d.deleted_at && <Badge tone="warn">Deleted</Badge>}</p>
                      <p className="text-sm text-muted">Primary: {nameOf(d.primary_teacher_id)}{primary && !primary.is_active ? " (deactivated)" : ""}</p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button variant="secondary" disabled={!primary?.is_active || !!d.deleted_at} loading={busy === `open-${d.primary_teacher_id}`}
                      onClick={() => void openAs(d.primary_teacher_id, `/t/d/${d.id}/controls?tab=students`)}>Manage access links</Button>
                    <Button variant="ghost" disabled={!!d.deleted_at} onClick={() => setTransfer(d)}>Transfer ownership</Button>
                    {d.deleted_at && <Button variant="ghost" loading={busy === `restore-${d.id}`} onClick={() => void run(`restore-${d.id}`, async () => { const { error } = await supabase.rpc("restore_debate", { p_debate: d.id }); if (error) throw error; await load(); }, "Debate restored")}>Restore</Button>}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      <AiSection configs={configs} memory={memory} managerId={profile?.id ?? ""} reload={load} />

      {transfer && (
        <TransferModal debate={transfer} teachers={teachers.filter((t) => t.is_active && t.id !== transfer.primary_teacher_id)} onClose={() => setTransfer(null)}
          onDone={async () => { setTransfer(null); await load(); }} />
      )}
    </div>
  );
}

function TransferModal({ debate, teachers, onClose, onDone }: { debate: Debate; teachers: Profile[]; onClose: () => void; onDone: () => Promise<void> }) {
  const { busy, run } = useAction();
  const [to, setTo] = useState("");
  return (
    <Modal title={`Transfer "${debate.title}"`} onClose={onClose}>
      <p className="mb-3 text-sm text-muted">The new primary teacher controls co-teacher permissions. The previous primary stays on the debate with full permissions.</p>
      <Field label="New primary teacher">
        <Select value={to} onChange={(e) => setTo(e.target.value)}><option value="">Choose…</option>{teachers.map((t) => <option key={t.id} value={t.id}>{t.full_name}</option>)}</Select>
      </Field>
      <div className="mt-4 flex justify-end gap-2">
        <Button variant="secondary" onClick={onClose}>Cancel</Button>
        <Button disabled={!to} loading={busy === "t"} onClick={() => void run("t", async () => {
          const { error } = await supabase.rpc("transfer_debate_ownership", { p_debate: debate.id, p_new_primary: to, p_expected_version: debate.version });
          if (error) throw error;
          await onDone();
        }, "Ownership transferred")}>Transfer</Button>
      </div>
    </Modal>
  );
}

function AiSection({ configs, memory, managerId, reload }: { configs: AiConfig[]; memory: AiMemory[]; managerId: string; reload: () => Promise<void> }) {
  return (
    <Card title="AI management">
      <p className="mb-4 text-sm text-muted">
        These settings apply to every teacher and student. Teachers and students cannot read them. API keys are not stored here: set <code>GEMINI_API_KEY</code> and{" "}
        <code>OPENAI_API_KEY</code> as Edge Function secrets (<code>supabase secrets set</code>). Student research conversations are never stored, so there is nothing to review.
      </p>
      <div className="grid gap-4 lg:grid-cols-3">{configs.map((c) => <ConfigForm key={`${c.id}-${c.version}`} config={c} managerId={managerId} reload={reload} />)}</div>
      <h3 className="mb-2 mt-6 text-sm font-semibold">Central memory</h3>
      <p className="mb-3 text-xs text-muted">Short standing notes added to the prompt of every AI request for the chosen feature (or all features). Models have no built-in memory; these notes are re-sent each time and the total is capped, so keep them brief.</p>
      <MemoryEditor memory={memory} reload={reload} />
    </Card>
  );
}

function ConfigForm({ config, managerId, reload }: { config: AiConfig; managerId: string; reload: () => Promise<void> }) {
  const { busy, run } = useAction();
  const [f, setF] = useState(config);
  const set = <K extends keyof AiConfig>(k: K, v: AiConfig[K]) => setF((x) => ({ ...x, [k]: v }));
  const save = () => run("save", async () => {
    const { data, error } = await supabase.from("ai_configurations").update({
      provider: f.provider, model: f.model.trim(), enabled: f.enabled, system_instructions: f.system_instructions, temperature: f.temperature,
      max_output_tokens: f.max_output_tokens, updated_by: managerId, version: config.version + 1,
    }).eq("id", config.id).eq("version", config.version).select();
    if (error) throw error;
    if (!data || data.length === 0) throw new Error("version_conflict");
    await reload();
  }, "AI settings saved");
  return (
    <div className="space-y-3 rounded-md border border-line p-3">
      <h3 className="font-medium">{PURPOSE_LABEL[config.purpose]}</h3>
      <Field label="Provider"><Select value={f.provider} onChange={(e) => set("provider", e.target.value as AiConfig["provider"])}><option value="gemini">Gemini</option><option value="openai">ChatGPT (OpenAI)</option></Select></Field>
      <Field label="Model"><Input value={f.model} onChange={(e) => set("model", e.target.value)} /></Field>
      <div className="grid grid-cols-2 gap-2">
        <Field label="Temperature" hint="Blank = provider default"><Input type="number" min={0} max={2} step={0.1} value={f.temperature ?? ""} onChange={(e) => set("temperature", e.target.value === "" ? null : Number(e.target.value))} /></Field>
        <Field label="Max output tokens"><Input type="number" min={64} max={8192} value={f.max_output_tokens} onChange={(e) => set("max_output_tokens", Number(e.target.value))} /></Field>
      </div>
      <Field label="Instructions"><Textarea rows={5} maxLength={8000} value={f.system_instructions} onChange={(e) => set("system_instructions", e.target.value)} /></Field>
      <Toggle checked={f.enabled} onChange={(v) => set("enabled", v)} label="Enabled" />
      <Button className="w-full" loading={busy === "save"} onClick={() => void save()}>Save</Button>
    </div>
  );
}

function MemoryEditor({ memory, reload }: { memory: AiMemory[]; reload: () => Promise<void> }) {
  const { busy, run } = useAction();
  const [text, setText] = useState("");
  const [purpose, setPurpose] = useState<string>("");
  const [confirm, dialog] = useConfirm();
  const add = () => run("add", async () => {
    const { error } = await supabase.from("ai_memory_entries").insert({ content: text.trim(), purpose: purpose || null, position: memory.length + 1 });
    if (error) throw error;
    setText(""); await reload();
  }, "Memory note added");
  return (
    <div className="space-y-3">
      {dialog}
      {memory.length === 0 && <Empty>No memory notes yet.</Empty>}
      {memory.map((m) => (
        <div key={m.id} className="flex flex-wrap items-start gap-2 rounded-md border border-line p-2">
          <div className="min-w-0 flex-1">
            <p className="text-sm">{m.content}</p>
            <p className="text-xs text-muted">{m.purpose ? PURPOSE_LABEL[m.purpose] : "All features"}</p>
          </div>
          <Toggle checked={m.is_active} label="Active" onChange={(v) => void run(`m-${m.id}`, async () => { const { error } = await supabase.from("ai_memory_entries").update({ is_active: v }).eq("id", m.id); if (error) throw error; await reload(); })} />
          <Button variant="ghost" onClick={async () => { if (await confirm({ title: "Delete this note?", body: m.content, confirmLabel: "Delete", danger: true })) void run(`d-${m.id}`, async () => { const { error } = await supabase.from("ai_memory_entries").delete().eq("id", m.id); if (error) throw error; await reload(); }, "Note deleted"); }}>Delete</Button>
        </div>
      ))}
      <div className="grid gap-2 sm:grid-cols-[1fr_12rem_auto]">
        <Textarea rows={2} maxLength={2000} placeholder="e.g. Students are aged 14–16. Use British spelling." value={text} onChange={(e) => setText(e.target.value)} />
        <Select value={purpose} onChange={(e) => setPurpose(e.target.value)}>
          <option value="">All features</option>
          {Object.entries(PURPOSE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </Select>
        <Button disabled={text.trim().length === 0} loading={busy === "add"} onClick={() => void add()}>Add note</Button>
      </div>
    </div>
  );
}
