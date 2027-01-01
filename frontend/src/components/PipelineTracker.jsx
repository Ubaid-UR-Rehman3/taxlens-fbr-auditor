import { BookOpenCheck, Calculator, Check, CircleAlert, FileJson, LoaderCircle, Minus, ScanLine } from "lucide-react";
import { STAGE_NAMES } from "../data/mockAuditData";

const icons = [ScanLine, BookOpenCheck, Calculator, FileJson];
const stageState = { completed: "Complete", skipped: "Skipped", failed: "Failed", running: "Running…" };
const timing = new Intl.NumberFormat("en", { maximumFractionDigits: 2 });

export default function PipelineTracker({ active, stages = [], demo, stopped, busy }) {
  return (
    <ol className="pipeline-grid" aria-label="Audit stages">
      {STAGE_NAMES.map((label, index) => {
        const stage = stages.find((entry) => entry.stage_name === label) ?? (stages[index]?.stage_name ? undefined : stages[index]);
        const status = stage ? stage.status ?? "completed" : active === label ? "running" : "waiting";
        const Icon = { completed: Check, skipped: Minus, failed: CircleAlert, running: LoaderCircle }[status] ?? icons[index];
        const elapsed = stage?.duration_ms;
        const time = Number.isFinite(elapsed) ? (elapsed < 1 ? "< 1 ms" : timing.format(elapsed) + " ms") : "";
        const state = stageState[status] ?? (stopped ? "Not run" : busy ? "Queued" : "Waiting");
        return (
          <li key={label} className={"pipeline-step step-" + status} aria-current={status === "running" ? "step" : undefined}>
            <span className="pipeline-icon"><Icon size={18} strokeWidth={1.9} /></span>
            <span className="pipeline-meta"><strong>{label}</strong>
              <small>{time && status === "completed" ? <span title={demo ? "Illustrative timing" : elapsed + " ms from the API"}>{time}</span> : state}</small>
            </span>
            {status === "failed" && <span className="pipeline-state" title={time || undefined}>Stopped</span>}
          </li>
        );
      })}
    </ol>
  );
}
