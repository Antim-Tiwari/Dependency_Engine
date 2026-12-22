# Auth & Multi-Project Support Implementation Plan (Sequelize)

This document tracks the changes required to support individual user accounts and isolated multi-project dependency graphs in `dependency-graph-engine` using **Sequelize** (`@nestjs/sequelize` + `sequelize-typescript`).

---

## Step 1: Sequelize Migration & Database Schema (Completed)

- **ORM & Config**:
  - Migrated `src/config/env.helpers.ts` and `src/app.module.ts` from TypeORM to `SequelizeModule.forRoot(...)` / `SequelizeModule.forFeature([...])`.
  - Replaced `src/database/data-source.ts` with `createSequelizeInstance()`, added `src/database/migrate.ts` (`sequelize_meta`-backed runner), and updated `migration:run`, `migration:revert`, `migration:show` in `package.json`.
- **Sequelize Models (`src/entities/`)**:
  - `UserEntity` (`users` table): `id` (UUID PK), `email` (unique), `passwordHash` (`password_hash`), `name` (nullable), `createdAt`, `updatedAt`.
  - `ProjectEntity` (`projects` table): `id` (UUID PK), `ownerId` (`owner_id` FK → `users.id`), `name`, `description` (nullable), composite unique index `UQ_projects_owner_name` on `(owner_id, name)`.
  - `ServiceEntity` (`services` table): added `projectId` (`project_id` FK → `projects.id`), composite unique index `UQ_services_project_name` on `(project_id, name)`.
  - `DependencyEntity` (`dependencies` table): `sourceServiceId`, `targetServiceId`, `dependencyType`, `redundancyGroup`.
  - `ServiceEventEntity` (`service_events` table): `serviceId`, `eventType`, `metadata`.
  - `GraphVersionEntity` (`graph_versions` table): added `projectId` (`project_id` FK → `projects.id`), composite index `IDX_graph_versions_project_version` on `(project_id, version)`.
- **Migrations (`src/database/migrations/`)**:
  - Converted `1734330000000-InitialSchema.ts` and `1734500000000-AddUsersAndProjects.ts` to Sequelize `QueryInterface` migrations.
- **Graph Orchestrator (`src/graph/graph-orchestrator.service.ts`)**:
  - Migrated all queries from TypeORM `Repository<T>` / `DataSource` to `@InjectModel(...)` (`findOne`, `findAll`, `findByPk`, `create`, `save`, `destroy`, `bulkCreate`) and `Sequelize.authenticate()`.

---

## Step 2: Auth Module (`src/auth/`)

### Dependencies to install
```bash
npm install @nestjs/jwt @nestjs/passport passport passport-jwt
npm install -D @types/passport-jwt
```
*(Note: `bcrypt` and `@types/bcrypt` are already installed in `package.json`.)*

### Environment configuration
- In `src/config/env.helpers.ts` (and `.env` / `.env.example`):
  - `JWT_SECRET` (required in production, dev fallback optional)
  - `JWT_EXPIRES_IN` (e.g. `7d` or `1h`)

### Files to create / fix
- `src/auth/auth.dto.ts` — `RegisterDto` (`email`, `password`, `name?`), `LoginDto` (`email`, `password`) with `class-validator` decorators.
- `src/auth/auth.service.ts`:
  - Fix `@InjectModel` import to `@nestjs/sequelize` and class name to `AuthService`.
  - `register(dto)`: normalize `email` (`trim().toLowerCase()`), check `this.userModel.findOne({ where: { email } })` (`ConflictException`), hash password with `bcrypt`, persist via `this.userModel.create({ email, passwordHash, name })`, omit `passwordHash` from response, and return `{ accessToken, user }`.
  - `login(dto)`: find user by normalized `email`, verify password with `bcrypt.compare` (`UnauthorizedException` on mismatch), sign JWT with `{ sub: user.id, email: user.email }`, return `{ accessToken, user }`.
  - `validateUser(userId)`: fetch user via `this.userModel.findByPk(userId)` for `GET /auth/me` or guard validation (excluding `passwordHash`).
- `src/auth/jwt.strategy.ts` — `PassportStrategy(Strategy)` extracting Bearer token and returning `{ id: payload.sub, email: payload.email }`.
- `src/auth/jwt-auth.guard.ts` — `AuthGuard('jwt')`.
- `src/auth/current-user.decorator.ts` — `@CurrentUser()` param decorator reading `request.user`.
- `src/auth/auth.controller.ts`:
  - Inject `AuthService` in constructor.
  - `POST /auth/register` (`@Post('register')`)
  - `POST /auth/login` (`@Post('login')`, `@HttpCode(HttpStatus.OK)`)
  - `GET /auth/me` (`@UseGuards(JwtAuthGuard)`)
- `src/auth/auth.module.ts` — imports `SequelizeModule.forFeature([UserEntity])`, `PassportModule`, `JwtModule.register(...)`, exports `JwtAuthGuard` / `JwtModule`.
- Register `AuthModule` in `src/app.module.ts`.

---

## Step 3: Projects Module (`src/projects/`)

### Files to create
- `src/projects/projects.dto.ts` — `CreateProjectDto` (`name`, optional `description`), `UpdateProjectDto` (optional `name`, `description`).
- `src/projects/projects.service.ts` (uses `@InjectModel(ProjectEntity)`):
  - `create(userId, dto)`: catch `UniqueConstraintError` on `(ownerId, name)` and throw `ConflictException`.
  - `findAllForUser(userId)`: `this.projectModel.findAll({ where: { ownerId: userId }, order: [['createdAt', 'DESC']] })`.
  - `findOneForUser(projectId, userId)`: `findByPk(projectId)`; throw `NotFoundException` if missing or `ForbiddenException` if `project.ownerId !== userId`.
  - `update(projectId, userId, dto)` & `remove(projectId, userId)` (`await project.destroy()`).
  - `verifyOwnership(projectId, userId)`: reusable helper for `GraphOrchestratorService` or a `ProjectOwnerGuard`.
