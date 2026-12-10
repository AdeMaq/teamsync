# TeamSync — Architecture & Engineering Standards

Living document. Everything we decide about how TeamSync is built is recorded here.
Update it in the same change as the code it describes.

---

## 1. Architectural style

**Modular monolith, feature-based, strictly layered.**

- One deployable Node API. No microservices (network/DevOps cost with no benefit at this scale).
- Code is grouped by **feature** (auth, tasks, ...), not by type.
- Each module owns its data and exposes a small public interface, so a module (e.g. chat) can be extracted into a service later.

## 2. Backend layout (`server/src`)

```
app.js              builds the Express app (no listen)
server.js           http server + socket bootstrap, graceful shutdown
config/             env (Joi-validated), db, logger
core/               cross-cutting code, NO business logic
  constants/        http status codes, roles, permissions map
  errors/           ApiError, error codes
  middleware/       auth, rbac, validate, error, rateLimiter, upload
  utils/            apiResponse, asyncHandler, generateToken, sendEmail
events/             in-process event bus + event name constants
sockets/            Socket.IO bootstrap + gateways (chat, notifications)
routes/             root router, mounts every module under /api/v1
modules/<name>/     one folder per feature (see below)
database/migrations migrate-mongo migrations (currently empty)
tests/              unit/ and integration/
```

Module folder (`modules/tasks` as the example):

| File | Responsibility |
|---|---|
| `tasks.routes.js` | HTTP wiring + middleware only |
| `tasks.controller.js` | Translate req -> service call -> res. No business logic |
| `tasks.service.js` | Business rules. Never sees `req`/`res` |
| `tasks.repository.js` | The ONLY file that touches Mongoose |
| `tasks.model.js` | Mongoose schema (to be written) |
| `tasks.validation.js` | Request schemas |
| `tasks.events.js` | Events this module emits |
| `index.js` | **Public API** of the module |

Modules in scope: `auth`, `users`, `workspaces`, `projects`, `tasks`, `comments`, `messages`, `notifications`, `dashboard`.

## 3. Rules (must be followed)

1. **One-way dependencies:** routes -> controller -> service -> repository -> model. A layer never imports from a layer above it.
2. **Module boundaries:** a module imports another module only through that module's `index.js`. Never reach into another module's repository or model.
3. **Controllers are thin:** parse input, call one service method, shape output.
4. **Services are framework-free:** no `req`/`res`, so they are unit-testable.
5. **Side effects across modules go through the event bus**, not direct calls (e.g. `task.assigned` -> notifications listens). The emitting module does not know who listens.
6. **Tenant isolation:** every query on tenant data includes `workspaceId`, enforced in the repository layer.
7. **Errors:** throw `ApiError` with a stable machine-readable `code`; one global error handler formats everything.
8. **Response shape:** success `{ success: true, data }`; failure `{ success: false, error: { code, message, details } }`.
9. **Validate at the edge:** every request body/params/query is validated before reaching a controller.
10. **API is versioned:** `/api/v1/...`.

## 4. Key technical decisions

**Authentication**
- Access token ~15 min, sent as `Authorization: Bearer`, kept in memory on the client (not localStorage).
- Refresh token in an `httpOnly`, `secure`, `sameSite` cookie, ~7 days.
- **Rotating refresh tokens with reuse detection**: reuse of a revoked token revokes the whole token family. Store only a **hash** of the token in the DB.
- Passwords hashed with bcrypt.

**Authorization (RBAC)**
- Two scopes: workspace role (`owner | admin | member`) and project role (`lead | contributor | viewer`).
- A single policy map `can(user, action, resource)` in `core/constants/permissions.js`; no role checks scattered around.

**Data (MongoDB)**
- Reference by ObjectId for large/independent collections (tasks, messages, notifications, **comments**).
- Embed only small, bounded data (workspace members, task labels, capped attachments).
- Cursor-based pagination for messages and notifications.
- Indexes are defined in **migrations** (single source of truth) — do not also declare `index: true`/`unique: true` in schemas.
- Soft delete only where it matters (messages).

**Real-time (Socket.IO)**
- JWT verified in the handshake. Sockets join `workspace:{id}` and `user:{id}` rooms.
- Sockets mainly **push** state changes; writes go through the same validated service layer (REST; chat send may be a socket event calling the same service).
- Scale-out later = Redis adapter; nothing else changes.

**Cross-cutting**
- Structured logging (Winston) with request IDs, graceful shutdown, `/health` and `/ready`, OpenAPI docs.
- Security baseline: helmet, strict CORS, rate limit on auth routes, NoSQL-injection sanitizing, no secrets in the repo.

## 5. Frontend layout (`client/src`)

```
App.jsx, main.jsx
app/                store.js, rootReducer.js, routes/ (AppRoutes, routePaths), providers/ (ThemeContext)
shared/             api/ (axiosInstance, socketService), ui/, layout/, common/, hooks/, utils/
features/<name>/    api/ (RTK Query), components/, hooks/, slice.js, index.js (public exports)
pages/              thin route-level composition
```

Features: `auth`, `workspaces`, `projects`, `tasks`, `messaging`, `notifications`, `dashboard`.

Rules:
- **RTK Query owns all server data.** Slices hold only client state (current user, active workspace, UI state). Never duplicate server data in slices.
- The API client attaches the token and does a **single-flight silent refresh** on 401.
- Socket events update the RTK Query cache (`updateQueryData`), not a separate store.
- A feature is imported by other code only through its `index.js`.
- Route-level code splitting with `React.lazy`.
- Kanban moves use optimistic updates with rollback.

## 6. Quality & delivery

- Tests: unit tests on services (repositories mocked); integration tests with Supertest + `mongodb-memory-server`.
- CI: GitHub Actions running lint, test, build on every PR.
- Docker: multi-stage Dockerfile per app; compose for the full stack.

## 7. Open decisions (not yet answered)

| # | Decision | Current default |
|---|---|---|
| 1 | TypeScript vs JavaScript | **JavaScript** (existing code). Recommended: TypeScript. |
| 2 | Zod vs Joi | **Joi** (already installed). Recommended: Zod. |

## 8. Change log

### 2026-10-09 — Restructure to the architecture above
- **Removed:** all Mongoose models (`*.model.js`, incl. `refreshToken.model.js`) and all 6 index migrations. To be rewritten under the new rules (see section 4 for schema direction).
- **Server:** `common/*` -> `core/*`; `middlewares/` -> `core/middleware/`; deleted empty `config/socket.js` (replaced by `sockets/`); added `events/`, `sockets/`, `tests/`, `core/constants/permissions.js`, per-module `index.js`, `*.events.js`, and a new `comments` module.
- **Client:** `store/`, `routes/`, `context/` -> `app/`; `components/`, `services/`, `hooks/`, `utils/` -> `shared/`; each feature now has `api/`, `components/`, `hooks/`, `slice.js`, `index.js`. Import paths in `App.jsx`, `LoginPage`, `RegisterPage`, `AppRoutes` updated.
- **Kept as-is:** `config/env.js`, `config/db.js`, `config/logger.js`, `server.js`, `docker-compose.yml`, `migrate-mongo-config.cjs`, Login/Register UI.
- **Not verified:** client build not run (`node_modules` not installed).

### 2026-10-09 — Models created (8)
- Files: `users.model.js`, `auth/refreshToken.model.js`, `workspaces.model.js`, `projects.model.js`, `tasks.model.js`, `comments.model.js`, `messages.model.js`, `notifications.model.js` (each under `server/src/modules/<module>/`).
- Models are **schema only**: no `index`/`unique` options (migrations own indexes) and no business logic.
- User: field renamed `password` -> `passwordHash`; bcrypt hashing and `comparePassword` move to the auth service. `status` now defaults to `active` (was `invited`).
- RefreshToken: stores `tokenHash` (not the raw token) plus `family` and `replacedByTokenHash` for rotation and reuse detection.
- Workspace: added embedded `invites` (email, role, tokenHash, invitedBy, expiresAt) for the invite flow.
- Task: embedded `comments` removed (own `Comment` model); `attachments` kept embedded, capped in the service.
- Comment (new): `workspace`, `task`, `author`, `text`, `mentions`, `editedAt`, `deletedAt`.
- **Indexes still to write as migrations:** users.email unique; workspaces.slug unique + members.user; refreshtokens.tokenHash unique + user + family + TTL on expiresAt; projects workspace+status; tasks project+status+position and assignees; comments task+createdAt; messages workspace+channel+createdAt desc; notifications recipient+isRead+createdAt desc.

