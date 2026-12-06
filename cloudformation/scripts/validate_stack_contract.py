#!/usr/bin/env python3
"""Validate the manifest's templates and parameter configuration."""

from __future__ import annotations

import argparse

from cloudformation.manifest import load_manifest
from cloudformation.validate import validate_manifest_contract


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--manifest", default="infra/manifest.yaml")
    args = parser.parse_args()
    manifest = load_manifest(args.manifest)
    errors = validate_manifest_contract(manifest)
    if errors:
        for error in errors:
            print(f"ERROR: {error}")
        return 1
    print(f"Stack contract validation passed: {manifest.path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
