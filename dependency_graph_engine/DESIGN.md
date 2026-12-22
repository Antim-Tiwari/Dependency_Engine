# 🕸️ Dependency Graph Engine — Project Blueprint

## 1. Overview
The **Dependency Graph Engine** is a backend service that models an organization's infrastructure (databases, microservices, queues, client apps) as a **Directed Acyclic Graph (DAG)**. It enables engineering teams to answer critical reliability and deployment questions in real time:

- **Blast Radius / Impact Analysis:** *"If PostgreSQL goes down, which services and user-facing apps break?"*
- **Dependency Resolution:** *"What upstream systems does the Order Service rely on?"*
- **Cycle Detection:** *"Does adding this dependency create a circular dependency?"*
- **Startup / Deploy Ordering:** *"In what topological order should services be started or deployed?"*
- **Failure Simulation & Live Propagation:** *"Simulate an outage on Auth Service and stream the cascading impact."*

---

## 2. Graph Model & Direction Convention

To keep traversals unambiguous:

- **Node (`ServiceNode`):** A component in the system (e.g., `PostgreSQL`, `Auth Service`, `Order Service`, `Mobile App`).
- **Directed Edge (`DependencyEdge`):** `source → target` means **`target` depends on `source`** (i.e., failures or changes in `source` flow downstream to `target`).

```text
PostgreSQL  ──▶  Auth Service  ──▶  Order Service  ──▶  Mobile App
 (source)          (target)
```

- **Downstream traversal (`source → target`):** Finds the **blast radius** (everything affected if `source` fails).
- **Upstream traversal (`target → source`):** Finds **dependencies** (everything `target` needs to function).

---

## 3. Core Capabilities & Algorithms

| Feature | Algorithm / Mechanism | Complexity |
| :--- | :--- | :--- |
| **Cycle Detection** | Before adding `A → B`, run BFS/DFS from `B` to check if `A` is reachable. If reachable, reject (`409 Conflict`). | $O(V + E)$ |
| **Blast Radius (Impact Analysis)** | Downstream **BFS** from the target node, grouping impacted nodes by hop distance (depth) and criticality (`hard` vs `soft`). | $O(V + E)$ |
| **Dependency Resolution** | Upstream **BFS/DFS** to list all direct and transitive dependencies of a node. | $O(V + E)$ |
| **Startup / Deploy Order** | **Kahn's Algorithm** (Topological Sort) over the DAG or a subgraph of upstream dependencies. | $O(V + E)$ |
| **Caching** | **Redis** caches blast-radius and resolution responses keyed by `graph_version` (incremented on any node/edge mutation) or targeted invalidation. | $O(1)$ cache hit |
| **Live Propagation (Optional)** | **WebSockets** (`@nestjs/websockets`) broadcast node status changes and newly computed blast-radius events to connected clients. | — |

---

## 4. Tech Stack

- **Framework:** NestJS + TypeScript
- **Database:** PostgreSQL (with Prisma or TypeORM)
- **Cache:** Redis (`ioredis`)
- **Real-time (Optional):** Socket.IO via NestJS WebSocket Gateway
- **Containerization:** Docker & Docker Compose (App + PostgreSQL + Redis)
- **Testing:** Jest (unit tests for graph algorithms) + Supertest (API e2e tests)

---

## 5. Data Model (PostgreSQL)

### `nodes`
| Column | Type | Notes |
| :--- | :--- | :--- |
| `id` | `UUID` (PK) | Unique identifier |
| `name` | `VARCHAR` (Unique) | e.g. `postgres-primary`, `auth-service` |
| `type` | `ENUM` | `DATABASE`, `SERVICE`, `QUEUE`, `CLIENT`, `EXTERNAL` |
| `status` | `ENUM` | `HEALTHY`, `DEGRADED`, `DOWN` |
| `metadata` | `JSONB` | Owner team, region, repo URL, etc. |
| `created_at` | `TIMESTAMP` | |
| `updated_at` | `TIMESTAMP` | |

### `edges`
| Column | Type | Notes |
| :--- | :--- | :--- |
| `id` | `UUID` (PK) | Unique identifier |
| `source_id` | `UUID` (FK → `nodes.id`) | The provider / dependency |
| `target_id` | `UUID` (FK → `nodes.id`) | The consumer / dependent |
| `dependency_type` | `ENUM` | `HARD` (outage cascades), `SOFT` (degraded/fallback) |
| `created_at` | `TIMESTAMP` | |

*Constraint:* `UNIQUE (source_id, target_id)` and `CHECK (source_id <> target_id)` (no self-loops).

---

## 6. REST API Design

### Nodes
- `POST /nodes` — Register a new service/component
- `GET /nodes` — List all nodes (filterable by `type`, `status`)
- `GET /nodes/:id` — Get node details
- `PATCH /nodes/:id/status` — Update node health status (`HEALTHY`, `DEGRADED`, `DOWN`)
- `DELETE /nodes/:id` — Remove a node (and cascade its edges)

### Dependencies (Edges)
- `POST /edges` — Create a dependency (`sourceId`, `targetId`, `dependencyType`); **runs cycle detection first**
- `GET /edges` — List all dependency edges
- `DELETE /edges/:id` — Remove a dependency

### Graph Analysis
- `GET /graph/blast-radius/:nodeId` — Returns all downstream impacted nodes grouped by hop depth, plus total impact count
- `GET /graph/dependencies/:nodeId` — Returns all upstream dependencies required by `:nodeId`
- `GET /graph/topological-order` — Returns a valid startup/deployment order for the full graph
- `POST /graph/simulate-failure/:nodeId` — Non-destructive "what-if" simulation returning the cascading impact without mutating DB state

### System
- `GET /health` — PostgreSQL & Redis connectivity check

---

## 7. Phased Implementation Plan

1. **Phase 1 — Project & Infrastructure Setup**
   - Initialize NestJS + TypeScript project
   - Configure `docker-compose.yml` with PostgreSQL and Redis
   - Set up DB schema, migrations, and `/health` endpoint
2. **Phase 2 — Core Graph & Cycle Detection**
   - Implement `Nodes` and `Edges` CRUD modules
   - Build in-memory graph loader / adjacency list builder
   - Implement cycle detection on `POST /edges`
3. **Phase 3 — Graph Algorithms**
   - Implement `blast-radius`, `dependencies`, `topological-order`, and `simulate-failure` endpoints
   - Write comprehensive Jest unit tests (chains, diamonds, disconnected subgraphs, cycle rejection)
4. **Phase 4 — Redis Caching**
   - Add Redis caching layer for graph analysis endpoints
   - Implement version-based cache invalidation on graph mutations
   - Expose cache hit/miss metrics or headers (`X-Cache: HIT | MISS`)
5. **Phase 5 — Event Propagation & WebSockets (Optional)**
   - Emit live WebSocket events when a node's status changes to `DEGRADED` or `DOWN`, broadcasting its blast radius in real time

