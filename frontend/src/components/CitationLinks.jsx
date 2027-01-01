import { ArrowUpRight } from "lucide-react";

export function citationParts(citation = "") {
  return String(citation).split(/\s+\|\s+/).filter(Boolean).map((part) => {
    const candidate = part.match(/https?:\/\/[^\s]+/i)?.[0];
    if (!candidate || !URL.canParse(candidate)) return { title: part };
    return { url: candidate, title: part.replace(candidate, "").trim() || new URL(candidate).hostname };
  });
}

export default function CitationLinks({ citation }) {
  const sources = citationParts(citation);

  return (
    <ul className="source-links">
      {sources.map(({ url, title }, index) => (
        <li key={index}>
          {url ? <a href={url} target="_blank" rel="noreferrer">{title} <ArrowUpRight size={13} /></a> : <span>{title}</span>}
        </li>
      ))}
    </ul>
  );
}
