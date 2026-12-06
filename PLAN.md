# Hollybrook Tree Farm AWS Assessment - Consolidated Plan

**Status:** Full deployment complete — backend, private assets, and static frontend are live in us-east-1

**Last updated:** 2026-12-05

**Assessment timebox:** 60 minutes

## 1. Executive decision

Use the existing website at
`/Users/karlthomas/I-wanna-buy-a-xmas-tree/website` as the frontend and
interaction base. Do not rebuild the storefront. Extend its
existing catalog, product detail, cart, checkout, profile, API-adapter, and
mock-mode boundaries so the implementation can be demonstrated locally before
an AWS backend is connected.

The plan has three deliberately separate boundaries:

1. **Assessment MVP:** Deliver the three required customer journeys with
   server-side validation, authoritative pricing, inventory reservation, and
   stable order confirmation.
2. **Proposed-plan integration:** Implement the proposed customer, inventory,
   authentication, image, event, frontend-hosting, and multi-stack deployment
   seams so the repository is deployable as designed.
3. **Live deployment:** The authorized deployment was completed through
   `deploy-all.sh` using the SAM-only workflow. The deployed outputs and
   smoke-check results are reported separately from this architecture plan.

The proposed changes are therefore implementation scope for this request, not
documentation-only architecture. Payment, shipping, fulfillment, self-service
registration, and other explicitly excluded business capabilities remain out of
scope.

## 2. Source material and implementation base

This plan consolidates:

- The assignment PDF at
  `/Users/karlthomas/I-wanna-buy-a-xmas-tree/Technical Assessment Assignment 2.pdf`.
- The initial phased plan at
  `/Users/karlthomas/I-wanna-buy-a-xmas-tree/INITIAL_PHASED_PLAN.md`.
- The proposed architecture changes at
  `/Users/karlthomas/I-wanna-buy-a-xmas-tree/PROPOSED_PLAN_CHANGES.md`.
- The existing website at
  `/Users/karlthomas/I-wanna-buy-a-xmas-tree/website`.

The website path is local to the current workstation. Before submission, copy
the website into the repository so the build does not depend on a developer's
`/Users/...` path. Do not copy credentials, tokens, user exports, or other
machine-specific files.

## 3. Existing website baseline

The website is a Next.js App Router application using TypeScript, React,
Tailwind, shadcn-style UI components, and SWR. It already includes:

- A home/catalog route with product cards and availability badges.
- A product detail route at `/trees/[productId]`.
- Guest cart state and authenticated cart persistence at `/cart`.
- Authenticated checkout and order confirmation at `/checkout`.
- Authenticated profile viewing and editing at `/me/profile`.
- API adapters for products, carts, orders, profiles, and normalized HTTP
  errors.
- Environment switches for `NEXT_PUBLIC_API_BASE_URL`, the image CDN, and
  Cognito settings.
- A browser mock backend using `sessionStorage`.
- Deterministic synthetic products and an insufficient-inventory demo path.

The existing types are useful contracts for the AWS implementation:

- `Product` uses integer-cent prices, an `imageS3Key`,
  `availableQuantity`, and `reservationState`.
- `CartItem` keeps display data for the browser, but checkout must re-read
  authoritative prices from the backend.
- `Order` snapshots line items and the merchandise subtotal.
- Customer profile and cart mock records are keyed by a derived Cognito
  `sub`.

The base was a frontend and contract starting point, not a production backend.
This implementation closes the following baseline gaps before the live
deployment boundary:

- The mock login accepts any username with a sufficiently long password and
  must never be treated as production authorization; the real Cognito branch
  and JWT-authorizer boundary are implemented separately.
- The API, DynamoDB repositories, JWT authorizer, and independent AWS stacks
  are implemented behind the existing frontend contracts.
- Mock and real order paths persist idempotency state and reserve inventory;
  the real path also persists a retry-safe reservation finalization seam.