### 2026-10-09 — Index migrations written (8)
- `server/src/database/migrations/20261009100001..08-create-<collection>-indexes.cjs`, one per collection (users, refreshtokens, workspaces, projects, tasks, comments, messages, notifications). Each `up` creates the collection if missing, then its indexes, all with explicit names.
- `server/src/database/helpers.cjs` holds `ensureCollection` and `dropIndexes`. It sits outside `migrations/` because migrate-mongo treats every file in that folder as a migration.
- `down` only drops the named indexes; it never drops collections or data.
- Collection names are Mongoose's pluralised lowercase names (`RefreshToken` -> `refreshtokens`). A migration with the wrong name would index a different collection.
- Syntax-checked with `node --check`; **not yet run against a database**.

### 2026-10-10 - Auth: register / login / refresh / logout / me (server + client)
- **Server:** `app.js` (helmet, cors with credentials, json, cookie-parser, morgan -> winston, `/health`, `/api/v1`, 404 + error handler). Core: `HTTP` codes, `ERROR_CODES`, `ApiError`, `sendSuccess`, `asyncHandler`, token utils, `validate` / `requireAuth` / `authLimiter` / error middleware.
- **Endpoints:** `POST /api/v1/auth/register | login | refresh | logout`, `GET /api/v1/users/me`.
- **Tokens:** access JWT (15m) returned in the body and kept in memory on the client. Refresh JWT (7d, signed with `JWT_REFRESH_SECRET`, random `jwtid`) travels only in an `httpOnly` cookie (`refreshToken`, path `/api/v1/auth`, `sameSite=lax`, `secure` in production). Only a SHA-256 hash of the refresh token is stored.
- **Rotation + reuse detection:** each refresh revokes the old token and issues a new one in the same `family`. Presenting a revoked token revokes the whole family.
- **Login hardening:** one generic `INVALID_CREDENTIALS` error for unknown email and wrong password, with a dummy bcrypt compare so timing matches. bcrypt cost 12; password max 72 (bcrypt limit). `authLimiter` on register/login/refresh.
- **Module boundary example:** `auth` reaches users only via `modules/users/index.js` (`usersService`).
- **Client:** RTK Query is the only HTTP layer (`shared/api/baseApi.js`, `baseQuery.js` with single-flight silent refresh on 401). `features/auth` holds slice, `authApi`, `useBootstrapAuth`, `LoginForm`, `RegisterForm`. `ProtectedRoute` / `GuestRoute` guard routes. `LoginPage` / `RegisterPage` are now thin; the original markup moved into the forms unchanged.
- **Documented exception:** `shared/api/baseQuery.js` imports `features/auth/slice` directly (not `index.js`) to avoid an import cycle; auth state is core infrastructure.
- **Removed:** empty `shared/api/axiosInstance.js` (RTK Query's `fetchBaseQuery` replaces it). Client `VITE_API_BASE_URL` now `.../api/v1`.
- `pages/WorkspacePage.jsx` is a **placeholder** (greeting + logout) until the workspaces step.
- **Not yet verified:** server code is syntax-checked only (Docker was down, no live run); client not built (`node_modules` not installed).
- **Known limitation:** two browser tabs refreshing at the exact same moment can trip reuse detection and log the user out. Single-tab races are prevented by the single-flight refresh.
- **Not done:** forgot/reset password, email verification, tests.

### 2026-10-11 - Landing page, app shell and dashboard (client only)
- **Routes:** `/` public landing page. `/login`, `/register` behind `GuestRoute`. `/dashboard`, `/projects`, `/messages`, `/team`, `/settings` behind `ProtectedRoute` and rendered inside `AppShell`. Unknown paths redirect to `/`.
- **Redirect flow:** landing buttons link straight to protected routes (`Open workspace`, `Explore the demo` -> `/dashboard`; `See a Kanban board` -> `/projects`; `Get started free` -> `/register`). Logged out: `ProtectedRoute` sends the visitor to `/login` with `state.from`, and after login `GuestRoute` returns them there. Logged in: they land directly on the target. With no `from`, the default destination is `/dashboard`.
- **Landing:** `features/landing` (`LandingNavbar`, `Hero`, `KanbanMockup`, `Features`, `CtaBanner`, `LandingFooter`), composed by `pages/HomePage.jsx`. Space Grotesk (`font-display`) and DM Sans (`font-landing`) are used on the landing page only; the app keeps Inter. New Tailwind tokens: `bg-hero-glow`, `bg-cta-glow`.
- **App shell:** `shared/layout/AppShell` (fixed `Sidebar`, sticky `Navbar`, mobile slide-out menu). Nav links and top-bar titles come from one list in `shared/layout/navItems.jsx`. Sidebar is 256px (`w-64`), fixed from 768px up and a slide-out drawer below that (superseded the first guide's 380px, which was too wide).
- **Dashboard theme:** the app keeps ONE colour scheme: navy `#070B14`, slate card `#131A2B`, border `#232B45`, muted `#8B95A7`, teal `#2DD4BF`, gradient `#2DD4BF -> #3B82F6`. The dashboard reads it through `dash.*` tokens in `tailwind.config.js` (aliases with the same values), plus `bg-dash-gradient` / `bg-dash-bar`. The second design spec's different hex palette was tried and reverted because it broke consistency with login and landing; only its sizes, spacing and fonts (DM Sans `font-body`, Space Grotesk `font-display`) were kept. To retheme, change the values in one place. Sizes follow the spec: 12/14/16/18/20/30px type, 36px nav items and inputs, 20px card padding, 16px gaps. Breakpoints: stats 4 across at 1280px+, 2x2 from 768px, one column below; the 2/3 + 1/3 rows hold from 768px.
- **Dashboard:** `features/dashboard` components (`StatsCard`, `ActivityChart`, `ActivityFeed`, `ProjectHealth`, `Workload`) rendered by `pages/DashboardPage.jsx`.
- **Shared UI added:** `Card`, `Avatar`, `Logo`, `icons.jsx` (inline SVG, no icon package).
- **STATIC SAMPLE DATA:** the dashboard numbers live in `features/dashboard/mockData.js`; the workspace card in `Sidebar.jsx`; the "4" notification badge and search box in `Navbar.jsx`; the sprint subtitle in `navItems.jsx`. Replace with API data as those modules are built. The sidebar user card shows the real logged-in name and email.
- `projects`, `messages`, `team`, `settings` use `PlaceholderPage` until built. Removed the earlier `WorkspacePage` placeholder.
- **Verified:** `vite build` succeeds and `oxlint` reports no errors (only empty-scaffold-file warnings), run on a copy in a scratch folder. **Not verified visually in a browser.**

### 2026-10-13 - Profile page: avatar, email, log out, delete account
- **Entry point:** the sidebar user card is a link to `/profile` (inside `AppShell`). The card's small logout icon was removed; logging out now lives on the profile page.
- **Endpoints (all need `requireAuth`):** `PATCH /api/v1/users/me/email`, `POST /api/v1/users/me/avatar` (multipart field `avatar`), `DELETE /api/v1/users/me/avatar`, `DELETE /api/v1/users/me`. Email change and account deletion require the current password and share `authLimiter`.
- **Wrong password = `403 INVALID_PASSWORD`, never 401.** The client treats a 401 on a normal request as "access token expired" and silently refreshes; a 401 here would trigger that by mistake.
- **Avatars:** stored on local disk in `server/uploads/avatars/<userId>-<random>.<ext>` (gitignored); `user.avatar` holds the relative URL `/uploads/avatars/...`. Limits: JPEG/PNG/WebP, 2 MB. The extension comes from the verified mime type, and the file's magic bytes are checked after upload (a faked mime type is rejected). Replacing or removing deletes the old file; deletion only touches files inside the avatars folder. Served by `express.static` at `/uploads` with `Cross-Origin-Resource-Policy: cross-origin` (helmet's default would block the React app from showing them). Client builds the URL with `shared/utils/assetUrl.js`.
- **Delete account:** users service verifies the password, removes the avatar file, emits `USER_DELETED` on `events/eventBus.js`, then deletes the user. `auth.events.js` listens and deletes the user's refresh tokens. **Every future module that owns user data (workspaces, tasks, comments, messages, notifications) must listen for `USER_DELETED` too.** The auth module did not need to import users code for this, which keeps module boundaries intact.
- **Email change:** `isEmailVerified` is not reset yet because email verification is not built.
- **Shared:** `core/validation/fields.js` (`emailField`), `config/paths.js`, `ActionButton`, `TextField`, `Avatar` now accepts `src`. The client `auth` slice gained `userUpdated`.
- **Verified:** server endpoints were exercised live against the local database with a throwaway account (wrong/same/new email, fake image, wrong mime type, no auth, upload/replace/remove avatar, static serving headers, wrong/right password delete, tokens and files cleaned up). Client builds and lints clean on a scratch copy. **Not looked at in a browser.**
- **Not done:** change name, change password (both are in the original API plan), tests.

### 2026-10-17 - Account security: change name / password, forgot + reset password, automated tests
- **Endpoints:** `PATCH /users/me` (name), `PATCH /users/me/password`, `POST /auth/forgot-password`, `POST /auth/reset-password`.
- **Change password:** needs the current password (wrong = `403 INVALID_PASSWORD`, field `currentPassword`); new password must differ and be 8-72 chars. It emits `PASSWORD_CHANGED`; auth listens and deletes all refresh tokens, so the account is signed out everywhere. The client then clears its local session and shows the login page with a notice.
- **Forgot / reset:** the token is 32 random bytes (hex) emailed as `CLIENT_URL/reset-password/<token>`; only its SHA-256 hash is stored on the user (`passwordResetTokenHash`, `passwordResetExpiresAt`, both `select: false` and stripped from JSON), valid 1 hour, single use, and a newer request replaces the older token. `forgot-password` always answers the same way and does not await the email, so it cannot be used to discover which emails are registered. A successful reset deletes all refresh tokens. Both routes use `authLimiter`.
- **Email sending:** `core/utils/sendEmail.js` (nodemailer). Optional `SMTP_HOST/PORT/USER/PASS`, `EMAIL_FROM` in `server/.env`. With no `SMTP_HOST`, development prints the message (and reset link) in the server console; production logs a warning and sends nothing. Outside production the last 20 messages are kept in `outbox` (tests read reset links from it).
- **Migration added:** `20261017100001-add-user-password-reset-index` (sparse index on `passwordResetTokenHash`). Run `npm run migrate:up` against the development database.
- **Shared:** `core/utils/password.js` (`hashPassword`, `verifyPassword`, `DUMMY_HASH`; bcrypt cost 12, cost 4 only when `NODE_ENV=test`), `core/validation/fields.js` now also holds `nameField` and `passwordField`.
- **Client:** profile page gained `NameSection` and `PasswordSection`; new public routes `/forgot-password` and `/reset-password/:token` (`ForgotPasswordForm`, `ResetPasswordForm`); `LoginForm` shows a notice passed in route state.
- **Tests (`npm test` in `server/`):** Jest + Supertest, 82 tests in 4 files (`tests/unit/security.test.js`, `tests/integration/auth|profile|passwordReset.test.js`). They run against a separate database `teamsync_test` on the same local MongoDB (override with `MONGO_URI_TEST`); the helpers refuse to run on any database whose name does not end in `_test`. Real migrations are applied first so indexes match development; every collection is cleared after each test and the database is dropped at the end. The logger is silent in tests and JWT secrets are fixed test values. Avatar tests write to `server/uploads/avatars` and remove their files afterwards. Needs the Docker MongoDB running.
- **Known gaps:** no client-side tests yet; `isEmailVerified` is still never set to true (email verification is not built); the dev database needs the new migration applied.

### 2026-10-18 - Workspaces module (backend) and role-based access control
- **Endpoints (`/api/v1/workspaces`, all need a login):** `POST /` create, `GET /` list mine, `GET /:id` details with members, `PATCH /:id` name/description, `DELETE /:id` (owner types the workspace name in `confirmName`), `POST /:id/invite`, `GET /:id/invites`, `DELETE /:id/invites/:inviteId`, `POST /invites/accept`, `PATCH /:id/members/:memberId` (role), `DELETE /:id/members/:memberId` (remove, or leave when it is yourself), `POST /:id/transfer-ownership`.
- **Roles and the policy map:** `core/constants/roles.js` (owner 3 > admin 2 > member 1) and `core/constants/permissions.js` (`PERMISSIONS` maps each action to the lowest role allowed; `can(role, action)` throws on an unknown action so a typo can never grant access). Routes name an action, never a role.
- **RBAC middleware:** `requireWorkspacePermission(action, param = 'id')` in `modules/workspaces/workspaces.middleware.js`, exported from `workspaces/index.js`. It loads the workspace from the URL, checks membership and the role's permission, and sets `req.workspace` / `req.membership`. **Projects, tasks, messages... must use it** on their routes (pass the URL parameter holding the workspace id). It lives in the workspaces module, not in `core/`, because it needs workspace data; the empty `core/middleware/rbac.middleware.js` scaffold was removed.
- **Tenant isolation:** non-members get the same 404 as a workspace that does not exist, so ids cannot be probed.
- **Rank rule for people:** you may only act on people ranked below you and only hand out roles below your own. So admins can invite/remove plain members but cannot promote anyone to admin, touch other admins or the owner; only the owner promotes/demotes admins. The owner can neither be removed nor leave: transfer ownership first (the old owner becomes admin) or delete the workspace.
- **Invitations:** 32 random bytes emailed as `CLIENT_URL/invites/<token>`, only the SHA-256 hash is stored in `workspace.invites`, valid 7 days, max 50 pending, a new invite to the same email replaces the old one. Accepting needs a login with the **same email the invite was sent to**, and is atomic (no double join). Responses never contain the token or its hash.
- **Slugs:** generated from the name (accent-stripped, unique with a random suffix on collision) or supplied by the creator; **never changed afterwards** so URLs stay valid. Duplicate-key races now map to `SLUG_TAKEN` / `EMAIL_TAKEN` / `CONFLICT` by the field that clashed.
- **Account deletion (event `USER_DELETED`):** a workspace owned by the deleted user passes to the most senior remaining member (highest role, then earliest joined); a workspace with nobody else is deleted; memberships and invitations they sent are removed.
- **New event `WORKSPACE_DELETED`:** **projects, tasks, comments and messages must listen for it and delete their own data** when those modules are built.
- **Migration added:** `20261018100001-add-workspace-invite-index` (sparse index on `invites.tokenHash`). Run `npm run migrate:up` on the development database.
- **Tests:** 71 new (153 total). `tests/unit/access.test.js` (permission table, slugify) and `tests/integration/workspaces.test.js` (create/list/get, update, delete, invitations incl. wrong-email and expiry, role changes, remove/leave, ownership transfer, account-deletion hand-over). A mutation check (weakening one permission) made the suite fail as expected.
- **Not done:** the client (workspace switcher, create-workspace screen, members/invites screens, accepting an invite from the emailed link), workspace logo upload, plan limits, notifications for invites (the notifications module does not exist yet).

### 2026-10-22 - Workspaces on the client: onboarding, switcher, team, settings, invitations
- **Routes:** `/team` (members + invitations), `/settings` (workspace details + danger zone), `/workspaces/new`, and `/invites/:token` (logged-in only; logged-out visitors are sent to log in and brought back, and the login/register links now carry that "where you were headed" state so an invitee can sign up first). Pages that need a workspace sit under `WorkspaceGate`; profile, new-workspace and the invite page do not.
- **Active workspace:** `features/workspaces` holds `activeWorkspaceId` (remembered in `localStorage`, per-viewer convenience, wrapped in try/catch). `useActiveWorkspace()` returns `{ workspaces, active, isLoading }`: the saved choice if still valid, otherwise the first workspace. **Projects, tasks, chat... read the current workspace through this hook** and send its `_id` to the API.
- **`WorkspaceGate`:** spinner while loading, a retry card on error, and "Create your first workspace" when the user belongs to none (this is the registration -> first workspace step). Joining via an invitation or creating one makes it the active workspace.
- **`WorkspaceSwitcher`** replaces the placeholder card in the sidebar (dropdown with the user's workspaces, check on the active one, "Create workspace" link, closes on outside click / Escape).
- **Permissions on the client:** `features/workspaces/permissions.js` is a copy of the server's rank rules (`can`, `assignableRoles`, `canManageMember`), used **only to decide which buttons to show**. The server enforces everything again. **Change both together when a rule changes.**
- **Team page:** invite form (admin+; role choices limited to roles below your own), members list (role select only where the rank rule allows, two-step "Remove"), pending invitations with revoke (admin+). Plain members see the list read-only.
- **Settings page:** edit name/description (admin+; read-only for members; the URL name stays fixed). Danger zone: owner can transfer ownership or delete (must type the exact name); everyone else can leave.
- **Cache:** RTK Query tags `Workspaces`, `Workspace(id)`, `Invites(id)`; deleting/leaving only refreshes the list (refetching a workspace you can no longer see would 404).
- **Shared UI added:** `SelectField`, `TextAreaField`, `Spinner`, `ChevronDown/Plus/Check` icons, `formatDate`.
- **Verified:** client builds and lints clean. The real app (routes, guards, store, API layer) was exercised with 14 UI tests against an in-memory fake API on a scratch copy (onboarding, switcher, role-dependent team/settings screens, invitations, delete confirmation); a mutation check on the permission helper made them fail as expected. **Not tried in a real browser, and not run against the real backend.** Those UI tests are NOT in the repository: the client has no test tooling yet (vitest + Testing Library would be added as dev dependencies).
- **Still static:** the dashboard numbers, activity and workload (they need projects/tasks); the notification badge; `Projects` and `Messages` are placeholders.

### 2026-10-25 - Workspace logo upload and plan member limits
- **Logo:** `POST /workspaces/:id/logo` (multipart field `logo`) and `DELETE /workspaces/:id/logo`, admin and owner only (`workspace:update`). JPEG/PNG/WebP up to 2 MB, extension from the verified mime type, real file signature checked after upload. Stored in `server/uploads/logos/<workspaceId>-<random>.<ext>` (gitignored), `workspace.logo` holds the relative URL. Replacing or removing deletes the old file; the file is also deleted when the workspace is deleted or removed because its last member's account was deleted (not when ownership just passes on).
- **The permission check runs BEFORE the upload middleware in the route**, so someone who may not change the logo can never write a file. A test guards this order (swapping it makes 2 tests fail).
- **Shared upload code:** `core/middleware/upload.middleware.js` now builds both `uploadAvatar` and `uploadLogo` from one factory; `core/utils/imageFile.js` holds `looksLikeImage` and `removeUpload` (used by users and workspaces); `config/paths.js` gained `logosDir` / `LOGO_URL_PREFIX`.
- **Plan limits:** `core/constants/plans.js` is the single place: free 10 members, pro 100, enterprise unlimited (`null`); an unknown plan is treated as free, never unlimited. **These numbers are defaults chosen by the developer, not a product decision: change them there.** The limit counts people already in the workspace PLUS pending invitations. Inviting beyond it, or accepting an invitation when full, gives `403 PLAN_LIMIT_REACHED`; the invitation stays valid and works once a seat is free. Re-inviting an email that already has a pending invitation replaces it and is allowed when full. The accept update itself is atomic and refuses to overfill (`$expr` on the member count), so two simultaneous accepts cannot exceed the limit. Workspace summaries now include `memberLimit` (`null` = unlimited).
- **There is no billing:** every workspace is still created on `free`; the plan can only be changed in the database for now.
- **Client:** `WorkspaceLogo` (picture, or the first letter on the brand gradient) in the sidebar switcher and its dropdown; `LogoSection` on the settings page for admins and the owner; the team page shows "(3 of 10)" and the settings details show the plan with its limit; `validateImageFile` is shared with the profile photo upload.
- **Tests:** server 183 (30 new: `workspaceLogo`, `planLimits`, `plans` unit). Client: 11 UI tests on a fake API in a scratch copy (not in the repo, see the previous entry), including a mutation check.
- **Still not done:** invitation notifications (the notifications module does not exist yet; a `workspace.member_invited` event can be added when it does), and a real-browser pass.

### 2026-10-28 - Projects module (backend)
- **Endpoints:** `POST /api/v1/workspaces/:workspaceId/projects` (create), `GET /api/v1/workspaces/:workspaceId/projects` (list), `GET|PATCH|DELETE /api/v1/projects/:id`.
- **Who can do what (defaults chosen by the developer, change them in `permissions.js` / `projects.service.js`):** every workspace member can see all projects of the workspace and create one, and becomes its **lead**. Editing or deleting needs the project's lead **or** a workspace admin/owner. Private projects with their own member lists are NOT built (the model's `contributor`/`viewer` roles are unused for now).
- **Permissions:** `core/constants/permissions.js` gained `project:view`, `project:create` (member) and `project:manage` (admin: the workspace-wide override). The extra "or the lead" rule lives in `projects.service.js` (`canOnProject`).
- **Two guards:** workspace-scoped routes reuse `requireWorkspacePermission(action, 'workspaceId')`. Routes that name only a project use the new `requireProjectPermission(action)` (projects module): it loads the project, looks up the caller's role in the project's workspace through `workspaces/index.js` (`getMembership`), and answers non-members with the same 404 as a missing project. **Tasks, comments... must use `requireProjectPermission` on their `/projects/:id/...` routes.**
- **List:** always limited to one workspace; filters `status`, `q` (name search, case-insensitive, matched literally via `escapeRegex`), `sort` (`updated` default, `name`, `created`, with `_id` as tie-breaker), paging `page` (>=1) and `limit` (1-100, default 20); response `{ projects, total, page, limit }`. Query values are validated into `req.valid.query` (Express 5 keeps `req.query` read-only).
- **Response shape:** each project has `lead` (name/email/avatar, or `null` when nobody leads it), `createdBy` (id only), `canManage` (computed for the caller, to show or hide buttons; the server still checks) and the usual fields.
- **Dates:** an end date before the start date is rejected (400, field `endDate`), also when only one of them is updated; `null` clears a date.
- **Lead:** `PATCH` with `leadId` hands the project over (the new lead must be a workspace member); an atomic pipeline update keeps exactly one lead.
- **Events (new in `events/eventNames.js`):** `WORKSPACE_MEMBER_REMOVED` (emitted by workspaces when someone is removed or leaves) and `PROJECT_DELETED` (emitted before a project is deleted; **tasks and comments must listen and delete their own data**). Projects listens for `WORKSPACE_DELETED` (deletes the workspace's projects), `USER_DELETED` and `WORKSPACE_MEMBER_REMOVED` (the person stops being a lead; the project stays and admins can still manage it and name a new lead).
- **Migration added:** `20261028100001-add-project-indexes` (`workspace + updatedAt desc`, `members.user`). Run `npm run migrate:up` on the development database.
- **Rate limiter:** `authLimiter` is now `{ production: 20, development: 200, test: 100000 }` (an unknown environment name gets the strict limit); the test suite creates hundreds of accounts from one address.
- **Tests:** 46 new (229 total): `tests/integration/projects.test.js` (create, list incl. filters/search/paging/tenant isolation, get, update incl. dates and lead hand-over, delete, event clean-ups) and project rows in the permission-table unit test. Two mutation checks (everyone can manage; list ignores the workspace) made the suite fail as expected.
- **Not done:** the client (Projects page, project form, project page), task counts per project (needs the tasks module), project-level members.

### 2026-10-31 - Projects screens (client)
- **Routes:** `/projects` (list), `/projects/new` (create), `/projects/:projectId` (details). All sit inside `WorkspaceGate`, so a workspace always exists. `ROUTES.project` is a pattern; `projectPath(id)` builds the link.
- **Feature folder `client/src/features/projects`:** `api/projectApi.js` (RTK Query), `components/` (`ProjectsList`, `ProjectCard`, `ProjectForm`, `DeleteProject`, `StatusBadge`), `constants.js` (statuses, sorts, colours; the statuses must match `PROJECT_STATUSES` on the server), `utils.js` (paths and date formatting), `index.js` (the public API). Pages: `ProjectsPage`, `NewProjectPage`, `ProjectPage`.
- **Cache tags:** `Projects` (one list per workspace, `id` = workspace id) and `Project` (one project). Create and edit refresh the workspace's list; edit also refreshes the project; delete refreshes only the list, because refetching the deleted project would return 404.
- **List:** search (debounced 300 ms by the new `shared/hooks/useDebounce`), status filter and sort are sent to the server; 12 per page with Previous/Next. A filter change returns to page 1; if the last page empties, the list steps back one page. Search is labelled "Search projects" because the top bar already has a "Search" box.
- **Permissions in the UI:** the Edit and Delete sections show only when the server's `canManage` flag is true; the server checks every request again. `permissions.js` on the client needed no change.
- **Form:** one `ProjectForm` for create and edit. Edit mode adds the lead hand-over (members come from the workspace query), and "Save changes" stays disabled until something changed. Empty dates are sent as `null`. Project dates are calendar days and are shown in UTC so a time zone cannot shift them.
- **Tests:** the repo still has no client test setup. The 15 new screen tests (list, filters, paging, tenant isolation, create, validation, edit, lead hand-over, read-only member, lead-as-member, delete with confirmation, not found) ran in a scratch copy of the client on a fake in-memory API, together with the 11 earlier workspace tests: 26 pass. Three weakened behaviours (always show Edit, always enable Save, ignore the page number) each failed tests as expected.
- **Not done:** task counts and progress on the cards (need the tasks module), the Tasks section on the project page (placeholder), a real-browser pass.

### 2026-11-01 - Tasks module (backend)
- **Endpoints:** `POST|GET /api/v1/projects/:id/tasks` (create, list the board), `GET|PATCH|DELETE /api/v1/tasks/:id`, `POST /api/v1/tasks/:id/move`.
- **Who can do what (defaults chosen by the developer, change them in `permissions.js` / `tasks.service.js`):** every workspace member can see, create, edit and move any task, like a shared board. Deleting needs the task's creator, the project's lead, or a workspace admin/owner (`canDeleteTask`). New permissions: `task:view`, `task:create`, `task:update` (member) and `task:delete` (admin, the override).
- **Two guards:** project-scoped routes reuse `requireProjectPermission('task:create' | 'task:view')`. Routes that name only a task use the new `requireTaskPermission(action)` (tasks module): it loads the task and its project, looks up the caller's role in the task's workspace, and answers non-members with the same 404 as a missing task. **Comments must use `requireTaskPermission` on their `/tasks/:id/...` routes.** `projects/index.js` now also exports `findProject` and `isLead` for this.
- **One assignee per task:** the API takes `assigneeId` (a workspace member, or `null`) and returns `assignee`; the model still stores a list (`assignees`), so several assignees later is an API change only. `PATCH` cannot change the column; only `/move` can.
- **Board order:** each task has a `position`; new tasks go to the bottom of their column (last + 1000). `POST /tasks/:id/move` takes `{ status, index }` (`index` 0 = top, counted without the moved task; left out = bottom) and gives the task the average of its two neighbours. If two neighbours get closer than 1e-6 the column is renumbered 1000, 2000... in one bulk write.
- **List:** returns every task of the project, not paged (a board needs all cards), sorted by position; filters `status`, `priority`, `assignee` (`me`, `none` or an id). A project holds at most 500 tasks (409 `CONFLICT` beyond that), so the board stays bounded.
- **Response shape:** each task has `assignee` (name/email/avatar or `null`), `createdBy` (id only), `canDelete` (computed for the caller, to show or hide the button; the server still checks) and the usual fields. Attachments and labels exist in the model but have no API yet.
- **Events:** tasks listens for `PROJECT_DELETED` and `WORKSPACE_DELETED` (deleting a workspace removes its projects without a `PROJECT_DELETED` each, so tasks must hear the workspace event too), and for `USER_DELETED` and `WORKSPACE_MEMBER_REMOVED` (the person is unassigned; the tasks stay).
- **Migration:** none needed; the existing `create-tasks-indexes` migration already has `project + status + position`, `workspace` and `assignees`.
- **Unknown fields:** the `validate` middleware strips fields a schema does not list (it does not reject them), so callers cannot set `workspace`, `createdBy` or `position` on create; a test covers it.
- **Tests:** 41 new (270 total): `tests/integration/tasks.test.js` (create, list and filters, get, update, move incl. ordering and renumbering, delete rules, tenant isolation, event clean-ups, the per-project limit) and task rows in the permission-table unit test. Six mutation checks (anyone can delete; list ignores the project; move ignores the index; assignee need not be a member; project delete keeps tasks; membership lookup removed) each made the suite fail as expected.
- **Not done:** the board on the client, task counts on project cards, comments, attachments and labels, several assignees.

### 2026-11-05 - Kanban board (client)
- **Where:** `client/src/features/tasks` (`api/taskApi.js`, `components/{KanbanBoard,TaskCard,TaskModal}.jsx`, `constants.js`, `utils.js`), mounted in `ProjectPage` in place of the "coming soon" card. New cache tag `Tasks` (one per project).
- **Drag and drop:** native HTML5 drag events, no new dependency. Dropping on a card places the dragged card before it; dropping on empty column space puts it at the bottom. The `index` sent to `POST /tasks/:id/move` is counted over ALL cards of the column without the moved one, so the filters never change the order.
- **Optimistic move:** `moveTask` patches the cached list (same neighbour-average rule as the server) and undoes it if the request fails; it refetches afterwards because the server may renumber a column.
- **Filters** (priority, assignee incl. "Unassigned") run on the client over the full list the API returns. Create/edit/delete in `TaskModal`; the Delete button follows the server's `canDelete`. A task's column changes only by dragging.
- **Not done:** keyboard-only moving of cards (cards open with Enter, but moving needs a mouse or touch drag-and-drop support), touch drag on mobile, client tests, comments.

### 2026-11-07 - Task counts per project (backend + client)
- **Backend:** `GET /api/v1/workspaces/:workspaceId/task-counts` returns task totals per project and Kanban column in one grouped aggregation query (`Task.aggregate`), leaving out projects without tasks. Guarded by `requireWorkspacePermission('task:view', 'workspaceId')`.
- **Client:** `taskApi.js` gained `getTaskCounts` query (`useGetTaskCountsQuery`), tagged with `{ type: 'Tasks', id: 'COUNTS' }` and `{ type: 'Projects', id: workspaceId }`. Cache is invalidated when tasks are created, moved, or deleted, or when projects change.
- **UI:** `ProjectsList.jsx` queries task counts for the active workspace; `ProjectCard.jsx` displays task completion (`X of Y tasks done` or `No tasks`), percentage, and an accessible progress bar with brand gradient.
- **Tests:** 45 backend integration tests in `server/src/tests/integration/tasks.test.js` covering column grouping, moves, deletes, and tenant isolation.

### 2026-11-14 - Comments module (backend)
- **Endpoints:** `POST|GET /api/v1/tasks/:id/comments` (add, list), `PATCH|DELETE /api/v1/comments/:id`. The task routes use `requireTaskPermission`; the comment routes use the new `requireCommentPermission(action)` (comments module), which finds the workspace through the comment and answers non-members with the same 404 as a missing comment.
- **Who can do what (defaults chosen by the developer, change them in `permissions.js` / `comments.service.js`):** every workspace member can read and add comments (`comment:view`, `comment:create`). **Only the author can edit** (even admins cannot change someone else's words). The author, or a workspace admin/owner (`comment:delete`, moderation), can delete.
- **List:** paged (`page`, `limit` default 50, max 100), oldest first like a conversation. Each comment has `author` (name/email/avatar, or `null` when the account is gone), `editedAt`, and `canEdit` / `canDelete` computed for the caller.
- **Deleting is permanent** (the model's `deletedAt` field is not used). `mentions` exists in the model but has no API yet; it belongs with notifications.
- **Events:** new `TASK_DELETED { taskIds }`, emitted by the tasks module when one task is deleted and before a project's tasks are deleted (comments have no project field, so they cannot find them on `PROJECT_DELETED` alone). Comments listen for it and for `WORKSPACE_DELETED`. A deleted account keeps its comments, shown without an author, so threads stay readable.
- **Migration:** none needed; `task + createdAt` is already indexed.
- **Tests:** `tests/integration/comments.test.js` (create, validation, list and paging, edit and delete rules, tenant isolation, clean-ups) and comment rows in the permission-table unit test. The integration tests were written without a database available and have not been run yet.
- **Not done:** the comments UI, mentions, notifications for new comments.

### 2026-11-15 - Comments thread (client)
- **Where:** `client/src/features/comments` (`api/commentApi.js`, `components/{CommentThread,CommentItem,CommentForm}.jsx`), shown under the form in `TaskModal` for existing tasks. New cache tag `Comments` (one per task).
- **Behaviour:** oldest first; Ctrl/Cmd+Enter sends; Edit shows only when the server's `canEdit` is true and Delete (with a confirm step) when `canDelete` is true; edited comments say "(edited)"; a deleted author shows as "Deleted user". The 5000-character limit shows a counter near the end.
- **Paging:** "Load more comments" opens the next page of 50. Each page is its own cached query under the same tag, so any add/edit/delete refetches every open page; after adding, the page holding the new comment is opened.
- **Modal change:** the dialog element is now a `div` holding the task form and the thread, because forms cannot nest.
- **Not done:** live updates (a comment by someone else appears on the next open or action; real time comes with the socket work), comment counts on cards, mentions, client tests. Pressing Escape closes the whole dialog, including an unsent comment draft.

### 2026-11-21 - Dashboard module (backend)
- **Endpoint:** `GET /api/v1/workspaces/:workspaceId/dashboard`, read-only, open to every workspace member (`workspace:view`). Non-members get the usual 404.
- **Response:** `stats` (`activeProjects`, `openTasks`, `dueThisWeek`, `overdueTasks`, `completedLast30Days`, `completedPrevious30Days`), `weeklyThroughput` (6 weeks, oldest first, `{ weekStart, value }`), `activity` (newest 10), `projectHealth` (up to 5 non-archived projects, most recently updated first: `openTasks`, `totalTasks`, `overdueTasks`, `progress` %, `health` = `on-track | at-risk | shipped`) and `workload` (open tasks per person, top 6).
- **How it is built:** the dashboard module owns no data. Its service combines small read-only functions that the owning modules export through their `index.js`: `dashboardNumbers` and `taskTitles` (tasks), `listLiveProjects` (projects), `recentComments` (comments), `getMemberProfiles` (workspaces). The counting itself is a handful of grouped queries in `tasks.repository.js`, not a scan of every task.
- **Rules chosen by the developer (change in `dashboard.service.js` / `tasks.service.js`):** a project is `at-risk` when it has overdue tasks, or its end date has passed with work still open; `shipped` when its status is `completed`. A task is overdue when it is not done and its due day is before today. "Done in the last 30 days" and the weekly bars use when a task was finished. Days and weeks are UTC; weeks start on Monday.
- **New field `Task.completedAt`:** set when a task enters "done" (by moving it, or creating it there), cleared when it leaves, kept when it is only reordered inside "done". Tasks finished before this change have none, so the dashboard falls back to their `updatedAt` for them (no migration; an edit to such a task can shift its date).
- **Activity feed is derived, not logged:** it merges newly created tasks and new comments. Moves, completions and invitations are not in it, because nothing records them yet; a real activity log would be its own module. Someone who left the workspace shows as `actor: null`.
- **Dropped from the mock:** "Team velocity" (there are no story points); the fourth card becomes `overdueTasks`.
- **Tests:** `tests/integration/dashboard.test.js` (empty workspace, counts, finished-task windows, `completedAt` rules, workload, project health, feed, tenant isolation, access) and `tests/unit/dashboard.test.js` (project health rule). The integration tests were written without a database available and have not been run yet.
- **Not done:** wiring the dashboard screen to the endpoint (it still uses `mockData.js`), caching, a per-project dashboard.

### 2026-11-22 - Dashboard screen (client)
- **Where:** `features/dashboard` (`api/dashboardApi.js`, `utils.js`, the five components) and `pages/DashboardPage.jsx`. `mockData.js` is deleted. The page reads the active workspace (`useActiveWorkspace`) and calls `GET /workspaces/:id/dashboard`; it refetches on every visit so other people's changes show up.
- **Mapping:** `utils.js` turns the server response into the plain props the components take (`toStats`, `toWeeks`, `toActivity`, `toProjects`, `toPeople`), so the components stay presentational.
- **Cards:** Active projects, Open tasks (with "due in the next 7 days"), Overdue (replaces "Team velocity"), Completed (30d) with the change against the 30 days before. Weekly bars are labelled with the Monday of each week (UTC).
- **Refresh:** new cache tag `Dashboard`. Task create/update/move/delete, comment add/delete and project create/update/delete invalidate it. Editing a comment does not.
- **States:** spinner while loading, an error card with "Try again", and an empty message in each card (new workspace, nothing assigned, no activity).
- **Smaller changes:** the feed is titled "Recent activity" (it was "Live activity", but it is not live); someone who left shows as "Former member"; project and task names link to their project; the chart no longer breaks when every week is 0; new `AlertIcon` and `formatRelative` helpers.
- **Not done:** live updates (comes with the socket work), a per-project dashboard, client tests. The sidebar workspace card, the navbar notification badge and search box, and the sprint subtitle in `navItems.jsx` are still static.

### 2026-11-28 - Notifications module (backend) and comment mentions
- **Endpoints (the logged-in person's own notifications, across all their workspaces):** `GET /api/v1/notifications` (`unread=true`, `page`, `limit` default 20 max 50; returns `{ notifications, total, unreadCount, page, limit }`, newest first), `GET /notifications/unread-count`, `PATCH /notifications/:id/read`, `POST /notifications/read-all`, `DELETE /notifications/:id`. Someone else's notification answers 404, like a missing one.
- **What creates them (event bus, so tasks and comments do not know about notifications):** new `TASK_ASSIGNED` (tasks: on create with an assignee, and on update only when the assignee changes to a new person), new `COMMENT_ADDED` (comments: the task's creator and assignees get `comment`; people mentioned get `mention` instead) and `COMMENT_MENTIONS_ADDED` (an edit that mentions someone new notifies only them). Nobody is notified about their own action, people who are no longer workspace members get nothing, and each person gets at most one notification per event.
- **Shape:** `type`, `title` (the task title), `message` ("assigned you a task", or the comment cut to 140 characters), `link` (`/projects/:projectId?task=:taskId`, so the board can open the task), `sender` (name/avatar, or `null` for a deleted account), `workspace`, `meta` (`taskId`, `projectId`, `commentId`), `isRead`, `createdAt`. The screen writes the sentence ("Olivia assigned you a task") from `sender` + `message`, so a renamed person shows their current name.
- **A failing notification never fails the action:** the create listeners log and swallow errors (`notifications.events.js`). Clean-up listeners do not.
- **Mentions in comments:** `POST /tasks/:id/comments` and `PATCH /comments/:id` take `mentions` (up to 20 unique member ids; anyone outside the workspace is a 400). Leaving `mentions` out of an edit keeps them. Comments now return `mentions` (ids). The screen picks people from the member list; the server does not parse "@name" out of the text.
- **Model + migration:** `Notification.workspace` added. New migration `20261128100001-add-notification-indexes` (`workspace + recipient`, `meta.taskId`) for the clean-ups. **Run `npm run migrate:up` on existing databases.**
- **Clean-ups:** a deleted task (or project) removes the notifications about it (`TASK_DELETED`), a deleted workspace or a member leaving removes theirs from that workspace, a deleted account removes the ones it received (the ones it sent stay, with `sender: null`).
- **Tests:** `tests/integration/notifications.test.js` (20): triggers, self-actions, mention vs comment, excerpts, bad mentions, edits, paging and unread filter, mark read / all, delete, privacy, clean-ups, and a broken notification store not failing task creation. Full server suite: 333 passing, including the task counts, comments and dashboard tests that had not been run before.
- **Not done:** the notification bell and mention picker (client), real-time push over Socket.IO, invitation notifications (invitees may not have an account yet; they are emailed), a cap on how many notifications one person keeps.

### 2026-11-29 - Notification bell and @mentions (client)
- **Bell:** `features/notifications` (`api/notificationApi.js`, `components/NotificationBell.jsx`) replaces the static "4" badge in `Navbar.jsx`. The unread count is polled every 30 s (paused while the tab is hidden) until Socket.IO pushes it. The panel shows the newest 20, with "Mark all as read", a delete button per item, and empty/error states; it closes on an outside click or Escape. The sentence ("Olivia mentioned you on *Write the spec*: “…”") is built from `sender`, `type`, `title` and `message`.
- **Opening a notification** marks it read, switches to its workspace (`selectWorkspace`) and follows its link. New cache tag `Notifications`.
- **Deep link to a task:** `KanbanBoard` opens the task named in `?task=:taskId` (the notification links). Closing the dialog removes the parameter. A task that no longer exists shows a short notice instead.
- **@mentions:** typing `@` in a comment box lists matching workspace members (arrows + Enter/Tab to pick, Escape closes the list without closing the dialog). Picking inserts `@Name` and remembers the id. On send, only picked people whose `@Name` is still in the text are sent as `mentions`, so deleting the name un-mentions them. Posted comments highlight their mentions (`shared/utils/mentions.js`). The member list flows `KanbanBoard -> TaskModal -> CommentThread -> CommentForm / CommentItem`.
- **Not done:** real-time push (Socket.IO), a full notifications page (only the newest 20 are listed), mentions outside comments, client tests. If two members' names start the same way ("Ana" and "Ana Lopez") and both are picked, "@Ana Lopez" also counts as mentioning "Ana".

### 2026-11-29 - Socket.IO and live notifications
- **Server:** `sockets/index.js` (`initSockets(httpServer)`, started by `server.js`) attaches Socket.IO to the API's HTTP server, with the same CORS origin. A socket must send the API's access token (`io(url, { auth: { token } })`); a missing, invalid or expired token is refused with `unauthorized`. Each socket joins `user:<id>`, so one person's tabs can be reached together. The token is only checked when connecting.
- **Gateway:** `sockets/notification.gateway.js` listens on the event bus and emits `notification:new { notification }` (same shape as `GET /notifications`) and `notifications:changed {}` (read or deleted in another tab). It disconnects a person's sockets on `PASSWORD_CHANGED` and `USER_DELETED`. New events `NOTIFICATION_CREATED` and `NOTIFICATIONS_CHANGED`, emitted by the notifications service. `eventBus.on` now returns an unsubscribe function, so the socket server can detach on close.
- **Client:** `shared/api/socketService.js` holds the app's one connection (the token is read on every reconnect, so the API client's refreshes are picked up). `features/notifications/hooks/useNotificationSocket.js` keeps it open while logged in, refetches the notification cache on a push and on reconnect, and retries every 10 s after a refusal or a server disconnect. The bell stops polling while the socket is connected and polls every 30 s when it is not.
- **Tests:** `tests/integration/sockets.test.js` (token checks, pushes to every tab of the recipient only, the other-tab refresh, disconnect on password change and account deletion); `socket.io-client` added as a server dev dependency. Written while the test database was down: not run yet. The socket server itself was checked with a database-free script (token refusal, room delivery, isolation, forced disconnect).
- **Not done:** chat (next, on the same connection), live board and comment updates, a toast for new notifications. When messaging also uses the socket, its lifecycle should move from the bell's hook to the app shell.

### 2026-11-30 - Platform admin (backend)
- **Who:** a new platform-wide role on users, `platformRole: 'user' | 'admin'`, separate from workspace roles. It is for the owners of TeamSync. There is no API to grant it: `npm run admin:grant -- <email>` / `npm run admin:revoke -- <email>` (`src/scripts/platform-admin.js`). Sign-up ignores a `platformRole` field.
- **Guard:** `requirePlatformAdmin` (admin module) reads the user from the database on every request, so revoking the role or suspending the admin works at once. Anyone else gets **404**, so the area does not reveal itself.
- **Endpoints (`/api/v1/admin`):** `GET /stats` (users: total, active, suspended, admins, new in 7/30 days, active in 7 days; workspaces: total, by plan, at limit, within 80% of the limit; projects; tasks open/done; sign-ups per week for 8 weeks), `GET /users` (search name/email, `status`, `role`, `sort` newest|oldest|name|lastActive, paged; each with `workspaceCount`, `lastLoginAt`, `lastActiveAt`), `POST /users/:id/suspend`, `POST /users/:id/reactivate`, `DELETE /users/:id`, `GET /workspaces` (search name/slug, `plan`, `sort` newest|name|members, paged; each with members, pending invites, `memberLimit`, `overLimit`, owner), `PATCH /workspaces/:id/plan`.
- **Rules (in `admin.service.js`):** an admin cannot suspend, reactivate or delete their own account or another platform admin (take the role away first). Deleting runs the same clean-up as self-deletion (owned workspaces pass to the most senior remaining member). Moving a workspace to a smaller plan keeps its members and only blocks new invitations; the list flags it `overLimit`. Every action is logged with the admin's id.
- **Suspension:** sets `status: 'suspended'` (login and refresh already refused it) and emits the new `USER_SUSPENDED`: auth deletes the refresh tokens and the socket gateway disconnects the person. An access token already issued keeps working until it expires (15 minutes), like after a password change.
- **"Last active":** new `User.lastActiveAt`, set on login and on every session refresh.
- **Structure:** the admin module owns no data. It reads and acts through `users` (`usersService` admin functions), `workspaces` (`workspaceStatsForAdmin`, `listWorkspacesForAdmin`, `countWorkspacesPerUser`, `setPlanAsAdmin`), `projects` (`countAllProjects`) and `tasks` (`taskTotalsForAdmin`). `deleteAccount` in users now shares its clean-up with the admin delete.
- **Migration:** `20261130100001-add-user-admin-indexes` (`createdAt`, `lastActiveAt` on users). Run `npm run migrate:up`.
- **Tests:** `tests/integration/admin.test.js` (19): hidden from non-admins, role read live, cannot self-grant at sign-up, stats incl. limits and activity, user list search/filters/sort/paging, suspend (sessions end, login and refresh refused), reactivate, delete with ownership hand-over, self/admin protection, workspace list and plan changes incl. over-limit. Full suite: 359 passing (the socket tests from the previous branch ran for the first time here).
- **Not done:** the admin screens (client), an audit log stored in the database (actions are only written to the server log), editing users or workspaces beyond these actions.

### 2026-12-01 - Platform admin screens (client)
- **Where:** `features/admin` (`api/adminApi.js`, `components/{AdminLayout,AdminOverview,AdminUsers,AdminWorkspaces,Pager}.jsx`, `utils.js`). Routes `/admin`, `/admin/users`, `/admin/workspaces` sit inside `AppShell` but outside `WorkspaceGate` (an admin may belong to no workspace). `AdminLayout` sends anyone who is not a platform admin to the dashboard and shows the three tabs.
- **Sidebar:** a "Platform > Admin" link appears only when `user.platformRole === 'admin'` (`ADMIN_NAV_ITEM` in `navItems.jsx`). After `npm run admin:grant`, the person reloads the app to see it (the role comes with the user object on login/refresh).
- **Overview:** users, active in 7 days, workspaces (paid plans), projects and tasks; the sign-ups chart reuses the dashboard's `ActivityChart` (it now takes `title`, `subtitle`, `emptyText`); account, plan and member-limit breakdowns.
- **Users:** debounced search, status/role filters, sort, 20 per page; badges for You / Admin / Suspended; Suspend (confirm), Reactivate, Delete (confirm). Your own account and other admins show as protected, matching the server's rules.
- **Workspaces:** search, plan filter, sort; seats (members + invited) against the limit, coloured near/at the limit and flagged "Over limit"; the plan is changed from a select on each row.
- **Cache tags:** `AdminStats`, `AdminUsers`, `AdminWorkspaces`. A plan change also refreshes `Workspaces`/`Workspace` (the admin may be in that workspace).
- **Not done:** client tests, an audit log screen, opening a user or workspace for details.

### 2026-12-02 - Chat (backend): channels, direct messages, real-time delivery
- **Data (messages module):** new `Channel` (`type: 'public' | 'direct'`; public channels have a unique lowercase `name` per workspace; direct ones have exactly two `members` and a `dmKey` "<id>:<id>" so a pair never gets two conversations), new `ChannelRead` (one `lastReadAt` per person per channel, instead of the model's unbounded `readBy` list), and `Message.channel` is now a reference to a channel (it was a free-text name; nothing wrote messages before, so no data migration). `Message.mentions` added. Migration `20261202100001-create-chat-indexes` (unique public name, unique `dmKey`, read markers, notification clean-up). **Run `npm run migrate:up`.**
- **Endpoints:** `GET|POST /workspaces/:workspaceId/channels` (the public channels plus your direct ones, each with `unreadCount`, `canManage`, `otherMember`; `#general` is created on first use), `POST /workspaces/:workspaceId/direct { userId }` (find or start), `PATCH|DELETE /channels/:id`, `GET /channels/:id/messages?before=<messageId>&limit=` (oldest first, `hasMore`), `POST /channels/:id/messages { content, mentions }`, `POST /channels/:id/read`, `PATCH|DELETE /messages/:id`.
- **Rules (defaults chosen by the developer, in `permissions.js` / `messages.service.js`):** every member reads and posts in public channels and can create them (`channel:create`). Renaming or deleting a channel: its creator or a workspace admin (`channel:manage`); `#general` and direct conversations never. A direct conversation is visible only to its two people, not even to workspace admins; everyone else gets 404. Only the author edits a message; the author or an admin (`message:delete`) deletes it. Deleting is soft: the message stays as a "deleted" placeholder without its text. Up to 100 channels per workspace; messages up to 4000 characters; names 2-40 of `a-z 0-9 - _`.
- **Unread:** messages from others after your `lastReadAt`; sending marks the channel read for you; a channel you never opened counts from when you joined the workspace.
- **Notifications:** new `CHAT_NOTIFY` event. People @mentioned get `mention`, the other person in a direct conversation gets `message` (title `#channel` or "Direct message", link `/messages?channel=:id`). Someone outside a direct conversation is never told they were mentioned in it. Deleting a message or channel removes its notifications.
- **Real time (`sockets/chat.gateway.js`):** the service emits `CHANNEL_CREATED/UPDATED/DELETED`, `MESSAGE_CREATED/UPDATED/DELETED` and `CHANNEL_READ` with the `recipients` who can see the channel; the gateway sends `chat:channel`, `chat:message` and `chat:read` to their personal rooms (`user:<id>`). Nobody joins channel rooms, so the server alone decides who receives what. `chat:typing { channelId }` from a client is checked against access, throttled to one per 1.5 s per channel, and relayed to the others as `chat:typing { workspaceId, channelId, user }`.
- **Clean-ups:** a deleted workspace removes its channels, messages and read markers; a deleted account keeps its messages (`sender: null`, `senderId` kept) and loses its read markers; someone who leaves the workspace loses access to its channels and their direct conversations (the other person keeps theirs).
- **Tests:** `tests/integration/chat.test.js` (22) and 4 chat socket tests in `sockets.test.js` (pushes to the workspace only, direct messages to the two people only, typing relayed to others only, typing refused without access). Full suite: 390 passing.
- **Not done:** the Messages screen (client), attachments (see the upload discussion), reactions, threads, search, leaving a public channel / muting.

### 2026-12-05 - Chat (client): the Messages screen
- **Screen (`features/messaging`):** `/messages?channel=<id>`. Channel list (public channels and direct messages with unread badges, new channel, new direct message), the conversation (day lines, grouped messages, "load older", edit and delete, rename and delete a channel), a composer (Enter sends, Shift+Enter new line, @mentions) and "… is typing". Two panes from 1024px; below that the list or the conversation. The sidebar "Messages" link shows the workspace's unread total.
- **Socket ownership moved:** `AppShell` now connects and disconnects. `shared/api/socketService.js` keeps listeners itself (so subscribing does not depend on the connection existing yet) and retries; features use `shared/hooks/useSocket.js` (`useSocketEvent`, `useSocketConnected`). While disconnected the screens poll (messages 10 s, unread counts 30 s).
- **Cache:** `messageApi` keeps one entry per channel; live pushes (`useChatSync`, mounted by the app shell) and older pages are patched into it. A reconnect refetches it, which drops older pages already loaded.
- **Shared mentions:** the "@" picker moved out of the comment box into `shared/hooks/useMentionPicker.js`, `shared/ui/MentionList.jsx` and `shared/utils/mentions.js`; comments and chat use it.
- **Server changes:** reading a channel now marks its notifications read (`CHANNEL_READ` handled by the notifications module), and `sendMessage` creates notifications before pushing the message so that this finds them. One more test: 391 passing.
- **Checked:** lint, build, and a two-user headless Chrome run against a throwaway database (sending, live delivery, typing, mentions, edit/delete, channels, direct messages, notification links, paging and scroll position, phone layout). That script is not part of the repo; there are still no client tests.
- **Not done:** attachments, reactions, threads, search, muting; a toast or sound for new messages; unread counts for workspaces other than the active one. The client's JavaScript bundle is now just over 500 kB (Vite warns): lazy-loading routes would fix it.

### 2026-12-05 - Live task boards and comments
- **Server:** the tasks and comments services emit `TASK_CHANGED` / `COMMENT_CHANGED` after saving; `sockets/board.gateway.js` sends `board:tasks { workspaceId, projectId, taskId, action }` and `board:comments { workspaceId, taskId, action }` to the workspace's current members. Ids only: screens reload through the API, which checks access. A failed push is logged and does not fail the request.
- **Client:** `shared/hooks/useLiveBoards.js` (mounted by `AppShell`) invalidates the `Tasks`, `Comments` and `Dashboard` cache tags on a push and after a reconnect. No new polling: without a connection the screens behave as before.
- **Task dialog:** it now follows the live task. Fields you have not touched take others' changes; fields you changed keep your text, with a warning and "Use theirs" when the same one changed (`mergeEdits` in `features/tasks/utils.js`). Saving sends only the fields you changed (before, it sent all of them and could undo someone else's edit). A task deleted while open keeps the dialog, with a notice and saving off.
- **Board:** a card moved or deleted by someone else while you are dragging it ends the drag.
- **Tests:** 3 push tests in `sockets.test.js` (394 passing); lint, build, and a two-user headless Chrome run against a throwaway database.
- **Not done:** live updates for projects themselves (created, renamed, deleted), members and workspace settings; showing who else is viewing a task. A comment edit left open still saves over a newer edit from another tab of the same author.

### 2026-12-06 - CI (GitHub Actions)
- **Workflow:** `.github/workflows/ci.yml`, on every pull request and every push to `main`. Two parallel jobs on Ubuntu with Node 24: **Server tests** (`npm ci`, `npm test`, against a `mongo:7` service container, the same version as `server/docker-compose.yml`) and **Client lint and build** (`npm ci`, `npm run lint`, `npm run build`). npm downloads are cached per lockfile. A newer push to the same branch cancels the older run. The workflow can only read the code (`permissions: contents: read`).
- **No secrets or `.env` needed:** the tests set their own secrets and use the `teamsync_test` database (`src/tests/env.setup.js`), and apply the real migrations themselves, so a broken migration fails CI too.
- **Checked on Linux before pushing:** the same commands in a clean `node:24` container (no `.env`, fresh install), since developers work on Windows and GitHub runs Linux (file name capitalisation in imports is the usual difference).
- **Not included:** linting the server (ESLint is installed there but has no configuration), deployment, a coverage report. The two existing client lint warnings do not fail the build.
- **To make it block merging:** GitHub > Settings > Branches > add a rule for `main` that requires the "Server tests" and "Client lint and build" checks. That setting lives on GitHub, not in the repo.

### 2026-12-09 - Search
- **Server (search module):** `GET /workspaces/:workspaceId/search?q=` (any member; `q` is 2 to 100 characters). Returns up to 6 each of `projects` (name), `tasks` (title, with their project's name) and `people` (member names), matched anywhere in the text, any letter case, most recently changed first (people: names that start with the text first). The text is matched literally, never as a pattern. You never appear in your own `people`, and member profiles carry no email. The module owns no data: like the dashboard it asks the projects, tasks and workspaces modules through their `index.js` (`searchProjects`, `projectNamesOf`, `searchTasks`, `getMemberProfiles`). Matching is a case-insensitive substring search inside one workspace (no text index): fine at the current limits (500 tasks per project), to be revisited if a workspace grows far beyond that.
- **Client (`features/search`):** `SearchBox` replaces the static box in the top bar. It waits 250 ms after typing, groups results, and is keyboard-driven (arrows, Enter, Escape; "/" focuses it from anywhere outside a text field). A project opens its page, a task opens its board with the task dialog, a person opens a direct message with them (`openDirect`). Below 768px it is an icon that opens the box over the top bar.
- **Also:** the Dashboard subtitle "Sprint 14 · Aug 1 – Aug 14" (a made-up label) is now "Your workspace at a glance".
- **Tests:** `tests/integration/search.test.js` (8: all three kinds and letter case, yourself and ordering, literal text, the per-kind limit, workspace isolation, members only, input limits, deleted things); lint, build, and a two-user headless Chrome run against a throwaway database (30 checks, including the phone layout).
- **Not done:** channels and messages are not searched (messages would need a text index), results are not highlighted, no "see all results" page, recent searches.

### Known issues carried over
- Client has both `tailwindcss@3` and `@tailwindcss/vite@4` installed; only v3 is used.
