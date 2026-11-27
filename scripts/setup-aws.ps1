# Sets up AWS CLI login and the AWS Agent Toolkit for Eventflix on Windows (PowerShell).
# Follows https://github.com/aws/agent-toolkit-for-aws/blob/main/setup-instructions/setup.md
# Usage: .\scripts\setup-aws.ps1 [-Profile eventflix]
param([string]$Profile = "eventflix")
$ErrorActionPreference = "Stop"
$Region = "us-east-2"
$ToolkitRegion = "us-east-1"

Write-Host "==> Profile: $Profile  Region: $Region"
if (-not (Get-Command uv -ErrorAction SilentlyContinue)) { irm https://astral.sh/uv/install.ps1 | iex }
if (-not (Get-Command aws -ErrorAction SilentlyContinue)) { irm 'https://awscli.amazonaws.com/v2/install.ps1' | iex }
aws --version

aws configure set region $Region --profile $Profile
aws login --region $Region --profile $Profile
aws sts get-caller-identity --profile $Profile

aws configure agent-toolkit --yes --region $ToolkitRegion --profile $Profile
Write-Host "`nAdd to the aws-mcp entry of each changed MCP config file:`n  `"env`": { `"AWS_MCP_PROXY_PROFILES`": `"$Profile`" }"

aws agent-toolkit list-available-skills --region $ToolkitRegion --profile $Profile
Write-Host "`nDone. Restart your AI coding tool and open this folder."
