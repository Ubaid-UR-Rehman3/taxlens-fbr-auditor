import { Fragment, useState } from "react";
import { ChevronDown, CircleCheck, Languages, ListChecks } from "lucide-react";
import CitationLinks from "./CitationLinks";

const statusLabels = { PASS: "Passed", WARNING: "Warning", CRITICAL: "Critical", READY: "Ready", BLOCKED: "Blocked" };
const display = (value) => (value == null || String(value).trim() === "" ? "Missing" : String(value));
const prettify = (value) => value.replace(/_/g, " ").replace(/\bntn\b/gi, "NTN").replace(/\bcnic\b/gi, "CNIC")
  .replace(/\buom\b/gi, "UOM").replace(/\bhs\b/gi, "HS").replace(/^./, (first) => first.toUpperCase());

export function StatusBadge({ status }) {
  return <span className={"status-badge status-" + (status ?? "unknown").toLowerCase()}><i />{statusLabels[status] ?? status ?? "Unknown"}</span>;
}

function fieldParts(field) {
  const item = /^items\[(\d+)\]\.(.+)$/.exec(field);
  return item ? [prettify(item[2]), "Item " + (Number(item[1]) + 1)] : [prettify(field), null];
}

export default function AuditTable({ findings = [], status }) {
  const issues = findings.filter((finding) => finding.status !== "PASS").length;
  const [filter, setFilter] = useState(status === "BLOCKED" && issues ? "issues" : "all");
  const [urdu, setUrdu] = useState(false);
  const [expanded, setExpanded] = useState(null);
  const matches = (finding) => filter === "all" || (filter === "issues" ? finding.status !== "PASS" : finding.status === "PASS");
  const visible = findings.filter(matches).length;
  const headings = urdu ? ["خانہ", "جمع شدہ", "متوقع", "حیثیت"] : ["Field", "Submitted", "Expected", "Status"];

  return (
    <section className="surface findings-panel">
      <div className="findings-toolbar">
        <div className="section-title"><ListChecks size={18} /><h2>Findings</h2><span className="count-pill">{visible}</span></div>
        <div className="findings-controls">
          <div className="switcher" role="group" aria-label="Filter findings">
            {[["all", "All"], ["issues", "Issues"], ["passed", "Passed"]].map(([id, label]) => (
              <button key={id} aria-pressed={filter === id} onClick={() => setFilter(id)}>{label}</button>
            ))}
          </div>
          <div className="switcher language-switch" role="group" aria-label="Findings language">
            <Languages size={15} aria-hidden="true" />
            <button aria-pressed={!urdu} onClick={() => setUrdu(false)}>EN</button>
            <button aria-label="Urdu" lang="ur" aria-pressed={urdu} onClick={() => setUrdu(true)}>اردو</button>
          </div>
        </div>
      </div>
      <div className="table-scroll" tabIndex={0} aria-label="Findings table">
        <table className="data-table audit-findings">
          <thead><tr>
            {headings.map((heading) => <th key={heading} scope="col" lang={urdu ? "ur" : "en"}>{heading}</th>)}
            <th scope="col"><span className="sr-only">Sources</span></th>
          </tr></thead>
          <tbody>
            {findings.map((finding, index) => {
              const [label, location] = fieldParts(finding.field);
              const hidden = !matches(finding);
              const reason = urdu ? finding.short_reason_ur ?? finding.explanation?.ur : finding.short_reason_en ?? finding.explanation?.en;
              const hasCitation = Boolean(finding.rule_citation ?? finding.citation);

              return (
                <Fragment key={index}>
                  <tr className={hidden ? "audit-filtered" : ""}>
                    <th scope="row">
                      <span className="finding-label">{label}{location && <small>{location}</small>}</span>
                      {reason && <p className={urdu ? "finding-reason urdu" : "finding-reason"} dir={urdu ? "rtl" : "ltr"} lang={urdu ? "ur" : "en"}>{reason}</p>}
                    </th>
                    <td><span className={"finding-value " + (finding.status !== "PASS" ? "submitted-issue" : "")}>{display(finding.submitted_value)}</span></td>
                    <td><span className="finding-value expected-value">{display(finding.expected_value)}</span></td>
                    <td><StatusBadge status={finding.status} /></td>
                    <td>{hasCitation && <button className="icon-button citation-toggle" aria-label={"Sources for " + label} aria-expanded={expanded === index} onClick={() => setExpanded(expanded === index ? null : index)}><ChevronDown size={17} /></button>}</td>
                  </tr>
                  {hasCitation && <tr className={"finding-sources" + (expanded !== index || hidden ? " citation-collapsed" : "")}>
                    <td colSpan={5}><CitationLinks citation={finding.rule_citation ?? finding.citation} /></td>
                  </tr>}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
      {!visible && <div className="table-empty"><CircleCheck size={20} />No findings match this filter.</div>}
    </section>
  );
}
