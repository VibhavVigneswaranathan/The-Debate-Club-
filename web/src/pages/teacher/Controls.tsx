import { useSearchParams } from "react-router-dom";
import { Tabs } from "../../components/ui";
import Overview from "./controls/Overview";
import RoundsSchedule from "./controls/RoundsSchedule";
import Timers from "./controls/Timers";
import Scoring from "./controls/Scoring";
import Students from "./controls/Students";
import CoTeachers from "./controls/CoTeachers";

const TABS = [
  { id: "overview", label: "Overview" },
  { id: "rounds", label: "Rounds & schedule" },
  { id: "timers", label: "Timers" },
  { id: "scoring", label: "Scoring & results" },
  { id: "students", label: "Students & access" },
  { id: "teachers", label: "Teachers" },
] as const;
type Tab = (typeof TABS)[number]["id"];

export default function Controls() {
  const [params, setParams] = useSearchParams();
  const raw = params.get("tab");
  const tab: Tab = TABS.some((t) => t.id === raw) ? (raw as Tab) : "overview";
  return (
    <div className="space-y-4">
      <h2 className="text-lg font-semibold">Debate Controls</h2>
      <Tabs tabs={[...TABS]} value={tab} onChange={(t) => setParams({ tab: t }, { replace: true })} />
      {tab === "overview" && <Overview />}
      {tab === "rounds" && <RoundsSchedule />}
      {tab === "timers" && <Timers />}
      {tab === "scoring" && <Scoring />}
      {tab === "students" && <Students />}
      {tab === "teachers" && <CoTeachers />}
    </div>
  );
}
