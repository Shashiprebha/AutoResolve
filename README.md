# 🤖 AutoResolve — Autonomous Issue Remediation Swarm

> A multi-agent system that autonomously triages incoming bug reports, provisions a sandbox to reproduce the issue, writes the code fix, tests it, and submits a Pull Request for human review.

![Node.js](https://img.shields.io/badge/Node.js-v20+-green?logo=node.js)
![License](https://img.shields.io/badge/License-MIT-blue)
![Agents](https://img.shields.io/badge/Agents-5-purple)

---

## 🏗 Architecture

AutoResolve orchestrates a **swarm of 5 specialized agents** through an asynchronous pipeline:

```
┌──────────┐    ┌─────────────┐    ┌───────────┐    ┌──────────┐    ┌───────────┐
│  Triage  │───▶│ Environment │───▶│ Debugging │───▶│  Patch   │───▶│ Delivery  │
│  Agent   │    │   Agent     │    │   Agent   │    │  Agent   │    │   Agent   │
│          │    │             │    │           │    │          │    │           │
│ Classify │    │  Provision  │    │ Reproduce │    │  Write   │    │  Commit   │
│ severity │    │  sandbox    │    │ & localize│    │  fix &   │    │  push &   │
│ extract  │    │  container  │    │  fault    │    │  test    │    │  open PR  │
│ repro    │    │             │    │           │    │          │    │           │
└──────────┘    └─────────────┘    └───────────┘    └──────────┘    └───────────┘
       │              │                  │                │               │
       └──────────────┴──────────────────┴────────────────┴───────────────┘
                                    Event Bus
                              (Pub/Sub / Kafka ready)
```

## ✨ Features

### Agent Pipeline
- **Triage Agent** — Reads bug reports, classifies severity (critical/high/medium/low), extracts reproduction steps, identifies error signatures, estimates complexity, and routes to appropriate LLM model
- **Environment Agent** — Provisions ephemeral Docker containers with security constraints (restricted egress, capability dropping, resource limits), auto-cleanup TTL
- **Debugging Agent** — Executes reproduction steps, reads stack traces, localizes faults with confidence scoring, generates root cause analysis, leverages semantic cache
- **Patch Agent** — Generates targeted code fixes, runs test suite, iterates up to N times if tests fail, circuit breaker protection
- **Delivery Agent** — Creates feature branches, commits with structured messages, opens Pull Requests with detailed root cause summaries and pipeline metadata

### Security
- 🛡️ **DLP Layer** — Strips PII, secrets, API keys, SSH keys, JWTs, connection strings before LLM processing
- 🔒 **Ephemeral Sandboxing** — Isolated containers with strict security profiles (no-new-privileges, seccomp, capability dropping)
- 📖 **Read-Only Defaults** — Agents only push to isolated feature branches

### Reliability
- ⚡ **Circuit Breakers** — Prevents runaway loops; auto-trips after configurable failure threshold
- 💾 **Semantic Cache** — Deduplicates LLM calls using token-overlap similarity matching
- 📡 **Event Bus** — Async inter-agent communication (swap for Pub/Sub / Kafka in production)
- 🔄 **WebSocket** — Real-time dashboard updates

### Dashboard
- 📊 6 key metric cards (Total Pipelines, Successful Fixes, MTTR, Merge Rate, Cache Hit Rate, PII Redactions)
- 🧬 Real-time agent swarm status with circuit breaker indicators
- ⚡ Pipeline flow visualization with 5-stage progress tracking
- 📡 Live event feed with timestamped entries
- 🐛 Issue submission modal with structured bug report form
- 🎨 Premium dark cosmic theme with glassmorphism and micro-animations

---

## 🚀 Quick Start

### Prerequisites
- Node.js 18+
- npm 9+

### Installation

```bash
cd AutoResolve
npm install
```

### Configuration

Copy `.env` and configure your integrations:

```bash
# Already provided with sensible defaults for development
PORT=3000
JWT_SECRET=your-secret
GITHUB_TOKEN=your-github-token
CIRCUIT_BREAKER_THRESHOLD=5
MAX_RETRY_ATTEMPTS=3
SANDBOX_TIMEOUT_MS=300000
```

### Run

```bash
npm start
# or with auto-reload:
npm run dev
```

Open **http://localhost:3000** in your browser.

---

## 📡 API Endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/api/health` | Health check |
| `GET` | `/api/dashboard` | All dashboard data |
| `GET` | `/api/metrics` | System metrics |
| `POST` | `/api/issues` | Submit a new issue |
| `GET` | `/api/pipelines` | List all pipelines |
| `GET` | `/api/pipelines/:id` | Get specific pipeline |
| `GET` | `/api/agents` | Agent statuses |
| `GET` | `/api/events` | Event log |
| `GET` | `/api/security/dlp` | DLP statistics |
| `GET` | `/api/cache/stats` | Semantic cache stats |
| `POST` | `/api/demo/submit` | Submit a demo issue |

### WebSocket

Connect to `ws://localhost:3000/ws` for real-time events.

---

## 📁 Project Structure

```
AutoResolve/
├── public/                    # Dashboard frontend
│   ├── index.html             # Main dashboard page
│   ├── css/style.css          # Design system & components
│   └── js/app.js              # Client-side real-time app
├── src/
│   ├── agents/                # Agent implementations
│   │   ├── BaseAgent.js       # Abstract base with lifecycle & circuit breaker
│   │   ├── TriageAgent.js     # Bug classification & extraction
│   │   ├── EnvironmentAgent.js # Sandbox provisioning
│   │   ├── DebuggingAgent.js  # Fault localization & root cause
│   │   ├── PatchAgent.js      # Code fix generation & testing
│   │   └── DeliveryAgent.js   # PR creation & submission
│   ├── routes/
│   │   └── api.js             # REST API endpoints
│   ├── services/
│   │   └── PipelineOrchestrator.js  # Central pipeline coordinator
│   ├── utils/
│   │   ├── eventBus.js        # In-memory message broker
│   │   ├── circuitBreaker.js  # Circuit breaker pattern
│   │   ├── semanticCache.js   # LLM response caching
│   │   └── dlpLayer.js        # PII/secret redaction
│   └── server.js              # Express + WebSocket server
├── .env                       # Configuration
├── package.json
└── README.md
```

---

## 🔄 Pipeline Lifecycle

1. **Issue Submitted** → Pipeline created, enters queue
2. **Triage** → Severity classified, repro steps extracted, LLM model selected
3. **Environment** → Ephemeral sandbox provisioned with security constraints
4. **Debugging** → Bug reproduced, stack traces analyzed, fault localized
5. **Patch** → Fix generated, tests run, iterate if failed (max 3 attempts)
6. **Delivery** → Branch created, code committed, PR opened with full summary
7. **Complete** → Pipeline archived, metrics updated

---

## 🛠 Production Considerations

### Replace in Production:
- **Event Bus** → Google Cloud Pub/Sub or Apache Kafka
- **Semantic Cache** → Pinecone or Milvus with embedding-based similarity
- **Sandbox** → AWS Firecracker / gVisor microVMs
- **Auth** → OIDC / OAuth 2.0 with Google Cloud Secret Manager
- **Agent LLM** → Direct Gemini API integration with cost routing

### Key Metrics:
- **MTTR** (Mean Time To Resolution) — Primary success metric
- **Merge Rate** — % of agent PRs merged without human modification
- **Cache Hit Rate** — LLM call deduplication efficiency
- **PII Redactions** — Security compliance tracking

---

## 📄 License

MIT License — See [LICENSE](LICENSE) for details.
