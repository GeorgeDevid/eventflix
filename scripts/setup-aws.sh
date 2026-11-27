#!/usr/bin/env bash
# Sets up AWS CLI login and the AWS Agent Toolkit for Eventflix on macOS/Linux.
# Follows https://github.com/aws/agent-toolkit-for-aws/blob/main/setup-instructions/setup.md
# Usage: ./scripts/setup-aws.sh [profile]   (default profile: eventflix)
set -euo pipefail

PROFILE="${1:-eventflix}"
REGION="us-east-2"          # your AWS project Region
TOOLKIT_REGION="us-east-1"  # the Agent Toolkit is only available here

echo "==> Profile: $PROFILE  Region: $REGION"
echo "    Credentials last 12 hours and renew for up to 90 days without a browser sign-in."

# Prerequisites
command -v curl >/dev/null || { echo "curl is required"; exit 1; }
if ! command -v uv >/dev/null; then
  echo "==> Installing uv"
  curl -LsSf https://astral.sh/uv/install.sh | sh
  export PATH="$HOME/.local/bin:$PATH"
fi
curl -sSfI https://awscli.amazonaws.com >/dev/null || { echo "Cannot reach https://awscli.amazonaws.com"; exit 1; }

# 2. AWS CLI
if ! command -v aws >/dev/null; then
  echo "==> Installing AWS CLI"
  curl -fsSL 'https://awscli.amazonaws.com/v2/install.sh' | bash
  export PATH="$HOME/.local/bin:$PATH"
  SHELL_RC="$HOME/.bashrc"
  [ "$(basename "${SHELL:-bash}")" = "zsh" ] && SHELL_RC="$HOME/.zshrc"
  echo 'export PATH="$HOME/.local/bin:$PATH"' >> "$SHELL_RC"
fi
aws --version

# 3. Sign in (a browser window opens — finish there)
aws configure set region "$REGION" --profile "$PROFILE"
aws login --region "$REGION" --profile "$PROFILE"

# 4. Verify access
aws sts get-caller-identity --profile "$PROFILE"

# 5. Agent Toolkit (interactive wizard — answer its prompts)
aws configure agent-toolkit --yes --region "$TOOLKIT_REGION" --profile "$PROFILE"
cat <<MSG

==> In every MCP config file the wizard changed, add this inside the "aws-mcp" entry
    (leave command, args, timeout and transport as they are):

    "env": { "AWS_MCP_PROXY_PROFILES": "$PROFILE" }

    This repo's .mcp.json already has it for Claude Code.
MSG

# 6. Verify the toolkit
aws agent-toolkit list-available-skills --region "$TOOLKIT_REGION" --profile "$PROFILE"

echo
echo "Done. Restart your AI coding tool and open this folder."
echo "To add another account later: aws login --profile <name>, add it to AWS_MCP_PROXY_PROFILES (space-separated), restart the tool."
