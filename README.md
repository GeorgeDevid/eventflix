# Eventflix

A private, invite-only, Netflix-style home for the family's wedding and function photos and videos. Each member signs in with their own account, uploads albums to Amazon S3, and chooses **Public** (every signed-in family member) or **Private** (only them).

## Status

Live at https://eventflix-jet.vercel.app. Full plan: https://claude.ai/artifact/Sbhjb6NoL3AZ1r5REyD46W

| Area                  | Done                                                                                                   |
| --------------------- | ------------------------------------------------------------------------------------------------------ |
| Accounts (EF-101–105) | Invites, sign-in with lockout, password reset, profile (name, photo, password)                         |
| Events and albums     | Events with functions (EF-111), albums (EF-112), edit/delete items/cover/trash (EF-143)                |
| Uploads (EF-121–124)  | Resumable S3 uploads, folders (EF-113), duplicate skip, photo thumbnails, HLS video via CodeBuild      |
| Public/Private        | One `canView` rule enforced in Convex for every query (EF-131, EF-132); admin hide (EF-303)            |
| Browsing (EF-201–210) | Real home page, event pages, viewer, continue watching, search, phone tab bar                          |
| Admin (EF-301–306)    | People roles/disable, invites, storage and cost view, audit log, security headers, S3 CORS locked down |
| Still open            | Real emails (Resend key), own domain (EF-307), Convex production key, Convex data backups, hover clips |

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
