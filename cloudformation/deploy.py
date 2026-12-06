"""Planning and deployment-context helpers; no CloudFormation writes live here."""

from __future__ import annotations

from pathlib import Path
import json
import os
import re
import subprocess
from typing import Any

import yaml

from .manifest import DeploymentManifest, StackSpec


PLACEHOLDER = re.compile(r"^\$\{([A-Za-z0-9_]+)(?::-(.*))?\}$")


def load_context(path: str | Path) -> dict[str, str]:
    context_path = Path(path)
    if not context_path.exists():
        return {}
    value = json.loads(context_path.read_text(encoding="utf-8"))
    if not isinstance(value, dict) or not all(isinstance(key, str) and isinstance(item, str) for key, item in value.items()):
        raise ValueError(f"deployment context must be a JSON object of strings: {context_path}")
    return value


def save_context(path: str | Path, context: dict[str, str]) -> None:
    context_path = Path(path)
    context_path.parent.mkdir(parents=True, exist_ok=True)
    context_path.write_text(json.dumps(dict(sorted(context.items())), indent=2) + "\n", encoding="utf-8")


def resolve_value(value: Any, context: dict[str, str], *, allow_unresolved: bool = False) -> str:
    if isinstance(value, (int, float)):
        return str(value)
    if not isinstance(value, str):
        raise ValueError(f"configuration values must be scalar strings: {value!r}")
    match = PLACEHOLDER.fullmatch(value)
    if not match:
        return value
    key, default = match.groups()
    resolved = context.get(key) or os.environ.get(key)
    if resolved is not None:
        return resolved
    if default is not None:
        return default
    if allow_unresolved:
        return value
    raise ValueError(f"unresolved deployment value: {key}")


def resolve_parameters(stack: StackSpec, context: dict[str, str], *, allow_unresolved: bool = False) -> dict[str, str]:
    raw = yaml.safe_load(stack.config.read_text(encoding="utf-8"))
    if not isinstance(raw, dict) or not isinstance(raw.get("parameters"), dict):
        raise ValueError(f"configuration must contain a parameters mapping: {stack.config}")
    return {
        str(key): resolve_value(value, context, allow_unresolved=allow_unresolved)
        for key, value in raw["parameters"].items()
    }


def stack_name(manifest: DeploymentManifest, stack: StackSpec) -> str:
    return manifest.stack_name_pattern.format(name=manifest.name, id=stack.id)


def _outputs_from_describe(payload: dict[str, Any]) -> dict[str, str]:
    stacks = payload.get("Stacks")
    if not isinstance(stacks, list) or not stacks:
        return {}
    outputs = stacks[0].get("Outputs", [])
    return {
        f"CF_OUT_{item['OutputKey']}": str(item["OutputValue"])
        for item in outputs
        if isinstance(item, dict) and isinstance(item.get("OutputKey"), str) and "OutputValue" in item
    }


def hydrate_stack_outputs(stack_name_value: str, context: dict[str, str]) -> dict[str, str]:
    """Read ordinary CloudFormation outputs for retry/targeted deployment."""
    result = subprocess.run(
        ["aws", "cloudformation", "describe-stacks", "--stack-name", stack_name_value, "--output", "json"],
        check=False,
        capture_output=True,
        text=True,
    )
    if result.returncode != 0:
        return context
    context.update(_outputs_from_describe(json.loads(result.stdout)))
    return context


def hydrate_predecessors(
    manifest: DeploymentManifest,
    target: StackSpec,
    context: dict[str, str],
) -> dict[str, str]:
    completed = {stack.id: stack for stack in manifest.ordered_stacks()}
    pending = list(target.depends_on)
    visited: set[str] = set()
    while pending:
        predecessor_id = pending.pop()
        if predecessor_id in visited:
            continue
        visited.add(predecessor_id)
        predecessor = completed[predecessor_id]
        hydrate_stack_outputs(stack_name(manifest, predecessor), context)
        pending.extend(predecessor.depends_on)
    return context
