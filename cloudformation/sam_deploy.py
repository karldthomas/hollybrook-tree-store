"""The only repository-local stack-write adapter: SAM build followed by SAM deploy."""

from __future__ import annotations

from pathlib import Path
import json
import os
import shutil
import subprocess

from .deploy import load_context, save_context, stack_name
from .manifest import DeploymentManifest, StackSpec


def _run(command: list[str], *, cwd: Path, env: dict[str, str] | None = None) -> None:
    print("+", " ".join(command))
    subprocess.run(command, cwd=cwd, check=True, env=env)


def _output_context(stack_name_value: str) -> dict[str, str]:
    result = subprocess.run(
        ["aws", "cloudformation", "describe-stacks", "--stack-name", stack_name_value, "--output", "json"],
        check=True,
        capture_output=True,
        text=True,
    )
    payload = json.loads(result.stdout)
    stacks = payload.get("Stacks", [])
    outputs = stacks[0].get("Outputs", []) if stacks else []
    return {
        f"CF_OUT_{item['OutputKey']}": str(item["OutputValue"])
        for item in outputs
        if isinstance(item, dict) and isinstance(item.get("OutputKey"), str) and "OutputValue" in item
    }


def _stage_lambda_source(stack: StackSpec, repository_root: Path) -> Path:
    """Stage only the backend and importable shared code needed by Lambda."""
    template_text = stack.template.read_text(encoding="utf-8")
    if "CodeUri:" not in template_text:
        return stack.template

    staging_root = repository_root / ".aws-sam" / "staging" / stack.id
    source_root = staging_root / "source"
    if staging_root.exists():
        shutil.rmtree(staging_root)
    source_root.mkdir(parents=True)
    for relative in ("backend", "lib"):
        shutil.copytree(repository_root / "website" / relative, source_root / relative)
    for relative in ("package.json", "pnpm-lock.yaml", "tsconfig.json"):
        shutil.copy2(repository_root / "website" / relative, source_root / relative)

    staged_template = staging_root / "template.yaml"
    staged_template.write_text(template_text.replace("CodeUri: ../../website/", "CodeUri: source/"), encoding="utf-8")
    return staged_template


def build_sam_deploy_command(
    sam_command: str,
    built_template: Path,
    stable_name: str,
    parameters: dict[str, str],
    *,
    resolve_s3: bool,
    artifact_bucket: str | None = None,
    artifact_prefix: str | None = None,
    region: str | None = None,
) -> list[str]:
    """Build the sole stack-write command without invoking a process."""
    deploy_command = [
        sam_command,
        "deploy",
        "--template-file",
        str(built_template),
        "--stack-name",
        stable_name,
        "--capabilities",
        "CAPABILITY_IAM",
        "CAPABILITY_NAMED_IAM",
        "--no-confirm-changeset",
        "--no-fail-on-empty-changeset",
    ]
    if artifact_bucket and resolve_s3:
        raise ValueError("choose either --artifact-bucket or --resolve-s3, not both")
    if artifact_bucket:
        deploy_command.extend(["--s3-bucket", artifact_bucket])
        if artifact_prefix:
            deploy_command.extend(["--s3-prefix", artifact_prefix])
    elif resolve_s3:
        deploy_command.append("--resolve-s3")
    else:
        raise ValueError("an artifact bucket or --resolve-s3 is required")
    if region:
        deploy_command.extend(["--region", region])
    if parameters:
        overrides = [f"{key}={value}" for key, value in sorted(parameters.items())]
        deploy_command.extend(["--parameter-overrides", *overrides])
    return deploy_command


def build_and_deploy(
    manifest: DeploymentManifest,
    stack: StackSpec,
    parameters: dict[str, str],
    context_path: Path,
    *,
    resolve_s3: bool,
    artifact_bucket: str | None = None,
    region: str | None = None,
) -> dict[str, str]:
    repository_root = manifest.path.parent.parent
    stable_name = stack_name(manifest, stack)
    build_root = repository_root / ".aws-sam" / "build" / stack.id
    cache_root = repository_root / ".aws-sam" / "cache"
    build_root.mkdir(parents=True, exist_ok=True)
    cache_root.mkdir(parents=True, exist_ok=True)

    sam_command = shutil.which("sam") or "sam"
    template_for_build = _stage_lambda_source(stack, repository_root)
    build_command = [
        sam_command,
        "build",
        "--template-file",
        str(template_for_build),
        "--build-dir",
        str(build_root),
        "--cache-dir",
        str(cache_root),
        "--cached",
    ]
    process_env = os.environ.copy()
    process_env.setdefault("NPM_CONFIG_CACHE", str(repository_root / ".aws-sam" / "npm-cache"))
    _run(build_command, cwd=repository_root, env=process_env)
    built_template = build_root / "template.yaml"
    if not built_template.is_file():
        raise RuntimeError(f"SAM build did not produce {built_template}")

    deploy_command = build_sam_deploy_command(
        sam_command,
        built_template,
        stable_name,
        parameters,
        resolve_s3=resolve_s3,
        artifact_bucket=artifact_bucket,
        artifact_prefix=stack.id,
        region=region,
    )
    _run(deploy_command, cwd=repository_root)

    context = load_context(context_path)
    context.update(_output_context(stable_name))
    save_context(context_path, context)
    return context