- Browser order requests send product IDs, quantities, and an explicit
  idempotency key without trusting client prices.
- `next.config.mjs` now keeps TypeScript build errors enabled for final
  verification.
- The package now includes focused Vitest coverage for backend contracts,
  customer isolation, reservation finalization, and event retry behavior.

## 4. Assessment objective and scope

The retailer is small, seasonal, and cost-conscious. Customers must be able to:

1. Browse available Christmas trees.
2. View product information.
3. Place an order and receive a stable confirmation.

### In scope for this implementation and deployment

- Catalog list and product detail reads.
- A usable cart/checkout path using the existing website.
- Server-side order validation and price calculation.
- Persistence of a submitted order and confirmation ID.
- Clear unavailable-product, malformed-order, and insufficient-inventory
  responses where the backend supports the scenario.
- Local mock mode so the UI can be demonstrated without AWS credentials.
- Cognito User Pool and app client definitions without seeded users or
  credentials.
- Customer-scoped cart and profile APIs protected by validated Cognito claims.
- Separate Customers, Inventory, and Orders data boundaries.
- Conditional inventory reservation with a stable reservation identifier and
  an idempotent finalization seam.
- SNS/SQS `OrderPlaced` event plumbing with a dead-letter queue and a retry-safe
  inventory finalizer.
- Synthetic product images stored as private S3 objects and served through a
  CloudFront OAC distribution.
- Manifest-driven independent SAM stacks and repo-local orchestration that uses
  `sam build` followed by `sam deploy` for every stack write.

### Deferred from this implementation

- Payment processing.
- Shipping costs and tax calculation.
- Customer self-registration and account recovery.
- Administrative tools.
- Payment, tax, shipping, fulfillment, notifications, analytics, and staff
  workflows.
- Public registration, password recovery, MFA, and federated identity.
- Operator-managed Cognito test users used for deployment verification; this
  does not add public registration or password-management workflows.

The assignment explicitly values a thoughtful prototype over feature
completeness. The final README must state these boundaries rather than imply
that the prototype is production-ready.

## 5. Architecture decisions

### 5.1 Timed assessment architecture

```text
Customer browser
       |
       v
Existing Next.js website
       |
       v
API Gateway HTTP API
       |
       v
Lambda catalog/order handlers
       |
       +--> DynamoDB Products
       |
       +--> DynamoDB Orders
       |
       v
CloudWatch logs and metrics
```

S3 and CloudFront host the static frontend assets and product images. Both S3
buckets remain private and CloudFront is the only public read path. Use
CloudFront Origin Access Control (OAC) with S3 REST origins; do not use a
public S3 website endpoint or public object URLs. Local Next.js execution
remains a first-class verification path.

The MVP should use one small API service or a small number of focused Lambda
handlers with repository interfaces. It should not introduce a separate
Lambda, table, queue, and deployment stack for every conceptual domain before
the core flow works.

Rationale:

- API Gateway and Lambda minimize operational work for a small seasonal
  workload.
- DynamoDB fits catalog reads and append-oriented order writes without running
  a relational database.
- On-demand capacity is appropriate for an assessment and bursty seasonal
  traffic.
- CloudWatch supplies the minimum useful logging and error visibility.
- Every declared Lambda and API access log group has an explicit
  `RetentionInDays` value. Use 14 days for the cost-conscious assessment
  default instead of unlimited retention.
- Authentication and inventory synchronization are not required to prove the
  three customer journeys.
- The repository seams keep a later DynamoDB or domain-service split possible
  without forcing distributed coordination into the MVP.

### 5.2 Production-evolution architecture

When the business needs customer accounts, accurate reservations, or
downstream fulfillment, evolve the MVP toward these logical domains:

- **Customer domain:** Cognito-backed profile and cart state.
- **Order domain:** submitted orders, idempotency records, and the order
  outbox.
- **Inventory domain:** catalog read model, authoritative prices, stock, and
  reservation state.

