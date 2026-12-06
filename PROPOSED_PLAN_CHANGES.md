# Proposed Changes to the Initial Plan

This file records the architecture changes proposed after the initial phased
plan. It is intentionally separate from `INITIAL_PHASED_PLAN.md` so the
assessment plan and the proposed design changes can be reviewed independently.
The proposed implementation will use the existing website at
`/Users/karlthomas/I-wanna-buy-a-xmas-tree/website` as its frontend and
interaction base.

## 0. Existing website baseline

The website is a Next.js App Router application written in TypeScript with
React, Tailwind, shadcn-style UI components, and SWR. It already provides a
substantial storefront surface that should be extended rather than rebuilt:

- Home/catalog route with product cards and availability badges.
- Product detail route at `/trees/[productId]`.
- Guest cart state plus authenticated cart persistence at `/cart`.
- Authenticated checkout and order confirmation at `/checkout`.
- Authenticated profile view and updates at `/me/profile`.
- API adapter modules for products, carts, orders, profiles, and HTTP errors.
- Environment switches for `NEXT_PUBLIC_API_BASE_URL`, the image CDN, and
  Cognito settings.
- A mock backend using `sessionStorage`, deterministic synthetic products, and
  an insufficient-inventory scenario for local demonstration.

The existing types already point toward the proposed AWS model: products use
integer-cent prices, store an `imageS3Key`, and expose `availableQuantity` and
`reservationState`; orders snapshot line items and merchandise subtotal; and
customer data is keyed by a Cognito `sub` in the mock implementation.

The base is a UI and contract starting point, not a production backend. Before
using it as the assessment submission, the implementation must address the
following known gaps:

- The real Cognito branch is still a TODO and the mock login accepts any
  username with a sufficiently long password. Mock auth must never be treated
  as production authorization.
- The real API, DynamoDB repositories, JWT authorizer, and deployment stacks do
  not yet exist.
- The mock `placeOrder` path checks live inventory but does not persist an
  idempotency token or mutate inventory after a successful order.
- The browser order request currently sends product IDs and quantities but no
  explicit idempotency key.
- `next.config.mjs` currently ignores TypeScript build errors; this must be
  disabled before final verification so type failures cannot be hidden.

The absolute path is a local development path. The website must be copied into
the submission repository, and the final build must not depend on a developer's
`/Users/...` filesystem path.

## 1. Model the backend as three microservice-style domains

Replace the initial two-table design with three DynamoDB tables, each
representing a separate backend domain:

- **Customers** — customer records, contact information, and shopping carts.
- **Orders** — submitted orders and order state. A cart is not an order until
  checkout succeeds.
- **Inventory** — product catalog data, pricing, descriptions, image pointers,
  availability, and quantity on hand.

The tables emulate independent microservice backends while keeping the
assessment implementation small. The Inventory domain also owns the product
catalog read model, avoiding a fourth table. Each Lambda should own the data
access rules for its domain rather than allowing every function to read and
write every table directly.

The Inventory records should include the product information needed by the
storefront, such as:

```text
productId, name, description, height, price,
imageS3Key, availableQuantity, reservationState
```

Images themselves belong in S3. DynamoDB stores the S3 object key or other
stable pointer, not the image bytes. The application resolves that key to a
CloudFront URL when returning catalog data; it never exposes a direct S3 URL.

## 2. Use synchronous placement followed by asynchronous inventory finalization

The shopping cart remains associated with the Customer domain. When the
customer submits the cart, the frontend calls the Order Lambda:

```text
Customer frontend
  |
  v
API Gateway -> Order Lambda
                    |
                    +--> Inventory Lambda: reserve inventory synchronously
                    |
                    +--> Orders table: create PLACED order synchronously
                    |
                    +--> SNS: publish OrderPlaced event
                                      |
                                      v
                                   SQS queue
                                      |
                                      v
                            Inventory Lambda: finalize reservation
```

The Order Lambda coordinates the customer-facing checkout transaction:

