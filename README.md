# Eventflix

A private, invite-only, Netflix-style home for the family's wedding and function photos and videos. Each member signs in with their own account, uploads albums to Amazon S3, and chooses **Public** (every signed-in family member) or **Private** (only them).

## Status

Phase 0 — Foundations. The full plan (user stories, phases, architecture, data model) is in the Eventflix plan doc: https://claude.ai/artifact/Sbhjb6NoL3AZ1r5REyD46W

| Story                      | State                                                                                                                    |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| EF-001 Project skeleton    | Next.js 16 (App Router, Cache Components), TypeScript, Tailwind 4, ESLint, Prettier, GitHub Actions CI                   |
| EF-002 Locked-down storage | Bucket hardened and app policy created — see `infra/aws/README.md`. CloudFront and the budget alarm are still to do.     |
| EF-003 Database and seed   | Convex schema (`convex/schema.ts`); `npm run db:seed` creates the three weddings, their functions and the owner account. |
| EF-004 Design system v0    | Tokens, fonts, Button, Input, Badge, Tile, Row, Modal, Toast, Skeleton, wordmark. See `/styleguide`.                     |

Preview screens with sample data: `/` (home browse) and `/sign-in`.

## Run it

```bash
npm install
cp .env.example .env            # set OWNER_EMAIL and EVENTFLIX_SERVER_SECRET
npm run convex:dev              # local Convex backend; copy CONVEX_URL from .env.local into NEXT_PUBLIC_CONVEX_URL
npx convex env set EVENTFLIX_SERVER_SECRET <same value as .env>
npm run db:seed                 # three weddings + your owner account; prints a one-time link to set your password
npm run dev                     # http://localhost:3000
```

Checks: `npm run lint && npm run typecheck && npm test && npm run build`. Database tests run the real Convex functions in memory (convex-test), so they need no setup.

No AWS on your machine? Run `node scripts/fake-s3.mjs` and set `S3_ENDPOINT=http://localhost:4566`, `S3_BUCKET=eventflix-local` and any `AWS_ACCESS_KEY_ID`/`AWS_SECRET_ACCESS_KEY`; uploads then land in `/tmp/fake-s3`.

## AWS

| Setting        | Value                              |
| -------------- | ---------------------------------- |
| Project Region | us-east-2 (Ohio)                   |
| S3 bucket      | `my-bucket-629690103049-us-east-2` |
| CLI profile    | `eventflix`                        |

## First-time setup on your computer

1. Clone this repo and open a terminal in it.
2. Run the AWS setup (installs uv and the AWS CLI if missing, signs you in through the browser, configures the AWS Agent Toolkit):
   - macOS / Linux: `./scripts/setup-aws.sh`
   - Windows: `.\scripts\setup-aws.ps1`
3. Restart your AI coding tool. Claude Code picks up `.mcp.json` (AWS MCP server, profile `eventflix`) and `CLAUDE.md` (project + AWS rules) automatically.
4. Copy `.env.example` to `.env.local` and fill in values. Never commit real secrets.

## Repo layout

```
CLAUDE.md            project instructions + AWS Agent Toolkit rules (new AWS experience)
.mcp.json            AWS MCP server for Claude Code, Region us-east-2, profile eventflix
.env.example         environment variables the app needs
scripts/setup-aws.*  one-time AWS CLI + Agent Toolkit setup
infra/aws/           bucket + IAM config as code, apply script
convex/              database schema and functions (server-only; each call carries the server secret)
src/app/             pages: home, sign-in, styleguide
src/components/      ui/ (design system) and browse/ (hero, rows, tiles)
```

The AWS rules in `CLAUDE.md` come from [aws/agent-toolkit-for-aws](https://github.com/aws/agent-toolkit-for-aws) under the Apache-2.0 license.
