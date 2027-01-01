import { useRef, useState } from "react";
import { AlertTriangle, ArrowRight, CheckCircle2, Clock3, FileUp, UploadCloud } from "lucide-react";
import { SAMPLE_OPTIONS } from "../data/mockAuditData";

const sampleIcons = { good: CheckCircle2, issue: AlertTriangle, time: Clock3 };
const extensions = /\.(pdf|png|jpe?g|xlsx?|json)$/i;
const media = /\.(pdf|png|jpe?g)$/i;
const mebibyte = 1024 * 1024;

export default function UploadSection({ onFile, onSample, pending }) {
  const input = useRef(null);
  const [dragging, setDragging] = useState(false);
  const [problem, setProblem] = useState("");
  const busy = Boolean(pending);

  function pick(file) {
    if (!file || busy) return;
    if (!extensions.test(file.name)) {
      setProblem("Choose a PDF, PNG, JPG, XLSX, XLS or JSON invoice.");
      return;
    }
    const limit = media.test(file.name) ? 14 : 16;
    if (file.size > limit * mebibyte || file.size === 0) {
      setProblem(file.size === 0 ? "This file is empty." : "This file exceeds the " + limit + " MiB limit.");
      return;
    }
    setProblem("");
    onFile(file);
  }

  return (
    <div className="intake-grid print:hidden">
      <section className="surface upload-card">
        <div className="section-title"><FileUp size={18} /><h2>Upload invoice</h2></div>
        <button
          type="button"
          className={"dropzone" + (dragging ? " is-dragging" : "")}
          disabled={busy}
          onClick={() => input.current?.click()}
          onDragOver={(event) => { event.preventDefault(); if (!busy) setDragging(true); }}
          onDragLeave={() => setDragging(false)}
          onDrop={(event) => {
            event.preventDefault();
            setDragging(false);
            if (event.dataTransfer.files.length > 1) setProblem("Upload one invoice at a time.");
            else pick(event.dataTransfer.files[0]);
          }}
        >
          <span className="dropzone-icon"><UploadCloud size={25} strokeWidth={1.7} /></span>
          <strong>{dragging ? "Drop to start audit" : "Drag and drop an invoice"}</strong>
          <span className="dropzone-formats">PDF, PNG, JPG, XLSX, XLS or JSON</span>
          <span className="button button-primary dropzone-button">Browse files <ArrowRight size={15} /></span>
        </button>
        <input
          ref={input}
          aria-label="Invoice file"
          type="file"
          tabIndex={-1}
          className="sr-only"
          accept=".pdf,.png,.jpg,.jpeg,.xlsx,.xls,.json"
          disabled={busy}
          onChange={(event) => {
            pick(event.target.files[0]);
            event.target.value = "";
          }}
        />
        {problem && <p role="alert" className="upload-problem">{problem}</p>}
      </section>
      <section className="surface sample-card">
        <div className="section-title"><FileUp size={18} /><h2>Sample invoices</h2></div>
        <p>Try an audit without uploading a file.</p>
        <div className="sample-list">
          {SAMPLE_OPTIONS.map(({ id, label, detail, tone }) => {
            const Icon = sampleIcons[tone];
            return (
              <button className="sample-option" key={id} disabled={busy} onClick={() => { setProblem(""); onSample(id); }}>
                <span className={"sample-icon sample-" + tone}><Icon size={16} /></span>
                <span><strong>{label}</strong><small>{detail}</small></span>
                <ArrowRight className="sample-arrow" size={16} />
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
