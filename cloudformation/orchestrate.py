"""Manifest-driven plan/apply entry point for the independent SAM stacks."""

from __future__ import annotations

import argparse
import os
from pathlib import Path
import shutil
import subprocess

from .deploy import hydrate_predecessors, load_context, resolve_parameters, save_context, stack_name
from .manifest import DeploymentManifest, LifecycleStep, StackSpec, load_manifest
from .sam_deploy import build_and_deploy
from .validate import validate_manifest_contract


ALLOWED_HANDLERS = {"build_frontend", "seed_products", "upload_product_images", "publish_frontend"}


def resolve_deployment_region(explicit: str | None) -> str | None:
    """Follow CLI argument, environment, then the selected AWS profile."""
    if explicit:
        return explicit
    for variable in ("AWS_REGION", "AWS_DEFAULT_REGION"):
        value = os.environ.get(variable)
        if value:
            return value

    aws_command = shutil.which("aws")
    if not aws_command:
        return None
    command = [aws_command, "configure", "get", "region"]
    profile = os.environ.get("AWS_PROFILE")
    if profile:
        command.extend(["--profile", profile])
    result = subprocess.run(command, capture_output=True, text=True, check=False)
    return result.stdout.strip() or None


def _run_handler(handler: str, repository_root: Path, context: dict[str, str], region: str | None = None) -> None:
    if handler not in ALLOWED_HANDLERS:
        raise ValueError(f"lifecycle handler is not allow-listed: {handler}")
    lifecycle_region = region or os.environ.get("AWS_REGION") or os.environ.get("AWS_DEFAULT_REGION")
    if handler == "build_frontend":
        process_env = os.environ.copy()
        if lifecycle_region:
            process_env["AWS_REGION"] = lifecycle_region
            process_env["AWS_DEFAULT_REGION"] = lifecycle_region
        process_env["NEXT_STATIC_EXPORT"] = "true"
        process_env["NEXT_PUBLIC_STATIC_EXPORT"] = "true"
        process_env["NEXT_PUBLIC_API_BASE_URL"] = context["CF_OUT_ApiUrl"]
        process_env["NEXT_PUBLIC_IMAGE_CDN_URL"] = context["CF_OUT_ProductImagesCdnUrl"]
        process_env["NEXT_PUBLIC_COGNITO_USER_POOL_ID"] = context["CF_OUT_UserPoolId"]
        process_env["NEXT_PUBLIC_COGNITO_USER_POOL_CLIENT_ID"] = context["CF_OUT_UserPoolClientId"]
        process_env["NEXT_PUBLIC_COGNITO_REGION"] = region or process_env.get("AWS_REGION") or process_env.get("AWS_DEFAULT_REGION", "")
        subprocess.run(["node", "scripts/build-static.mjs"], cwd=repository_root / "website", check=True, env=process_env)
    elif handler == "seed_products":
        table = context.get("CF_OUT_InventoryTableName")
        if not table:
            raise ValueError("InventoryTableName output is required before seeding products")
        process_env = os.environ.copy()
        if lifecycle_region:
            process_env["AWS_REGION"] = lifecycle_region
            process_env["AWS_DEFAULT_REGION"] = lifecycle_region
        process_env["INVENTORY_TABLE"] = table
        process_env["SEED_IF_EMPTY"] = "true"
        subprocess.run(["pnpm", "seed:products"], cwd=repository_root / "website", env=process_env, check=True)
    elif handler == "upload_product_images":
        bucket = context.get("CF_OUT_ProductImagesBucketName")
        if not bucket:
            raise ValueError("ProductImagesBucketName output is required before uploading images")
        process_env = os.environ.copy()
        if lifecycle_region:
            process_env["AWS_REGION"] = lifecycle_region
            process_env["AWS_DEFAULT_REGION"] = lifecycle_region
        process_env["PRODUCT_IMAGE_BUCKET"] = bucket
        subprocess.run(["pnpm", "upload:images"], cwd=repository_root / "website", env=process_env, check=True)
    elif handler == "publish_frontend":
        bucket = context.get("CF_OUT_FrontendBucketName")
        distribution_id = context.get("CF_OUT_FrontendDistributionId")
        if not bucket or not distribution_id:
            raise ValueError("FrontendBucketName and FrontendDistributionId outputs are required before publishing the frontend")
        process_env = os.environ.copy()
        if lifecycle_region:
            process_env["AWS_REGION"] = lifecycle_region
            process_env["AWS_DEFAULT_REGION"] = lifecycle_region
        process_env["FRONTEND_BUCKET"] = bucket
        subprocess.run(["node", "scripts/upload-frontend.mjs"], cwd=repository_root / "website", env=process_env, check=True)
        subprocess.run(
            ["aws", "cloudfront", "create-invalidation", "--distribution-id", distribution_id, "--paths", "/*", "--no-cli-pager"],
            cwd=repository_root,
            check=True,
        )


