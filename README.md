<p align="center">
  <img src="frontend/public/TaxLens.png" alt="TaxLens logo" width="112">
</p>
<h1 align="center">TaxLens</h1>
<p align="center"><em>Pre-Submission FBR Digital Invoicing Compliance &amp; Audit Engine</em></p>
<p align="center">
  <img src="https://img.shields.io/badge/Python-3776AB?style=flat" alt="Python">
  <img src="https://img.shields.io/badge/FastAPI-009688?style=flat" alt="FastAPI">
  <img src="https://img.shields.io/badge/React-087EA4?style=flat" alt="React">
  <img src="https://img.shields.io/badge/Vite-646CFF?style=flat" alt="Vite">
  <img src="https://img.shields.io/badge/Gemini%20API-4285F4?style=flat" alt="Gemini API">
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-2EA44F?style=flat" alt="License: MIT"></a>
</p>
<p align="center">
  <a href="https://taxlens-fbr-auditor-rose.vercel.app">Live App</a> &middot;
  <a href="https://taxlens-backend-production.up.railway.app/health">Backend Health</a> &middot;
  <a href="https://taxlens-backend-production.up.railway.app/docs">API Docs</a>
</p>

## Overview & Problem Statement

TaxLens audits invoices before submission to Pakistan's Federal Board of Revenue (FBR). It flags arithmetic and sales tax mismatches, invalid buyer National Tax Number (NTN) or Computerised National Identity Card (CNIC) formats, Harmonized System (HS) code and unit-of-measure (UOM) discrepancies, and missing required fields. These issues can cause FBR Digital Invoicing validation to fail. [PRAL DI API Technical Specification v1.12](https://download1.fbr.gov.pk/Docs/20257301172130815TechnicalDocumentationforDIAPIV1.12.pdf#page=36)

FBR's standard self-service modification and cancellation window is 72 hours from invoice generation. Eligible duplicates or clerical errors may be reviewed through IRIS after that window, subject to Commissioner Inland Revenue approval. TaxLens uses the invoice date and flags dates more than three Pakistan calendar days old. [FBR guidance on post-window corrections](https://download1.fbr.gov.pk/Docs/202612213124858559DeletionofDuplicateInvoices.pdf#page=1)

## Architecture

```text
1. Intake (JSON / Excel / Gemini Flash-Lite OCR)
   |
   v
2. Hybrid FBR RAG (29 HS codes, 11 compliance rules)
   |
   v
3. Deterministic Python Auditor
   |
   v
4. Structured Audit Report & Corrected FBR JSON
```

The retrieval-augmented generation (RAG) layer uses exact HS lookup, Gemini semantic ranking when available, and keyword fallback. The shared catalogue references PRAL DI API v1.12 and other FBR sources.

**Design rationale.** Python owns tax arithmetic, rule enforcement, audit status, and payload corrections. Fixed rules produce reproducible results for the same invoice, rule catalogue, and audit date. Gemini extracts data and helps retrieve and explain rules. Semantic HS suggestions appear in findings for review.

## Core Capabilities

- Run one-click sample audits for **Clean**, **Multi-Error**, and **72h Expired**.
- Follow a sequential four-stage tracker with backend timings in milliseconds from `perf_counter()`.
- Review submitted and expected values in a Before-vs-After diff table with rule citations and English and Urdu explanations.
- Export corrected invoice JSON, findings as CSV, or a printable report using the browser's Print/PDF dialog. The `corrected_fbr_json` field uses the TaxLens invoice schema for review before submission.
- Ask the grounded Gemini Rule Assistant for cited answers. It explicitly declines out-of-scope questions when the retrieved rules cannot answer them. When Gemini is unavailable, the assistant returns matching rule excerpts.

## Repository Structure

```text
taxlens-fbr-auditor/
|-- backend/                  FastAPI, intake, retrieval, and deterministic auditing
|   |-- main.py                API entry point
|   |-- orchestrator.py        Pipeline and sample invoices
|   `-- requirements.txt       Python dependencies
|-- data/
|   `-- fbr_rules.json         Shared HS and compliance rule catalogue
`-- frontend/                  React and Vite audit interface
    |-- public/                Brand assets
    `-- src/                   Pages, components, API client, and exports
```

## API Reference

