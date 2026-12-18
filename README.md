**English** · [한국어](README.ko.md)

# es-hybrid-search-lab: search demos and labs for Elasticsearch 9.x

**See lexical, vector and hybrid search side by side on the same corpus, then follow one request from
the browser to Elasticsearch in APM.**

[Engineering Notes](https://munsik.github.io/engineering-notes/en/) · [Design the retrieval layer](https://munsik.github.io/engineering-notes/en/search/06-retrieval-layer/) · [Workshops](https://munsik.github.io/engineering-notes/en/workshops/#search-lab)

## The problem

Most RAG and search projects spend their time on retrieval, not on the model: how to chunk, how to
weight text against vectors, whether to rerank. Those choices are hard to explain on slides. They are
easier to see on one screen with the same query and three result lists.

This repo collects the demos and Jupyter labs I use for that, plus a full-stack enterprise search PoV
with an Agent Builder chat panel and APM tracing.

---

## What’s in this repo

| Path | What it is |
|------|------------|
| [`search-demo/`](search-demo/) | Full-stack enterprise knowledge search PoV (React + Express + Elastic Cloud) |
| [`vector_demo/`](vector_demo/) | Jupyter live demo: Elastic 9.x `semantic_text`, BBQ, ACORN-1 vs 8.x ingest pipelines |
| [`hands_on/`](hands_on/) | Deep-dive Jupyter labs covering HNSW, hybrid retrievers, ES\|QL, RAG |
| [`.devcontainer/vector_demo/`](.devcontainer/vector_demo/) | Dev Container / Codespaces setup for the vector demo notebooks |

Target stack: **Elasticsearch / Kibana 9.x** on Elastic Cloud (ECH), with Elastic Inference Service (Jina embeddings and rerankers).

---

## Repository layout

```
es-hybrid-search-lab/
├── search-demo/          # Hybrid search + APM + Agent Builder web app
├── vector_demo/          # Setup + live-demo notebooks (KLUE Korean news)
├── hands_on/             # Education / PoC notebooks
├── .devcontainer/        # Python 3.11 container for vector_demo
├── LICENSE               # MIT
└── README.md
```

---

## 1. `search-demo` — Enterprise Knowledge Search PoV

**New here?** Start with the [five-minute offline plan](search-demo/README.en.md#plan-offline) or [fifteen-minute demo](search-demo/README.en.md#present-in-fifteen-minutes). The default benchmark plans 20 searches and a sweep plans 30. Verify endpoint access and licensing before live use.

A single-page app that compares **Lexical (BM25)**, **Vector (semantic)**, and **Hybrid (FORK + FUSE + RERANK)** on the same Korean/English enterprise knowledge corpus, while streaming traces to Kibana Observability. An AI chat panel talks to Kibana Agent Builder over the same index.

[English setup and evaluation guide](search-demo/README.en.md) · [Korean reference with query examples](search-demo/README.md)

### Architecture (short)

```
Browser (React + Vite :5173, APM RUM)
    │  HTTP + W3C traceparent
    ▼
Express API (:3000, elastic-apm-node)
    ├── POST /api/search  → Elasticsearch (lexical / vector / hybrid)
    ├── POST /api/chat    → Kibana Agent Builder Converse API
    └── GET  /api/health
```

### Stack

| Layer | Tech |
|-------|------|
| Frontend | React 19, Vite 8, Tailwind CSS, `@elastic/apm-rum` |
| Backend | Node.js 20.19.x–20.x / ≥22.12.0, Express, `@elastic/elasticsearch`, `elastic-apm-node` |
| Data | Elasticsearch 9.3+ index `enterprise-knowledge` (~100k docs via `seed-data.js`) |
| Observability | APM RUM (browser) + APM Node agent; Kibana APM / Discover |
| AI | Kibana Agent Builder agent named `search-demo` |

### Quick start

Prerequisites: Node.js 24 LTS ([Vite 8](https://vite.dev/blog/announcing-vite8)), Elastic Cloud (ES + Kibana 9.3+), inference model `.jina-embeddings-v5-text-small`, reranker endpoint `my-jina-reranker`.

```bash
cd search-demo
# create .env (see search-demo/README.en.md — never commit it)
cd backend && npm ci
cd ../frontend && npm ci
cd ..
./start.sh          # or: ./start.sh backend | ./start.sh frontend
```

- UI: http://localhost:5173  
- Health: http://localhost:3000/api/health  

Run from `search-demo/` in a dedicated demo deployment. The preview reads cluster metadata without writing.

```bash
cd backend
node seed-data.js --dry-run --count=1000
```

**Live indexing** · Continue from the same `backend/` directory only after verifying the cluster UUID, index, operation and count. This writes documents and can incur embedding charges. Skip when using an existing dataset.

```bash
node seed-data.js --count=1000
```

Default count is 100,000. Existing indices stop the run. Use `--append` to add documents or `--force` to delete and recreate after typing the cluster UUID/index in a terminal. Both require the new [mapping _meta](https://www.elastic.co/docs/reference/elasticsearch/mapping-reference/mapping-meta-field) marker `seedOwner`. Preserve unmarked legacy indices and use a separate demo deployment.

Offline tests · `node --test *.test.js`

Seeding is CLI-only. The old `POST /api/seed` endpoint has been removed. Supply `ES_SEED_API_KEY` to the CLI and `ES_ANALYTICS_API_KEY` to the backend, or each falls back to `ES_API_KEY`. For `rws-search-events-*`, grant the analytics key `view_index_metadata`, `create_index` and `create_doc`. Compare sends three events in one bulk request after the first monthly index check. To skip checks, have an administrator install [the template](search-demo/backend/analytics-template.json) via `PUT /_index_template/rws-search-events?create=true` before setting `ANALYTICS_TEMPLATE_READY=true`. That mode requires `create_doc` and, for automatic creation, `auto_configure`. Failed writes show a warning without interrupting search. Use synthetic queries because event documents and APM can retain search text.

**Hybrid lab** — open the lab in Hybrid or 3-way view. Adjust title, body and semantic weights, RRF k or min-max Linear fusion, branch depth, the candidate window and optional reranking. Defaults remain 100 per branch, RRF k=60 and reranking up to 50 rows. Repeat the same query to compare against the first run. Grade all pooled document IDs 0–2 for nDCG@10 (5 in 3-way). This measures only those results. Time is one backend ES|QL request. JSON exports include query text, settings, ES|QL, IDs and ratings, without bodies. Reloading clears the experiment. Check advanced FUSE support on your cluster. [Demo steps](search-demo/README.en.md#present-in-fifteen-minutes)

**Batch benchmark** — use the batch view to compare BM25, Vector, fixed RRF and tuned Hybrid. Review the [sample judgments](search-demo/frontend/public/benchmark.ko.json) against indexed titles first. Defaults issue 20 sequential searches and may incur inference charges. Inspect paired nDCG, MRR, Recall and browser p50/p95, then export JSON containing queries and titles. [Instructions](search-demo/README.en.md#batch-evaluation)

**[Automatic tuning and history](search-demo/README.en.md#batch-evaluation)** compare 6–7 configurations under an optional p95 ceiling. Review nDCG and latency bars, compare five in-tab runs and validate the chosen settings on held-out queries. From `search-demo/backend/`, preview the request budget offline with `node benchmark.mjs --sweep`. Add `--run` only for live queries against the local backend. CI tests weighted fusion on Elasticsearch 9.6.0 with text-only fixtures.

**Presenting the lab** — switch between English and Korean without rerunning queries. Choose a starter and press Search. Inspect parallel retrieval and fusion, then compare Hybrid ranks by title against BM25 and Vector. Use the benchmark scatter plot to compare nDCG with p95. Bubble size reflects the reranking limit or the per-query estimate after you enter both unit prices. Select Present for a simplified view and press Esc to return. Indexed content and the bundled Korean judgments retain their original language.

[FUSE](https://www.elastic.co/docs/reference/query-languages/esql/commands/fuse) · [RERANK](https://www.elastic.co/docs/reference/query-languages/esql/commands/rerank) · [Agent Builder SSE](https://www.elastic.co/docs/api/kibana/operation/operation-post-agent-builder-converse-async)

Search modes in the UI: Lexical, Vector, Hybrid, and **3-way compare**. The header also has APM error-simulation buttons for Observability demos.

---

## 2. `vector_demo` — Elastic 9.x live demo notebooks

Korean KLUE (`klue/ynat`) news is indexed twice so you can A/B **legacy 8.x** vs **modern 9.x**:

| Notebook | Role |
|----------|------|
| [`1_setup_data.ipynb`](vector_demo/1_setup_data.ipynb) | Connect, deploy Jina EIS models, build both index architectures, bulk-index KLUE, tag ~1% of docs `access_level: premium` for sparse-filter tests |
| [`2_live_demo.ipynb`](vector_demo/2_live_demo.ipynb) | Live talk track: stored vectors, logical vs physical docs, BBQ RAM, ACORN-1, Retriever + rerank, ES\|QL `FORK` / `FUSE` |

**Legacy path:** `float32` `dense_vector` + ingest inference pipeline.  
**Modern path:** `semantic_text` with `bfloat16` storage and **BBQ** (1-bit) HNSW in RAM, then rescoring from full-precision vectors on disk.

Python deps: [`vector_demo/requirements.txt`](vector_demo/requirements.txt) (`elasticsearch`, `numpy`, `datasets`, `jupyter`, `ipykernel`).

Open in a Dev Container / Codespace via [`.devcontainer/vector_demo/devcontainer.json`](.devcontainer/vector_demo/devcontainer.json) (Python 3.11 image, Jupyter extension, `pip install -r requirements.txt`). You will be prompted for `ES_URL` / credentials (or `ES_URL` env).

---

## 3. `hands_on` — Vector search deep-dive labs

Two Jupyter tracks for training and PoCs on Elasticsearch 9.x. Queries are shown as **Query DSL and ES\|QL** where relevant. Typical environment: Elastic Cloud + GitHub Codespaces (`ES_CLOUD_ID` / `ES_API_KEY` or `ES_URL`).

### [`Vector_Search_Deep_Dive_Hands_On_PoC.ipynb`](hands_on/Vector_Search_Deep_Dive_Hands_On_PoC.ipynb)

Concept-first PoC, parts 0–6:

| Part | Topic |
|------|--------|
| 0 | Lexical vs vector (BM25 gaps, multilingual/synonym cases) |
| 1 | HNSW internals (`M`, `ef_construction`, `num_candidates`) + ACORN |
| 2 | Inference endpoints, bi-encoder vs cross-encoder |
| 3 | Chunking: `semantic_text` vs manual `dense_vector` |
| 4 | Quantization: BBQ / DiskBBQ vs float32 |
| 5 | Hybrid: RRF, linear, reranker, ES\|QL `FORK` / `FUSE` / `RERANK` |
| 6 | RAG / context engineering (`min_score` cutoff) |

Check command availability for your version · [FORK](https://www.elastic.co/docs/reference/query-languages/esql/commands/fork) · [FUSE](https://www.elastic.co/docs/reference/query-languages/esql/commands/fuse) · [RERANK](https://www.elastic.co/docs/reference/query-languages/esql/commands/rerank) · [COMPLETION](https://www.elastic.co/docs/reference/query-languages/esql/commands/completion)

### [`vector-search-deepdive-handson.ipynb`](hands_on/vector-search-deepdive-handson.ipynb)

Sectioned lab (~40 min core / ~2 h full) using EIS models `.jina-embeddings-v5-text-small` and `.jina-reranker-v2-base-multilingual`:

| Track | Sections | Time |
|-------|----------|------|
| **Core** | §1–4, §7, §9, §11 — endpoints, `semantic_text`, semantic query, RRF, rerank, 3-stage pipeline | ~40 min |
| **Advanced** | §5–6, §8, §10, §12–13 — `dense_vector`, `_explain`, linear retriever, `min_score`, filters, ACORN-1 | ~30 min |
| **Expert** | §14–18 — multi-field hybrid, BBQ size, alias/model swap, ES\|QL, ops checks | ~20 min |
| **Applied** | §20 — IT-support / chatbot search scenario | ~15 min |

§19 is cleanup; the appendix is a quick reference for field types, score fusion, and key parameters.

---

## Typical prerequisites

Depends on which folder you run:

- **search-demo:** Node.js 20.19.x–20.x / ≥22.12.0, npm ≥ 10, Elastic Cloud 9.x, inference + reranker models, optional Agent Builder agent `search-demo`
- **Notebooks:** Python 3.11, Jupyter, `elasticsearch` client, Elastic Cloud 9.x, Jina EIS endpoints

Do not commit `.env`, API keys, or Cloud IDs (see [`.gitignore`](.gitignore)).

---

## License

[MIT](LICENSE) — Copyright (c) 2026 moon.
