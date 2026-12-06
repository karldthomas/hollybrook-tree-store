"""Manifest loading and dependency validation for Hollybrook SAM stacks."""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path
import re
from typing import Any

import yaml


IDENTIFIER = re.compile(r"^[a-z][a-z0-9-]{0,63}$")


@dataclass(frozen=True)
class StackSpec:
    id: str
    template: Path
    config: Path
    depends_on: tuple[str, ...]


@dataclass(frozen=True)
class LifecycleStep:
    id: str
    handler: str
    before: tuple[str, ...]
    after: tuple[str, ...]


@dataclass(frozen=True)
class DeploymentManifest:
    path: Path
    version: int
    name: str
    stack_name_pattern: str
    stacks: tuple[StackSpec, ...]
    steps: tuple[LifecycleStep, ...]

    @property
    def stack_by_id(self) -> dict[str, StackSpec]:
        return {stack.id: stack for stack in self.stacks}

    def ordered_stacks(self) -> list[StackSpec]:
        stacks = self.stack_by_id
        order = {stack.id: index for index, stack in enumerate(self.stacks)}
        remaining = {stack.id: set(stack.depends_on) for stack in self.stacks}
        result: list[StackSpec] = []
        while remaining:
            ready = sorted((stack_id for stack_id, deps in remaining.items() if not deps), key=order.__getitem__)
            if not ready:
                raise ValueError("stack dependency graph contains a cycle")
            for stack_id in ready:
                result.append(stacks[stack_id])
                del remaining[stack_id]
            for deps in remaining.values():
                deps.difference_update(ready)
        return result

    def select(self, stack_id: str | None = None, from_stack: str | None = None) -> list[StackSpec]:
        ordered = self.ordered_stacks()
        if stack_id:
            selected = next((stack for stack in ordered if stack.id == stack_id), None)
            if selected is None:
                raise ValueError(f"unknown stack: {stack_id}")
            return [selected]
        if from_stack:
            known = {stack.id for stack in self.stacks}
            if from_stack not in known:
                raise ValueError(f"unknown stack: {from_stack}")
            downstream = {from_stack}
            changed = True
            while changed:
                changed = False
                for stack in self.stacks:
                    if stack.id not in downstream and any(dependency in downstream for dependency in stack.depends_on):
                        downstream.add(stack.id)
                        changed = True
            return [stack for stack in ordered if stack.id in downstream]
        return ordered


def _tuple(value: Any, field: str) -> tuple[str, ...]:
    if value is None:
        return ()
    if not isinstance(value, list) or not all(isinstance(item, str) for item in value):
        raise ValueError(f"{field} must be a list of strings")
    return tuple(value)


def _relative_path(manifest_path: Path, value: Any, field: str) -> Path:
    if not isinstance(value, str) or not value:
        raise ValueError(f"{field} must be a non-empty relative path")
    path = (manifest_path.parent / value).resolve()
    try:
        path.relative_to(manifest_path.parent.resolve())
    except ValueError as error:
        raise ValueError(f"{field} escapes the manifest directory: {value}") from error
    if not path.is_file():
        raise ValueError(f"{field} does not exist: {value}")
    return path


def load_manifest(path: str | Path) -> DeploymentManifest:
    manifest_path = Path(path).resolve()
    raw = yaml.safe_load(manifest_path.read_text(encoding="utf-8"))
    if not isinstance(raw, dict) or raw.get("version") != 1:
        raise ValueError("manifest version must be 1")
    name = raw.get("name")
    pattern = raw.get("stack_name_pattern")
    if not isinstance(name, str) or not IDENTIFIER.fullmatch(name):
        raise ValueError("manifest name is not identifier-safe")
    if not isinstance(pattern, str) or "{name}" not in pattern or "{id}" not in pattern or "{environment}" in pattern:
        raise ValueError("stack_name_pattern must contain {name} and {id}, and must not contain {environment}")

    raw_stacks = raw.get("stacks")
    if not isinstance(raw_stacks, list) or not raw_stacks:
        raise ValueError("manifest must declare at least one stack")
    stacks: list[StackSpec] = []
    seen: set[str] = set()
    for index, raw_stack in enumerate(raw_stacks):
        if not isinstance(raw_stack, dict):
            raise ValueError(f"stacks[{index}] must be an object")
        stack_id = raw_stack.get("id")
        if not isinstance(stack_id, str) or not IDENTIFIER.fullmatch(stack_id) or stack_id in seen:
            raise ValueError(f"invalid or duplicate stack id: {stack_id}")
        seen.add(stack_id)
        template = _relative_path(manifest_path, raw_stack.get("template"), f"stacks[{index}].template")
        config_value = raw_stack.get("config", f"config/{stack_id}.yaml")
        config = _relative_path(manifest_path, config_value, f"stacks[{index}].config")
        stacks.append(StackSpec(stack_id, template, config, _tuple(raw_stack.get("depends_on"), f"stacks[{index}].depends_on")))

    stack_ids = {stack.id for stack in stacks}
    for stack in stacks:
        unknown = set(stack.depends_on) - stack_ids
        if unknown:
            raise ValueError(f"stack {stack.id} depends on unknown stack(s): {sorted(unknown)}")

    raw_steps = raw.get("steps", [])
    if not isinstance(raw_steps, list):
        raise ValueError("steps must be a list")
    steps: list[LifecycleStep] = []
    step_ids: set[str] = set()
    for index, raw_step in enumerate(raw_steps):
        if not isinstance(raw_step, dict):
            raise ValueError(f"steps[{index}] must be an object")
        step_id = raw_step.get("id")
        handler = raw_step.get("handler")
        if not isinstance(step_id, str) or not IDENTIFIER.fullmatch(step_id) or step_id in step_ids:
            raise ValueError(f"invalid or duplicate lifecycle id: {step_id}")
        if not isinstance(handler, str) or not handler:
            raise ValueError(f"steps[{index}].handler must be a string")
        step_ids.add(step_id)
        before = _tuple(raw_step.get("before"), f"steps[{index}].before")
        after = _tuple(raw_step.get("after"), f"steps[{index}].after")
        if not set(before + after) <= stack_ids:
            raise ValueError(f"lifecycle step {step_id} references an unknown stack")
        steps.append(LifecycleStep(step_id, handler, before, after))

    manifest = DeploymentManifest(manifest_path, 1, name, pattern, tuple(stacks), tuple(steps))
    manifest.ordered_stacks()
    return manifest
