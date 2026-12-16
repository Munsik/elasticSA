# Enterprise Knowledge Search Demo

English · [한국어](README.md) · [All labs](../README.md)

Use a synthetic help desk corpus to compare lexical, semantic and hybrid search. The browser can also send events, display an Agent Builder conversation and trace requests with APM. Use an isolated demo deployment and synthetic questions.

| Goal | Start here | What happens |
|---|---|---|
| Five-minute preview | [Plan offline](#plan-offline) | Read local files only |
| Fifteen-minute presentation | [Prepare the demo](#prepare-the-demo), then [present](#present-in-fifteen-minutes) | Search, inference and possible event writes |
| Evaluate settings | [Batch evaluation](#batch-evaluation) | Repeated live requests when explicitly started |

## Plan offline

Use Node.js 24 LTS. From the repository root run `cd search-demo/backend`. No credentials or running services are needed for these plans.

```bash
node benchmark.mjs
node benchmark.mjs --sweep --semantic-unit 1 --rerank-unit 0.01
```

| Five sample questions, one repeat | Searches | Semantic searches | Maximum rerank candidates |
|---|---:|---:|---:|
| Four strategies | 20 | 15 | 250 |
| Default sweep | 30 | 30 | 1,050 |

Expect `dryRun: true`. The second example uses illustrative prices in one currency. The estimate is 30 × 1 + 1,050 × 0.01 = **40.5**. This excludes indexing, token usage, caching and actual billing terms. Query counts describe planned searches. One search may invoke multiple services.

## Prepare the demo

The project targets Elasticsearch and Kibana 9.3+ on Elastic Cloud. CI exercises weighted RRF and Linear with text-only fixtures on Elasticsearch 9.6.0. Check [FUSE](https://www.elastic.co/docs/reference/query-languages/esql/commands/fuse), [RERANK](https://www.elastic.co/docs/reference/query-languages/esql/commands/rerank), license entitlements and endpoint access on the target deployment. CI does not measure production inference quality.

1. Verify the embedding endpoint `.jina-embeddings-v5-text-small` and rerank endpoint `my-jina-reranker`. For chat, configure Agent Builder with agent ID `search-demo` and only the tools and index access required for the demo.
2. Create a private `search-demo/.env` using the [environment example](README.md#환경변수-설정). Keep credentials out of version control and all `VITE_` variables. The browser receives those variables.
3. Use separate [API keys](https://www.elastic.co/docs/deploy-manage/api-keys). Missing dedicated keys fall back to `ES_API_KEY`. Verify the intended identity before enabling each feature.

| Settings | Scope |
|---|---|
| `ES_CLOUD_ID`, `ES_API_KEY` | Search with read access to `enterprise-knowledge` and cluster monitoring for health. |
| `ES_SEED_API_KEY` | Supply to the seeding CLI only. Allow metadata, mapping checks, creation, indexing, refresh and count. Reserve deletion for an approved rebuild. |
| `ES_ANALYTICS_API_KEY` | Restrict to `rws-search-events-*`. Default mode needs `view_index_metadata`, `create_index` and `create_doc`. |
| `ANALYTICS_TEMPLATE_READY` | Keep false until an administrator installs the [template](backend/analytics-template.json). Template mode needs `create_doc` and `auto_configure` for automatic creation. |
| `KIBANA_URL`, `KIBANA_CHAT_API_KEY` | Scope conversation and tool access to the target Space. |
| `APM_SERVER_URL`, `APM_SECRET_TOKEN`, `APM_SERVICE_NAME` | Backend tracing only. Review telemetry retention before using customer queries. |
| `VITE_APM_SERVER_URL`, `VITE_APM_SERVICE_NAME`, `VITE_API_URL` | Browser telemetry and backend URL. Permit the demo origin in RUM settings. The local backend defaults to `http://localhost:3000`. |

From the repository root install dependencies and check the backend with local tests.

```bash
cd search-demo
node check-node.mjs
(cd backend && npm ci && node --test *.test.js)
(cd frontend && npm ci)
```

### Seed a dedicated demo index

From `search-demo/`, preview the destination. This contacts Elasticsearch for metadata and does not index documents.

```bash
node backend/seed-data.js --dry-run --count=1000
```

Check the cluster UUID, index, intended operation and count. Stop on any mismatch. The next command creates the index and writes documents with embedding inference. Skip it when reusing a prepared index.

```bash
node backend/seed-data.js --count=1000
```

Omitting the count selects 100,000 documents. Existing indices stop the default operation. `--append` adds data. `--force` deletes and recreates after interactive confirmation. Both require the `seedOwner` mapping marker. Preserve unmarked indices. Verify the final count and zero errors. A small random sample can omit expected titles.

### Start and check

From `search-demo/` run `./start.sh`. Check [health](http://localhost:3000/api/health) for `status: ok` and the expected cluster and version, then open the [UI](http://localhost:5173). Health checks ES connectivity only. Verify search, chat, event writes and tracing separately. Stop with `./stop.sh`. Stopping the app leaves indexed data and telemetry in place.

## Present in fifteen minutes

```mermaid
flowchart TD
    Q[Query] --> T[Title BM25]
    Q --> B[Body BM25]
    Q --> S[Semantic]
    T --> F[RRF or Linear]
    B --> F
    S --> F
    F --> C[Candidate window]
    C --> R[Optional reranking]
    R --> K[Top K]
```

1. **Minutes 0 to 5**. Switch to English. Compare the VPN question in the [sample set](frontend/public/benchmark.ko.json) across BM25, Vector and Hybrid. Check that the expected titles actually exist. Discuss exact product names and paraphrases. The path diagram summarizes settings and cannot measure individual branch times.
2. **Minutes 5 to 10**. Disable reranking. Compare RRF (branch ranks) with Linear (min-max normalized scores) while holding the query, weights and depth fixed. Then hold fusion fixed and enable reranking. Defaults use 100 candidates per branch, RRF constant 60 and up to 50 rerank candidates. Reranking cannot recover missing candidates.
3. **Minutes 10 to 15**. Explain one rank change by inspecting the document. Grade the pooled IDs from 0 to 2 for the same query. The lab scores the top 10 in Hybrid or 5 in comparison view. An unjudged candidate pool cannot establish corpus recall. Open the benchmark scatter plot and discuss one regression. Presentation mode still shows queries and results. Press Esc to exit.

## Batch evaluation

Use the sample JSON as a schema. Supply 1–50 distinct questions with 1–100 distinct relevant titles per question. Use grade 2 for direct relevance and 1 for partial relevance. Titles must match exactly. Duplicate hits earn credit once. Unlike the interactive lab, batch scoring uses titles. Validate labels against the seeded corpus before drawing conclusions.

The browser compares BM25, Vector, fixed RRF without reranking and the current Hybrid configuration. The CLI starts from defaults at Top 10. From `search-demo/backend/`, run the following **only after approving live search and inference**. The backend must be available at `127.0.0.1:3000`.

```bash
node benchmark.mjs --run --suite ../frontend/public/benchmark.ko.json
```

For a separate tuning run, preview `node benchmark.mjs --sweep --repeat 2` first. Two repeats double the default sweep to 60 searches. The following live example imposes a 900 ms p95 ceiling for selection.

```bash
node benchmark.mjs --run --sweep --repeat 2 --p95 900
```

- **Quality**. If two grade-2 titles are relevant and only one appears at rank 2 in the top ten, Recall@10 is 0.5 and reciprocal rank is 0.5. MRR averages reciprocal rank across questions. nDCG@10 is about 0.387 after dividing discounted gain by the ideal ranking at positions 1 and 2. See [ranking evaluation](https://www.elastic.co/docs/reference/elasticsearch/rest-apis/search-rank-eval).
- **Latency**. Only paired successes count. Empty successful responses count too. At five measurements per strategy, nearest-rank p95 equals the slowest observation. Browser and CLI round trips include different overhead. Treat these samples as exploratory.
- **Selection**. The sweep compares six or seven configurations. Inspect failures before accepting a recommendation. Among eligible candidates, higher nDCG wins and lower p95 breaks ties. Recheck on held-out questions with the same index, models, Top K and repeats. The UI keeps five runs in tab memory. Save sanitized results before refreshing.

## Troubleshooting and handoff

| Symptom | Next check |
|---|---|
| Health fails | Verify Cloud ID, key, cluster access and backend logs. Keep tokens out of screenshots. |
| BM25 works but Hybrid fails | Check endpoint IDs, inference access, mapping and supported fusion syntax. Disable reranking to isolate that stage. |
| Scores are zero | Compare exact titles and labels to indexed data before changing weights. |
| CLI exits 1 | Check interruption, failed requests, positive scores and the p95 ceiling. Inspect partial results before retrying. |
| Search works with an analytics warning | Check the monthly index, template and event key. Search success does not guarantee an event write. |
| Traces are missing | Check browser origin permissions, APM service names and ingestion. Compare one browser request to its backend trace. |

Use synthetic data throughout. Standard comparison can send three events in one bulk request. Batch evaluation sends search requests without separate click events. Reports can include questions, titles, settings or document IDs. Review exports, APM data and event retention before sharing.