1. Receive the customer ID and cart contents from the frontend.
2. Ask the Inventory Lambda whether the requested items are available.
3. If inventory is available, have the Inventory Lambda create a reservation
   using a conditional DynamoDB update.
4. Create the order in the Orders table with status `PLACED`.
5. Publish an `OrderPlaced` event to SNS.
6. Return the order confirmation and ID to the frontend.

The order is synchronously marked as placed before the asynchronous SNS/SQS
processing begins. The Inventory Lambda owns the inventory lifecycle:

- `AVAILABLE` — can be reserved;
- `RESERVED` — held for the newly placed order;
- `UNAVAILABLE` or reduced available quantity — reservation finalized after
  the `OrderPlaced` event is processed.

The SQS consumer must finalize the existing reservation, not attempt a second
independent inventory deduction.

## 3. Store the shopping cart in the Customer domain

The cart is customer state, not order state. It should be stored with or
referenced by the customer record in the Customers table, or held by the
Customer service and persisted there. The Orders table is created only after a
successful order submission.

The Orders table should distinguish at least:

- `PLACED` — inventory was reserved and the order was synchronously created;
- `CANCELLED` — the order was later cancelled or could not proceed;
- `FULFILLED` — reserved for a future fulfillment workflow and not implemented
  in this assessment.

The cart should contain customer-owned line items and quantities. At checkout,
the Order Lambda must calculate the merchandise subtotal from authoritative
Inventory prices rather than trusting a client-supplied total. Taxes and
shipping costs are explicitly out of scope, so the prototype's order total is
the merchandise subtotal only. The newly created order should contain a
snapshot of the submitted line items, prices, customer reference, subtotal,
timestamps, and an idempotency token.

## 4. Required checkout and event safeguards

The direct Lambda-to-Lambda call is synchronous, but retries and partial
failures still need to be handled:

- a unique checkout or idempotency token for every submission;
- conditional DynamoDB updates in the Inventory Lambda so stock cannot become
  negative or be reserved twice;
- an explicit unavailable-inventory response without creating an order;
- compensation or reconciliation if inventory is reserved but order creation
  fails;
- least-privilege permission for the Order Lambda to invoke the Inventory
  Lambda;
- idempotent processing of the `OrderPlaced` event so SQS retries do not
  finalize the same reservation twice;
- an SQS dead-letter queue for events that cannot be processed;
- clear logging and correlation IDs across the API, SNS, SQS, and both Lambdas.

The prototype can use a simplified reservation policy, but it must document
that inventory reservation, order creation, and SNS publication are not one
atomic transaction. If the order is written but SNS publication fails, the
`OrderPlaced` event must be retried or recovered so the reservation is
eventually finalized. A production implementation should use a durable
outbox, reservation expiry, or a reconciliation workflow to prevent stuck
reservations.

### Recovery, reconciliation, and observability

The checkout workflow should be designed to recover from partial failure rather
than assuming that the reservation, order write, and event publication happen
atomically. Every checkout attempt carries a stable `checkoutId` or idempotency
token. Reservations and events also have stable IDs, and every state transition
uses a conditional write so retries converge on one result.

| Failure scenario | Detection | Recovery behavior |
| --- | --- | --- |
| The browser times out and retries after checkout succeeded | The idempotency token is already present on the order | Return the existing order and reservation instead of creating a duplicate |
| Inventory reservation succeeds but order creation fails | The Order Lambda receives a failed order write or times out before confirmation | Issue a conditional reservation release; if that also fails, leave the reservation for expiry and reconciliation |
| The order is written but SNS publication fails | The order's outbox/event record remains `PENDING`, or the publisher reports an error | Retry publication with backoff; alert when the retry threshold is exceeded |
| The SQS consumer crashes after finalizing inventory but before acknowledging the message | SQS redelivers the event | Use the reservation ID and conditional state transition to make the duplicate delivery a no-op |
| A message repeatedly fails processing | The message reaches the SQS dead-letter queue | Alert an operator, fix the underlying issue, and replay the event after verifying that the handler remains idempotent |
| A reservation expires or an order is cancelled | A scheduled reconciliation process finds an expired reservation or a terminal order state | Conditionally release the reservation and restore available quantity; never release a reservation for a still-valid placed order |
| Inventory counts drift from reservation records | A periodic reconciliation compares inventory, reservations, and order state | Record the discrepancy, alert an operator, and apply a reviewed repair rather than silently overwriting the source records |