```text
Browser with Cognito JWT
          |
          v
API Gateway JWT authorizer
          |
          v
Customer, Order, and Inventory Lambda boundaries
          |
          +--> Customers table
          +--> Orders table and outbox items
          +--> Inventory table
          |
          v
SNS OrderPlaced event -> SQS consumer(s) -> fulfillment/notification work
```

The proposed design may use a synchronous Order Lambda to ask the Inventory
Lambda to create a conditional reservation before writing the order. If the
two-phase reservation model is retained, the `OrderPlaced` consumer transitions
the existing reservation from `RESERVED` to `COMMITTED`; it must not subtract
stock a second time. If reservation can be completed atomically at checkout,
the event should instead serve downstream consumers and the inventory
finalizer should be removed. This choice must be made before implementation so
the event has one unambiguous meaning.

Separate DynamoDB tables express ownership boundaries, but they do not by
themselves create microservices. Independent deployment, APIs, permissions,
failure handling, and operational ownership are required before using that
term in the README.

## 6. Data model and API contracts

### 6.1 MVP product record

```text
productId
name
description
height
priceCents
imageS3Key
available
```

The existing website uses `price` as integer cents and has richer availability
fields. Keep the public contract stable during the migration, but document
that the backend owns the authoritative price and availability values.

### 6.2 MVP order record

```text
orderId
items: [{ productId, name, quantity, unitPriceCents }]
customerName/customerReference (only if the MVP collects it)
customerEmail (only if the MVP collects it)
merchandiseSubtotalCents
status
idempotencyKey
createdAt
```

The server calculates the subtotal from the catalog. It never trusts a
client-supplied total or unit price. The order stores a price snapshot so a
future catalog change does not rewrite historical orders.

### 6.3 Production customer and cart records

Use the Cognito subject as the authoritative customer key:

```text
customerId = <cognito-sub>
entityType = PROFILE | CART | <customer-owned entity>
```

The browser must not choose the customer ID. The API authorizer validates the
JWT, and the Lambda derives the partition key from the validated `sub` claim.
Customer reads use `GetItem` or a partition-key `Query`; no unrestricted table
scan is needed for customer routes.

### 6.4 Production inventory and reservation records

Inventory records should include:

```text
productId
name
description
height
priceCents
imageS3Key
onHandQuantity
reservedQuantity
availableQuantity (derived or conditionally maintained)
reservationState
```

A reservation should include:

```text
reservationId
orderId
productId
quantity
createdAt
expiresAt
state = RESERVED | COMMITTED | RELEASED | EXPIRED
```

The reservation state and quantity updates must be conditional and idempotent.
The finalizer changes the existing reservation state; it does not perform a
second stock deduction.

### 6.5 Required API routes

| Route | Stage | Behavior |
| --- | --- | --- |
| `GET /products` | MVP | Return available catalog products |
| `GET /products/{productId}` | MVP | Return one product or `404` |
| `POST /orders` | MVP | Validate, price, persist, and confirm an order |
| `GET /me/cart` | Proposed integration | Return the authenticated customer's cart |
| `PUT /me/cart` | Proposed integration | Replace the authenticated customer's cart |
| `GET /me/profile` | Proposed integration | Return the authenticated profile |
| `PATCH /me/profile` | Proposed integration | Update allowlisted profile fields |

An order request should contain only the information the client is allowed to
submit:

```json
{
  "items": [
    { "productId": "fraser-fir-6", "quantity": 1 }
  ],
  "idempotencyKey": "client-generated-stable-key"
}
```

The API should support clear error codes for validation, not found,
unauthorized, and insufficient inventory cases. The base website already has
an `ApiError` shape and UI handling that can be preserved.

## 7. 60-minute implementation plan

The existing website reduces frontend work, so the timebox should favor a
working vertical slice and verification.

### Phase 0 - Confirm scope and run the base (5 minutes)

