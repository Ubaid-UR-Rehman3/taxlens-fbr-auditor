const BASE = (import.meta.env.VITE_API_URL || "http://127.0.0.1:8000").replace(/\/+$/, "");

export class UnreachableError extends Error {}
export class ApiResponseError extends Error {
  constructor(message, pipelineStages = []) {
    super(message);
    this.pipelineStages = pipelineStages;
  }
}

function pipelineMetadata(response) {
  const header = response.headers.get("X-TaxLens-Pipeline");
  if (!header) return [];
  try {
    const stages = JSON.parse(header);
    return Array.isArray(stages) ? stages : [];
  } catch {
    return [];
  }
}

function errorDetail(data, status) {
  if (typeof data?.detail === "string") return data.detail;
  if (Array.isArray(data?.detail)) {
    const messages = data.detail.map(({ loc, msg }) => [loc?.slice(1).join("."), msg].filter(Boolean).join(" · "));
    if (messages.length) return messages.join(". ");
  }
  return `The API returned HTTP ${status}.`;
}

async function request(path, options = {}) {
  let response;
  try {
    response = await fetch(`${BASE}${path}`, options);
  } catch (error) {
    if (error.name === "TimeoutError") throw new Error("The API took too long to respond. Please retry.");
    if (error.name === "AbortError") throw error;
    throw new UnreachableError("The TaxLens API is unreachable.");
  }

  const data = await response.json().catch(() => null);
  if (!response.ok) throw new ApiResponseError(errorDetail(data, response.status), pipelineMetadata(response));
  if (!data || typeof data !== "object") throw new ApiResponseError("The API returned an unreadable response.");
  return data;
}

export const getHealth = () => request("/health", { cache: "no-store", signal: AbortSignal.timeout(4500) });
export const getSample = (id) => request(`/api/samples/${encodeURIComponent(id)}`, { signal: AbortSignal.timeout(45000) });

export function auditInvoice(file) {
  const body = new FormData();
  body.append("file", file);
  return request("/api/validate", { method: "POST", body, signal: AbortSignal.timeout(90000) });
}

export const askRules = (question) => request("/api/assistant", {
  method: "POST",
  body: JSON.stringify({ question }),
  headers: { "Content-Type": "application/json" },
  signal: AbortSignal.timeout(45000),
});
