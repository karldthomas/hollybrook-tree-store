# Initial Phased Plan: Christmas Tree Ecommerce Assessment

Source: `Technical Assessment Assignment 2.pdf`

## Objective

Build a small, AWS-oriented ecommerce prototype for a seasonal Christmas tree
retailer. Within the 60-minute assessment, demonstrate sound prioritization,
clean implementation, cost-conscious AWS choices, and a clear path from
prototype to production.

The assessment MVP must let a customer:

1. Browse available Christmas trees.
2. View product details.
3. Submit an order and receive an order confirmation.

Payment, authentication, inventory synchronization, and administration are
explicitly deferred.

## Working assumptions

- The retailer operates in one region and has a small, mostly read-heavy
  catalog.
- Product data is seeded sample data for the assessment; it is not maintained
  by an external inventory system.
- An order submission records an order request only. It does not charge a
  payment method or guarantee inventory availability.
- Browsing is public. The prototype does not require customer accounts.
- Deployment is optional, so local execution and infrastructure definitions
  are both first-class deliverables.
- The initial implementation should avoid introducing services that do not
  support the three required customer journeys.

## Proposed architecture

```text
Customer browser
    |
    v
Amazon S3 + CloudFront       Static frontend: catalog, details, order form
    |
    v
Amazon API Gateway HTTP API
    |
    v
AWS Lambda                   Catalog and order API
    |
    +--> DynamoDB Products    Product catalog and availability fields
    |
    +--> DynamoDB Orders      Submitted order records and status
    |
    v
CloudWatch                   Logs, errors, and basic operational signals
```

### Why these choices

- **S3 + CloudFront:** inexpensive, simple hosting for a static seasonal
  storefront with a path to caching and CDN delivery.
- **API Gateway + Lambda:** low operational overhead and cost aligned with a
  small, bursty seasonal workload.
- **DynamoDB:** simple key-value/document access fits product reads and order
  writes without managing a relational database. Use on-demand capacity for
  the prototype.
- **CloudWatch:** provides the minimum useful visibility for API errors and
  Lambda behavior.
- **No Cognito initially:** authentication is out of scope. Add it when
  accounts, order history, or staff functions are introduced.
- **No RDS initially:** relational capabilities are not needed for the narrow
  MVP and would add operational cost and setup time.
- **No SQS/EventBridge initially:** the first version can synchronously record
  an order. Add an event boundary when fulfillment, notifications, or payment
  processing are introduced.

## Assessment phases: 60-minute timebox

### Phase 0 — Confirm scope and skeleton (5 minutes)

- Write the assumptions above into the README.
- Define the two core resources: `Products` and `Orders`.
- Create the frontend, backend, infrastructure, and test directories.
- Record the API contract before implementing handlers.

**Exit condition:** the solution shape and deliberately deferred features are
clear enough to implement without revisiting scope.

### Phase 1 — Define data and API contracts (10 minutes)

Define the smallest useful contracts:

- `GET /products` — list available products.
- `GET /products/{productId}` — return one product or `404`.
- `POST /orders` — validate and persist an order request.

Suggested product fields:

```text
productId, name, description, height, price, imageUrl, available
```

Suggested order fields:

```text
orderId, items, customerName, customerEmail, total, status, createdAt
```

Validation should reject missing fields, invalid quantities, unknown product
IDs, and malformed email addresses. The server must calculate the total from
catalog prices rather than trusting a client-supplied total.

**Exit condition:** request/response examples and persistence fields are
documented, including error responses.

### Phase 2 — Implement the backend (20 minutes)

- Seed a small catalog of synthetic trees.
- Implement catalog list and detail reads.
- Implement order validation and persistence.
- Return a stable `orderId` and confirmation response.
- Add a lightweight idempotency mechanism, such as an optional client request
  token, to reduce accidental duplicate submissions.
- Add structured logs for request outcome, order ID, and validation failures;
  do not log unnecessary customer data.
- Add unit tests for successful reads, missing products, invalid orders, and a
  successful order write.

