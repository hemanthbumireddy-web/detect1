 # 🔍 Lost & Found Detective — Autonomous Agentic Recovery Platform

An AI-powered Lost & Found platform that eliminates manual searching and prevents fraudulent claims by using a multi-agent workflow powered by **Google Gemini** and deployed on **Google Cloud Run**.

## 🎯 Problem It Solves
Traditional lost-and-found boards rely on manual scrolling, vague text searches, and honor-system claims—leading to low recovery rates and unverified handoffs. This platform automates the entire recovery lifecycle from intake to verified handoff.

## 🤖 Agentic Workflow Architecture
1. **Multimodal Intake Agent:** Extracts structured visual attributes (category, brand, color, unique marks) from uploaded item photos and descriptions using Gemini Vision.
2. **Spatio-Temporal Matching Agent:** Autonomously cross-references lost and found reports using semantic similarity, location proximity, and logical timestamp constraints.
3. **Ownership Verification Agent:** Dynamically generates targeted security questions from hidden item details (e.g., lock-screen wallpaper, internal stickers, serial markings) to verify true ownership before exposing contact details.
4. **Recovery & Notification Agent:** Triggers real-time status alerts and coordinates safe handoff workflows once ownership is confirmed.

## 🛠️ Tech Stack & Google Services
- **AI & Multimodal Reasoning:** Google Gemini API (`@google/genai` / `google-genai`)
- **Cloud Hosting:** Google Cloud Run (Containerized, stateless production deployment)
- **Testing & Security:** Automated unit/integration tests, strict schema validation, and environment-isolated API keys
