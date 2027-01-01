import { Sparkles } from "lucide-react";

export const PAGES = [
  ["overview", "Overview"], ["audit", "Audit Studio"], ["rules", "FBR Rules"], ["history", "History"],
];

const statusLabels = { checking: "Connecting", live: "API Live", offline: "Fallback", error: "API error" };

export default function Navbar({ page, connection, open, onAssistant }) {
  const index = PAGES.findIndex(([id]) => page === id);

  return (
    <header className="topbar top-4 mx-auto max-w-5xl rounded-full backdrop-blur-md">
      <a className="brand" href="#overview" aria-label="TaxLens overview">
        <img src="/TaxLens.svg" width="33" height="33" alt="" />
        <span>TaxLens</span>
      </a>
      <nav className="nav-segments" aria-label="Main navigation" style={{ "--active-tab": index }}>
        <span className="nav-indicator" aria-hidden="true" />
        {PAGES.map(([id, label]) => (
          <a key={id} href={"#" + id} aria-current={page === id ? "page" : undefined}>{label}</a>
        ))}
      </nav>
      <div className="topbar-actions">
        <span className={"connection connection-" + connection} role="status">
          <span aria-hidden="true" />{statusLabels[connection]}
        </span>
        <button className="assistant-trigger" aria-label="Rule Assistant" aria-haspopup="dialog" aria-expanded={open} onClick={onAssistant}>
          <Sparkles size={15} /><span>Rule Assistant</span>
        </button>
      </div>
    </header>
  );
}
