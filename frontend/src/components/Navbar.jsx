import { useState } from "react";
import { FileSearch, ShieldCheck, LayoutDashboard, BookOpen, History, MessageCircleQuestion } from "lucide-react";

export const PAGES = [["dashboard", "Audit Dashboard", LayoutDashboard], ["rules", "FBR Rules", BookOpen], ["history", "History", History]];

export default function Navbar({ page, onAssistant }) {
  const [noLogo, setNoLogo] = useState(false);
  return (
    <header className="border-b border-[#00C2CB]/30 bg-[#0F1C2E] text-white shadow-lg print:hidden">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-3 px-4 py-5">
        {noLogo ? <FileSearch size={40} className="text-[#00C2CB]" /> : <img src="/logo.png" alt="" className="h-12 w-12 rounded-lg ring-1 ring-white/15" onError={() => setNoLogo(true)} />}
        <div className="mr-auto">
          <b className="text-xl tracking-tight">TaxLens</b>
          <p className="text-xs text-slate-300">FBR Digital Invoicing Compliance Engine</p>
        </div>
        <span className="flex items-center gap-1 rounded-md border border-[#00C2CB]/60 bg-[#00C2CB]/10 px-3 py-1.5 text-xs font-semibold text-[#00C2CB]">
          <ShieldCheck size={14} />Pre-Submission Firewall
        </span>
      </div>
      <nav className="mx-auto flex max-w-7xl overflow-x-auto px-2">
        {PAGES.map(([id, label, Icon]) => (
          <a key={id} href={`#${id}`} aria-current={page === id ? "page" : undefined}
            className={`flex shrink-0 items-center gap-2 border-b-4 px-4 py-3.5 text-sm transition-colors ${page === id ? "border-[#00C2CB] bg-white/10 font-semibold text-white" : "border-transparent text-slate-300 hover:bg-white/5 hover:text-white"}`}>
            <Icon size={16} className={page === id ? "text-[#00C2CB]" : ""} />{label}
          </a>
        ))}
        <button onClick={onAssistant} className="ml-auto flex shrink-0 cursor-pointer items-center gap-2 px-4 text-sm text-slate-200 hover:text-[#00C2CB]">
          <MessageCircleQuestion size={16} />FBR Rule Assistant
        </button>
      </nav>
    </header>
  );
}