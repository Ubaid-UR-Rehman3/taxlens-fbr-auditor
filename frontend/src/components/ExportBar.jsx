import { FileJson, FileSpreadsheet, Printer } from "lucide-react";
import { saveCsv, saveJson } from "../export";

export default function ExportBar({ result }) {
  return (
    <div className="export-actions print:hidden" aria-label="Export audit">
      <button className="button button-secondary button-small" disabled={!result.corrected_fbr_json} onClick={() => saveJson(result)}><FileJson size={16} /> JSON</button>
      <button className="button button-secondary button-small" onClick={() => saveCsv(result)}><FileSpreadsheet size={16} /> CSV</button>
      <button className="button button-secondary button-small" onClick={() => window.print()}><Printer size={16} /> Print/PDF</button>
    </div>
  );
}
