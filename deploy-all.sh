#!/usr/bin/env bash
# Portable entry point for the manifest-driven, SAM-only deployment orchestrator.
# It relies on the AWS SDK/CLI provider chain for credentials and region settings.
set -euo pipefail

python3 -m cloudformation.orchestrate "$@"
