import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, BookOpen, Send, Sparkles, X } from "lucide-react";
import { ApiResponseError, askRules, UnreachableError } from "../api";
import { localAssistant } from "../data/catalog";
import CitationLinks from "./CitationLinks";

const starters = [
  "When does the 72-hour window end?",
  "What does PRAL error 0099 mean?",
  "How are solar PV modules taxed?",
];

function AnswerText({ answer }) {
  const lines = answer.split("\n").filter((line) => line.trim());
  if (!lines.length || lines.some((line) => !/^(?:-|\d+\.)\s+/.test(line))) return <p>{answer}</p>;
  const ordered = /^\d+\./.test(lines[0]);
  const List = ordered ? "ol" : "ul";
  return (
    <List className="answer-points">
      {lines.map((line, index) => <li key={index}>{line.replace(/^(?:-|\d+\.)\s+/, "")}</li>)}
    </List>
  );
}

export default function RuleAssistantDrawer({ open, onClose, onConnection }) {
  const dialog = useRef(null);
  const input = useRef(null);
  const transcript = useRef(null);
  const sending = useRef(false);
  const [query, setQuery] = useState("");
  const [messages, setMessages] = useState([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const element = dialog.current;
    if (open && !element.open) {
      element.showModal();
      input.current?.focus();
    } else if (!open && element.open) {
      element.close();
    }
  }, [open]);

  useEffect(() => {
    if (open && transcript.current) transcript.current.scrollTop = transcript.current.scrollHeight;
  }, [messages, busy, open]);

  async function ask(question) {
    const trimmed = question.trim();
    if (!trimmed || sending.current) return;
    sending.current = true;
    setQuery("");
    setMessages((previous) => [...previous, { question: trimmed }]);
    setBusy(true);
    let reply;
    try {
      const data = await askRules(trimmed);
      onConnection("live");
      if (typeof data.answer !== "string" || !Array.isArray(data.cited_rules)) {
        throw new Error("The API returned an incomplete answer. Please try again.");
      }
      reply = data;
    } catch (failure) {
      if (failure instanceof UnreachableError) {
        onConnection("offline");
        reply = { ...localAssistant(trimmed), offline: true };
      } else {
        if (failure instanceof ApiResponseError) onConnection("live");
        reply = { error: failure.message };
      }
    } finally {
      setMessages((previous) => [...previous, reply]);
      sending.current = false;
      setBusy(false);
    }
  }

  return (
    <dialog
      ref={dialog}
      className="assistant-drawer"
      aria-labelledby="assistant-title"
      onCancel={(event) => { event.preventDefault(); onClose(); }}
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          const bounds = event.currentTarget.getBoundingClientRect();
          if (event.clientX < bounds.left) onClose();
        }
      }}
    >
      <div className="drawer-header">
        <div className="drawer-brand">
          <span className="page-icon tone-mint"><Sparkles size={21} /></span>
          <div><h2 id="assistant-title">Rule Assistant</h2><p>Cited FBR and PRAL guidance</p></div>
        </div>
        <button className="icon-button drawer-close" aria-label="Close Rule Assistant" onClick={onClose}><X size={21} /></button>
      </div>
      <div className="drawer-transcript" ref={transcript} aria-live="polite" aria-relevant="additions text">
        {!messages.length && (
          <div className="drawer-starters">
            <span className="page-icon tone-neutral"><BookOpen size={23} /></span>
            <h3>What would you like to check?</h3>
            <p>Ask about HS codes, rates or a PRAL error.</p>
            {starters.map((question) => (
              <button key={question} className="starter-question" onClick={() => ask(question)}>{question}<ArrowUpRight size={16} /></button>
            ))}
          </div>
        )}
        {messages.map((message, index) => (
          message.question ? <p key={index} className="chat-question">{message.question}</p> :
            <div key={index} className={"chat-answer" + (message.error ? " chat-error" : "")}>
              {message.offline && <span className="offline-label">Offline rule catalogue</span>}
              {message.error ? <p>{message.error}</p> : <AnswerText answer={message.answer} />}
              {message.cited_rules?.length > 0 && (
                <details className="chat-sources">
                  <summary>{message.cited_rules.length} {message.cited_rules.length === 1 ? "source" : "sources"}</summary>
                  <ol>{message.cited_rules.map((citation, position) => <li key={position}><CitationLinks citation={citation} /></li>)}</ol>
                </details>
              )}
            </div>
        ))}
        {busy && <p className="chat-answer chat-working"><span />Looking up FBR rules…</p>}
      </div>
      <form className="drawer-form" onSubmit={(event) => { event.preventDefault(); ask(query); }}>
        <div>
          <input ref={input} value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Ask a rule question…" aria-label="Question for Rule Assistant" />
          <button type="submit" className="button button-primary send-button" disabled={busy || !query.trim()} aria-label="Send question"><Send size={17} /></button>
        </div>
      </form>
    </dialog>
  );
}