- `src/projects/projects.controller.ts` (all routes protected by `JwtAuthGuard`):
  - `POST /projects`
  - `GET /projects`
  - `GET /projects/:projectId` (`ParseUUIDPipe`)
  - `PATCH /projects/:projectId`
  - `DELETE /projects/:projectId` (`@HttpCode(HttpStatus.NO_CONTENT)`)
- `src/projects/projects.module.ts` — imports `SequelizeModule.forFeature([ProjectEntity])`, exports `ProjectsService`.
- Register `ProjectsModule` in `src/app.module.ts`.

---

## Step 4: Scope Graph, Cache, Events, & CLI to `projectId`

### 4.1 `src/graph/graph.controller.ts`
- Keep `GET /health` public (no `JwtAuthGuard`).
- Protect all other routes with `@UseGuards(JwtAuthGuard)`.
- Nest graph/service/dependency/event routes under `projects/:projectId/...`:
  - `POST /projects/:projectId/services`
  - `GET /projects/:projectId/services`
  - `GET /projects/:projectId/services/:id`
  - `PATCH /projects/:projectId/services/:id/status`
  - `DELETE /projects/:projectId/services/:id`
  - `POST /projects/:projectId/dependencies`
  - `GET /projects/:projectId/dependencies`
  - `DELETE /projects/:projectId/dependencies/:id`
  - `GET /projects/:projectId/graph`
  - `GET /projects/:projectId/graph/validate`
  - `GET /projects/:projectId/graph/audit`
  - `POST /projects/:projectId/graph/import`
  - `POST /projects/:projectId/graph/ingest-traces`
  - `GET /projects/:projectId/graph/topological-order`
  - `GET /projects/:projectId/graph/criticality`
  - `GET /projects/:projectId/graph/:id/dependencies`
  - `GET /projects/:projectId/impact/:id`
  - `POST /projects/:projectId/graph/simulate-failure`
  - `POST /projects/:projectId/graph/root-cause`
  - `POST /projects/:projectId/events`
  - `GET /projects/:projectId/events`
- Pass `projectId` (`ParseUUIDPipe`) and `currentUser.id` to `GraphOrchestratorService` (or verify ownership in a guard).

### 4.2 `src/graph/graph-orchestrator.service.ts`
- Verify project ownership (`projectsService.verifyOwnership(projectId, userId)`) before running operations.
- **Versioning**:
  - `getCurrentVersion(projectId)`: `versionModel.findOne({ where: { projectId }, order: [['version', 'DESC']] })`.
  - `bumpVersion(projectId, reason)`: `versionModel.create({ projectId, version: next, reason })`, emit to project room.
- **Building Graph**:
  - `buildEngineGraph(projectId)`: `serviceModel.findAll({ where: { projectId } })`, and `dependencyModel.findAll({ include: [{ model: ServiceEntity, as: 'sourceService', where: { projectId }, attributes: [] }] })`.
- **CRUD & Isolation**:
  - `createService(projectId, dto)`: check uniqueness on `{ projectId, name }` and create with `projectId`.
  - `getService(projectId, id)`: `serviceModel.findOne({ where: { id, projectId } })` so users cannot access services from another project by guessing UUIDs.
  - `createDependency(projectId, dto)`: verify both `sourceServiceId` and `targetServiceId` belong to `projectId` before adding edge (prevents cross-project edges).
  - `deleteDependency(projectId, id)`: verify the dependency belongs to `projectId`.
  - `importGraph(projectId, dto)`:
    - When `replaceExisting` is `true`, destroy **only** dependencies and services belonging to `projectId` (not `where: {}`).
    - Scope `existingServices` and `existingEdges` lookups to `projectId`, and create new services with `projectId`.
  - `listEvents(projectId, limit)`: `eventModel.findAll({ include: [{ model: ServiceEntity, where: { projectId }, attributes: [] }], order: [['createdAt', 'DESC']], limit })`.

### 4.3 `src/cache/redis-cache.service.ts`
- Update `versionedKey(projectId: string, version: number, key: string)` → `` `dge:p:${projectId}:v${version}:${key}` ``.
- Update all `cache.versionedKey(...)` calls in `GraphOrchestratorService` so cached results never collide across projects.

### 4.4 `src/events/events.constants.ts`, `event-propagation.processor.ts`, & `events.gateway.ts`
- Add `projectId: string` to `ServiceEventJobData` and WebSocket payloads (`ImpactPropagatedPayload`, `GraphUpdatedPayload`).
- In `EventPropagationProcessor`, pass `job.data.projectId` to `orchestrator.reportEvent(...)` and `gateway.emitImpactPropagated(...)`.
- In `EventsGateway`:
  - Authenticate WebSocket handshake (`client.handshake.auth?.token` or `Authorization` header) using `JwtService`.
  - Handle a `joinProject` message (or query param), verify project ownership, and call `client.join(\`project:\${projectId}\`)`.
  - Emit `impact.propagated` and `graph.updated` only to `this.server?.to(\`project:\${payload.projectId}\`)`.

### 4.5 `src/cli/scan-project.ts`
- Add `--project <projectId>` and `--token <jwt>` CLI options.
- Post to `${pushUrl}/projects/${projectId}/graph/import` with `Authorization: Bearer ${token}` header.