def _steps_for_boundary(steps: tuple[LifecycleStep, ...], stack_id: str, boundary: str) -> list[LifecycleStep]:
    return [step for step in steps if stack_id in (step.before if boundary == "before" else step.after)]


def _print_plan(manifest: DeploymentManifest, stacks: list[StackSpec], context: dict[str, str]) -> None:
    print(f"manifest: {manifest.path}")
    print("naming: fixed (no environment or release suffixes)")
    print("mode: plan-only (no AWS writes)")
    for stack in stacks:
        parameters = resolve_parameters(stack, context, allow_unresolved=True)
        print(f"- {stack.id}: {stack_name(manifest, stack)}")
        print(f"  template: {stack.template}")
        print(f"  depends_on: {', '.join(stack.depends_on) or '(none)'}")
        for key, value in sorted(parameters.items()):
            print(f"  parameter {key}={value}")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--manifest", default="infra/manifest.yaml")
    parser.add_argument("--context", default=".deployment/context.json")
    parser.add_argument("--stack", default=None, help="plan/apply one stack after predecessor hydration")
    parser.add_argument("--from", dest="from_stack", default=None, help="plan/apply a stack and all downstream stacks")
    parser.add_argument("--apply", action="store_true", help="run SAM build and SAM deploy for selected stacks")
    parser.add_argument("--resolve-s3", action="store_true", help="use SAM-managed artifact storage")
    parser.add_argument("--artifact-bucket", default=None)
    parser.add_argument("--region", default=None)
    args = parser.parse_args(argv)
    if args.stack and args.from_stack:
        parser.error("--stack and --from are mutually exclusive")
    if args.apply and not (args.resolve_s3 or args.artifact_bucket):
        parser.error("--apply requires --resolve-s3 or --artifact-bucket")

    deployment_region = resolve_deployment_region(args.region) if args.apply else args.region

    manifest = load_manifest(args.manifest)
    contract_errors = validate_manifest_contract(manifest)
    if contract_errors:
        for error in contract_errors:
            print(f"ERROR: {error}")
        return 1

    context_path = Path(args.context)
    context = load_context(context_path)
    stacks = manifest.select(stack_id=args.stack, from_stack=args.from_stack)
    if not args.apply:
        _print_plan(manifest, stacks, context)
        return 0

    repository_root = manifest.path.parent.parent
    ran_steps: set[str] = set()
    for stack in stacks:
        context = hydrate_predecessors(manifest, stack, context)
        for step in _steps_for_boundary(manifest.steps, stack.id, "before"):
            if step.id not in ran_steps:
                _run_handler(step.handler, repository_root, context, deployment_region)
                ran_steps.add(step.id)
        parameters = resolve_parameters(stack, context)
        context = build_and_deploy(
            manifest,
            stack,
            parameters,
            context_path,
            resolve_s3=args.resolve_s3,
            artifact_bucket=args.artifact_bucket,
            region=deployment_region,
        )
        for step in _steps_for_boundary(manifest.steps, stack.id, "after"):
            if step.id not in ran_steps:
                _run_handler(step.handler, repository_root, context, deployment_region)
                ran_steps.add(step.id)
        save_context(context_path, context)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
