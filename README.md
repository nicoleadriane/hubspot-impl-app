# HubSpot Implementation Workspace

A workspace app for managing HubSpot implementations — one space per client, one conversation per task.

---

## What this app does

- Connects to a client's HubSpot portal
- Creates a workspace per client
- Each task = a conversation with Claude (with persistent context)
- Generates documents, Excel files, and diagrams
- Supports team collaboration and knowledge transfer

---

## User Stories

### 🔐 Authentication
| ID | As a... | I want to... | So that... |
|---|---|---|---|
| US-01 | implementer | create an account and log in | I can access my workspaces securely |
| US-02 | manager | invite team members by email | they can collaborate on client workspaces |
| US-03 | team member | have role-based access (viewer/editor) | I only see and edit what I should |

### 🏢 Client & Workspace
| ID | As a... | I want to... | So that... |
|---|---|---|---|
| US-04 | implementer | connect a client's HubSpot portal via OAuth | the workspace is linked to real portal data |
| US-05 | implementer | have one workspace per client | each implementation stays isolated and organized |
| US-06 | implementer | see a dashboard per client | I have a quick overview of progress and open tasks |
| US-07 | manager | share a workspace with my team | anyone can pick up where I left off |

### ✅ Tasks
| ID | As a... | I want to... | So that... |
|---|---|---|---|
| US-08 | implementer | create tasks inside a workspace | each deliverable has its own focused conversation |
| US-09 | implementer | add tasks via chat (natural language) | I don't need to fill out forms manually |
| US-10 | implementer | see all tasks in one view | I can identify redundancies and prioritize |
| US-11 | team member | resume a task and see full conversation history | I have full context without asking anyone |

### 🗂️ Files & Context
| ID | As a... | I want to... | So that... |
|---|---|---|---|
| US-12 | implementer | upload files (PDF, Excel, images) to a task | Claude has accurate context for that task |
| US-13 | implementer | see all files in a sidebar (like VS Code) | I can quickly find and select context files |
| US-14 | implementer | organize files in folders per topic | the workspace stays structured as the project grows |
| US-15 | implementer | link a Google Drive folder to a workspace *(v2)* | files sync automatically without manual uploads |

### 🤖 Claude Conversations
| ID | As a... | I want to... | So that... |
|---|---|---|---|
| US-16 | implementer | open a conversation per task with Claude | each task has its own AI thread with full context |
| US-17 | implementer | Claude knows the client's HubSpot portal context | answers are specific to that implementation |
| US-18 | implementer | use Claude as a brain buddy for decisions | I can think through complex logic without switching tools |

### 📄 Document Generation
| ID | As a... | I want to... | So that... |
|---|---|---|---|
| US-19 | implementer | generate Excel files from a task conversation | deliverables are ready to send to clients |
| US-20 | implementer | generate diagrams from task context | I can document flows without using another tool |
| US-21 | implementer | export implementation summaries as PDF | I have a clean record of what was configured |

### 🔍 Audit & Initial Setup
| ID | As a... | I want to... | So that... |
|---|---|---|---|
| US-22 | implementer | run an initial HubSpot portal audit on workspace creation | I start every implementation with a full picture of what's already configured |
| US-23 | implementer | add the audit result as workspace context | Claude always knows the starting point of the implementation |

---

## Branding & Design

### Philosophy
The UI draws from **Windows 95 aesthetics** — utilitarian, structured, and familiar. No gradients, no blur, no rounded corners trying to be friendly. Every pixel serves a function.

---

### Color Palette — Light Mode

| Token | Hex | Usage |
|---|---|---|
| `--color-bg` | `#FFFFFF` | Page background |
| `--color-surface` | `#D4D0C8` | Panels, sidebars, cards |
| `--color-surface-raised` | `#ECECEC` | Buttons, inputs, toolbars |
| `--color-border-light` | `#FFFFFF` | Top/left highlight borders (3D effect) |
| `--color-border-dark` | `#808080` | Bottom/right shadow borders (3D effect) |
| `--color-border-darker` | `#000000` | Outer frame borders |
| `--color-text-primary` | `#000000` | All primary text |
| `--color-text-disabled` | `#808080` | Disabled states, secondary labels |
| `--color-accent` | `#000080` | Title bars, selected items (Windows navy) |
| `--color-accent-text` | `#FFFFFF` | Text on accent backgrounds |

---

### Color Palette — Dark Mode

