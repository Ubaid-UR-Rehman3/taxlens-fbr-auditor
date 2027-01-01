import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowUpRight } from "lucide-react";
import Navbar, { PAGES } from "./components/Navbar";
import RuleAssistantDrawer from "./components/RuleAssistantDrawer";
import SplashScreen from "./components/SplashScreen";
import Overview from "./pages/Overview";
import AuditStudio from "./pages/AuditStudio";
import RulesExplorer from "./pages/RulesExplorer";
import History from "./pages/History";
import { SAMPLE_OPTIONS, STAGE_NAMES, getDemoSample } from "./data/mockAuditData";
import { ApiResponseError, auditInvoice, getHealth, getSample, UnreachableError } from "./api";

const HISTORY_KEY = "taxlens-history";
const IDLE_PIPELINE = { active: null, stages: [] };
const MIN_STAGE_MS = 350;
const sleep = (duration) => new Promise((resolve) => window.setTimeout(resolve, duration));

function orderedStages(stages) {
  return STAGE_NAMES.map((name) => stages.find((stage) => stage?.stage_name === name)).filter(Boolean);
}

function currentPage() {
  const hash = window.location.hash.slice(1);
  if (hash === "dashboard") return "audit";
  return PAGES.some(([page]) => page === hash) ? hash : "overview";
}

function readHistory() {
  try {
    const stored = JSON.parse(localStorage.getItem(HISTORY_KEY));
    return Array.isArray(stored) ? stored.filter((entry) => entry?.overall_status && entry.id != null) : [];
  } catch {
    return [];
  }
}

export default function App() {
  const [intro, setIntro] = useState(true);
  const [page, setPage] = useState(currentPage);
  const [connection, setConnection] = useState("checking");
  const [drawer, setDrawer] = useState(false);
  const [result, setResult] = useState(null);
  const [pending, setPending] = useState(null);
  const [failure, setFailure] = useState(null);
  const [pipeline, setPipeline] = useState(IDLE_PIPELINE);
  const [history, setHistory] = useState(readHistory);
  const running = useRef(false);
  const connectionVersion = useRef(0);
  const dismissIntro = useCallback(() => setIntro(false), []);

  const reportConnection = useCallback((status) => {
    connectionVersion.current += 1;
    setConnection(status);
  }, []);

  useEffect(() => {
    const navigate = () => setPage(currentPage());
    window.addEventListener("hashchange", navigate);
    return () => window.removeEventListener("hashchange", navigate);
  }, []);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [page]);

  useEffect(() => {
    let active = true;
    async function check() {
      const version = ++connectionVersion.current;
      let status;
      try {
        status = (await getHealth()).status === "ok" ? "live" : "error";
      } catch (failure) {
        status = failure instanceof ApiResponseError ? "error" : "offline";
      }
      if (active && version === connectionVersion.current) setConnection(status);
    }
    check();
    const interval = window.setInterval(check, 20000);
    window.addEventListener("online", check);
    return () => {
      active = false;
      clearInterval(interval);
      window.removeEventListener("online", check);
    };
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(HISTORY_KEY, JSON.stringify(history));
    } catch {
      // The current session still has access to its audit history.
    }
  }, [history]);

  async function revealStages(stages, started) {
    // The HTTP reply supplies actual outcomes. Hold on Intake until it arrives.
    let activeSince = started;
    if (stages[0]?.stage_name !== STAGE_NAMES[0]) {
      setPipeline({ active: stages[0]?.stage_name, stages: [] });
      activeSince = performance.now();
    }
    for (let index = 0; index < stages.length; index += 1) {
      const remaining = MIN_STAGE_MS - (performance.now() - activeSince);
      if (remaining > 0) await sleep(remaining);
      setPipeline({ active: stages[index + 1]?.stage_name ?? null, stages: stages.slice(0, index + 1) });
      activeSince = performance.now();
    }
  }

  async function run(name, request, sampleId) {
    if (running.current) return;
    running.current = true;
    const started = performance.now();
    setPending(name);
    setResult(null);
    setFailure(null);
    setPipeline({ active: STAGE_NAMES[0], stages: [] });
    try {
      let data;
      let demo = false;
      try {
        data = await request();
        reportConnection("live");
      } catch (failure) {
        if (failure instanceof ApiResponseError) reportConnection("live");
        if (!(failure instanceof UnreachableError)) throw failure;
        reportConnection("offline");
        if (!sampleId) throw new Error("The API is unreachable. Your file was not audited. You can try an offline sample.");
        data = getDemoSample(sampleId);
        demo = true;
      }

      if (!["READY", "BLOCKED"].includes(data?.overall_status) ||
          !Array.isArray(data.findings) || !Array.isArray(data.pipeline_stages) || !data.kpis) {
        throw new ApiResponseError("The server returned an incomplete audit. Please try again.", [
          { stage_name: "Structured Output", status: "failed" },
        ]);
      }
      const stages = orderedStages(data.pipeline_stages);
      if (stages.length !== STAGE_NAMES.length || stages.some((stage) => !["completed", "skipped"].includes(stage.status))) {
        const reached = stages.findIndex((stage) => stage.status === "failed");
        throw new ApiResponseError("The server did not finish the audit.", reached >= 0 ? stages.slice(0, reached + 1) : [
          { stage_name: "Structured Output", status: "failed" },
        ]);
      }
      await revealStages(stages, started);
      const createdAt = new Date().toISOString();
      const record = { ...data, pipeline_stages: stages, name, demo, createdAt, id: globalThis.crypto?.randomUUID?.() ?? createdAt };
      setResult(record);
      setHistory((previous) => [record, ...previous].slice(0, 20));
    } catch (error) {
      const reported = orderedStages(error.pipelineStages ?? []);
      const failedIndex = reported.findIndex((stage) => stage.status === "failed");
      const stopped = failedIndex >= 0 ? reported.slice(0, failedIndex + 1) : [
        { stage_name: STAGE_NAMES[0], status: "failed" },
      ];
      await revealStages(stopped, started);
      setFailure({ stage: stopped.at(-1).stage_name, message: error.message });
    } finally {
      running.current = false;
      setPending(null);
    }
  }

  const runSample = (id) => run(SAMPLE_OPTIONS.find((sample) => sample.id === id).label, () => getSample(id), id);
  const openAudit = (entry) => {
    if (running.current) return;
    setResult(entry);
    setFailure(null);
    setPipeline(IDLE_PIPELINE);
    window.location.hash = "audit";
  };

  return (
    <>
      {intro && <SplashScreen onDismiss={dismissIntro} />}
      <div inert={intro ? "" : undefined}>
        <Navbar page={page} connection={connection} open={drawer} onAssistant={() => setDrawer(true)} />
        <main id="main-content" className="workspace" key={page}>
          {page === "overview" && <Overview />}
          {page === "audit" && (
            <AuditStudio
              result={result} pending={pending} failure={failure} pipeline={pipeline} onSample={runSample}
              onFile={(file) => run(file.name, () => auditInvoice(file))}
            />
          )}
          {page === "rules" && <RulesExplorer />}
          {page === "history" && <History items={history} onClear={() => setHistory([])} onOpen={openAudit} />}
        </main>
        <footer className="workspace-footer">
          <span>TaxLens <span className="footer-separator">/</span> FBR Digital Invoicing</span>
          <a href="#rules">PRAL DI API v1.12 <ArrowUpRight size={13} /></a>
        </footer>
        <RuleAssistantDrawer open={drawer} onClose={() => setDrawer(false)} onConnection={reportConnection} />
      </div>
    </>
  );
}
