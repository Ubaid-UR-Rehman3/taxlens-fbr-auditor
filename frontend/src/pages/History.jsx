import { ArrowRight, History as HistoryIcon, FileJson, FileSpreadsheet, Trash2 } from "lucide-react";
import { saveCsv, saveJson } from "../export";
import { StatusBadge } from "../components/AuditTable";

const timestamp = new Intl.DateTimeFormat("en-PK", { dateStyle: "medium", timeStyle: "short" });

function formatDate(entry) {
  const date = new Date(entry.createdAt ?? entry.id);
  return Number.isNaN(date.valueOf()) ? "Date unavailable" : timestamp.format(date);
}

export default function History({ items, onOpen, onClear }) {
  return (
    <div className="page-stack">
      <header className="page-heading">
        <span className="page-icon tone-sky"><HistoryIcon size={23} /></span>
        <div><h1>History &amp; Reports</h1><p>Reopen audit findings or export reports saved in this browser.</p></div>
      </header>
      {items.length ? (
        <section className="surface history-panel">
          <div className="section-head history-heading">
            <div className="section-title"><h2>Recent audits</h2><span className="count-pill">{items.length}</span></div>
            <button className="button button-quiet button-small" onClick={() => {
              if (window.confirm("Clear the audit history stored in this browser?")) onClear();
            }}><Trash2 size={15} /> Clear history</button>
          </div>
          <div className="table-scroll" tabIndex={0} aria-label="Audit history table">
            <table className="data-table history-table">
              <thead><tr><th>Invoice</th><th>Status</th><th>Audited</th><th>Actions</th></tr></thead>
              <tbody>
                {items.map((entry) => {
                  const name = entry.corrected_fbr_json?.invoice_number ?? entry.corrected_fbr_json?.invoiceNumber ?? entry.name;
                  return (
                    <tr key={entry.id}>
                      <th scope="row"><strong>{name}</strong><p>{entry.name}{entry.demo ? " · Offline sample" : ""}</p></th>
                      <td><StatusBadge status={entry.overall_status} /></td>
                      <td className="history-date">{formatDate(entry)}</td>
                      <td>
                        <div className="history-actions">
                          <button className="button button-secondary button-small" onClick={() => onOpen(entry)}>Reopen <ArrowRight size={14} /></button>
                          <button className="icon-button" aria-label={"Export CSV for " + name} title="Export CSV" onClick={() => saveCsv(entry)}><FileSpreadsheet size={17} /></button>
                          <button className="icon-button" aria-label={"Export JSON for " + name} title="Export JSON" disabled={!entry.corrected_fbr_json} onClick={() => saveJson(entry)}><FileJson size={17} /></button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      ) : (
        <section className="surface empty-panel history-empty">
          <span className="page-icon tone-neutral"><HistoryIcon size={26} /></span>
          <h2>No audits yet</h2><p>Completed audits appear here and can be reopened any time.</p>
          <a className="button button-primary" href="#audit">Go to Audit Studio <ArrowRight size={16} /></a>
        </section>
      )}
    </div>
  );
}