| Token | Hex | Usage |
|---|---|---|
| `--color-bg` | `#1a1a1a` | Page background |
| `--color-surface` | `#2a2a2a` | Panels, sidebars, toolbars |
| `--color-raised` | `#333333` | Buttons, raised elements |
| `--color-light` | `#3d3d3d` | Hover states |
| `--color-highlight` | `#555555` | Top/left border highlight (3D effect) |
| `--color-border` | `#000000` | Bottom/right shadow borders |
| `--color-navy` | `#1a3a6e` | Title bars, selected items |
| `--color-navy-hover` | `#254d94` | Active navy hover |
| `--color-accent` | `#4a7fd4` | Accent blue |
| `--color-text` | `#d4d0c8` | Primary text |
| `--color-text-dim` | `#888880` | Secondary text, disabled states |
| `--color-text-bright` | `#f0ece0` | Text on dark/navy backgrounds |
| `--color-green` | `#4caf7d` | Success, context active indicator |
| `--color-yellow` | `#c8b84a` | Context bar warning/info |

---

### Typography

| Role | Font | Size |
|---|---|---|
| UI / Labels | `MS Sans Serif`, `Tahoma`, sans-serif | 11–13px |
| Monospace / Code | `Courier New`, monospace | 12px |
| Title bars | `MS Sans Serif` bold | 11px |

> No custom web fonts. System fonts only — consistent with the aesthetic.

---

### Component Rules

**Buttons**
- Raised 3D effect using border trick: white top/left, gray bottom/right
- On press: border inverts (sunken effect)
- No border-radius

**Windows / Panels**
- Title bar: `--color-accent` background + white text + close/minimize boxes
- Body: `--color-surface` background
- Double border: outer black, inner white+gray (classic Win95 inset)

**Inputs**
- Sunken inset style (border inverted vs buttons)
- White background, black text
- No rounded corners, no box-shadow

**Sidebar (File Tree)**
- Background: `--color-surface`
- Selected item: `--color-accent` (navy) with white text
- Icons: 16x16 pixel-style

**Scrollbars**
- Custom styled to match Win95 (gray track, raised thumb with arrows)

---

### Layout

- **Left sidebar**: 220px fixed — file tree
- **Main area**: flex fill — task/chat content
- **Title bar**: 28px fixed top per window/panel
- **Status bar**: 20px fixed bottom — context info
- Grid: **no fluid layouts** — fixed widths preferred, pixel-precise spacing

---

### Do / Don't

| ✅ Do | ❌ Don't |
|---|---|
| Flat pixel-precise borders | Rounded corners (`border-radius`) |
| 3D raised/sunken effects | Drop shadows (`box-shadow`) |
| System fonts | Google Fonts / custom typefaces |
| Solid colors | Gradients, glassmorphism, blur |
| 16x16 pixel icons | SVG icons with smooth curves |
| Dense information layout | Generous whitespace / airy layouts |

---

## Tech Stack

| Layer | Tool |
|---|---|
| Framework | Next.js (App Router) |
| Language | TypeScript |
| Database | Supabase (PostgreSQL) |
| Auth | Clerk |
| AI | Anthropic API (Claude) |
| CRM | HubSpot API |
| Hosting | Vercel ([ADR 0008](docs/adr/0008-hosting-on-vercel.md)) |
| Version Control | GitHub |

---

## Project Structure

```
hubspot-impl-app/
│
├── .github/
│   └── workflows/
│       └── deploy.yml
│
├── src/
│   ├── app/
│   │   ├── (auth)/
│   │   │   ├── login/
│   │   │   └── register/
│   │   ├── (dashboard)/
│   │   │   ├── clients/
│   │   │   ├── workspace/[id]/
│   │   │   └── tasks/[id]/
│   │   └── api/
│   │       ├── hubspot/
│   │       ├── claude/
│   │       └── tasks/
│   │
│   ├── components/
│   │   ├── workspace/
│   │   ├── chat/
│   │   └── ui/
│   │
│   └── lib/
│       ├── supabase.ts
│       ├── hubspot.ts
│       └── claude.ts
│
├── public/             ← static assets
├── .env.example
├── .env.local          ← never commit this
├── .gitignore
├── eslint.config.mjs
├── next.config.ts
├── package.json
├── postcss.config.mjs
├── tsconfig.json
└── README.md
```

Imports use the `@/*` alias, which resolves to `./src/*` (see `tsconfig.json`).

---

## Database Schema

