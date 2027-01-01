import { useEffect, useState } from "react";

const FADE_MS = 350;
const INTRO_MS = 4200;

export default function SplashScreen({ onDismiss }) {
  const [exiting, setExiting] = useState(false);

  useEffect(() => {
    const startFade = () => setExiting(true);
    const timer = window.setTimeout(startFade, INTRO_MS - FADE_MS);
    function skipOnEscape(event) {
      if (event.key === "Escape") startFade();
    }
    window.addEventListener("keydown", skipOnEscape);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("keydown", skipOnEscape);
    };
  }, []);

  useEffect(() => {
    if (!exiting) return;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const timer = window.setTimeout(onDismiss, reduceMotion ? 0 : FADE_MS);
    return () => window.clearTimeout(timer);
  }, [exiting, onDismiss]);

  return (
    <button
      type="button"
      className={"splash-screen" + (exiting ? " splash-exiting" : "")}
      aria-label="Skip TaxLens introduction"
      onClick={() => setExiting(true)}
      autoFocus
    >
      <span className="splash-content" aria-hidden="true">
        <span className="splash-mark"><img src="/TaxLens.png" alt="" width="112" height="112" /></span>
        <span className="splash-name">
          {Array.from("TaxLens", (letter, index) => (
            <span key={index} className="splash-letter" style={{ "--letter-delay": 690 + index * 115 + "ms" }}>{letter}</span>
          ))}
          <span className="splash-cursor" />
        </span>
        <span className="splash-subtitle">FBR Digital Invoicing Compliance</span>
      </span>
      <span className="splash-progress" aria-hidden="true"><span /></span>
    </button>
  );
}
