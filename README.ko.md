[English](README.md) · **한국어**

# es-hybrid-search-lab: Elasticsearch 9.x 검색 데모와 실습

**같은 데이터에서 lexical, vector, hybrid 검색 결과를 나란히 비교하고, 요청 하나가 브라우저에서
Elasticsearch까지 가는 과정을 APM으로 따라갑니다.**

[Engineering Notes](https://munsik.github.io/engineering-notes/) · [RAG 검색 계층 설계](https://munsik.github.io/engineering-notes/search/06-retrieval-layer/) · [워크숍](https://munsik.github.io/engineering-notes/workshops/#search-lab)

## 해결하려는 문제

RAG와 검색 프로젝트에서 시간이 가장 많이 드는 곳은 모델보다 retrieval입니다. 어떻게 chunking할지,
text와 vector 가중치를 어떻게 줄지, rerank를 할지 같은 판단입니다. 이런 판단은 슬라이드로 설명하기
어렵고, 같은 검색어에 결과 목록 세 개를 한 화면에 띄우면 훨씬 쉽게 보입니다.

이 저장소에는 그때 쓰는 데모와 Jupyter 실습, 그리고 Agent Builder 대화 패널과 APM tracing이 붙은
엔터프라이즈 검색 PoV 앱이 있습니다.

---

## 이 저장소에 있는 것

| 경로 | 내용 |
|------|------|
| [`search-demo/`](search-demo/) | 엔터프라이즈 지식 검색 PoV 풀스택 앱 (React + Express + Elastic Cloud) |
| [`vector_demo/`](vector_demo/) | Jupyter 라이브 데모: Elastic 9.x `semantic_text`, BBQ, ACORN-1 vs 8.x 인제스트 파이프라인 |
| [`hands_on/`](hands_on/) | HNSW, 하이브리드 Retriever, ES\|QL, RAG까지 다루는 딥다이브 랩 |
| [`.devcontainer/vector_demo/`](.devcontainer/vector_demo/) | 벡터 데모 노트북용 Dev Container / Codespaces 설정 |

대상 스택: Elastic Cloud(ECH)의 **Elasticsearch / Kibana 9.x**, Elastic Inference Service(Jina 임베딩·리랭커).

---

## 저장소 구조

```
es-hybrid-search-lab/
├── search-demo/          # 하이브리드 검색 + APM + Agent Builder 웹앱
├── vector_demo/          # 셋업 + 라이브 데모 노트북 (KLUE 한국어 뉴스)
├── hands_on/             # 교육 / PoC 노트북
├── .devcontainer/        # vector_demo용 Python 3.11 컨테이너
├── LICENSE               # MIT
└── README.md
```

---

## 1. `search-demo` — 엔터프라이즈 지식 검색 PoV

**처음이라면** [5분 오프라인 확인과 15분 시연](search-demo/README.md#처음-실행하는-분을-위한-안내)부터 시작하세요. 기본 비교는 검색 20회, 자동 탐색은 30회입니다. 9.3 이상을 대상으로 하며 CI는 9.6.0에서 텍스트 분기로 결합 동작을 확인합니다. 실제 모델과 라이선스는 별도 검증이 필요합니다.

같은 한/영 혼합 사내 지식 코퍼스에 대해 **Lexical(BM25)**, **Vector(시맨틱)**, **Hybrid(FORK + FUSE + RERANK)** 결과를 한 화면에서 비교하고, 그 과정에서 생기는 추적을 Kibana Observability로 보냅니다. AI 채팅 패널은 동일 인덱스를 대상으로 Kibana Agent Builder와 대화합니다.

[한국어 실습 및 기술 가이드](search-demo/README.md) · [English guide](search-demo/README.en.md)

### 아키텍처 (요약)

```
Browser (React + Vite :5173, APM RUM)
    │  HTTP + W3C traceparent
    ▼
Express API (:3000, elastic-apm-node)
    ├── POST /api/search  → Elasticsearch (lexical / vector / hybrid)
    ├── POST /api/chat    → Kibana Agent Builder Converse API
    └── GET  /api/health
```

### 기술 스택

| 레이어 | 기술 |
|-------|------|
| Frontend | React 19, Vite 8, Tailwind CSS, `@elastic/apm-rum` |
| Backend | Node.js 20.19.x–20.x / ≥22.12.0, Express, `@elastic/elasticsearch`, `elastic-apm-node` |
| Data | Elasticsearch 9.3+ 인덱스 `enterprise-knowledge` (`seed-data.js`로 약 10만 건) |
| Observability | APM RUM(브라우저) + APM Node 에이전트, Kibana APM / Discover |
| AI | Kibana Agent Builder 에이전트 이름 `search-demo` |

### 빠른 시작

필요 조건: Node.js 24 LTS ([Vite 8](https://vite.dev/blog/announcing-vite8)), Elastic Cloud(ES + Kibana 9.3+), 추론 모델 `.jina-embeddings-v5-text-small`, 리랭커 엔드포인트 `my-jina-reranker`.

```bash
cd search-demo
# .env 생성 (search-demo/README.md 참고 — 커밋하지 말 것)
cd backend && npm ci
cd ../frontend && npm ci
cd ..
./start.sh          # 또는: ./start.sh backend | ./start.sh frontend
```

- UI: http://localhost:5173  
- Health: http://localhost:3000/api/health  

아래 명령은 `search-demo/`에서 실행합니다. 전용 데모 환경에서 먼저 대상과 건수를 확인하세요. 미리 보기는 클러스터를 조회하며 쓰지 않습니다.

```bash
cd backend
node seed-data.js --dry-run --count=1000
```

**실제 색인** · 위에서 확인한 클러스터 UUID, 대상 인덱스, 작업과 건수가 맞을 때만 같은 `backend/` 폴더에서 실행하세요. 쓰기와 임베딩 추론 비용이 발생합니다. 준비된 색인이 있다면 건너뛰세요.

```bash
node seed-data.js --count=1000
```

기본값은 10만 건입니다. 이미 존재하면 중단합니다. 추가는 `--append`, 삭제 후 재생성은 `--force`로 선택하세요. 재생성은 터미널에서 클러스터 UUID/인덱스명을 입력해야 합니다. 두 작업 모두 새 스크립트가 생성한 [매핑 _meta](https://www.elastic.co/docs/reference/elasticsearch/mapping-reference/mapping-meta-field)의 `seedOwner` 표시를 확인합니다. 표시가 없는 기존 인덱스는 보존하고 별도 데모 환경을 사용하세요.

오프라인 테스트 · `node --test *.test.js`

데이터 적재는 CLI에서만 지원합니다. `POST /api/seed`는 제거했습니다. CLI에는 `ES_SEED_API_KEY`, 백엔드에는 `ES_ANALYTICS_API_KEY`를 지정하세요. 생략하면 각각 `ES_API_KEY`를 사용합니다. 비교 검색은 월별 인덱스를 처음 확인한 뒤 세 이벤트를 한 번의 Bulk 요청으로 보냅니다.

분석 키에는 `rws-search-events-*`의 `view_index_metadata`, `create_index`, `create_doc` 권한이 필요합니다. 확인 절차를 생략하려면 관리자가 `PUT /_index_template/rws-search-events?create=true`로 [템플릿](search-demo/backend/analytics-template.json)을 먼저 설치한 뒤 `ANALYTICS_TEMPLATE_READY=true`를 설정하세요. 이 경우 `create_doc`이 필요하며 자동 생성에는 `auto_configure`도 필요합니다. 기록에 실패하면 경고를 표시하고 검색은 계속합니다. 이벤트 문서와 APM에 검색어가 남을 수 있으니 가상 데이터를 사용하세요. [권한 및 템플릿 설정](search-demo/README.md#api-키-분리와-이벤트-수집)

**하이브리드 실험실**에서 제목·본문·의미 검색 가중치와 RRF / Linear, 분기 및 재정렬 후보 수를 조정하세요. 기본값은 분기별 100건, RRF(k=60), 상위 50건 재정렬입니다. 같은 검색어를 다시 실행하면 첫 결과와 순위 변화를 비교할 수 있습니다. 두 결과에 등장한 모든 문서에 관련성 점수(0~2)를 매기면 이 문서 집합 기준으로 nDCG@10을 계산합니다. 세 가지 방식을 비교할 때는 상위 5건을 봅니다. 시간은 백엔드의 ES|QL 요청 한 건 기준입니다. JSON에는 검색어, 설정, 쿼리, 문서 ID와 점수가 포함되고 본문은 빠집니다. 새로고침하면 기록이 사라집니다. 클러스터에서 고급 FUSE 옵션을 지원하는지 확인하세요. [사용법](search-demo/README.md#하이브리드-실험실)

**[일괄 벤치마크](search-demo/README.md#일괄-벤치마크)**에서 BM25, Vector, 기본 RRF, 조정한 Hybrid의 nDCG·MRR·Recall과 왕복 시간 p50·p95를 비교합니다. [평가 예제](search-demo/frontend/public/benchmark.ko.json)의 정답 제목이 색인에 있는지 먼저 확인하세요. 기본 실행은 검색 20회이며 추론 비용이 발생할 수 있습니다. 결과 JSON에는 검색어와 문서 제목이 들어 있습니다.

**[자동 탐색과 실험 이력](search-demo/README.md#자동-탐색과-실험-이력)**에서 가중치와 후보 수 조합 6~7개를 비교합니다. 필요하면 p95 상한을 지정하세요. nDCG와 p95 그래프, 최근 5건의 변화량을 확인하고 별도 질문으로 재검증하세요. `search-demo/backend/`에서 `node benchmark.mjs --sweep`으로 실행량을 미리 확인할 수 있습니다. 로컬 백엔드로 실제 검색 요청을 보낼 때만 `--run`을 추가하세요.

**[고객 데모 진행 순서](search-demo/README.md#고객-데모-진행-순서)**에서 한·영 전환, 검색 경로, 순위 변화, 비용 산점도 및 전체 화면 발표 방법을 확인하세요.

[FUSE](https://www.elastic.co/docs/reference/query-languages/esql/commands/fuse) · [RERANK](https://www.elastic.co/docs/reference/query-languages/esql/commands/rerank) · [Agent Builder SSE](https://www.elastic.co/docs/api/kibana/operation/operation-post-agent-builder-converse-async)

UI 검색 모드: Lexical, Vector, Hybrid, **3-way 비교**. 헤더의 APM 에러 시뮬레이션 버튼으로 Observability 시연이 가능합니다.

---

## 2. `vector_demo` — Elastic 9.x 라이브 데모 노트북

한국어 KLUE(`klue/ynat`) 뉴스를 두 방식으로 색인해 **레거시 8.x**와 **모던 9.x**를 A/B 합니다.

| 노트북 | 역할 |
|----------|------|
| [`1_setup_data.ipynb`](vector_demo/1_setup_data.ipynb) | 접속, Jina EIS 모델 배포, 두 인덱스 아키텍처 구성, KLUE 대량 색인, 희소 필터용으로 약 1% 문서에 `access_level: premium` 태깅 |
| [`2_live_demo.ipynb`](vector_demo/2_live_demo.ipynb) | 시연 트랙: 저장된 벡터, 논리 vs 물리 문서, BBQ RAM, ACORN-1, Retriever + 리랭크, ES\|QL `FORK` / `FUSE` |

**레거시:** `float32` `dense_vector` + 인제스트 inference 파이프라인.  
**모던:** `semantic_text` + `bfloat16` 저장 + RAM의 **BBQ**(1-bit) HNSW, 이후 디스크의 고정밀 벡터로 rescoring.

Python 의존성: [`vector_demo/requirements.txt`](vector_demo/requirements.txt) (`elasticsearch`, `numpy`, `datasets`, `jupyter`, `ipykernel`).

[`.devcontainer/vector_demo/devcontainer.json`](.devcontainer/vector_demo/devcontainer.json)으로 Dev Container / Codespace에서 열 수 있습니다(Python 3.11, Jupyter 확장, `pip install -r requirements.txt`). `ES_URL` / 자격 증명 입력 또는 `ES_URL` 환경변수가 필요합니다.

---

## 3. `hands_on` — 벡터 검색 딥다이브 랩

Elasticsearch 9.x 교육·PoC용 Jupyter 트랙 두 개입니다. 쿼리는 가능한 한 **Query DSL과 ES\|QL을 함께** 보여 줍니다. 일반적인 환경은 Elastic Cloud + GitHub Codespaces(`ES_CLOUD_ID` / `ES_API_KEY` 또는 `ES_URL`)입니다.

### [`Vector_Search_Deep_Dive_Hands_On_PoC.ipynb`](hands_on/Vector_Search_Deep_Dive_Hands_On_PoC.ipynb)

개념 중심 PoC, Part 0–6:

| Part | 주제 |
|------|--------|
| 0 | Lexical vs Vector (BM25 한계, 다국어·동의어) |
| 1 | HNSW 내부 (`M`, `ef_construction`, `num_candidates`) + ACORN |
| 2 | Inference Endpoint, Bi-encoder vs Cross-encoder |
| 3 | 청킹: `semantic_text` vs 수동 `dense_vector` |
| 4 | 양자화: BBQ / DiskBBQ vs float32 |
| 5 | Hybrid: RRF, Linear, Reranker, ES\|QL `FORK` / `FUSE` / `RERANK` |
| 6 | RAG / Context Engineering (`min_score` cutoff) |

배포 버전별 지원 상태 확인 · [FORK](https://www.elastic.co/docs/reference/query-languages/esql/commands/fork) · [FUSE](https://www.elastic.co/docs/reference/query-languages/esql/commands/fuse) · [RERANK](https://www.elastic.co/docs/reference/query-languages/esql/commands/rerank) · [COMPLETION](https://www.elastic.co/docs/reference/query-languages/esql/commands/completion)

### [`vector-search-deepdive-handson.ipynb`](hands_on/vector-search-deepdive-handson.ipynb)

섹션형 랩(코어 약 40분 / 전체 약 2시간). EIS 모델 `.jina-embeddings-v5-text-small`, `.jina-reranker-v2-base-multilingual` 사용:

| 트랙 | 섹션 | 시간 |
|-------|----------|------|
| **Core** | §1–4, §7, §9, §11 — Endpoint, `semantic_text`, Semantic Query, RRF, 리랭크, 3단계 파이프라인 | ~40분 |
| **Advanced** | §5–6, §8, §10, §12–13 — `dense_vector`, `_explain`, Linear Retriever, `min_score`, 필터, ACORN-1 | ~30분 |
| **Expert** | §14–18 — 멀티필드 하이브리드, BBQ 용량, alias/모델 교체, ES\|QL, 운영 점검 | ~20분 |
| **Applied** | §20 — IT 지원 / 챗봇 검색 시나리오 | ~15분 |

§19는 정리(cleanup), 부록은 필드 타입·스코어 결합·핵심 파라미터 퀵 레퍼런스입니다.

---

## 공통 사전 요구사항

실행하는 폴더에 따라 다릅니다.

- **search-demo:** Node.js 20.19.x–20.x / ≥22.12.0, npm ≥ 10, Elastic Cloud 9.x, 추론·리랭커 모델, (선택) Agent Builder 에이전트 `search-demo`
- **노트북:** Python 3.11, Jupyter, `elasticsearch` 클라이언트, Elastic Cloud 9.x, Jina EIS 엔드포인트

`.env`, API Key, Cloud ID는 커밋하지 마세요. ([`.gitignore`](.gitignore) 참고)

---

## 라이선스

[MIT](LICENSE) — Copyright (c) 2026 moon.
