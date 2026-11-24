# E-commerce API

A Rails API application built around two provided controllers (`ProductsController` and `CheckoutsController`). The controllers were treated as the source of requirements; the models, routes, configuration, error handling, seed data, tests, and verification script were inferred from them.

## Tech stack

- Ruby 3.4
- Rails 8.1 (API-only, no ActiveRecord)
- MongoDB 8 via Mongoid 9.1
- Docker Compose for the local environment
- TypeScript for the external verification script

## Prerequisites

- [Docker Desktop](https://www.docker.com/products/docker-desktop/)
- Node.js 18+ (only for the verification script)

## Quick start

````bash
git clone <this-repo-url>
cd ecommerce-api
docker compose up --build
````

On startup, the app automatically creates MongoDB indexes and loads seed data. When the logs show `Listening on http://0.0.0.0:3000`, the API is ready at **http://localhost:3000**.

Health check: `curl http://localhost:3000/up`

To run in the background instead, use `docker compose up -d --build`, and stop everything with `docker compose down`.

<img width="1720" height="1160" alt="ecommerce_api_request_flow_green" src="https://github.com/user-attachments/assets/df7002cb-2777-475c-a738-1ad7c7c189b7" />

## API endpoints

| Method | Path | Description |
|---|---|---|
| GET | `/products` | List active products. Optional params: `category`, `query` (case-insensitive name search), `page` (default 1), `limit` (default 25, max 100) |
| GET | `/products/:id` | Get one active product |
| POST | `/checkout/quote` | Price a cart without saving anything |
| POST | `/checkout/complete` | Create an order and decrement inventory |

### Examples

````bash
curl "http://localhost:3000/products?category=spirits&limit=5"
````

````bash
curl -X POST http://localhost:3000/checkout/quote \
  -H "Content-Type: application/json" \
  -d '{"items":[{"product_id":"<PRODUCT_ID>","quantity":2}]}'
````

````bash
curl -X POST http://localhost:3000/checkout/complete \
  -H "Content-Type: application/json" \
  -d '{"email":"buyer@example.com","items":[{"product_id":"<PRODUCT_ID>","quantity":1}]}'
````

### Errors

All errors return JSON in one consistent shape:

````json
{ "error": "Insufficient inventory" }
````

| Status | When |
|---|---|
| 400 | Invalid request: empty cart, unknown product, invalid quantity, insufficient inventory |
| 404 | Product not found (or inactive) |
| 422 | Validation failed, e.g. invalid email. Includes a `details` array of messages |

## Running the tests

With the app running:

````bash
docker compose exec web bin/rails test
````

The integration tests cover product listing, filtering, search, pagination, show, quotes, checkout, inventory changes, and every error path. Tests use a separate `ecommerce_test` database that is wiped before each test, so they never affect development data.

## Running the verification script

The verification script calls the running API from the outside, the way a real client would. It checks status codes, validates response shapes against typed interfaces, and verifies business logic (tax math, totals, inventory decrements).

With the app running:

````bash
cd verification
npm install
npm run verify
````

It exits with code `0` if all checks pass and `1` if any check fails or the API is unreachable, so it can be used in CI. It waits up to 30 seconds for the API to become available. To target a different host, set `API_BASE_URL`:

````bash
API_BASE_URL=http://localhost:3001 npm run verify
````

Note: each run creates a real order and reduces one product's inventory by 1. Restarting the app resets inventory to seed values.

## Project structure

````
app/controllers/
  application_controller.rb   # Centralized JSON error handling
  products_controller.rb      # Provided (unchanged)
  checkouts_controller.rb     # Provided (unchanged)
app/models/
  product.rb                  # Fields, validations, indexes
  order.rb                    # Fields and validations
config/
  routes.rb
  mongoid.yml                 # Reads MONGODB_URI / MONGODB_TEST_URI
db/seeds.rb                   # Idempotent seed data
test/integration/             # Integration tests
verification/                 # TypeScript verification script
compose.yaml                  # Rails + MongoDB services
Dockerfile.dev                # Development image
````

## Assumptions

- **Model fields were inferred from the controllers.** Product: `name`, `category`, `description`, `price_cents`, `inventory_count`, `active`. Order: `email`, `status`, `items` (array of line items), `subtotal_cents`, `tax_cents`, `total_cents`. Timestamps were added to both.
- **Money is stored as integer cents**, matching the controllers, to avoid floating-point rounding errors.
- **New products are active by default** (`active: true`).
- **Inactive products return 404**, the same as missing products, so hidden products aren't revealed.
- **The 8% tax rate is taken as given** from the controller.
- **Checkout routes are `POST /checkout/quote` and `POST /checkout/complete`.** Quote uses POST because it takes a cart in the request body.
- **Order emails are validated** for presence and format, since the controller doesn't check them.
- **Product price and inventory can't be negative.** This also acts as a safety net against overselling (see known issues).
- **Seeds run on every startup** and reset seeded products to their original values, including inventory. This is a development convenience, not production behavior.
- **The provided controllers are unchanged.** Issues found in them are documented below rather than silently fixed.

## Known issues in the provided controllers

These were found while reviewing the controllers. They're documented here rather than fixed, so the controllers stay as provided.

1. **Overselling race condition.** Inventory is checked in `build_cart`, then decremented later with a read-modify-write (`inventory_count -= quantity`, then `save!`). Two concurrent checkouts for the last unit can both pass the check. The model validation makes the second `save!` fail rather than going negative, but by then its order has already been created.
2. **No transaction around checkout.** The order is created before inventory is updated. If an inventory update fails partway through, the order exists but inventory is inconsistent.
3. **Duplicate line items bypass the inventory check.** A cart with the same product twice (e.g. quantity 3 each, with 5 in stock) passes because each line is checked on its own.
4. **Inactive products can be purchased.** `show` filters by `active: true`, but `build_cart` doesn't, so a hidden product can still be checked out if its ID is known.
5. **N+1 queries in `complete`.** `build_cart` already loads all products in one query, but `complete` loads each product again individually.
6. **Search can't use an index efficiently.** The case-insensitive, unanchored regex in `index` scans the whole collection.
7. **Deep pagination is slow.** `skip` still walks past every skipped document, so high page numbers get slower.
8. **Checkout isn't idempotent.** A client retrying `complete` after a timeout creates a duplicate order.
9. **Quantities are silently truncated.** `to_i` turns `"2.5"` into `2` instead of rejecting it.

## Production improvements

- Decrement inventory atomically with a conditional update (only if enough stock remains), instead of read-modify-write
- Wrap order creation and inventory updates in a MongoDB transaction (requires a replica set)
- Merge duplicate line items and filter inactive products in `build_cart`
- Support idempotency keys on `/checkout/complete`
- Use a text index or a dedicated search service for product search
- Switch to cursor-based pagination for large catalogs
- Add authentication, rate limiting, and payment processing
- Add structured logging, metrics, and alerting
- Build a separate production Docker image (not development mode, no code volume mount)
- Run the Rails tests and the verification script in CI on every push

## Troubleshooting

**MongoDB exits on startup with "Linux kernel versions 6.19 through 7.0.13 have a known incompatibility"**
MongoDB 8 refuses to start on these kernels ([SERVER-121912](https://jira.mongodb.org/browse/SERVER-121912)). On macOS and Windows, Docker runs containers in a Linux VM, so this depends on Docker Desktop's kernel. Check it with `docker run --rm alpine uname -r`. Updating Docker Desktop to a version with kernel 7.0.14 or later fixes it. I hit this during development, and updating Docker Desktop resolved it.

**Port 3000 or 27017 is already in use**
Stop whatever is using the port, or change the left side of the port mapping in `compose.yaml` (e.g. `"3001:3000"`).

**Rails won't start because a server is already running**
The startup command removes stale `tmp/pids/server.pid` files automatically. If it still happens, run `docker compose down` and start again.