- Copy or work from the website base inside the submission repository.
- Run `pnpm install` and `pnpm dev`.
- Confirm catalog, detail, cart, checkout, and mock-mode behavior.
- Record the deliberate MVP cuts in the README.

**Exit condition:** The starting UI works and the remaining backend seam is
understood.

### Phase 1 - Lock contracts and persistence seams (7 minutes)

- Align shared TypeScript types with the API contract.
- Define product, order, validation-error, and idempotency shapes.
- Create repository interfaces with an in-memory implementation for tests.
- Decide whether the timed demo uses guest order submission or the existing
  mock-auth path. Keep mock auth available for local verification while the
  real Cognito resources and adapter are implemented in the proposed boundary.

**Exit condition:** The frontend and backend agree on request, response, and
error shapes.

### Phase 2 - Implement the backend (20 minutes)

- Seed a small synthetic product catalog.
- Implement `GET /products` and `GET /products/{productId}`.
- Implement `POST /orders` with validation, server-side pricing, stable order
  IDs, and persistence.
- Require or generate a stable idempotency key and persist it with the order;
  retries must return the original result rather than create a second order.
- Return an explicit insufficient-inventory response if the chosen demo path
  includes inventory checks.
- Add structured logs with outcome, correlation ID, and order ID. Do not log
  unnecessary customer data.
- Add focused tests for catalog reads, missing products, malformed orders,
  pricing, duplicate submission, and successful order creation.

**Exit condition:** The three customer journeys work against a local
repository, with a clean seam for DynamoDB.

### Phase 3 - Connect the existing storefront (15 minutes)

- Keep the current visual design and route structure.
- Point the API adapter at the local or deployed API through
  `NEXT_PUBLIC_API_BASE_URL`.
- Add the idempotency key to the order request without sending client totals as
  authoritative data.
- Preserve the current loading, empty, unavailable, validation, and confirmation
  states.
- Keep mock mode available for reviewers who do not have AWS credentials.

**Exit condition:** A reviewer can browse, inspect, add to cart, submit an
order, and understand success or failure without developer assistance.

### Phase 4 - Integrate the proposed customer, inventory, and event design

- Add Cognito User Pool and app client resources without creating users.
- Require the validated Cognito `sub` for customer cart, profile, and order
  routes; retain mock bearer tokens only for local verification.
- Add Customers, Inventory, and Orders repositories with row-level ownership
  derived from `sub`.
- Reserve inventory conditionally before creating a `PLACED` order and persist
  a stable reservation identifier.
- Coordinate reservation/release through an Order-Lambda-to-Inventory-Lambda
  command seam with least-privilege invocation; local mode uses the same
  repository-backed contract for deterministic tests.
- Publish an `OrderPlaced` event after order creation, with a retry-safe
  consumer/finalizer and a dead-letter queue.
- Preserve compensation/reconciliation behavior when a reservation or event
  step fails.

**Exit condition:** Authenticated customer state and the checkout/event seams
are implemented and testable without using real AWS credentials.

### Phase 5 - Add synthetic images and private asset delivery

- Generate fictional product images with a consistent 4:5 product-photo style.
- Store only stable object keys in Inventory records and seed data.
- Add a private S3 image bucket, Block Public Access, bucket-owner-enforced
  ownership, CloudFront OAC, and a distribution-scoped bucket policy.
- Wire `NEXT_PUBLIC_IMAGE_CDN_URL` and verify the frontend never constructs a
  direct S3 URL.
- Record the image-generation approach in the README AI-use disclosure.

**Exit condition:** Every catalog product has a project asset and a predictable
CloudFront key, while the bucket remains private by construction.

### Phase 6 - Build the manifest-driven SAM deployment boundary

- Split infrastructure into independent data, auth, media, events, and API
  stacks with stable IDs and explicit dependencies.
- Add a validated deployment manifest, configuration files, context hydration,
  targeted deployment, retry behavior, and allow-listed lifecycle hooks,
  including the static frontend-hosting stack.
