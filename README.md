# Hollybrook Tree Farm

Hollybrook Tree Farm is a fictional Christmas-tree storefront. Customers can
browse trees, review product details, save a cart, sign in, place an order, and
receive an order confirmation.

## Product walkthrough

### 1. Sign in

Customers sign in with a staff-provisioned account.

![Sign-in dialog](images/01-sign-in.png)

### 2. Browse the catalog

The storefront shows available trees, prices, sizes, availability, and product
images.

![Desktop storefront](images/02-homepage-desktop.png)

![Mobile catalog](images/03-catalog-mobile.png)

### 3. Review a product

The product page includes the tree image, height, price, description,
availability, and quantity controls.

![Fraser Fir product detail](images/04-product-detail.png)

### 4. Review the cart

The cart shows selected trees, quantities, line totals, and the merchandise
subtotal.

![Authenticated cart](images/05-cart.png)

### 5. Confirm checkout

Checkout reviews the order before submission. Prices and inventory are
validated by the backend.

![Checkout review](images/06-checkout.png)

### 6. Receive confirmation

Successful orders return a stable order number and confirmation summary.

![Order confirmation](images/07-order-confirmation.png)

## Architecture

![Hollybrook Tree Farm AWS architecture](images/architecture.png)

Authenticated customers use the CloudFront-hosted storefront, which calls the
API Gateway HTTP API with a Cognito JWT. During checkout, the
`hollybrook-order-api` Lambda synchronously invokes the Inventory API Lambda to
reserve or release inventory, writes the order record to DynamoDB, and then
publishes an `OrderPlaced` event to SNS. Browsing, cart, and profile requests
do not publish this event.

The event is sent after the order has been persisted so the downstream workflow
has the order and reservation identifiers it needs. SNS delivers it to the SQS
inventory-finalizer queue, which triggers the finalizer Lambda to commit the
existing reservation without subtracting inventory a second time. SQS retries
failed deliveries and moves repeatedly failing messages to the dead-letter
queue.

### DynamoDB

Separate DynamoDB tables model the data ownership boundaries that would exist
if these domains were implemented as independent microservices. The customer,
inventory, and order services each own their table rather than sharing a single
table. This simulates service-level data ownership and allows each service to
control its own persistence boundary.

| Table / index                | Partition key                       | Sort key     | How the keys are used                                                                                                                                                            |
| ---------------------------- | ----------------------------------- | ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `hollybrook-customers`       | `customerId` — Cognito user's `sub` | `entityType` | Groups each customer's records. `PROFILE` and `CART` distinguish records, such as `(customer-123, PROFILE)` and `(customer-123, CART)`.                                          |
| `hollybrook-inventory`       | `inventoryKey`                      | None         | Uniquely identifies each item using prefixes such as `PRODUCT#fraser-fir-6` and `RESERVATION#RSV-123`. Products and reservations share the table but use different key prefixes. |
| `hollybrook-orders`          | `customerId`                        | `orderId`    | Groups orders by customer and uniquely identifies each order, such as `(customer-123, ORD-001)`. Both keys are used when updating an order.                                      |
| `IdempotencyIndex` on orders | `idempotencyKey`                    | `customerId` | Provides a second lookup path. Before creating an order, the application checks this index to detect a repeated checkout request and prevent duplicate orders.                   |

## Design Considerations

### Assumptions and limitations

- The retailer is a small, seasonal business operating in one AWS region. The
  catalog and product images are fictional, seeded assessment data rather than
  an integration with a live product or inventory system.
- Customer accounts are provisioned by an operator in Cognito. Public
  registration, payment, tax, shipping, fulfillment, customer notifications,
  and administrative workflows are outside this prototype.
- Checkout reserves inventory, persists an order, and publishes an
  `OrderPlaced` event. If SNS publication fails, the order remains stored with
  a pending event status for diagnosis; this implementation has no durable
  outbox or automatic publisher retry.
- The `/reset` route is a demo-only maintenance feature protected by the
  `DemoResetAdmins` Cognito group. It is not an operational data-management
  workflow.
- Taxes and shipping costs were deliberately left out of the POC
- In a real implementation, we would use Route 53 for a domain name and AWS WAF for a firewall
- The newer way of doing APIs with Lambda is [AWS Lambda Web Functions](https://docs.aws.amazon.com/lambda/latest/dg/web-functions.html). This would allow developers comfortable with standard frameworks like Node/Express to deploy Lambda.
- Currently there is no method for a returning customer to track orders or view previous orders.

### AWS tradeoffs

The design uses managed, serverless services so a seasonal retailer does not
need to operate servers that sit idle outside the selling season. S3 and
CloudFront host the storefront and product images, API Gateway and Lambda run
requests on demand, DynamoDB provides conditional inventory writes, Cognito
handles customer identity, and SNS/SQS provide asynchronous delivery with
redrive handling. This keeps infrastructure operations and idle cost low while
still allowing the application to handle seasonal traffic.

The tradeoff is a larger number of AWS services, IAM policies, and deployment
boundaries than a single application server would require. DynamoDB favors the
simple key-based catalog, customer, order, and reservation access patterns but
does not provide relational reporting. SNS/SQS separates order placement from
reservation finalization and supports delivery retries and a dead-letter queue,
but introduces eventual consistency and partial-failure cases.

The independent SAM stacks and JSON deployment context avoid CloudFormation export/import
coupling and support targeted deployments, at the cost of maintaining a small
deployment orchestrator.

## Prerequisites

- Node.js 20+
- pnpm 12+
- Python 3.11+ with PyYAML
- AWS SAM CLI
- The `NoTurningBack` AWS profile configured for `us-east-1`
- AWS permissions for SAM/CloudFormation, Cognito, DynamoDB, Lambda, API
  Gateway, SNS, SQS, S3, CloudFront, IAM, and CloudWatch

## Deploy to AWS

Run the following command from the repository root. The orchestrator uses the
AWS default provider chain for credentials and resolves the region from the
environment or the selected profile.

```bash
AWS_PROFILE=<YOUR_PROFILE_NAME> ./deploy-all.sh --apply --resolve-s3
```

`deploy-all.sh` deploys the six SAM stacks in dependency order: data,
authentication, media, events, API, and frontend. It also seeds an empty
inventory table, builds the static frontend, uploads product images, publishes
frontend assets, and invalidates CloudFront.

## AI Usage

Vercel’s v0 was used to create the initial web page. The prompt used with v0 is
available in [`v0_prompt.txt`](v0_prompt.txt). The generated page was
downloaded from the v0 site and used as the web implementation starting point.

Codex was used with a personally designed deployment skill to implement the
AWS deployment pattern and the `deploy-all.sh` workflow.

All application code and image assets were AI-generated, while the final
technical direction was independently selected and reviewed.

Changes from the initial [AI Suggested Plan](INITIAL_PHASED_PLAN.md)

- I kept and extended the v0 storefront, expanded the initial two-table
  synchronous MVP into Customers, Orders, and Inventory domains, and added
  Cognito ownership, conditional inventory reservation, idempotency, SNS/SQS
  event handoff, private S3/CloudFront assets, and the manifest-driven SAM
  deployment pattern.
- I rejected or deferred payment, tax, shipping, fulfillment, public
  registration, and administrative workflows because they were outside the
  assignment and would add unnecessary scope, cost, and operational
  complexity.
- I changed the initial plan's recommendation to defer authentication,
  persistent customer state, inventory reservation, eventing, generated
  imagery, multi-stack deployment, and live deployment because the proposed
  design required a deployed, demonstrable AWS workflow.
