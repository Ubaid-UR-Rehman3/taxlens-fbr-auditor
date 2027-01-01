import { AlertCircle, AlertTriangle, FileSearch, ShieldCheck, Workflow } from "lucide-react";
import UploadSection from "../components/UploadSection";
import PipelineTracker from "../components/PipelineTracker";
import KpiStrip from "../components/KpiStrip";
import AuditTable, { StatusBadge } from "../components/AuditTable";
import ExportBar from "../components/ExportBar";

function ReportPlaceholder({ busy }) {
  return (
    <section className="report-stack report-placeholder" aria-label="Audit results" aria-busy={busy}>
      <div className="report-heading">
        <div><div className="report-title"><h2>Audit results</h2></div>
          <p role="status">{busy ? "Findings will appear after Structured Output finishes." : "Run another audit to generate a report."}</p>
        </div>
      </div>
      <div className="kpi-grid" aria-hidden="true">
        {[0, 1, 2, 3].map((index) => (
          <div className="surface kpi-card report-skeleton-card" key={index}>
            <span className="skeleton-line skeleton-label" /><span className="skeleton-line skeleton-value" />
          </div>
        ))}
      </div>
      <div className="surface report-skeleton-table" aria-hidden="true">
        {[0, 1, 2].map((index) => (
          <div className="report-skeleton-row" key={index}>
            <span className="skeleton-line" /><span className="skeleton-line" /><span className="skeleton-line" />
          </div>
        ))}
      </div>
    </section>
  );
}

export default function AuditStudio({ result, pending, failure, pipeline, onFile, onSample }) {
  const busy = Boolean(pending);

  return (
    <div className="page-stack">
      <header className="page-heading print:hidden">
        <span className="page-icon tone-mint"><ShieldCheck size={23} /></span>
        <div><h1>Audit Studio</h1><p>Validate an invoice, review findings and export the corrected data.</p></div>
      </header>
      <UploadSection onFile={onFile} onSample={onSample} pending={pending} />
      <section className="surface pipeline-section">
        <div className="section-head">
          <div className="section-title"><Workflow size={18} /><h2>Audit pipeline</h2></div>
          {busy && <span className="pipeline-running" role="status"><i />Auditing {pending}</span>}
        </div>
        <PipelineTracker
          active={pipeline.active} busy={busy} stages={result?.pipeline_stages ?? pipeline.stages}
          demo={result?.demo} stopped={Boolean(failure)}
        />
      </section>
      {failure && (
        <div className="notice notice-error pipeline-error print:hidden" role="alert">
          <AlertCircle size={19} />
          <div><strong>{failure.stage} stopped</strong><p>{failure.message}</p></div>
        </div>
      )}
      {result && !busy && !failure ? (
        <section className="report-stack" aria-label="Audit report">
          {result.demo && (
            <div className="notice notice-demo" role="status">
              <AlertTriangle size={18} /><span><strong>Demo data.</strong> This offline sample uses illustrative timings and findings.</span>
            </div>
          )}
          <div className="report-heading">
            <div>
              <div className="report-title"><h2>Audit results</h2><StatusBadge status={result.overall_status} /></div>
              <p>{result.corrected_fbr_json?.invoice_number ?? result.corrected_fbr_json?.invoiceNumber ?? result.name}</p>
            </div>
            <ExportBar result={result} />
          </div>
          <KpiStrip kpis={result.kpis} />
          <AuditTable key={result.id} findings={result.findings} status={result.overall_status} />
        </section>
      ) : busy || failure ? <ReportPlaceholder busy={busy} /> : (
        <div className="surface empty-panel">
          <span className="page-icon tone-neutral"><FileSearch size={24} /></span>
          <h2>No audit results yet</h2>
          <p>Upload an invoice or choose a sample to get started.</p>
        </div>
      )}
    </div>
  );
}