- Ensure every stack write is routed through `sam build` followed by
  `sam deploy`; do not add an AWS CloudFormation write path.
- Add non-mutating plan, contract, and SAM-only checks plus operator
  documentation.

**Exit condition:** A reviewer can plan and validate a deployment, target a
stack, recover predecessor outputs, and apply the complete deployment through
the SAM-only workflow.

### Phase 7 - Verify and communicate

- Run the frontend build with TypeScript errors enabled.
- Run backend/unit tests and basic linting.
- Validate every stack manifest/configuration contract and run the SAM-only
  deployment checker.
- Run the repository equivalent of `git diff --check`.
- Verify customer authorization, cross-subject isolation, idempotent
  reservation/finalization, image key resolution, and event retry behavior.
- Update the README with architecture, assumptions, limitations, AI use,
  deployment context behavior, and verification evidence.
- Verify the live API, image CDN, and static storefront after deployment.

**Exit condition:** The reviewer can run the solution, see the core behavior,
and understand both the decisions and the deliberate omissions.

## 8. Future hardening after this pre-deployment implementation

### 8.1 Cognito and customer ownership

The pre-deployment implementation already adds the User Pool, public client,
JWT-protected customer routes, `sub`-owned records, first-login challenge
handling, token refresh, and a mock adapter for local demonstration. Future
hardening should:

- Add public registration, recovery, MFA, and federated identity only when the
  business workflow and operational ownership are defined.
- Keep authentication attributes owned by Cognito; use Cognito's verified
  attribute flow for future email changes.
- Seed application profiles idempotently without overwriting user edits.

### 8.2 Customer cart and profile

The cart belongs to customer state, not the order record. It can be stored in
the Customers table or kept in browser state until the customer signs in. The
Orders table is created only after checkout succeeds.

The existing website already has `/me/cart`, `/me/profile`, profile field
allowlisting, guest-cart merge behavior, and a mock implementation. The AWS
work should preserve those boundaries and replace only the persistence/auth
adapters.

### 8.3 Inventory reservation and order placement

For further production hardening beyond this pre-deployment implementation:

1. Receive the authenticated customer and cart line IDs.
2. Read authoritative prices and availability from Inventory.
3. Conditionally create a reservation so available stock cannot go negative.
4. Create the order with a price and quantity snapshot.
5. Persist a pending event status alongside the order, or replace it with a
   dedicated outbox item when the workflow requires stronger isolation.
6. Publish the event to SNS through an idempotent publisher and scheduled
   retry worker.
7. Let the SQS consumer commit the existing reservation or invoke downstream
   work according to the selected event contract.

Payment, tax, shipping, fulfillment, and notifications remain separate
consumers and are not implemented in this assessment.

### 8.4 Synthetic data and product images

- Keep catalog data fictional and deterministic.
- Use the existing product IDs and `imageS3Key` shape where possible.
- Store images in S3 and keys, not image bytes, in DynamoDB.
- Use the implemented stable key convention
  `trees/<productId>/primary.jpg` (or an explicitly migrated equivalent).
- Keep the local generated assets as the default and retain the placeholder
  fallback when an image base or object is unavailable.
- Store product images and any other S3-hosted static assets in private buckets
  with S3 Block Public Access enabled and public ACLs disabled.
- Configure CloudFront Origin Access Control against the S3 REST origin. The
  bucket policy must allow `s3:GetObject` only for the intended CloudFront
  distribution ARN.
- Do not expose S3 website endpoints, public S3 object URLs, or bucket names to
  the browser. The frontend should resolve image URLs from
  `NEXT_PUBLIC_IMAGE_CDN_URL`.
- If AI-generated images are used, record the tool and review process in the
  README, and do not include real people, branding, logos, or personal data.

## 9. Recovery, reconciliation, and operational safety

Checkout is a recoverable workflow, not one atomic operation across Lambda,
DynamoDB, SNS, and SQS. Every request carries a stable idempotency key, every
reservation and event has a stable ID, and state transitions use conditional
writes.

