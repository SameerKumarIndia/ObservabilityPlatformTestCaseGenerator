# Observability Platform Test Case Generator

An AI-assisted test case generation tool for Observability Platform systems, built with Next.js 14. It runs a 5-agent pipeline powered by Claude to transform requirements into a structured, reviewable test suite.

## The Pipeline

| # | Agent | Output |
|---|-------|--------|
| 1 | Business Analyst | User stories, acceptance criteria (Given/When/Then) |
| 2 | OSS Domain Expert | Domain edge cases, telecom operational rules |
| 3 | Solution Architect | PlantUML sequence, component & activity diagrams |
| 4 | QA Engineer | Detailed test cases with traceability matrix |
| 5 | QA Lead | Consolidated test suite + GO / CONDITIONAL GO / NOT READY verdict |

## Quick Start

```bash
npm install
cp .env.local.example .env.local
# Edit .env.local with your values
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Environment Variables

| Variable | Description |
|----------|-------------|
| `ANTHROPIC_API_KEY` | Your Anthropic API key |
| `ANTHROPIC_BASE_URL` | API gateway URL (e.g. `https://gateway.bounteous.tools`) |
| `CLAUDE_MODEL` | Model to use (e.g. `claude-opus-4-7`) |

## Vercel Deployment

1. Push to GitLab and connect to Vercel, or upload zip directly at [vercel.com/new](https://vercel.com/new)
2. **Project → Settings → Environment Variables** → add all three variables above
3. Deploy

## API Key Security

API key, base URL, and model are never exposed to the browser. All Claude calls are proxied through Next.js Route Handlers:

```
Browser → POST /api/chat        (no key, no model)
        → POST /api/convergence  (no key, no model)
             ↓
        Next.js Route Handlers (server only)
             ↓  process.env.ANTHROPIC_API_KEY
             ↓  process.env.ANTHROPIC_BASE_URL
             ↓  process.env.CLAUDE_MODEL
        Anthropic API (via gateway)
```

## Input

Accepts typed/pasted requirements or uploaded documents:
- **Documents:** PDF, DOCX
- **Spreadsheets:** XLSX, XLS, CSV
- **Images:** JPEG, PNG, GIF, WEBP
- Up to 5 files, 10 MB each

## Project Structure

```
├── app/
│   ├── layout.js
│   ├── page.js
│   └── api/
│       ├── chat/route.js          ★ All agent messages
│       └── convergence/route.js   ★ Conversation end detection
├── components/
│   └── OssShell.js               Full UI and state
├── lib/
│   ├── constants.js              Pipeline agents, capacity config
│   ├── skillFiles.js             Imports domain skill files
│   ├── files/skills/             Domain knowledge as .md files
│   ├── helpers.js                PDF/Word export formatting
│   ├── storage.js                localStorage persistence
│   └── api.js                    Prompt builders + fetch wrappers
├── .env.local.example
└── package.json
```

## Output Formats

Results can be exported as:
- **PDF** — print-ready HTML report
- **Word** — `.doc` file for editing

> AI-generated outputs must be reviewed by a qualified QA engineer or domain expert before use in any testing engagement.
