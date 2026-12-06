"""Read-only manifest and stack-configuration contract checks."""

from __future__ import annotations

from pathlib import Path
from typing import Any

import yaml

from .manifest import DeploymentManifest


class CloudFormationLoader(yaml.SafeLoader):
    pass


def _unknown_tag(loader: CloudFormationLoader, node: yaml.Node) -> Any:
    if isinstance(node, yaml.ScalarNode):
        return loader.construct_scalar(node)
    if isinstance(node, yaml.SequenceNode):
        return loader.construct_sequence(node)
    return loader.construct_mapping(node)


for tag in ("Ref", "GetAtt", "Sub", "Join", "Select", "Split", "GetAZs", "If", "Equals", "FindInMap", "ImportValue"):
    CloudFormationLoader.add_constructor(f"!{tag}", _unknown_tag)


def _template_parameters(path: Path) -> set[str]:
    raw = yaml.load(path.read_text(encoding="utf-8"), Loader=CloudFormationLoader)
    parameters = raw.get("Parameters", {}) if isinstance(raw, dict) else {}
    return set(parameters) if isinstance(parameters, dict) else set()


def _config_parameters(path: Path) -> set[str]:
    raw = yaml.safe_load(path.read_text(encoding="utf-8"))
    parameters = raw.get("parameters", {}) if isinstance(raw, dict) else {}
    return set(parameters) if isinstance(parameters, dict) else set()


def validate_manifest_contract(manifest: DeploymentManifest) -> list[str]:
    errors: list[str] = []
    for stack in manifest.stacks:
        template_parameters = _template_parameters(stack.template)
        config_parameters = _config_parameters(stack.config)
        missing = sorted(template_parameters - config_parameters)
        unknown = sorted(config_parameters - template_parameters)
        if missing:
            errors.append(f"{stack.id}: missing configuration parameters: {', '.join(missing)}")
        if unknown:
            errors.append(f"{stack.id}: unknown configuration parameters: {', '.join(unknown)}")
    return errors