| Failure scenario | Detection | Recovery behavior |
| --- | --- | --- |
| The browser times out and retries after checkout succeeded | The idempotency key is already stored | Return the existing order and reservation instead of creating a duplicate |
| Reservation succeeds but order creation fails | The order write fails or times out | Conditionally release the reservation; if release fails, leave it for expiry and reconciliation |
| Order is written but event publication fails | The outbox item remains `PENDING` or the publisher reports an error | Retry with backoff and alert after the retry threshold |
| SQS consumer crashes or receives a duplicate | The message is redelivered | Use the reservation/event ID and conditional transition; duplicate delivery becomes a no-op |
| A message repeatedly fails | It reaches the dead-letter queue | Alert, repair the handler, verify idempotency, and replay the message |
| A reservation expires or an order is cancelled | Reconciliation finds the expired or terminal state | Conditionally release the reservation and restore availability |
| Counts drift from reservation/order records | Periodic reconciliation finds a mismatch | Record and alert on the discrepancy; apply a reviewed repair instead of silently overwriting data |
| A deployment fails | CloudFormation/SAM reports a failed stack update | Roll back the deployment, keep schema changes backward-compatible, and re-run verification before retrying |
| A table must be restored | Point-in-time recovery or backup restore is used | Restore to a new table, pause writes if necessary, reconcile orders/reservations, and replay pending outbox events |

DynamoDB TTL can identify old reservation records, but TTL deletion is
asynchronous and is not a business recovery mechanism. A scheduled
reconciliation process must perform the conditional release. Correlation IDs
should connect API, Lambda, SNS, SQS, and repair logs without exposing
unnecessary customer data.

## 10. Security and operational boundaries

- Protected API routes authorize server-side.
- The Lambda derives customer ownership from validated Cognito claims, never
  from request headers, browser state, email addresses, or client-supplied IDs.
- Each Lambda receives only the DynamoDB actions and resources it needs.
- Validate product IDs, quantities, email fields, and maximum order size at the
  API boundary.
- Do not log passwords, tokens, full emails, or unnecessary customer data.
- Keep S3 buckets private. Browser access to images and other S3 assets must go
  through CloudFront OAC; direct S3 requests should be denied.
- Add CORS, rate limiting/WAF, alarms, and stronger abuse controls when the
  public deployment is exposed.
- Use encryption defaults, DynamoDB point-in-time recovery, and explicit data
  retention decisions in a production environment.
- Keep payment data out of the system; payment provider tokens are a future
  integration boundary.

## 11. Deployment approach

The pre-deployment implementation must use independent SAM stacks so the
Customers, Inventory, Orders, auth, media, and event boundaries are explicit.
The stacks are deployed in manifest order with ordinary predecessor outputs
passed through a local deployment context rather than nested stacks or
CloudFormation exports/imports.

The infrastructure must explicitly declare:

- Private S3 buckets for product images and any S3-hosted static assets.
- S3 Block Public Access and disabled public ACLs.
- CloudFront distributions with Origin Access Control and S3 REST origins.
- Bucket policies scoped to the intended CloudFront distribution ARN.
- CloudWatch log groups for Lambda and API access logs with
  `RetentionInDays: 14` for the assessment.

The 14-day retention value is a deliberate assessment default that limits cost
and prevents accidental unlimited log retention. Production environments may
parameterize the value to 30 or 90 days after documenting operational, audit,
and privacy requirements. Do not rely on automatically created log groups with
unspecified retention.

All deployment stack names and explicitly named AWS resources use fixed
Hollybrook identifiers. Environment or stage values are not embedded as
prefixes or suffixes. The stack names are `hollybrook-tree-farm-{id}` and the
runtime resources use stable names such as `hollybrook-inventory-api` and
`hollybrook-orders`. The product-image bucket uses S3's account-regional
namespace with the fixed prefix `hollybrook-product-images`; AWS appends the
required account/Region `-an` suffix. This is intentionally a single named
installation per account/region rather than parallel environment-named
installations.