| Table | Description |
|---|---|
| `users` | App users |
| `clients` | One per HubSpot client |
| `workspaces` | One per client (linked to HubSpot portal) |
| `tasks` | Tasks inside each workspace |
| `messages` | Messages inside each task conversation |

**Relationship:** `client → workspace → tasks → messages`

---

## Environment Variables

Copy `.env.example` to `.env.local` and fill in your values:

```bash
cp .env.example .env.local
```

Required variables (see [.env.example](.env.example) for the full template with inline notes):

```
# Supabase — Settings > API Keys > "Legacy anon, service_role API keys" tab
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=

# Clerk — Dashboard > API Keys
CLERK_SECRET_KEY=
NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=

# HubSpot OAuth — Developer Projects > app card > Auth tab
HUBSPOT_CLIENT_ID=
HUBSPOT_CLIENT_SECRET=
HUBSPOT_REDIRECT_URI=http://localhost:3000/api/hubspot/callback

# Crypto — generate each with: openssl rand -base64 32
HUBSPOT_TOKEN_ENCRYPTION_KEY=
OAUTH_STATE_SECRET=

ANTHROPIC_API_KEY=
```

> ⚠️ Never commit `.env.local` to GitHub. It is already listed in `.gitignore`.
> The Supabase legacy `anon`/`service_role` keys work until end of 2026; eventual migration to the new `sb_publishable_…`/`sb_secret_…` format is tracked in [CONTEXT.md](CONTEXT.md) under "Deferred to prod hardening".

---

## Branch Strategy

```
main       → production (live users)
develop    → staging (team testing)
feature/*  → new features
fix/*      → bug fixes
```

### Example flow

```bash
git checkout develop
git checkout -b feature/hubspot-integration
# work, commit
git push origin feature/hubspot-integration
# open Pull Request → develop → main
```

---

## Bug Tracking

All bugs and features are tracked as **GitHub Issues**.

Label conventions:
- `bug` — something is broken
- `feature` — new functionality
- `chore` — maintenance tasks

---

## Getting Started (local)

```bash
# 1. Clone the repo
git clone https://github.com/your-username/hubspot-impl-app.git
cd hubspot-impl-app

# 2. Install dependencies
npm install

# 3. Set up environment variables
cp .env.example .env.local
# Fill in your values in .env.local

# 4. Run locally
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

---

## Roadmap

### Delivered

- [x] Project structure
- [x] Auth (Clerk)
- [x] Database schema (Supabase) — see [SETUP_SUPABASE.md](SETUP_SUPABASE.md)
- [x] HubSpot OAuth + client import
- [x] Workspace UI — page with HubSpot connection status + Workspace Context Files upload
- [x] Task conversation with Claude — full Task slice (multi-turn chat, 8 local tools + hosted `web_search`, write approval gate, prompt templates, cache markers M1–M4)
- [x] Per-task cost tracking (USD micro-precision in `claude_usage_metrics.cost_micro_usd`)
- [x] ChatProvider seam — every model API call routes through `getProvider(id)` (Anthropic-only today; scaffolds multi-provider)
- [x] Initiative level — schema, RLS, storage bucket, Workspace-wide Context Catalog scope (see [docs/adr/0001](docs/adr/0001-initiative-level-between-workspace-and-task.md) + [docs/adr/0002](docs/adr/0002-context-catalog-workspace-wide-scope.md))

### In flight

- [ ] Initiative UI — empty state, listing, page with Initiative Files grouped by category (`context` / `discovery` / `output` / `test-data`)
- [ ] Context Catalog rebuild — system prompt includes every Initiative File of every Initiative in the Workspace, tagged with `{initiative_name, status, category}`
- [ ] "Open HubSpot Portal" button sticky in the Workspace header

### Paused

- [ ] OllamaProvider — independence from Anthropic. Seam already in place; provider implementation deferred until after Initiative UI lands.

### Deferred to v1.5+

- [ ] Document generation (Excel, diagrams, PDFs)
- [ ] Team sharing / multi-member workspace UX deepening
- [ ] RAG over Workspace + Initiative Files (arrival trigger ~500 Catalog entries)
- [ ] File-based bulk operations for >500-record imports
- [ ] Observability deck UI
- [ ] Per-Initiative / per-Task ownership semantics (column exists; policy + UI to come)

See [CONTEXT.md](CONTEXT.md) for the canonical glossary, operational invariants, and arrival triggers. See [docs/adr/](docs/adr/) for decision records with rationale.
- [ ] Team sharing and permissions
