import { useState } from "react";
import { ArrowUpRight, BookOpen, Code2, Languages, Search, SearchX, X } from "lucide-react";
import CitationLinks, { citationParts } from "../components/CitationLinks";
import { CATALOG, COMPLIANCE_RULES, HS_RULES, filterCatalog } from "../data/catalog";

const kinds = [
  ["all", "All records", CATALOG.length],
  ["hs", "HS codes", HS_RULES.length],
  ["compliance", "Compliance", COMPLIANCE_RULES.length],
];

function RuleCard({ entry, urdu }) {
  const [expanded, setExpanded] = useState(false);
  const isHs = entry.kind === "hs";
  const citations = citationParts(entry.citation);
  const title = urdu ? entry.titleUr : entry.title.replace(/ \((?:\d{4}(?:, )?)+\)$/, "");
  const description = urdu ? entry.summaryUr || entry.description : entry.description;
  const hasDetails = description.length > 182;
  const descriptionPreview = hasDetails ? description.slice(0, 182).replace(/\s+\S*$/, "") + "…" : description;

  return (
    <article className="surface rule-card">
      <div className="rule-meta">
        <span className={"rule-kind " + (isHs ? "rule-kind-hs" : "")}>
          {isHs ? <><Code2 size={14} />{entry.hs_code}</> : <><BookOpen size={14} />Compliance</>}
        </span>
        {isHs ? <span className="uom-pill">{entry.standard_uom}</span> :
          <span className={"rule-severity severity-" + entry.severity.toLowerCase()}>{entry.severity === "CRITICAL" ? "Critical" : "Advisory"}</span>}
      </div>
      <div dir={urdu ? "rtl" : "ltr"} lang={urdu ? "ur" : "en"} className={urdu ? "rule-copy urdu" : "rule-copy"}>
        <h2>{title}</h2>
        <p>{expanded ? description : descriptionPreview}</p>
      </div>
      {entry.errorCodes?.length > 0 && (
        <div className="rule-codes" aria-label="PRAL error codes">{entry.errorCodes.map((code) => <span key={code}>{code}</span>)}</div>
      )}
      <div className="rule-footer">
        {isHs && <span className="rule-rate"><strong>{entry.expected_sales_tax_rate}%</strong> Sales tax</span>}
        {hasDetails && <button className="rule-detail-button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>{expanded ? "Show less" : "Read details"}</button>}
        {citations.length > 1 ? (
          <details className="rule-sources">
            <summary>Sources <ArrowUpRight size={14} /></summary>
            <div className="rule-source-panel"><CitationLinks citation={entry.citation} /></div>
          </details>
        ) : citations[0]?.url ? (
          <a className="rule-source-anchor" href={citations[0].url} target="_blank" rel="noreferrer">Source <ArrowUpRight size={14} /></a>
        ) : <span className="rule-source-label">{citations[0]?.title}</span>}
      </div>
    </article>
  );
}

export default function RulesExplorer() {
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState("all");
  const [urdu, setUrdu] = useState(false);
  const entries = filterCatalog(query, kind);

  return (
    <div className="page-stack">
      <header className="page-heading">
        <span className="page-icon tone-violet"><BookOpen size={23} /></span>
        <div><h1>FBR Rules Explorer</h1><p>Search Pakistani tariff codes and cited PRAL v1.12 requirements.</p></div>
      </header>
      <div className="surface rule-toolbar">
        <div className="rule-search">
          <Search size={18} aria-hidden="true" />
          <input type="search" aria-label="Search FBR rules and HS codes" placeholder="Search HS codes, PRAL errors, products…" value={query} onChange={(event) => setQuery(event.target.value)} />
          {query && <button className="icon-button" aria-label="Clear search" onClick={() => setQuery("")}><X size={16} /></button>}
        </div>
        <div className="rule-filters">
          <div className="switcher rule-kinds" role="group" aria-label="Rule category">
            {kinds.map(([id, label, count]) => (
              <button key={id} aria-pressed={kind === id} onClick={() => setKind(id)}>{label}<span>{count}</span></button>
            ))}
          </div>
          <div className="switcher language-switch" role="group" aria-label="Rules language">
            <Languages size={15} aria-hidden="true" />
            <button aria-pressed={!urdu} onClick={() => setUrdu(false)}>English</button>
            <button aria-label="Urdu" lang="ur" aria-pressed={urdu} onClick={() => setUrdu(true)}>اردو</button>
          </div>
        </div>
      </div>
      <p className="result-count" aria-live="polite">{entries.length} {entries.length === 1 ? "record" : "records"}</p>
      {entries.length ? (
        <div className="rule-grid">{entries.map((entry) => <RuleCard key={entry.id} entry={entry} urdu={urdu} />)}</div>
      ) : (
        <div className="surface empty-panel">
          <span className="page-icon tone-neutral"><SearchX size={24} /></span>
          <h2>No matching records</h2><p>Try a product name, HS code or PRAL error code.</p>
        </div>
      )}
    </div>
  );
}