Deployment parameters should remain explicit:

- AWS profile and region.
- API and frontend configuration.
- Cognito and CloudFront outputs or explicit overrides.

Do not embed account-specific identifiers, credentials, tokens, or test-user
passwords in source. The reusable deployment tooling may orchestrate SAM
stacks, but it must not become a runtime dependency of the application or a
second untracked stack-write path.

The base website should receive configuration through environment variables,
including:

```text
NEXT_PUBLIC_API_BASE_URL
NEXT_PUBLIC_IMAGE_CDN_URL
NEXT_PUBLIC_COGNITO_REGION
NEXT_PUBLIC_COGNITO_USER_POOL_ID
NEXT_PUBLIC_COGNITO_USER_POOL_CLIENT_ID
```

## 12. Verification plan and acceptance criteria

### Local verification

- Start the website in mock mode and verify catalog, detail, cart, checkout,
  profile, loading, and error states.
- Run the frontend build with TypeScript errors enabled.
- Run backend/unit tests for success and failure paths.
- Confirm mock order retries use the same idempotency behavior as the real API.
- Check that synthetic data contains available, low-stock, unavailable, and
  insufficient-inventory cases.

### API and persistence verification

- `GET /products` returns only available products for the public catalog.
- `GET /products/{productId}` returns a product or `404`.
- Invalid quantities and unknown products return clear validation errors.
- The server calculates the subtotal from stored catalog prices.
- A valid order is persisted with a stable ID and price snapshot.
- Repeating the same idempotency key returns the original order.
- A different idempotency key creates a distinct order only when valid.
- Customer routes reject missing or invalid authorization.
- Customer reads and writes cannot cross Cognito subject partitions.

### Deployment verification

- Validate every touched SAM/CloudFormation template.
- Check that resource names, outputs, parameters, and dependencies are
  deterministic.
- Confirm every Lambda and API access log group has the intended explicit
  retention period.
- Confirm S3 Block Public Access is enabled and direct S3 object requests are
  denied.
- Confirm the same object is readable through the CloudFront distribution and
  that the frontend uses the CloudFront URL rather than an S3 URL.
- Record the live CloudFormation status, health path, catalog flow, image
  delivery, private S3 behavior, and static storefront routes.
- Keep plan-only and contract checks available for future changes; do not
  apply a deployment unless the operator explicitly selects the apply path.

### Definition of done for the assessment

The submission is ready when:

- The existing website demonstrates browse, detail, cart, checkout, and
  confirmation behavior.
- The backend owns validation, price calculation, order status, and
  idempotency.
- Tests cover the main success paths and important failures.
- The AWS design is cost-conscious and explainable.
- The README documents setup, assumptions, limitations, tradeoffs, and
  verification evidence.
- The AI-use record explains what was accepted, changed, and rejected.

## 13. AI-use record and independent decisions

The final README should honestly record the actual AI tools used and the
activities they supported, such as planning, architecture comparison, code
scaffolding, test suggestions, documentation, or review. The repository owner
must be able to explain every accepted implementation detail.

The independent decisions demonstrated by this plan are:

- Use the existing Next.js site rather than replacing a working UI.
- Preserve mock mode so the reviewer can run the project without AWS access.
- Keep the timed MVP to catalog, detail, order, and persistence.
- Use integer cents and server-side price calculation.
- Add idempotency and recovery because retries and partial failures are normal,
  even when payment is out of scope.
- Treat payment, shipping, fulfillment, public registration, and operational
  business workflows as staged work; Cognito, customer state, generated
  images, inventory reservation, SNS/SQS, and multi-stack deployment are part
  of this implementation and live deployment.

Alternatives deliberately rejected for the timed customer-journey MVP:

- RDS, because relational reporting is not needed for the three journeys.
- Public Cognito registration and recovery, because the assessment has no
  operator/user-management workflow; pre-created users remain an operator
  responsibility.
- Payment, tax, shipping, and fulfillment consumers, because they are not
  needed to prove the three customer journeys.
- Separate microservice deployments, because separate tables alone do not
  justify the operational cost or coordination burden.
- A public image bucket, because private CloudFront delivery is the intended
  asset boundary.

AI-generated suggestions must be checked against the assignment, AWS service
behavior, repository code, tests, security boundaries, and the recovery model.

## 14. Change log

### 2026-12-05

- Consolidated the initial phased plan and proposed architecture changes.
- Added the existing Next.js website as the implementation base.
- Recorded the base website's current capabilities and known gaps.
- Separated the 60-minute MVP from production-evolution work.
- Added explicit idempotency, recovery, reconciliation, and operational safety
  requirements.
- Added explicit 14-day CloudWatch log retention and private S3/CloudFront OAC
  asset delivery requirements.

### 2026-12-05 implementation checkpoint

- Added the shared order service, in-memory and DynamoDB repositories, Lambda
  handler, local Next API routes, server-side pricing, conditional inventory
  reservation, and idempotent order replay.
- Wired the existing checkout and browser mock to stable idempotency keys and
  persisted mock inventory/order state.
- Added focused backend tests, strict TypeScript/build verification, a SAM
  template, product seed data, and pre-deployment documentation.
- Live AWS deployment remains intentionally unexecuted.

### 2026-12-05 proposed-plan integration correction

- Promoted the proposed Customers, Inventory, Cognito, image, event, and
  manifest-driven multi-stack changes into the required pre-deployment work.
- Reopened the prior MVP-only checkpoint; it is not a completion claim for the
  proposed-plan integration.
- The implementation must stop before `sam deploy`, Cognito user creation, or
  any other live AWS mutation.

### 2026-12-05 pre-deployment integration complete

- Generated and reviewed eight fictional tree images, optimized them as local
  JPEG assets, and wired deterministic private-S3/CloudFront object keys.
- Added Cognito configuration and client-side sign-in, refresh, and first-login
  challenge handling without creating users or storing credentials.
- Added customer cart/profile ownership, three DynamoDB domain repositories,
  conditional reservation commands, OrderPlaced SNS/SQS/DLQ handling, an
  idempotent finalizer, and scheduled pending-event retries.
- Added independent data, auth, media, events, and API SAM stacks plus the
  manifest-driven plan/apply boundary with staged Lambda builds and context
  hydration.
- Verified the local app, contracts, tests, strict production build, SAM
  templates, staged API/event builds, and SAM-only deployment policy.
- Live AWS deployment remains intentionally unexecuted.

### 2026-12-05 live deployment complete

- Added the private frontend S3/CloudFront stack and static-export build and
  publish hooks to `deploy-all.sh`.
- Deployed all six stacks through the manifest-driven SAM workflow using the
  `NoTurningBack` profile in `us-east-1`.
- Seeded the inventory and published private product images and the storefront
  through CloudFront; direct S3 reads remain denied.
- Verified the live API health/catalog paths and storefront routes including
  `/`, `/cart`, and `/trees/fraser-fir-6`.

### 2026-12-05 demo reset maintenance endpoint

- Added an unlinked static `/reset` page and authenticated `POST /reset` API
  route for isolated demo maintenance.
- Restricted reset access to the `DemoResetAdmins` Cognito group plus an
  explicit `RESET` confirmation; the demo operator group was assigned only to
  the account used for the Fraser Fir order.
- Reset behavior clears customer, order, reservation, and inventory records,
  restores the eight seed products, and purges the inventory event queues.
  Cognito accounts and S3 assets remain intact.
- Added a lifecycle-region fix so Node-based deployment hooks receive
  `AWS_REGION` as well as `AWS_DEFAULT_REGION`.
