import { AlertTriangle, Banknote, ListChecks, OctagonAlert } from "lucide-react";

const formatter = new Intl.NumberFormat("en-PK", { maximumFractionDigits: 2, minimumFractionDigits: 2 });

export default function KpiStrip({ kpis = {} }) {
  const difference = kpis.tax_difference_rs ?? kpis.tax_difference;
  const metrics = [
    ["Total checks", kpis.total_checks, ListChecks, "neutral"],
    ["Errors found", kpis.errors_found, AlertTriangle, kpis.errors_found ? "amber" : "green"],
    ["Critical issues", kpis.critical_issues, OctagonAlert, kpis.critical_issues ? "red" : "green"],
    ["Tax difference", difference == null ? null : "Rs. " + formatter.format(difference), Banknote, difference ? "red" : "green"],
  ];
  return (
    <div className="kpi-grid">
      {metrics.map(([label, value, Icon, tone]) => (
        <div key={label} className={"surface kpi-card metric-" + tone}>
          <span className="kpi-label"><Icon size={16} />{label}</span>
          <strong>{value ?? "—"}</strong>
        </div>
      ))}
    </div>
  );
}