For a production version, the Order Lambda should write an outbox item in the
same durable transaction as the order. An outbox publisher can then retry the
SNS publication without requiring the customer to resubmit checkout. If an
outbox is not implemented in the assessment, the limitation and the recovery
job must be documented explicitly rather than implying that SNS publication is
part of the order transaction.

The reservation record should include the order ID, reservation ID, item
quantities, creation time, expiry time, and current state. A DynamoDB TTL can
help identify old records, but TTL deletion is asynchronous and is not itself a
business recovery mechanism; the reconciliation process must perform the
conditional release. Correlation IDs should be included in API, Lambda, SNS,
SQS, and reconciliation logs without logging unnecessary customer data.

## 5. Real-world extensions explicitly out of scope

In a production system, the `OrderPlaced` event could also be consumed by:

- a payment microservice to authorize or capture payment;
- a shipping or fulfillment microservice to start the delivery workflow;
- tax calculation and shipping-rate services;
- notification, analytics, or customer-communication services.

Those consumers are intentionally not implemented for this assessment. The
SNS event establishes an extension point without adding payment or shipping
complexity to the prototype.

## 6. Impact on the initial plan

This change modifies the initial architecture as follows:

| Initial plan | Proposed plan |
| --- | --- |
| Products and Orders tables | Customers, Orders, and Inventory tables |
| Synchronous order write | Order Lambda reserves inventory, creates a `PLACED` order, then publishes `OrderPlaced` |
| Products table owns catalog reads | Inventory owns catalog data, pricing, descriptions, image pointers, quantity, and availability |
| Cart represented only during request handling | Cart owned by the Customer domain |
| Order created before inventory processing | Order created only after synchronous inventory reservation succeeds |
| No downstream event workflow | SNS → SQS → Inventory Lambda finalizes the reservation |

## 7. Authentication approach

Although general authentication was listed as out of scope in the assignment,
Amazon Cognito will be included explicitly in the implementation to protect
customer-specific state and demonstrate a safer public-demo posture.

The implementation will include:

- a Cognito User Pool and application client;
- public access for catalog browsing, if desired;
- authentication required for customer cart and order operations;
- no public sign-up endpoint, sign-up screen, or self-service registration;
- no Cognito user accounts or passwords created by the deployment;
- test users and Cognito profiles created separately by the operator;
- usernames and passwords provided to the client out of band for the
  demonstration, without committing passwords, tokens, or user exports to the
  repository;
- the Cognito `sub` claim used as the authoritative customer identifier rather
  than trusting a client-supplied `customerId`;
- server-side JWT validation at the API boundary or in the Lambda authorizer.

The Customer table can use the Cognito subject as its stable customer key. A
production system could later add customer self-registration, password reset,
MFA, federated identity, and a fuller account-management experience. Those
flows are intentionally not implemented in this public demo.

## 8. Customer row-level protection

Customer-owned data will be partitioned by the authenticated Cognito subject,
not by an email address or a customer ID supplied by the browser. A simple
Customers table shape is:

```text
PK = CUSTOMER#<cognito-sub>
SK = PROFILE | CART | <customer-owned entity>
```

The access path will be:

```text
Browser with Cognito JWT
          |
          v
API Gateway JWT authorizer
          |
          v
Customer/Order Lambda
  derive sub from validated claims
  construct the customer partition key
          |
          v
     Customers table
```

The implementation must enforce the following rules:

- customer and cart routes require a valid Cognito JWT;
- the Lambda derives the customer key from the validated `sub` claim;
- request bodies, query parameters, and path parameters cannot override that
  identity;
