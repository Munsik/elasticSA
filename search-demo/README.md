# Enterprise Knowledge Search Demo

[English](README.en.md) · 한국어

Elastic Stack의 **Hybrid Search**, **Observability**, **Agent Builder**를 하나의 화면에서 통합 시연하는 엔터프라이즈 PoV 애플리케이션입니다.

> **시연 목적**: 동일한 검색어로 Lexical(BM25) / Vector(Semantic) / Hybrid(FORK+FUSE+RERANK) 세 가지 검색 방식의 결과를 실시간으로 비교하고, 그 과정에서 생성되는 APM 트랜잭션·스팬·에러를 Kibana Observability로 추적합니다. AI 어시스턴트(Agent Builder 기반)는 동일 인덱스에 대해 자연어 대화 검색을 제공합니다.

---

## 처음 실행하는 분을 위한 안내

| 목적 | 시작 위치 | 외부 영향 |
|---|---|---|
| 5분 안에 실행량 확인 | 아래 오프라인 명령 | 로컬 예제만 읽습니다. API 키와 서버가 필요 없습니다. |
| 15분 고객 시연 | [설치 및 실행](#설치-및-실행)과 [시딩](#데이터-시딩)을 끝낸 데모 환경 | 실제 검색과 추론이 발생합니다. 일반 UI 검색은 분석 이벤트를 기록할 수 있습니다. |
| 검색 품질 검증 | [일괄 벤치마크](#일괄-벤치마크)와 [자동 탐색](#자동-탐색과-실험-이력) | 실행 전 요청량과 비용을 확인하세요. |

### 5분 안에 실행량 확인

Node.js 24 LTS를 권장합니다. 저장소 루트에서 `cd search-demo/backend`로 이동한 뒤 실행하세요. 아래 명령에는 `--run`이 없습니다.

```bash
node benchmark.mjs
node benchmark.mjs --sweep --semantic-unit 1 --rerank-unit 0.01
```

| 기본 예제 5문항, 1회 | 검색 | 의미 검색 포함 | 재정렬 후보 상한 |
|---|---:|---:|---:|
| 네 방식 비교 | 20 | 15 | 250 |
| 자동 탐색 | 30 | 30 | 1,050 |

두 번째 예시의 `plannedCost`는 30 × 1 + 1,050 × 0.01 = **40.5**입니다. 임의의 단가를 사용한 비교용 값입니다. 토큰, 캐시, 실제 후보 수, 색인 시 임베딩 비용은 따로 확인하세요. 시딩의 `--dry-run`은 클러스터 메타데이터를 조회하므로 네트워크 연결이 필요합니다.

### 준비된 환경에서 15분 시연하기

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

- **0~5분** · `/api/health`의 `status`가 `ok`인지 확인하세요. 이는 ES 연결만 확인합니다. [예제 질문](frontend/public/benchmark.ko.json)의 VPN 관련 정답 제목이 실제 색인에 있는지 확인하고 세 방식으로 검색합니다. 정확한 제품명과 자연어 표현이 각 결과의 상위 제목에 미친 영향을 설명하세요.
- **5~10분** · 재정렬을 끄고 RRF와 Linear만 바꿉니다. RRF는 분기별 순위를, Linear는 정규화한 점수를 결합합니다. 결합 방식을 고정한 뒤 재정렬만 켜서 상위 문서가 어떻게 달라지는지 확인하세요. 후보 밖의 문서는 재정렬로 복구할 수 없습니다.
- **10~15분** · 같은 질문을 일괄 평가하고 품질과 p95를 함께 봅니다. 결과가 나빠진 질문도 하나 열어 원인을 확인하세요. 발표 모드에서도 질문과 결과는 공개되므로 가상 데이터만 사용하세요.

### 결과 해석 예제

정답 두 개 중 하나만 2위에 있고 나머지 하나는 상위 10건 밖이라면 해당 질문의 Recall@10은 0.5, RR은 0.5입니다. 한 질문만 평가했다면 MRR도 0.5입니다. 두 정답의 등급이 모두 2라면 nDCG@10은 약 0.387입니다. 관측한 점수를 이상적인 1·2위 배치의 점수로 나누기 때문입니다.

전략당 5개 측정에서 최근접 순위 p95는 가장 느린 한 건입니다. 이를 운영 SLA로 사용하지 마세요. 탐색에 쓰지 않은 질문으로 재검증하고 색인, 모델, Top K, 반복 수를 기록합니다. 비교 대상이 하나라도 실패한 질문·회차는 집계에서 빠지므로 성공 건수부터 확인하세요.

## 목차

1. [아키텍처 개요](#아키텍처-개요)
2. [기술 스택](#기술-스택)
3. [데이터셋 구조](#데이터셋-구조)
4. [인덱스 매핑 상세](#인덱스-매핑-상세)
5. [검색 쿼리 상세 설명](#검색-쿼리-상세-설명)
6. [Observability 계측 구조](#observability-계측-구조)
7. [Agent Builder 연동](#agent-builder-연동)
8. [사전 요구사항](#사전-요구사항)
9. [설치 및 실행](#설치-및-실행)
10. [환경변수 설정](#환경변수-설정)
11. [데이터 시딩](#데이터-시딩)
12. [Elasticsearch 사전 설정](#elasticsearch-사전-설정)
13. [APM RUM CORS 설정](#apm-rum-cors-설정)
14. [UI 기능 안내](#ui-기능-안내)
15. [트러블슈팅](#트러블슈팅)

---

## 아키텍처 개요

```
┌─────────────────────────────────────────────────────────────────┐
│                         Browser (User)                          │
│  ┌────────────────────────────────────────────────────────┐    │
│  │  React SPA (Vite · Tailwind CSS · port 5173)           │    │
│  │  • Lexical / Vector / Hybrid / 3-way 비교 검색 UI      │    │
│  │  • AI 어시스턴트 채팅 패널                              │    │
│  │  • APM RUM (실사용자 트랜잭션 · 에러 수집)             │    │
│  └────────────────┬───────────────────────────────────────┘    │
└───────────────────┼─────────────────────────────────────────────┘
                    │  HTTP + traceparent (W3C Trace Context)
                    ▼
┌───────────────────────────────────────────────────────────────┐
│  Node.js / Express API (port 3000)                            │
│  • elastic-apm-node (APM 자동 계측)                           │
│  • POST /api/search  → Lexical / Vector / Hybrid 라우팅       │
│  • POST /api/chat    → Kibana Agent Builder Converse API      │
│  • GET  /api/health  → 클러스터 상태 확인                     │
└───────┬───────────────────────────────┬───────────────────────┘
        │ @elastic/elasticsearch         │ fetch (Kibana REST API)
        ▼                               ▼
┌───────────────────┐       ┌────────────────────────────┐
│  Elasticsearch    │       │  Kibana                    │
│  (Elastic Cloud)  │       │  • Agent Builder (chat)    │
│  • enterprise-    │       │  • APM UI                  │
│    knowledge idx  │       │  • Discover / Dashboard    │
└───────────────────┘       └────────────────────────────┘
        │                               │
        └───────────────────────────────┘
                    APM Server
          (트랜잭션 · 스팬 · 에러 수집)
```

---

## 기술 스택

| 레이어 | 기술 | 버전 | 역할 |
|---|---|---|---|
| Frontend | React | 19 | SPA UI |
| Frontend | Vite | 8 | 번들러 / 개발 서버 |
| Frontend | Tailwind CSS | 3 | 유틸리티 CSS |
| Frontend | @elastic/apm-rum | 5 | Real User Monitoring |
| Frontend | axios | 1 | HTTP 클라이언트 |
| Backend | Node.js | 24 LTS 권장 | 런타임 (ESM) |
| Backend | Express | 4 | HTTP 프레임워크 |
| Backend | elastic-apm-node | 4 | APM 서버사이드 계측 |
| Backend | @elastic/elasticsearch | 8 | ES 클라이언트 |
| Data | Elasticsearch | 9.3+ | 검색 엔진 |
| Data | Kibana | 9.3+ | 시각화 / Agent Builder |
| Infra | Elastic Cloud (ECH) | - | 완전관리형 Elastic Stack |

---

## 데이터셋 구조

### 인덱스명: `enterprise-knowledge`

사내 헬프데스크·위키·HR 정책 등을 모사한 **한국어/영어 혼합 기업 지식 데이터**입니다. `seed-data.js`로 약 100,000건의 문서를 생성합니다.

#### 카테고리 분포 (100,000건 기준)

| 카테고리 | 비율 | 건수(예상) | 내용 |
|---|---|---|---|
| IT 헬프데스크 | 35% | ~35,000 | VPN 오류, 비밀번호 초기화, 소프트웨어 요청 티켓 |
| 기술 위키 | 25% | ~25,000 | AWS IAM, Kubernetes 배포 가이드, Elastic Stack 운영 |
| HR 정책 | 15% | ~15,000 | 연차·반차 규정, 성과 평가, OKR |
| 보안 | 10% | ~10,000 | 피싱 신고 절차, 데이터 분류 기준, 랜섬웨어 대응 |
| 온보딩 | 7% | ~7,000 | 신입 IT 환경 설정, 계정 신청 체크리스트 |
| 인시던트 | 5% | ~5,000 | 장애 보고서, 원인 분석, 재발 방지 |
| 사내 공지 | 3% | ~3,000 | 교육 프로그램, 복지포인트, 건강검진 |

#### 문서 구조 (예시)

```json
{
  "title":        "비밀번호 만료 - 초기화 방법 문의",
  "content":      "## 개요\n사내 계정 비밀번호 정책...",
  "content_text": "## 개요\n사내 계정 비밀번호 정책...",
  "author":       "김민준",
  "department":   "IT운영팀",
  "category":     "IT 헬프데스크",
  "status":       "published",
  "view_count":   1423,
  "is_resolved":  true,
  "created_at":   "2024-03-15T09:00:00.000Z",
  "updated_at":   "2024-11-20T14:30:00.000Z"
}
```

> **포인트**: `content`와 `content_text` 필드는 **동일한 본문 데이터**를 저장하지만 타입이 다릅니다 — `content`는 `semantic_text`(벡터 검색), `content_text`는 `text`(BM25 검색). 동일 데이터를 두 필드에 저장함으로써 Lexical·Vector·Hybrid 세 검색 방식이 **공정하게 같은 데이터를 대상으로** 결과를 반환합니다.

---

## 인덱스 매핑 상세

```json
{
  "mappings": {
    "properties": {
      "title": {
        "type": "text",
        "fields": {
          "keyword": { "type": "keyword", "ignore_above": 512 }
        }
      },
      "content": {
        "type": "semantic_text",
        "inference_id": ".jina-embeddings-v5-text-small"
      },
      "content_text": { "type": "text" },
      "author":       { "type": "keyword" },
      "department":   { "type": "keyword" },
      "category":     { "type": "keyword" },
      "status":       { "type": "keyword" },
      "view_count":   { "type": "integer" },
      "is_resolved":  { "type": "boolean" },
      "created_at":   { "type": "date" },
      "updated_at":   { "type": "date" }
    }
  },
  "settings": {
    "number_of_shards":   1,
    "number_of_replicas": 1,
    "refresh_interval":   "30s"
  }
}
```

### 핵심 필드 해설

#### `title` — `text` + `keyword` 멀티 필드

```
"title": { "type": "text", "fields": { "keyword": { "type": "keyword" } } }
```

- **`text` 타입**: 분석기(Analyzer)를 통해 토큰화됩니다. BM25 키워드 검색 및 하이라이팅 대상.
- **`title.keyword` 서브 필드**: 분석 없이 원문 그대로 저장합니다. `collapse` (중복 제거), `terms` 집계에 사용됩니다.

`collapse: { field: "title.keyword" }` 적용 이유: 동일 제목의 문서가 반복 색인된 경우 결과에서 중복을 제거하기 위함입니다.

#### `content` — `semantic_text` (벡터 검색 핵심)

```
"content": { "type": "semantic_text", "inference_id": ".jina-embeddings-v5-text-small" }
```

`semantic_text`는 Elasticsearch 8.11+에서 도입된 데이터 타입으로, **색인 시점에 자동으로 텍스트를 임베딩 벡터로 변환**합니다.

| 항목 | 내용 |
|---|---|
| Inference 모델 | `.jina-embeddings-v5-text-small` (Elastic Cloud 내장) |
| 동작 방식 | 문서 색인 시 Inference API를 호출 → 벡터 자동 생성 후 저장 |
| 검색 쿼리 | `match` 쿼리 사용 (질의어도 자동 임베딩 후 kNN 계산) |
| 장점 | 개발자가 별도 임베딩 파이프라인을 구현하지 않아도 됨 |
| 주의 | 색인 속도가 `text` 타입보다 느림 (Inference API 호출 비용) |

내부적으로 ES는 다음과 같은 구조로 데이터를 저장합니다:

```
content (semantic_text)
  └── chunks[]          # 긴 텍스트는 청크로 분할
        ├── text        # 원문 청크
        └── inference   # 해당 청크의 임베딩 벡터
```

#### `content_text` — `text` (BM25 전용)

`content`와 동일한 본문을 `text` 타입으로 저장합니다. Lexical 검색의 `multi_match` 쿼리와 하이라이팅의 대상이 됩니다.

#### `category` — `keyword` (집계용)

분석 없이 원문 그대로 저장. `terms` 집계로 카테고리별 문서 분포를 계산합니다:

```json
"aggs": {
  "categories": { "terms": { "field": "category", "size": 8 } }
}
```

---

## 검색 쿼리 상세 설명

`backend/src/search.js`에서 검색 요청과 결과를 처리합니다. 세 방식의 `total`은 화면에 반환한 고유 제목 수입니다. Lexical과 Vector는 서버에서 collapse하고, Hybrid는 재정렬된 후보 안에서 같은 제목의 최고 순위 문서를 남깁니다. 따라서 후보 중복이 많으면 요청 수보다 적게 표시될 수 있습니다. 카테고리 집계는 collapse 전 문서 기준입니다.

### 고객 데모 진행 순서

1. 상단에서 **English** 또는 **한국어**를 선택합니다. 브라우저에 언어 설정만 저장합니다. 화면 전환 시 검색어, 색인 문서, 업로드한 정답, 대화 내용은 번역하지 않습니다. 기본 정답 파일은 한국어입니다.
2. **세 방식 비교** 예시를 선택하고 **검색**을 누릅니다. 검색 경로에서 BM25와 Semantic을 병렬로 확인하고 FUSE와 RERANK를 눌러 동작을 설명합니다. 경로는 설정을 요약하며 실제 분기별 소요 시간을 표시하지 않습니다.
3. Hybrid 카드에서 BM25 및 Vector와 같은 제목을 찾아 순위 차이를 표시합니다. ↑ 2는 두 계단 상승, 진입은 해당 비교 목록에 없던 제목입니다. A/B 실험은 문서 ID를 기준으로 비교합니다. 순위 이동만으로 관련성 개선을 판단하지 마세요.
4. **설정 열기**에서 마우스 또는 키보드로 각 항목의 설명을 확인합니다. 모바일에서는 **설정별 영향 보기**를 펼칩니다. 설정을 바꾼 뒤 다시 검색해야 마지막 실행 경로와 결과가 갱신됩니다.
5. **일괄 벤치마크**에서 두 개 이상의 전략을 실행합니다. 산점도의 가로축은 p95(ms), 세로축은 nDCG입니다. 점이 겹치면 범례에서 전략을 고르세요. 원 크기는 기본적으로 재정렬 후보 상한을 나타내며, 두 단가를 입력하면 질문당 추정 비용으로 바뀝니다. 의미 검색 단가와 재정렬 후보 한 건의 단가를 같은 통화로 입력하세요. 실제 토큰 과금과 다를 수 있습니다.
6. **발표 모드**로 검색 설정, 채팅과 이력을 숨길 수 있습니다. 브라우저가 전체 화면을 허용하지 않아도 간소화된 레이아웃이 적용됩니다. Esc 또는 **발표 종료**로 복귀합니다. 검색 결과와 질문은 계속 보이므로 공개 가능한 데이터만 사용하세요.

### 일괄 벤치마크

1. 데모 색인 후 **일괄 벤치마크**를 열고 [예제 JSON](frontend/public/benchmark.ko.json)의 질문과 정답을 검토합니다. 기본 5개 질문 × 4개 전략 × 1회로 검색 20회가 발생합니다. 실행 전 검색 수와 최대 재정렬 문서 수를 확인하세요. 임베딩과 재정렬에는 비용이 발생할 수 있습니다.
2. BM25, Vector, 기본 RRF(재정렬 끔), Hybrid 중 원하는 전략을 선택합니다. 재정렬 효과만 확인하려면 Hybrid 설정을 기본으로 복원하세요. 설정은 검색 실험과 공유됩니다. Top 5 또는 10을 고르고 실행합니다. 전략 순서를 질문과 회차마다 바꿔 순차 실행합니다. 중지하면 후속 요청을 보내지 않습니다. 이미 서버에 도착한 요청은 처리될 수 있습니다.
3. 질의별 결과를 펼쳐 각 정답의 순위를 확인합니다. JSON에는 질문, 정답, 검색 결과 제목, 설정, 측정값이 들어갑니다. 재실행이나 새로고침 전에 저장하고 공유 전에 민감한 내용을 확인하세요. 질문은 검색 API로 보내며 별도의 클릭 분석 이벤트를 생성하지 않습니다.

사용자 JSON은 500KB 이하로 질문 1~50개, 질문마다 중복 없는 정답 제목 1~100개를 지정합니다. grade 2는 직접 관련, 1은 부분 관련입니다. 데모는 제목으로 중복을 제거하므로 제목이 정확히 일치할 때만 채점합니다. 무작위 색인에 정답 제목이 없는 경우와 미등록 제목은 0점입니다. 예제는 동작 확인용이며 실제 평가 전 색인과 정답을 대조하세요.

[Elastic 순위 평가 지표](https://www.elastic.co/docs/reference/elasticsearch/rest-apis/search-rank-eval)를 참고해 DSL과 ES|QL 결과를 브라우저에서 채점합니다. nDCG는 이득 2^grade − 1과 로그 할인을 적용하며 MRR은 첫 정답 순위의 역수 평균, Recall은 등록한 전체 정답 중 찾은 비율입니다. 같은 질문과 회차에서 선택한 전략이 모두 성공한 경우만 집계하며 정상적인 빈 결과는 포함합니다. p50과 p95는 최초 요청과 캐시 영향을 포함한 브라우저 왕복 시간의 최근접 순위 백분위수입니다. 소수 표본으로 운영 지연 시간을 예측하기 어렵습니다.

### 자동 탐색과 실험 이력

**일괄 벤치마크 → Hybrid 자동 탐색**에서 현재 설정을 기준으로 아래 조합을 비교합니다. 가중치는 제목, 본문, 의미 순서입니다.

| 항목 | 탐색 범위 |
|---|---|
| 가중치 | 균등 1/1/1, 키워드 2/1.5/0.5, 의미 0.5/1/2 |
| 결합 후 후보 수 | 현재 값과 20건. 현재 값이 20이면 50건도 비교 |
| 고정 조건 | RRF 또는 Linear, 순위 상수, 분기 깊이, 재정렬 사용 여부 |

기본 설정에서는 중복을 뺀 6개 조합으로 예제 5문항당 30회 검색하며 재정렬 대상은 최대 1,050건입니다. 사용자 설정에 따라 총 7개 조합까지 늘어납니다. [FUSE](https://www.elastic.co/docs/reference/query-languages/esql/commands/fuse)로 결합하고 [RERANK](https://www.elastic.co/docs/reference/query-languages/esql/commands/rerank) 전에 후보를 제한합니다.

- 파란 막대는 0~1 범위의 nDCG, 녹색 막대는 가장 느린 전략에 맞춰 표시한 p95입니다. 표에서 정확한 수치도 확인하세요.
- 모든 요청이 성공하면 지정한 p95 상한 이내에서 nDCG가 가장 높은 후보를 표시합니다. 동점은 p95가 짧은 순으로 선택합니다. 모두 0점이거나 조건에 맞는 후보가 없으면 추천을 보류합니다. 소수 표본의 순위는 변동될 수 있습니다.
- **추천 설정 적용**은 화면의 다음 일반 비교에 반영합니다. 모델과 색인은 바뀌지 않습니다. 탐색에 쓰지 않은 질문 파일을 불러와 기준 설정과 다시 비교하세요.
- **실험 이력**은 탭 메모리에 최근 5건을 보관합니다. 표시할 결과와 비교 기준을 선택하면 동일한 질문·정답 순서, Top K, 반복 수로 정상 완료한 공통 전략의 차이(표시값 − 기준값)를 표시합니다. 색인과 모델 버전은 자동 대조하지 않습니다. 수치 하락은 통계 검정 없이 표시합니다. 장기 보관은 JSON으로 저장하세요.

### 연결된 클러스터에서 반복 평가

저장소 루트에서 시작하세요. Node.js 24 LTS를 권장합니다. 기본 모드는 네트워크 요청 없이 예상량만 계산합니다. 실행 모드는 로컬 데모 백엔드의 상태와 Elasticsearch 버전을 확인한 후 실제 검색 API를 호출합니다. 색인된 데이터와 추론 엔드포인트가 필요합니다.

```bash
cd search-demo/backend
node benchmark.mjs --sweep --repeat 2
```

**실제 요청** · 같은 폴더에서 필요한 한 가지를 선택하세요. 로컬 백엔드는 연결된 클러스터에 검색을 요청합니다. `>`는 기존 파일을 덮어쓰므로 새 파일명을 사용하세요.

기본 비교 20회

```bash
node benchmark.mjs --run --suite ../frontend/public/benchmark.ko.json > baseline.json
```

기본 자동 탐색 2회 반복으로 검색 60회

```bash
node benchmark.mjs --run --sweep --repeat 2 --p95 900 > sweep.json
```

CLI는 기본 Hybrid 설정과 Top 10을 사용합니다. 반복 횟수는 1, 2, 3, 5 중 선택합니다. 시간은 CLI에서 측정한 왕복 시간입니다. 중단·부분 실패 또는 시간 조건 내 양수 nDCG가 있는 전략이 없으면 종료 코드 1을 반환합니다. 결과 JSON은 질문과 제목을 포함하므로 저장소에 커밋하지 마세요.

선택 옵션 `--semantic-unit`과 `--rerank-unit`에 의미 검색 한 건과 재정렬 후보 한 건의 가정 단가를 같은 화폐 단위로 함께 입력하면 계획량 기준 비용을 계산합니다. 토큰 사용량, 캐시, 실제 청구 내역을 측정하지 않습니다.

CI는 독립된 Elasticsearch 9.6.0 컨테이너에서 BM25와 가중 RRF·Linear의 순위 변화를 검증합니다. 세 분기 모두 텍스트 필드를 사용하므로 실제 Jina 임베딩과 재정렬 품질은 연결 환경에서 확인하세요.

### 하이브리드 실험실

1. Hybrid에서 검색어를 입력하고 실행하면 첫 결과가 A가 됩니다. 3-way에서는 Hybrid 열만 비교합니다.
2. **설정 열기**에서 재정렬을 끄고 같은 검색어로 두 번 실행해 결합 방식만 비교해 보세요. 예를 들어 기본 RRF로 실행하고 **B를 기준으로**를 누른 뒤 Linear를 선택합니다. 키워드·의미 프리셋은 가중치만, Linear 버튼은 결합 방식만 바꿉니다. 기본 버튼은 설정 전체를 초기화합니다.
3. 문서 제목을 펼쳐 본문을 확인하고 0(무관), 1(관련), 2(매우 관련)를 선택합니다. 같은 제목이라도 ID가 다르면 별도 문서입니다.
4. **JSON 저장**은 검색어, 설정, 실행한 ES|QL, 문서 ID 순서와 평가를 포함합니다. 본문은 제외합니다. 검색어나 결과 수가 달라지면 새 실험이 시작됩니다. 페이지를 새로 고치면 기록이 사라집니다.

두 결과의 문서 합집합에 대한 평가가 끝나면 같은 이상적 순위를 기준으로 nDCG를 계산합니다. 이득은 `2^grade - 1`, 할인은 `log2(rank + 1)`입니다. 모두 0이면 미정으로 둡니다. Hybrid는 상위 10건, 3-way는 5건입니다. 후보 밖의 관련 문서는 측정할 수 없고, B가 바뀌면 평가 대상과 기준 점수도 달라질 수 있습니다. 시간은 백엔드의 ES|QL 호출 1회 기준이며 과금 토큰이나 p95가 아닙니다.

| 요청 옵션 | 값과 기본값 |
|---|---|
| `fusion` | `rrf` 기본, `linear`는 분기별 minmax 적용 |
| `weights` | 제목·본문·의미 순서, 각 0.1~5, 기본 [1,1,1] |
| `rankConstant` | RRF 전용 정수 1~100, 기본 60 |
| `branchCandidates` | 20, 50, 100(기본), 200 |
| `rerankCandidates` | 결합 후 상한 10, 20, 50(기본), 100. 최소 요청 size 보장 |
| `rerank` | 기본 true. false는 재정렬 호출만 생략하며 의미 검색은 유지 |
| `size` | 1~100, 기본 10 |

`POST /api/search` 예시입니다. [FUSE](https://www.elastic.co/docs/reference/query-languages/esql/commands/fuse)의 가중치와 Linear 지원 여부는 배포 버전에서 확인하세요. 기본값은 기존 `| FUSE`를 유지합니다. 검색어는 [ES|QL 이름 매개변수](https://www.elastic.co/docs/reference/query-languages/esql/esql-rest) `?q`로 전달됩니다.

```json
{"query":"온보딩","searchType":"hybrid","fusion":"linear","weights":[0.5,1,2],"branchCandidates":100,"rerankCandidates":20,"rerank":false}
```

`backend/`에서 `node --test *.test.js`로 오프라인 테스트를 실행합니다. 실제 배포에서는 동일 질의 집합으로 nDCG@10, p95 지연 시간과 과금 토큰을 측정해 후보 수를 정하세요.

### 1. Lexical Search (BM25 키워드 검색)

**파일**: `backend/src/search.js` — `searchType === 'lexical'`

```javascript
const queryDsl = {
  index: 'enterprise-knowledge',
  size: 10,
  collapse: { field: 'title.keyword' },           // ① 동일 제목 중복 제거
  query: {
    multi_match: {
      query,                                        // ② 사용자 입력 검색어
      fields: ['title^2', 'content_text'],          // ③ 제목에 2배 가중치
      fuzziness: 'AUTO',                            // ④ 오타 허용 (편집 거리 자동 계산)
      type: 'best_fields',                          // ⑤ 가장 높은 스코어 필드 기준
    },
  },
  highlight: {
    pre_tags: ['<em>'], post_tags: ['</em>'],
    fields: {
      title:        { number_of_fragments: 0 },     // ⑥ 제목 전체 하이라이트
      content_text: { number_of_fragments: 2, fragment_size: 150 },
    },
  },
  aggs: {
    categories: { terms: { field: 'category', size: 8 } },  // ⑦ 카테고리 분포
  },
};
```

| 번호 | 옵션 | 의미 |
|---|---|---|
| ① | `collapse` | `title.keyword` 기준 중복 문서 접기. 같은 제목 중 상위 문서를 표시 |
| ② | `query` | 앞뒤 공백을 제거한 검색어 |
| ③ | `title^2` | BM25 스코어 계산 시 `title` 필드 점수에 2배 부스팅 |
| ④ | `fuzziness: AUTO` | 토큰 길이에 따라 편집 거리를 자동 적용합니다. 오타 문서도 검색 |
| ⑤ | `best_fields` | 여러 필드 중 가장 높은 BM25 스코어를 문서 스코어로 사용 |
| ⑥ | `number_of_fragments: 0` | 제목은 분절 없이 전체를 하이라이팅 |
| ⑦ | `aggs` | 결과 집합의 카테고리 분포 → UI 사이드바에 미니 바 차트로 표시 |

**BM25 스코어 계산 원리 (팀장급 참고)**:

$$\text{score}(d, q) = \sum_{t \in q} \text{IDF}(t) \cdot \frac{tf(t,d) \cdot (k_1 + 1)}{tf(t,d) + k_1 \cdot (1 - b + b \cdot \frac{|d|}{\text{avgdl}})}$$

- **IDF**: 희귀한 단어일수록 높은 가중치 (자주 나오는 단어는 낮은 점수)
- **TF**: 문서 내 용어 빈도 (많이 나올수록 높은 점수, 단 수확 체감)
- **Field length normalization**: 짧은 문서에서 매칭 시 점수 보정

**유리한 쿼리**: "비밀번호 만료", "연차 신청" — 정확한 키워드가 문서에 그대로 포함된 경우

---

### 2. Vector Search (Semantic 의미론적 검색)

**파일**: `backend/src/search.js` — `searchType === 'vector'`

```javascript
const queryDsl = {
  index: 'enterprise-knowledge',
  size: 10,
  collapse: { field: 'title.keyword' },
  query: {
    match: { content: query },
  },
  aggs: {
    categories: { terms: { field: 'category', size: 8 } },
  },
};
```

**`match` 쿼리 동작 순서**:

```
1. 사용자 입력: "계정 보안을 강화하고 싶어요"
        ↓
2. Inference API: 텍스트 → 벡터 변환
   [0.12, -0.34, 0.87, ..., 0.05]  (384차원)
        ↓
3. kNN 검색: 코사인 유사도로 가장 가까운 문서 벡터 탐색
        ↓
4. 결과: "MFA 설정 가이드", "비밀번호 복잡성 정책" 등
   (키워드가 다르더라도 의미가 유사한 문서 반환)
```

**BM25와의 차이**:

| 항목 | BM25 (Lexical) | Semantic (Vector) |
|---|---|---|
| 매칭 기준 | 정확한 단어 일치 | 의미적 유사도 |
| "보안 강화" 검색 시 | "보안 강화" 단어 포함 문서만 | "MFA", "2FA", "접근 제어" 등 관련 개념 문서도 |
| 오타 처리 | fuzziness 설정 필요 | 임베딩 모델에 따라 달라짐 |
| 하이라이팅 | 지원 | 이 데모에서는 생략 |
| 응답 속도 | 빠름 | 상대적으로 느림 (임베딩 계산) |

**유리한 쿼리**: "계정 보안을 강화하고 싶어요" — 질의어에 있는 단어("보안 강화")가 문서에 직접 없어도 유사한 개념("MFA", "비밀번호 정책")을 찾음

---

### 3. Hybrid Search (FORK + FUSE + RERANK)

**파일**: `backend/src/search.js` — `searchType === 'hybrid'` (ES|QL 사용)

```sql
FROM enterprise-knowledge METADATA _id, _index, _score
| FORK
    (WHERE MATCH(title, "신입사원이 첫날 해야 할 일") | SORT _score DESC | LIMIT 100)  -- BM25: 제목 키워드
    (WHERE MATCH(content_text, "신입사원이 첫날 해야 할 일") | SORT _score DESC | LIMIT 100)  -- BM25: 본문 키워드
    (WHERE MATCH(content, "신입사원이 첫날 해야 할 일") | SORT _score DESC | LIMIT 100)  -- Semantic: 의미론적
| FUSE
| SORT _score DESC
| LIMIT 50
| RERANK "신입사원이 첫날 해야 할 일" ON content_text
  WITH {"inference_id": "my-jina-reranker"}
| SORT _score DESC
| LIMIT 50
| KEEP _id, _score, title, content_text, category, department, author, status, created_at
```

#### FORK — 병렬 다중 검색

```
FORK
  (branch 1) → BM25 on title        : "신입사원" 단어 포함 제목 우선
  (branch 2) → BM25 on content_text : "첫날", "해야 할 일" 본문 매칭
  (branch 3) → Semantic on content  : "온보딩", "IT 환경 설정" 등 의미 유사 문서
```

세 브랜치가 **병렬**로 독립 실행됩니다. 각 브랜치의 결과는 서로 다른 문서 집합을 반환할 수 있습니다.

#### FUSE — Reciprocal Rank Fusion (RRF)

기본 설정에서는 FORK의 세 결과를 **RRF 알고리즘**으로 병합합니다. 가중치 설정 시 각 분기의 기여도에 해당 가중치를 곱합니다.

$$\text{RRF\_score}(d) = \sum_{i=1}^{3} \frac{1}{k + \text{rank}_i(d)}$$

- $k = 60$ (기본값, 순위 차이 평활화 상수)
- 한 브랜치에서만 등장한 문서보다 **여러 브랜치에 공통 등장**한 문서가 높은 RRF 점수를 받음
- 각 브랜치의 원시 스코어 크기와 무관하게 **순위(rank)** 기반 병합이므로 스코어 정규화 불필요

#### RERANK — Cross-Encoder 재정렬

```json
RERANK "query" ON content_text WITH {"inference_id": "my-jina-reranker"}
```

- **Bi-Encoder(벡터 검색)와의 차이**: Bi-Encoder는 질의와 문서를 각각 독립 인코딩하여 코사인 유사도를 계산합니다. Cross-Encoder는 (질의, 문서) 쌍을 함께 입력하여 더 정교한 관련도 점수를 산출합니다.
- `my-jina-reranker`: Jina Reranker 모델 (Kibana > Machine Learning > Trained Models에서 사전 배포 필요)
- RERANK는 RRF 결과를 받아 최종 순위를 재조정합니다 (기본 상위 50건에 적용)

**파이프라인 흐름 요약**:

```
FORK (3개 브랜치 병렬)
  → 합산 후보 문서: 최대 30건 (각 브랜치 Top-10 가정)
  → FUSE (RRF): 순위 기반 점수 통합 → 기본 상위 50건 선별
  → 상위 50건 RERANK (Cross-Encoder): 최종 관련도로 재정렬
  → 점수순 50건에서 같은 제목을 제거한 뒤 기본 최대 10건 반환
```

**유리한 쿼리**: "신입사원이 첫날 해야 할 일 목록" — 키워드 매칭(FORK 1,2)과 의미론적 탐색(FORK 3)이 서로를 보완하고, RERANK가 후보를 다시 정렬

> **주의**: ES|QL은 `highlight`, `aggregations`를 지원하지 않습니다. Hybrid 모드에서는 하이라이팅과 카테고리 집계가 표시되지 않습니다.

---

## Observability 계측 구조

### 분산 추적 (Distributed Tracing)

```
Browser (APM RUM)                    Node.js (APM Agent)
─────────────────                    ───────────────────
transaction: "Search:hybrid"
  span: XHR POST /api/search
    header: traceparent: 00-{trace-id}-{span-id}-01
                                     ↓ trace-id 연결
                                     transaction: POST /api/search
                                       span: search:hybrid (elasticsearch)
                                         ES 쿼리 실행
```

`traceparent` 헤더(W3C Trace Context)로 **브라우저 → 백엔드** 트랜잭션이 하나의 trace로 연결됩니다. Kibana APM의 Trace 뷰에서 전체 요청 경로를 waterfall로 확인할 수 있습니다.

### 프론트엔드 계측 (`frontend/src/main.jsx`)

```javascript
initApm({
  serviceName: 'search-demo-frontend',
  serverUrl:   process.env.VITE_APM_SERVER_URL,   // APM Server 직접 전송
  active:      !!process.env.VITE_APM_SERVER_URL,
  distributedTracingOrigins: ['http://localhost:3000'],  // traceparent 헤더 주입 대상
});
```

수집 데이터:
- **Page Load 트랜잭션**: 페이지 로드 시간, 리소스 타이밍
- **User Interaction 트랜잭션**: `Search:lexical`, `Search:vector`, `Search:hybrid`, `Search:compare`, `Chat:send`
- **XHR/Fetch 스팬**: 백엔드 API 호출 타이밍
- **JavaScript 에러**: `apm.captureError()` 또는 unhandledrejection 자동 캡처

### 백엔드 계측 (`backend/instrument.mjs`, `backend/src/index.js`)

**ESM 환경에서의 APM 초기화**:

```javascript
// instrument.mjs — node --import 로 메인 모듈보다 먼저 실행
import apm from 'elastic-apm-node';
apm.start({
  serviceName:              'search-demo-backend',
  usePathAsTransactionName: true,   // /api/search/:id 형태로 트랜잭션명 정규화
  captureBody:              'errors',
  transactionSampleRate:    1.0,    // 100% 샘플링
});
```

> **ESM 주의사항**: ESM(`"type": "module"`)에서는 `import` 문이 호이스팅됩니다. `index.js` 내에서 `apm.start()`를 호출하면 `express`, `http` 모듈이 이미 로드된 상태라 HTTP 자동 계측이 동작하지 않습니다. `--import ./instrument.mjs` 플래그로 APM을 선행 실행해야 합니다.

수집 데이터:
- **HTTP 트랜잭션**: Express 라우트별 응답 시간, 상태 코드 자동 수집
- **ES 쿼리 스팬**: `apm.startSpan('search:hybrid', 'elasticsearch')` — 쿼리 실행 시간
- **커스텀 레이블**: `apm.setLabel('search.type', searchType)`, `apm.setLabel('search.query', query)`
- **커스텀 컨텍스트**: `apm.setCustomContext({ search_query_dsl: fullQueryJson })` — 1024자 제한 없는 전체 쿼리 저장

Kibana APM 확인 경로:
- `APM > Services > search-demo-backend > Transactions` — 검색 유형별 응답 시간 비교
- `APM > Services > search-demo-backend > Transactions > [선택] > Trace` — ES 쿼리 스팬 상세
- `APM > Services > search-demo-backend > Transactions > [선택] > Metadata > Custom` — 전체 ES 쿼리 DSL 확인

---

## Agent Builder 연동

`POST /api/chat` 엔드포인트가 Kibana Agent Builder의 `search-demo` 에이전트를 호출합니다.

```
사용자 메시지
     ↓
Node.js Backend
     ↓  POST {KIBANA_URL}/api/agent_builder/converse/async
Kibana Agent Builder ("search-demo" agent)
     ↓  내부적으로 enterprise-knowledge 인덱스 검색
     ↓  LLM으로 답변 생성
     ↓  SSE로 응답 반환
Backend → SSE 스트림으로 프론트엔드 중계
     ↓
사용자 화면 (타이핑 효과로 실시간 표시)
```

[Agent Builder 스트리밍 API](https://www.elastic.co/docs/api/kibana/operation/operation-post-agent-builder-converse-async)의 텍스트 조각을 전달하고, 최종 메시지를 중복 출력하지 않습니다. `chat.ttfb_ms`는 Kibana 요청 시작부터 첫 텍스트까지 걸린 시간입니다. `chat.total_generation_ms`는 스트림 종료까지의 전체 경과 시간입니다. 두 값 모두 네트워크와 도구 실행 시간을 포함할 수 있습니다.

**Kibana 설정 필요**: Kibana > Observability > AI Assistant / Agent Builder에서 `search-demo`라는 이름의 에이전트를 생성하고, `enterprise-knowledge` 인덱스를 데이터 소스로 연결해야 합니다.

---

## 사전 요구사항

### 필수

- **Node.js** 24 LTS 권장 ([Vite 8](https://vite.dev/blog/announcing-vite8) 기준 20.19 이상 20.x 또는 22.12 이상) (`node --version`으로 확인)
- **npm** ≥ 10
- **Elastic Cloud 배포** (Elasticsearch + Kibana) — 이 데모의 대상은 Elastic Stack 9.3 이상 9.x입니다.
- **ES|QL** 배포 버전별 지원 상태 확인 · [FORK](https://www.elastic.co/docs/reference/query-languages/esql/commands/fork) · [FUSE](https://www.elastic.co/docs/reference/query-languages/esql/commands/fuse) · [RERANK](https://www.elastic.co/docs/reference/query-languages/esql/commands/rerank) · [COMPLETION](https://www.elastic.co/docs/reference/query-languages/esql/commands/completion)
- **Inference API**: `.jina-embeddings-v5-text-small` 모델 활성화 (Elastic Cloud 내장)
- **Reranker 모델**: `my-jina-reranker` — Kibana > ML > Trained Models에서 배포 필요

### 선택

- **Agent Builder 에이전트**: `search-demo` 에이전트 사전 생성 (AI 채팅 기능)

---

## 설치 및 실행

### 1. 저장소 클론

```bash
git clone https://github.com/Munsik/es-hybrid-search-lab.git
cd es-hybrid-search-lab/search-demo
```

### 2. 환경변수 설정

`search-demo/`에 `.env` 파일을 생성합니다 (아래 [환경변수 설정](#환경변수-설정) 섹션 참조):

```bash
test -e .env || test ! -f .env.example || cp .env.example .env
vi .env
```

### 3. 의존성 설치

```bash
# 백엔드
cd backend && npm ci

# 프론트엔드
cd ../frontend && npm ci
cd ..
```

### 4. 실행

#### 방법 A: 스크립트로 백그라운드 실행 (권장)

```bash
chmod +x start.sh stop.sh

# 백엔드 + 프론트엔드 동시 시작
./start.sh

# 개별 시작
./start.sh backend
./start.sh frontend

# 중지
./stop.sh
```

로그 확인:
```bash
tail -f .logs/backend.log
tail -f .logs/frontend.log
```

#### 방법 B: 터미널 2개로 개발 모드 실행

```bash
# 터미널 1: 백엔드 (파일 변경 시 자동 재시작)
cd backend
npm run dev

# 터미널 2: 프론트엔드 (HMR)
cd frontend
npm run dev
```

### 5. 접속 확인

| 서비스 | URL |
|---|---|
| 프론트엔드 | http://localhost:5173 |
| 백엔드 Health | http://localhost:3000/api/health |

---

## 환경변수 설정

`.env` 파일 (프로젝트 루트)에 아래 값을 설정합니다. 이 파일은 `.gitignore`에 포함되어 있으므로 **절대 커밋하지 마세요**.

```bash
# =============================================================================
# Elasticsearch / Elastic Cloud
# =============================================================================

# Cloud ID: Elastic Cloud Console > 배포 > Overview에서 복사
ES_CLOUD_ID=my-deployment:dXMtZWFzdC0xLmF3cy5mb3VuZC5pbyQ...

# API Key: Kibana > Stack Management > API Keys > Create API Key
# 검색 및 상태 확인용 키
ES_API_KEY=
# 이벤트 전용 키와 매핑 사전 구성 여부
ES_ANALYTICS_API_KEY=
ANALYTICS_TEMPLATE_READY=false
# 시딩 키는 CLI 실행 환경에서만 ES_SEED_API_KEY로 전달하세요.

# =============================================================================
# Kibana
# =============================================================================

# Kibana URL: Cloud Console에서 Kibana 엔드포인트 확인
KIBANA_URL=https://my-deployment.kb.us-east-1.aws.elastic-cloud.com

# AI 채팅 전용 API Key (선택: 없으면 ES_API_KEY 사용)
# 권한: enterprise-knowledge 인덱스 read + Kibana AI 기능
KIBANA_CHAT_API_KEY=

# =============================================================================
# APM Server (백엔드 Node.js 계측)
# =============================================================================

# APM Server URL: Kibana > Observability > APM > Add data > APM Server URL
APM_SERVER_URL=https://xxxx.apm.us-east-1.aws.elastic-cloud.com:443

# APM Secret Token: APM Integration 설정에서 확인
APM_SECRET_TOKEN=your-secret-token

# APM 서비스명 (Kibana APM UI에 표시)
APM_SERVICE_NAME=search-demo-backend

# =============================================================================
# APM RUM (프론트엔드 브라우저 계측)
# VITE_ 접두사 필수 (Vite가 빌드 시 인라인 치환)
# =============================================================================

VITE_APM_SERVER_URL=https://xxxx.apm.us-east-1.aws.elastic-cloud.com:443
VITE_APM_SERVICE_NAME=search-demo-frontend

# =============================================================================
# 애플리케이션
# =============================================================================

# 프론트엔드에서 백엔드 API 호출 시 사용
VITE_API_URL=http://localhost:3000

PORT=3000
NODE_ENV=development
```

### API 키 분리와 이벤트 수집

Kibana의 API Keys에서 용도별 키를 분리합니다. 각 전용 키가 비어 있으면 기존 `ES_API_KEY`를 사용하므로 이 경우에는 해당 기능의 권한이 모두 필요합니다. 아래는 데모에서 사용하는 작업별 권한입니다. 모델과 커넥터 접근은 해당 배포에서 별도로 확인하세요.

| 환경 변수 | 대상과 용도 |
|---|---|
| `ES_API_KEY` | 검색 대상 `enterprise-knowledge`의 `read`, 상태 확인용 클러스터 `monitor` |
| `ES_SEED_API_KEY` | CLI 전용. 클러스터 정보 확인과 `enterprise-knowledge`의 매핑 조회, 생성, 색인, refresh, count 작업에 사용합니다. 재생성 시에만 삭제 권한이 필요합니다. |
| `KIBANA_CHAT_API_KEY` | 대상 Space의 Agent Builder 대화와 선택한 에이전트의 도구 실행에 필요한 권한 |
| `ES_ANALYTICS_API_KEY` | `rws-search-events-*`만 사용합니다. 기본 모드는 `view_index_metadata`, `create_index`, `create_doc`이 필요합니다. |

**기본 모드**에서는 프로세스별로 매월 첫 요청 시 인덱스를 확인하고 없으면 생성합니다. 기존 월별 인덱스와 대시보드는 유지됩니다. 3-way Compare는 검색 이벤트 세 건을 한 번의 Bulk 요청으로 기록합니다. 클릭 순위는 화면 표시 순서로 1부터 시작합니다.

**템플릿 모드**에서는 관리자가 [analytics-template.json](backend/analytics-template.json)의 내용을 본문으로 사용해 `PUT /_index_template/rws-search-events?create=true`를 한 번 실행합니다. 기존 템플릿과의 충돌 여부를 확인하고, 설치 후에만 `ANALYTICS_TEMPLATE_READY=true`로 설정하세요. 새 월별 인덱스는 자동 생성이 허용된 경우 `auto_configure`와 `create_doc`으로 기록할 수 있습니다. 미리 인덱스를 만들어 두면 `create_doc`만 필요합니다. 템플릿 설치 권한은 애플리케이션에 부여하지 않습니다.

`POST /api/analytics/event`는 기존 단건 요청과 `{"events":[...]}` 형식의 1~3건을 모두 받습니다. 입력 오류는 400, 일부 항목 실패는 502, 요청 실패는 503으로 반환합니다. 화면에 경고가 표시되며 검색은 계속됩니다. 일부 성공한 요청은 중복 집계를 피하기 위해 일괄 재전송하지 않습니다. APM에서 `analytics:bulk`와 오류를 확인하세요. 검색어가 이벤트와 APM에 기록되므로 합성 데이터를 사용하세요.

[Bulk API](https://www.elastic.co/docs/api/elasticsearch/operation/operation-bulk) · [인덱스 템플릿](https://www.elastic.co/docs/api/elasticsearch/operation/operation-indices-put-index-template) · [권한](https://www.elastic.co/docs/reference/elasticsearch/security-privileges)

## 데이터 시딩

기존 `POST /api/seed`는 제거했습니다. 데이터 초기화는 CLI에서만 실행합니다.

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

> **소요 시간**: semantic_text 필드의 임베딩 생성 때문에 기존 100,000건 기준 약 **20~40분** 소요됩니다 (클러스터 사양 및 Inference API 처리 속도에 따라 다름). 청크 크기는 500건으로 설정되어 있습니다.

**기본 10만 건 실행 예시** (위 1,000건 실습과 별도):
```
=================================================================
 enterprise-knowledge 인덱스 시딩 (사내 헬프데스크/위키)
  총 문서 수: 100,000건  |  청크: 500건
=================================================================

Elasticsearch 9.3.1 · my-cluster / example-uuid / enterprise-knowledge · 100000 docs
Create
✓ 인덱스 생성: enterprise-knowledge
  content → semantic_text (.jina-embeddings-v5-text-small)

  색인 시작...

  진행:  35,500 / 100,000  [ 35.5%]  42 docs/s  경과: 845.2s  ETA: 1531s
```

---

## Elasticsearch 사전 설정

시딩 전 아래 설정이 완료되어 있어야 합니다.

### 1. Inference API 모델 확인

Kibana Dev Tools에서 내장 임베딩 모델 확인:

```http
GET _inference/text_embedding/.jina-embeddings-v5-text-small
```

모델이 없으면 Elastic Cloud 내장 모델 목록에서 활성화하거나, 다른 `inference_id`로 `seed-data.js`의 매핑을 수정하세요.

### 2. Reranker 모델 배포 (Hybrid 검색)

```
Kibana > Machine Learning > Trained Models > Add trained model
모델 검색: "jina-reranker" 또는 "cross-encoder"
추론 엔드포인트 ID: my-jina-reranker
```

배포 후 확인:
```http
POST _inference/rerank/my-jina-reranker
{
  "input": ["test query"],
  "query": "test"
}
```

### 3. 인덱스 상태 확인

```http
GET enterprise-knowledge/_count
GET enterprise-knowledge/_mapping
GET enterprise-knowledge/_settings
```

---

## APM RUM CORS 설정

브라우저(RUM Agent)가 APM Server로 직접 데이터를 전송하려면 APM Server에서 CORS를 허용해야 합니다.

```
Kibana > Fleet > Agent Policies > (APM Integration 선택) > Edit Integration

Real User Monitoring (RUM) 섹션:
  Enable RUM: ON
  Allow Origins: ["http://localhost:5173"]
```

설정 저장 후 브라우저에서 Network 탭 > `intake/v2/rum/events` 요청이 200 응답을 받는지 확인합니다.

---

## UI 기능 안내

### 검색 모드

| 모드 | 색상 | 설명 |
|---|---|---|
| Lexical | 초록 | BM25 `multi_match` + `fuzziness: AUTO` + 하이라이팅 |
| Vector | 보라 | `match` 쿼리 (kNN 의미론적 검색) |
| Hybrid | 파랑 | ES|QL FORK + FUSE(RRF 또는 Linear) + 선택적 RERANK |
| 3-way 비교 | 주황 | 세 방식을 동시 실행, 3열 나란히 비교 |

### 3-way 비교 모드 공통 문서 표시

| 표시 | 의미 |
|---|---|
| 파란 배경 + 파란 별 | 3가지 검색 방식 모두에 등장한 문서 (높은 신뢰도) |
| 노란 배경 + 노란 별 | 2가지 방식에 등장한 문서 |
| 흰 배경 | 해당 방식에서만 등장한 문서 |

### 추천 검색어 (검색 방식 차이 시연용)

| 쿼리 | 유리한 방식 | 이유 |
|---|---|---|
| 비밀번호가 만료되어 로그인이 안 돼요 | Lexical | "만료", "비밀번호" 키워드가 문서 제목과 정확히 일치 |
| 계정 보안을 강화하고 싶어요 | Vector | "MFA", "비밀번호 정책" 등 유사 개념 문서를 의미론적으로 탐색 |
| 피싱 의심 메일을 받았을 때 대처 방법 | Lexical | "피싱", "이메일", "신고" 키워드 정확 매칭 |
| 신입사원이 첫날 해야 할 일 목록 | Hybrid | 키워드+시맨틱 FORK → RRF → RERANK 적용 전후의 온보딩 문서 순위 비교 |
| 연차 남은 일수 확인하고 반차 신청하는 방법 | Lexical | "연차", "반차" 두 키워드가 정확히 매칭되는 HR 문서 동시 반환 |
| 보안 사고 발생 시 신고 절차와 예방 교육 | 3-way 비교 추천 | 각 방식이 서로 다른 관련 보안 문서를 반환해 차이가 뚜렷함 |

### APM 에러 시뮬레이션 (헤더 우상단 버튼)

| 시나리오 | 동작 | Kibana 확인 위치 |
|---|---|---|
| JS 런타임 에러 | `TypeError` → `apm.captureError()` | APM > search-demo-frontend > Errors |
| Unhandled Promise Rejection | `Promise.reject()` uncaught → RUM 자동 캡처 | APM > search-demo-frontend > Errors |
| 커스텀 비즈니스 에러 | `SearchServiceError` + custom context | APM > search-demo-frontend > Errors |

---

## 트러블슈팅

### APM RUM: "serverUrl is missing"

`.env` 파일의 `VITE_APM_SERVER_URL`이 설정되어 있는지 확인합니다. `vite.config.js`가 `envDir: resolve(__dirname, '..')`로 상위 디렉터리의 `.env`를 읽도록 설정되어 있습니다.

```bash
# frontend/ 디렉터리가 아닌 프로젝트 루트의 .env 수정
vi .env   # (search-demo/.env)
```

### Hybrid 검색 오류: "RERANK inference endpoint not found"

`my-jina-reranker` 모델이 배포되지 않았습니다. [Elasticsearch 사전 설정](#elasticsearch-사전-설정) > Reranker 모델 배포를 완료하세요.

### 검색 결과 중복

인덱스에 동일 제목 문서가 다수 존재하면 `collapse: { field: "title.keyword" }`가 적용되지 않은 것입니다. 먼저 쿼리와 매핑을 확인하세요.

### 백엔드 기동 시 ES 연결 실패

```bash
curl http://localhost:3000/api/health
# { "status": "error", "message": "..." }
```

`.env`의 `ES_CLOUD_ID`와 `ES_API_KEY`가 올바른지, 해당 API Key에 `enterprise-knowledge` 인덱스 접근 권한이 있는지 확인합니다.

### AI 채팅: "KIBANA_URL이 설정되지 않았습니다"

`.env`에 `KIBANA_URL`을 직접 입력합니다. Cloud ID 자동 감지가 실패하는 경우입니다.

```bash
KIBANA_URL=https://my-deployment.kb.us-east-1.aws.elastic-cloud.com
```

---

## 프로젝트 구조

```
search-demo/
├── .env                          # 환경변수 (gitignore — 커밋 금지)
├── .env.example                  # 환경변수 템플릿
├── start.sh                      # 백그라운드 시작 스크립트
├── stop.sh                       # 중지 스크립트
├── backend/
│   ├── instrument.mjs            # APM 사전 초기화 (ESM --import 용)
│   ├── seed-data.js              # 인덱스 생성 + 10만건 시딩
│   ├── package.json
│   └── src/
│       └── index.js             # Express 서버 (search / chat / health API)
└── frontend/
    ├── vite.config.js            # envDir: 상위 .env 읽기 설정
    ├── package.json
    └── src/
        ├── main.jsx              # APM RUM 초기화
        ├── App.jsx               # withTransaction 래핑
        ├── api/
        │   └── search.js        # Axios API 클라이언트
        └── pages/
            └── SearchPage.jsx   # 검색 UI 전체 (ResultCard, CompareView 등)
```

---

## 라이선스

MIT License — 사내 PoV 및 교육 목적으로 자유롭게 활용 가능합니다.
