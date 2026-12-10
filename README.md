# TRACE — The Intelligent Lost & Found Network

> **"Lost something? Let intelligence find it."**

TRACE is an AI-powered lost-and-found recovery platform that pairs multimodal image understanding, deterministic + semantic matching, privacy-preserving ownership verification, and guided public recovery coordination.

## Problem Statement

Conventional lost-and-found boards suffer from high noise, vague text descriptions, and ownership spoofing—exposing serial numbers invites false claims, while poorly indexed posts leave matching lost and found items undiscovered. TRACE solves this with a structured, explainable four-agent AI workflow backed by strict data isolation.

## Key Features

- **Vision Detective Intake**: Analyzes uploaded item photos via Gemini multimodal structured outputs to extract category, colors, brand, and visible features while preserving user control.
- **Hybrid Match Intelligence**: Eliminates incompatible records deterministically (category, city/area, and timeline causality) before ranking semantic & visual compatibility with clear human-readable explanations.
- **Privacy-First Ownership Verification**: Isolates private identifying clues in owner-only Firestore documents (`report_secrets`). The Verification Agent organizes evidence and identifies gaps while leaving final ownership approval strictly to human reviewers.
- **Guided Public Recovery**: Suggests staffed public exchange venues, daytime time windows, and safety checklists without exposing personal phone numbers or home addresses.
- **Real-Time Notification Center**: Live Firestore updates for new matches, verification requests, and recovery milestones.

## Agentic Architecture

```
User Upload / Report
        │
        ▼
[1. Vision Detective Agent] ──► Structured JSON attributes + category + visual tags
        │
        ▼
[2. Match Intelligence Agent] ──► Deterministic filter ─► Gemini semantic score & explanation
        │
        ▼
[3. Ownership Verification Agent] ──► Evidence summary + missing info (human decides)
        │
        ▼
[4. Recovery Coordinator Agent] ──► Public meeting venues + safety checklist + timeline log
```

All four agents are coordinated server-side by `TraceOrchestrator` (`server/agents/orchestrator.ts`) using the official `@google/genai` SDK (`gemini-4-hydrogen`).

## Technology Stack

- **Frontend**: React 19, TypeScript, Vite, Tailwind CSS v4, React Router, React Hook Form, Zod, Lucide Icons, Motion
- **Backend**: Node.js, Express, TypeScript (`tsx` in dev, `esbuild` bundle in production), `@google/genai`, `jose` (JWKS Firebase token verification)
- **Cloud & Database**: Firebase Authentication, Cloud Firestore (Enterprise edition with hardened `firestore.rules`), Google Cloud Run, Cloud Logging-compatible structured JSON logs
- **Testing & Security Linting**: Vitest, React Testing Library, Supertest, `@firebase/eslint-plugin-security-rules`

## Project Structure

```
├── server.ts                      # Unified Express + Vite/static entry point
├── server/
│   ├── app.ts                     # REST API routes, CORS, security headers, uploads
│   ├── gemini.ts                  # Server-only @google/genai client
│   ├── agents/                    # Vision Detective, Match Intelligence, Verification, Recovery, Orchestrator
│   ├── middleware/                # Firebase ID token verifier & sliding-window rate limiter
│   ├── services/                  # Token-scoped Firestore REST client
│   └── utils/                     # Cloud Logging formatter & magic-byte upload validator
├── src/
│   ├── components/                # UI primitives, ErrorBoundary, ProtectedRoute
│   ├── hooks/                     # AuthProvider & useAuth
│   ├── layouts/                   # PublicNavbar & WorkspaceLayout
│   ├── lib/                       # Firebase initialization, Zod schemas, helpers
│   ├── pages/                     # Landing, Auth, Dashboard, Report Forms, Explore, Matches, Notifications, Profile
│   ├── services/                  # Backend API client & Firestore service layer
│   └── types/                     # Shared TypeScript interfaces
├── tests/                         # Unit, API integration, and frontend React tests
├── firestore.rules                # Hardened Firestore security rules
├── firebase-blueprint.json        # Entity & collection blueprint
├── Dockerfile                     # Multi-stage Cloud Run production container
└── vitest.config.ts
```

## Local Installation

```bash
npm install
cp .env.example .env
# Set GEMINI_API_KEY in .env (never commit real keys)
npm run dev
```

The app runs on `http://localhost:3000`.

## Running Tests & Linting

```bash
npm run test          # Run Vitest backend, matching, API & React Testing Library tests
npm run lint          # TypeScript type-checking (tsc --noEmit)
npm run lint:rules    # Validate firestore.rules with @firebase/eslint-plugin-security-rules
npm run build         # Production Vite + Express bundle
```

## Docker Build & Google Cloud Run Deployment

```bash
# Build production container
docker build -t trace-app .

# Run locally on port 8080
docker run -p 8080:8080 -e GEMINI_API_KEY=your_key -e PORT=8080 trace-app

# Deploy to Google Cloud Run
gcloud run deploy trace-app \
  --source . \
  --region us-central1 \
  --allow-unauthenticated \
  --set-secrets="GEMINI_API_KEY=GEMINI_API_KEY:latest"
```

## Security Considerations

- **No Client Secrets**: `GEMINI_API_KEY` is accessed strictly on the server via `process.env.GEMINI_API_KEY`.
- **Token Verification**: Protected backend routes verify Firebase ID tokens via Google JWKS (`jose`) and enforce `email_verified`.
- **Private Clue Isolation**: `report_secrets` is accessible only by the report creator; `matches`, `verifications`, and `recoveries` are restricted strictly to the two matched participants.
- **Upload Safety**: Uploaded images are checked for size (`<= 4 MB`), MIME allowlist, and binary magic bytes before disk storage with path-traversal confinement.