- customer reads use `GetItem` or `Query` against that partition key and never
  use an unrestricted table scan;
- customer writes use conditional expressions and the same derived key;
- Orders and cart records retain the customer subject so ownership can be
  checked on every customer-facing read;
- the Lambda execution role has only the table actions and resources required
  by that service.

This gives the demo strong application-level row isolation while keeping
DynamoDB behind the API. API Gateway validates the JWT, but the Lambda still
derives and checks ownership so authorization is not dependent on browser
state or a caller-provided header.

If the design later exposes DynamoDB directly to clients, it should use a
Cognito Identity Pool and a DynamoDB IAM policy with the `dynamodb:LeadingKeys`
condition so temporary credentials can be restricted to the caller's
partition. Direct table access is not required for this assessment.

## 9. Authenticated profile updates

Deployment will create the Cognito infrastructure and application-side
Customer records, but not Cognito user accounts or passwords. The operator will
create the Cognito users separately and provide their non-secret Cognito
subject identifiers as deployment configuration when matching Customer records
are seeded. Users will still be able to update their own application profile
after signing in. This provides a realistic customer capability without
exposing public registration.

The implementation will provide a route such as:

```text
PATCH /me/profile
```

The Customer Lambda will derive the customer partition key from the validated
Cognito `sub`. It will not accept a customer ID from the request body, query
string, or URL path. The update will use an allowlist of editable fields,
such as display name, phone number, and contact preferences, and will apply a
conditional DynamoDB update to:

```text
PK = CUSTOMER#<cognito-sub>
SK = PROFILE
```

Authentication attributes remain owned by Cognito. If email or another
identity attribute becomes editable later, the change should use Cognito's
verified-attribute flow rather than treating the Customers table as a second
identity provider. Shipping addresses are not required for this assessment
because shipping is explicitly out of scope.

The deployment seed must be idempotent without overwriting profile changes.
Initial profile creation should use a conditional write or an explicit
bootstrap-only path, so redeploying the demo does not reset customer edits.
There will be no customer-to-customer lookup or customer profile admin route
in the public demo.

## 10. Synthetic data and image assets

The implementation will include self-contained synthetic content so the public
demo does not depend on real customer information, a live retailer catalog, or
third-party image licensing.

### Synthetic data

- Create a deterministic catalog of fictional Christmas tree products in the
  Inventory table.
- Include product names, descriptions, heights, prices, image keys, available
  quantities, and reservation state.
- Create fictional customer fixtures that correspond to the pre-provisioned
  Cognito test users. Do not use real names, email addresses, or contact data.
- Include enough inventory variation to demonstrate a successful checkout, an
  insufficient-inventory response, and an unavailable product.
- Keep orders generated through the checkout API during the demo rather than
  treating pre-seeded orders as the source of truth.
- Make the seed process repeatable and idempotent so it can safely initialize
  a fresh environment.

### Tree images

- Create synthetic images for the catalog trees with a consistent visual
  style, aspect ratio, and background suitable for product cards and detail
  pages.
- Do not include people, real retailer branding, copyrighted logos, text, or
  other real customer data in the images.
- Store the image files in S3 and store only stable object keys or pointers in
  the Inventory records.
- Use a predictable key convention, such as
  `trees/<productId>/primary.webp`, so the seed data and frontend can resolve
  images without hard-coded URLs.
- Optimize the images for web delivery and expose them through CloudFront.
- Keep the S3 image bucket private with S3 Block Public Access enabled and
  public ACLs disabled.
