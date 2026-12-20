import { useState } from "react";
import { api } from "../../lib/api";
import { useAction } from "../../hooks/useAction";
import { Badge, Banner, Button, Card, Empty, Field, Input, Modal, Select, Textarea, useConfirm } from "../../components/ui";
import type { Question, QuestionStatus } from "../../lib/types";
import { useDebate } from "./context";

const STATUS: { id: QuestionStatus; label: string }[] = [
  { id: "draft", label: "Draft" }, { id: "approved", label: "Approved" }, { id: "released", label: "Released to students" }, { id: "archived", label: "Archived" },
];

export default function Questions() {
  const d = useDebate();
  const { busy, run } = useAction();
  const [confirm, dialog] = useConfirm();
  const [text, setText] = useState("");
  const [count, setCount] = useState(5);
  const [guidance, setGuidance] = useState("");
  const [refining, setRefining] = useState<Question | null>(null);
  const can = d.can("can_manage_questions") && !d.closed;
  const qs = d.view.questions;

  const add = () => run("add", async () => {
    await d.insert("questions", { text: text.trim(), status: "draft", position: (qs.at(-1)?.position ?? 0) + 1 });
    setText("");
  });
  const generate = () => run("gen", async () => { await api.generateQuestions(d.debateId, count, guidance); await d.state.reloadKeys(["questions"]); }, "Draft questions added. Review them before releasing.");

  return (
    <div className="space-y-4">
      {dialog}
      <h2 className="text-lg font-semibold">Question Management</h2>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Add a question">
          <Textarea rows={3} maxLength={1000} placeholder="Type a debate question" value={text} onChange={(e) => setText(e.target.value)} disabled={!can} />
          <Button className="mt-2" disabled={!can || !text.trim()} loading={busy === "add"} onClick={() => void add()}>Add question</Button>
        </Card>
        <Card title="Generate with ChatGPT">
          <div className="grid grid-cols-[6rem_1fr] gap-2">
            <Field label="How many"><Input type="number" min={1} max={10} value={count} onChange={(e) => setCount(Number(e.target.value))} /></Field>
            <Field label="Guidance (optional)"><Input value={guidance} maxLength={500} placeholder="e.g. focus on economic impact" onChange={(e) => setGuidance(e.target.value)} /></Field>
          </div>
          <Button className="mt-2" disabled={!can || !d.online || !d.debate.motion} loading={busy === "gen"} onClick={() => void generate()}>Generate drafts</Button>
          {!d.debate.motion && <p className="mt-2 text-xs text-muted">Set the debate's motion first (Debate Controls → Overview).</p>}
          <p className="mt-2 text-xs text-muted">Drafts are never shown to students until you release them.</p>
        </Card>
      </div>

      <Card title={`Questions (${qs.length})`}>
        {qs.length === 0 ? <Empty>No questions yet.</Empty> : (
          <ul className="divide-y divide-line">
            {qs.map((q) => (
              <li key={q.id} className="space-y-2 py-3">
                <Textarea rows={2} defaultValue={q.text} disabled={!can} aria-label="Question text" key={`${q.id}-${q.version}-${q.text}`}
                  onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== q.text) void d.update("questions", q.id, { text: v }); }} />
                <div className="flex flex-wrap items-center gap-2">
                  <Select className="w-52" value={q.status} disabled={!can} aria-label="Status" onChange={(e) => void d.update("questions", q.id, { status: e.target.value })}>
                    {STATUS.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
                  </Select>
                  {q.source === "ai" && <Badge>AI draft</Badge>}
                  {q.status === "released" && <Badge tone="good">Visible to students</Badge>}
                  <span className="flex-1" />
                  <Button variant="secondary" disabled={!can || !d.online} onClick={() => setRefining(q)}>Refine with ChatGPT</Button>
                  <Button variant="ghost" disabled={!can} onClick={async () => { if (await confirm({ title: "Delete this question?", body: q.text, confirmLabel: "Delete", danger: true })) void d.remove("questions", q.id); }}>Delete</Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
      {refining && <Refine q={refining} onClose={() => setRefining(null)} onAccept={async (t) => { await d.update("questions", refining.id, { text: t }); setRefining(null); }} />}
    </div>
  );
}

function Refine({ q, onClose, onAccept }: { q: Question; onClose: () => void; onAccept: (t: string) => Promise<void> }) {
  const { busy, run } = useAction();
  const [instruction, setInstruction] = useState("Make it clearer and more open-ended.");
  const [suggestion, setSuggestion] = useState<string | null>(null);
  return (
    <Modal title="Refine question" onClose={onClose}>
      <p className="mb-2 rounded bg-paper p-2 text-sm">{q.text}</p>
      <Field label="What should change?"><Input value={instruction} onChange={(e) => setInstruction(e.target.value)} maxLength={500} /></Field>
      <Button className="mt-2" loading={busy === "r"} onClick={() => void run("r", async () => setSuggestion((await api.refineQuestion(q.id, instruction)).suggestion))}>Get suggestion</Button>
      {suggestion && (
        <div className="mt-3 space-y-2">
          <Banner kind="success">{suggestion}</Banner>
          <div className="flex justify-end gap-2"><Button variant="secondary" onClick={() => setSuggestion(null)}>Discard</Button><Button onClick={() => void onAccept(suggestion)}>Use this text</Button></div>
        </div>
      )}
    </Modal>
  );
}
