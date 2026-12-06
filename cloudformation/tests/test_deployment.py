from pathlib import Path
import unittest

from cloudformation.deploy import resolve_parameters
from cloudformation.manifest import load_manifest
from cloudformation.sam_deploy import build_sam_deploy_command
from cloudformation.validate import validate_manifest_contract


ROOT = Path(__file__).resolve().parents[2]


class DeploymentPlannerTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.manifest = load_manifest(ROOT / "infra/manifest.yaml")

    def test_manifest_order_and_target_selection(self):
        self.assertEqual([stack.id for stack in self.manifest.ordered_stacks()], ["data", "auth", "media", "events", "api", "frontend"])
        self.assertEqual([stack.id for stack in self.manifest.select(stack_id="api")], ["api"])
        self.assertEqual([stack.id for stack in self.manifest.select(from_stack="events")], ["events", "api", "frontend"])

    def test_manifest_configs_match_template_parameters(self):
        self.assertEqual(validate_manifest_contract(self.manifest), [])

    def test_api_parameters_resolve_from_predecessor_outputs(self):
        api = self.manifest.stack_by_id["api"]
        context = {
            "LOG_RETENTION_DAYS": "14",
            "CF_OUT_CustomersTableName": "customers-table",
            "CF_OUT_InventoryTableName": "inventory-table",
            "CF_OUT_OrdersTableName": "orders-table",
            "CF_OUT_UserPoolIssuer": "https://issuer.example",
            "CF_OUT_UserPoolClientId": "client-id",
            "CF_OUT_DemoResetAdminGroup": "DemoResetAdmins",
            "CF_OUT_OrderEventsTopicArn": "arn:aws:sns:us-east-1:123456789012:events",
            "CF_OUT_InventoryFinalizerQueueArn": "arn:aws:sqs:us-east-1:123456789012:queue",
            "CF_OUT_InventoryFinalizerQueueUrl": "https://sqs.us-east-1.amazonaws.com/123456789012/queue",
            "CF_OUT_InventoryFinalizerDlqArn": "arn:aws:sqs:us-east-1:123456789012:dlq",
            "CF_OUT_InventoryFinalizerDlqUrl": "https://sqs.us-east-1.amazonaws.com/123456789012/dlq",
        }
        parameters = resolve_parameters(api, context)
        self.assertEqual(parameters["OrdersTableName"], "orders-table")
        self.assertEqual(parameters["LogRetentionInDays"], "14")

    def test_sam_deploy_command_is_the_only_write_command(self):
        command = build_sam_deploy_command(
            "sam",
            Path(".aws-sam/build/api/template.yaml"),
            "hollybrook-tree-farm-api",
            {"LogRetentionInDays": "14"},
            resolve_s3=True,
            region="us-east-1",
        )
        self.assertEqual(command[0:2], ["sam", "deploy"])
        self.assertIn("--resolve-s3", command)
        self.assertIn("LogRetentionInDays=14", command)
        self.assertNotIn("aws", command)

        with self.assertRaises(ValueError):
            build_sam_deploy_command(
                "sam",
                Path("template.yaml"),
                "stack",
                {},
                resolve_s3=True,
                artifact_bucket="bucket",
            )


if __name__ == "__main__":
    unittest.main()