**Exit condition:** the three customer journeys work against a local or
in-memory repository, with a clean seam for DynamoDB.

### Phase 3 — Implement the storefront (15 minutes)

- Build one simple page for the product list.
- Add a product detail view or expandable detail state.
- Add a minimal order form with clear validation errors.
- Display the returned confirmation and order ID.
- Keep styling intentionally simple; prioritize usable states and readable
  error handling over visual polish.

**Exit condition:** a reviewer can discover a product, inspect it, submit an
order, and understand the result without developer assistance.

### Phase 4 — Add AWS infrastructure definitions (5 minutes)

Provide a small SAM or CloudFormation template for:

- S3/CloudFront frontend hosting, if time permits;
- API Gateway and Lambda;
- Products and Orders DynamoDB tables;
- least-privilege Lambda permissions;
- CloudWatch log groups.

Keep deployment parameters explicit, avoid account-specific identifiers, and
make the template deterministic. If deployment cannot be completed in the
timebox, validate the template and explain the remaining step in the README.

**Exit condition:** the architecture can be deployed without redesigning the
application code.

### Phase 5 — Verify and communicate (5 minutes)

- Run unit tests and basic linting/build checks.
- Validate the infrastructure template.
- Run `git diff --check` or the equivalent whitespace check.
- Update the README with setup, architecture, assumptions, limitations, and
  verification results.
- Add an AI-use disclosure before handing over the submission.

**Exit condition:** the reviewer can run the solution, understand the tradeoffs,
and see evidence that the output was reviewed rather than blindly accepted.

## Minimum acceptance criteria

- A catalog page displays seeded available trees.
- A customer can view product information.
- A valid order is persisted and produces a confirmation.
- Invalid product IDs and malformed orders return clear errors.
- The server owns price calculation and order status initialization.
- Tests cover the primary success paths and important validation failures.
- README explains the architecture, assumptions, limitations, setup, and
  verification commands.
- Infrastructure definitions identify the AWS resources and their relationships.

## Production evolution after the assessment

The prototype should evolve in the following order, based on actual business
need:

1. **Order integrity:** reserve inventory, add stronger idempotency, and
   introduce an order state machine.
2. **Payments:** integrate a payment provider through a tokenized workflow;
   never store raw card data.
3. **Asynchronous fulfillment:** publish an order event to SQS or EventBridge
   and add notification/fulfillment consumers.
4. **Identity and operations:** add Cognito for customer accounts and a
   protected staff/admin workflow.
5. **Reliability and security:** add WAF/rate limiting, alarms, retries with
   dead-letter handling, DynamoDB point-in-time recovery, encryption policy,
   and CI/CD with environment separation.
6. **Scale and cost management:** add catalog caching, image optimization,
   budgets, dashboards, and load testing before selecting more complex storage
   or compute.

## Key tradeoffs to explain in the README

| Decision | Benefit now | Deferred cost or limitation |
| --- | --- | --- |
| DynamoDB instead of RDS | Low setup and operational burden | Less natural for complex reporting and joins |
| Lambda instead of a long-running service | Scales with demand and is cheap for a seasonal MVP | Cold starts and distributed debugging |
| Public browsing without Cognito | Matches scope and removes unnecessary friction | Order/account ownership must be added later |
| Synchronous order write | Fastest complete prototype | Fulfillment and notifications are coupled until events are added |
| Seeded catalog | Keeps the assessment focused | No real inventory accuracy or admin workflow |

## AI-use record

The final README should include:

- which AI tools were used;
- whether they helped with planning, coding, testing, documentation, or
  review;
- which generated suggestions were incorporated and why;
- which decisions were made independently;
- any suggestions rejected because they added complexity, cost, or scope.

AI output must be checked against the API contract, AWS service behavior,
security boundaries, tests, and the assignment requirements.

## Definition of done for the assessment

The submission is ready when the MVP journeys work, the implementation is
readable, the AWS design is explainable and cost-conscious, tests and
infrastructure validation have been run, and the README makes assumptions,
limitations, AI usage, and the production path easy to follow.