| Method | Route | Purpose |
| --- | --- | --- |
| `GET` | `/health` | Returns service status and whether a Gemini API key is configured. |
| `GET` | `/api/samples/{sample_id}` | Runs an audit for `clean`, `multi-error`, or `expired-72h`. Unknown IDs return `404`. |
| `POST` | `/api/validate` | Audits a JSON invoice body or a single multipart upload in the `file` field. Returns findings, stage timings, KPI totals, and corrected invoice JSON. |
| `POST` | `/api/assistant` | Accepts a `question` and optional `context_invoice`. Returns `answer` and `cited_rules`. |

Uploads support JSON, XLSX, PDF, PNG, and JPEG. Legacy XLS support requires the optional `xlrd` package. The request body limit is 16 MiB, with a 14 MiB limit for PDF and image files sent to Gemini. FastAPI exposes Swagger UI at `/docs`, ReDoc at `/redoc`, and the OpenAPI schema at `/openapi.json`.

## Environment Variables

| Variable | Scope | Required | Description |
| --- | --- | --- | --- |
| `GEMINI_API_KEY` | Backend runtime | For PDF/image extraction and Gemini-powered retrieval and answers | Server-side key. JSON, Excel, and sample audits can run without it, and the assistant can return rule excerpts. |
| `CORS_ORIGINS` | Backend runtime | For browser origins beyond the local default | Comma-separated list of allowed origins. When unset, defaults to `http://localhost:5173`. A blank value allows no cross-origin requests. |
| `VITE_API_URL` | Frontend build and dev server | For a backend URL other than the local default | Public API base URL without an `/api` suffix. Defaults to `http://127.0.0.1:8000` when unset or blank. |

## Local Development

Use Python 3.12 or newer and Node.js 22 or newer with npm. Run the backend and frontend in separate terminals, each starting at the repository root. For PDF or image intake and Gemini-powered answers, fill in `GEMINI_API_KEY` in `backend/.env` and restart the backend.

### PowerShell

Backend

```powershell
if (-not (Test-Path backend/.env)) { Copy-Item backend/.env.example backend/.env }
py -3 -m venv backend/venv
.\backend\venv\Scripts\python.exe -m pip install -r backend/requirements.txt
$env:CORS_ORIGINS = 'http://localhost:5173'
.\backend\venv\Scripts\python.exe -m uvicorn backend.main:app --reload --host 127.0.0.1 --port 8000
```

Frontend

```powershell
Set-Location frontend
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
npm.cmd ci
npm.cmd run dev -- --host localhost --port 5173 --strictPort
```

### Bash (Linux or macOS)

Backend

```bash
test -e backend/.env || cp backend/.env.example backend/.env
python3 -m venv backend/venv
backend/venv/bin/python -m pip install -r backend/requirements.txt
CORS_ORIGINS=http://localhost:5173 backend/venv/bin/python -m uvicorn backend.main:app --reload --host 127.0.0.1 --port 8000
```

Frontend

```bash
cd frontend
test -e .env || cp .env.example .env
npm ci
npm run dev -- --host localhost --port 5173 --strictPort
```

Open `http://localhost:5173` and run the **Clean** sample. Check backend health at `http://127.0.0.1:8000/health`. To produce a local frontend build, run `npm run build` in `frontend/`.

## Production Deployment

### Backend

Deploy the FastAPI backend on any Python or Docker host. Keep `backend/` and `data/` as sibling directories. From their parent directory, install dependencies with `python -m pip install -r backend/requirements.txt` and start the API with the host's assigned port.

```bash
uvicorn backend.main:app --host 0.0.0.0 --port <PORT>
```

- Set `GEMINI_API_KEY` as a backend environment secret.
- Set `CORS_ORIGINS` to the deployed frontend's HTTPS origin.

Verify the live backend at its [health endpoint](https://taxlens-backend-production.up.railway.app/health).

### Frontend on Vercel

| Setting | Value |
| --- | --- |
| Root Directory | `frontend` |
| Framework Preset | `Vite` |
| Install Command | `npm ci` |
| Build Command | `npm run build` |
| Output Directory | `dist` |

Enable **Include source files outside of the Root Directory in the Build Step** so Vite can access `data/fbr_rules.json`. Before building, set `VITE_API_URL` to `https://taxlens-backend-production.up.railway.app`. [Vite on Vercel](https://vercel.com/docs/frameworks/frontend/vite), [Vercel monorepo settings](https://vercel.com/docs/monorepos/monorepo-faq)

## License

TaxLens is released under the [MIT License](LICENSE).
