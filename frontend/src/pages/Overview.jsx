import { ArrowRight, ArrowUpRight, BookOpen, Check, Clock3, FileText, Layers3, ShieldCheck, Workflow } from "lucide-react";
import { COMPLIANCE_RULES, HS_RULES } from "../data/catalog";

const preview = [
  ["HS classification", "8504.4090"],
  ["Sales tax rate", "18.0%"],
  ["Modification window", "Within 72h"],
];

export default function Overview() {
  return (
    <div className="overview-view">
      <section className="overview-hero">
        <div className="hero-grid" aria-hidden="true" />
        <div className="hero-copy">
          <div className="hero-context"><ShieldCheck size={15} /> PRAL DI API v1.12</div>
          <h1>Pre-Submission<br className="hero-break" /> Firewall for FBR<br className="hero-break" /> <em>Digital Invoicing</em></h1>
          <p>Check invoices against Pakistani tariff codes, tax rates and FBR rules before submission.</p>
          <div className="hero-actions">
            <a className="button button-accent" href="#audit">Open Audit Studio <ArrowRight size={17} /></a>
            <a className="hero-link" href="#rules">Explore FBR rules <ArrowUpRight size={15} /></a>
          </div>
        </div>

        <div className="hero-visual" aria-label="Illustrative audit of a sample invoice">
          <div className="hero-orbit hero-orbit-one" aria-hidden="true" />
          <div className="hero-orbit hero-orbit-two" aria-hidden="true" />
          <div className="preview-shell">
            <div className="preview-top">
              <span><span className="preview-top-dot" /> Sample audit</span>
              <span className="preview-top-api">DI v1.12</span>
            </div>
            <div className="preview-invoice">
              <span className="preview-file"><FileText size={23} strokeWidth={1.7} /></span>
              <div><strong>Sale invoice</strong><p>Hybrid solar inverter</p></div>
              <span className="preview-ready"><span />READY</span>
            </div>
            <ul className="preview-checks">
              {preview.map(([label, value]) => (
                <li key={label}>
                  <span className="preview-check"><Check size={12} strokeWidth={2.4} /></span>
                  <span>{label}</span><b>{value}</b>
                </li>
              ))}
            </ul>
            <div className="preview-footer">
              <span><Workflow size={15} /> Audit pipeline</span>
              <span className="preview-progress" aria-label="Four completed stages"><i /><i /><i /><i /></span>
            </div>
          </div>
        </div>
      </section>
      <section aria-label="Compliance coverage" className="overview-stats">
        <a href="#rules" className="overview-stat surface">
          <span className="stat-icon stat-mint"><Layers3 size={21} /></span>
          <span><strong>{HS_RULES.length} <span>HS Codes</span></strong><small>Pakistan Customs Tariff</small></span>
          <ArrowUpRight className="stat-arrow" size={17} />
        </a>
        <a href="#rules" className="overview-stat surface">
          <span className="stat-icon stat-violet"><BookOpen size={21} /></span>
          <span><strong>{COMPLIANCE_RULES.length} <span>PRAL v1.12 Rules</span></strong><small>Cited validation guidance</small></span>
          <ArrowUpRight className="stat-arrow" size={17} />
        </a>
        <a href="#audit" className="overview-stat surface">
          <span className="stat-icon stat-sky"><Clock3 size={21} /></span>
          <span><strong>72-Hour <span>Window Check</span></strong><small>Invoice modification and cancellation</small></span>
          <ArrowUpRight className="stat-arrow" size={17} />
        </a>
      </section>
    </div>
  );
}