- Create the product-image bucket in Amazon S3's account-regional namespace
  using CloudFormation `BucketNamePrefix: hollybrook-product-images` and
  `BucketNamespace: account-regional`. The resulting physical name is scoped
  to this account and Region and receives AWS's required
  `<account-id>-<region>-an` suffix; do not add an environment or release
  suffix. Global namespace buckets remain available, but this deployment uses
  the account-regional namespace explicitly. See [Amazon S3 account regional
  namespaces](https://docs.aws.amazon.com/AmazonS3/latest/userguide/gpbucketnamespaces.html)
  and the [`AWS::S3::Bucket` CloudFormation reference](https://docs.aws.amazon.com/AWSCloudFormation/latest/TemplateReference/aws-resource-s3-bucket.html).
- Use a CloudFront Origin Access Control (OAC) with the S3 REST origin. The
  bucket policy must allow `s3:GetObject` only to the intended CloudFront
  distribution ARN, not to `Principal: "*"`.
- Do not use an S3 website endpoint, public S3 object URL, or a client-provided
  bucket name. The frontend receives image URLs based on
  `NEXT_PUBLIC_IMAGE_CDN_URL` and the browser accesses assets through
  CloudFront only.
- Apply the same private-bucket/OAC rule to any other S3-hosted static assets,
  not only product images.
- Record the image-generation approach in the README as part of the required
  AI-use disclosure.

The synthetic data and image generation should happen before frontend
verification so the catalog, image references, and inventory scenarios are
tested together.

## 11. Deployment approach

The AWS deployment will use the reusable `aws-sam-deployment` skill created by
the project owner and used across open-source projects. The assessment will
adopt that established deployment pattern rather than inventing a separate
one-off deploy script.

The deployment design will be:

- manifest-driven, with stable stack IDs and explicit dependencies;
- composed of independent SAM/CloudFormation stacks;
- executed through `sam build` followed by `sam deploy` for every stack write;
- connected through a local deployment context for predecessor outputs;
- capable of targeted deployment and retry from a selected stack;
- backed by private S3 buckets for images and static assets, with CloudFront
  distributions using Origin Access Control as the only read path;
- backed by explicitly declared CloudWatch log groups with
  `RetentionInDays: 14` for the assessment, rather than unlimited retention;
- validated with plan, contract, and non-mutating build checks before any AWS
  mutation.

The AWS CLI may be used for read-only CloudFormation inspection and output
hydration, but it will not be used as a second stack-write path. The skill's
deployment modules belong in the repository and are not a runtime dependency
of the application.

The 14-day log retention is a deliberate cost-conscious assessment default.
Production environments should set a documented retention value such as 30 or
90 days based on operational, audit, and privacy requirements. Lambda and API
access log groups must be declared explicitly so the retention policy is not
lost when a function is first invoked.

Deployment remains optional for the timed assessment. If there is not enough
time to deploy, the repository should still contain the deterministic SAM
templates, manifest, configuration, and documentation needed to deploy later
using the same established workflow.

## 12. Assessment scope note

This is a deliberate increase in complexity from the smallest MVP. It is
justified if the goal is to demonstrate service boundaries and explicit
coordination between domain-specific Lambdas. The implementation should stay
focused on one successful authenticated checkout and one
insufficient-inventory flow. Payment, tax calculation, shipping costs,
fulfillment, self-service registration, and administrative tooling remain out
of scope.

## 13. Deliberate scope and implementation boundary

This proposal is a production-evolution design, not a claim that every part of
it belongs in the 60-minute assessment. The initial two-table plan remains the
most pragmatic timed implementation. I would only introduce the additional
domains and asynchronous workflow after the business actually needs customer
accounts, inventory reservation, or downstream fulfillment.

The decisions behind this proposal are:

- Customer identity must come from a validated Cognito claim rather than a
  browser-supplied customer ID.
- Prices and stock must come from the Inventory domain, while the order stores
  a snapshot of what the customer submitted.
- Retries, timeouts, duplicate messages, and partial writes are normal failure
  modes, so idempotency and reconciliation are part of the design rather than
  afterthoughts.
- A future event boundary is useful only when there is a real downstream
  consumer; SNS and SQS are not justified merely to make the diagram look more
  distributed.

For the timed assessment, I would explicitly defer Cognito setup, persistent
customer carts, inventory reservation, SNS/SQS, generated product imagery, and
multi-stack deployment unless the core catalog, checkout, tests, and README are
already complete. That tradeoff is intentional: demonstrating what I chose not
to build is part of demonstrating engineering judgment.
