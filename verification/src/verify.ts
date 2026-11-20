/**
 * Verifies the running E-commerce API.
 * Exits with code 0 if every check passes, 1 otherwise.
 *
 * Usage: npm run verify
 * Override the target with API_BASE_URL (default: http://localhost:3000).
 */

const BASE_URL = process.env.API_BASE_URL ?? "http://localhost:3000";
const MISSING_ID = "000000000000000000000000";

// ---------- Expected response shapes ----------

interface Product {
  id: string;
  name: string;
  category: string | null;
  description: string | null;
  price_cents: number;
  inventory_count: number;
}

interface Pagination {
  page: number;
  limit: number;
  total_count: number;
}

interface ProductListResponse {
  products: Product[];
  pagination: Pagination;
}

interface LineItem {
  product_id: string;
  name: string;
  quantity: number;
  unit_price_cents: number;
  total_cents: number;
}

interface QuoteResponse {
  items: LineItem[];
  subtotal_cents: number;
  tax_cents: number;
  total_cents: number;
}

interface CompleteResponse {
  order_id: string;
  total_cents: number;
}

interface ErrorResponse {
  error: string;
  details?: string[];
}

// ---------- Runtime shape checks ----------
// TypeScript types disappear at runtime, so these guards check the
// actual JSON and narrow it to the interfaces above.

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const isInt = (v: unknown): v is number => Number.isInteger(v);
const isString = (v: unknown): v is string => typeof v === "string";
const isNullableString = (v: unknown): v is string | null => v === null || isString(v);

function isProduct(v: unknown): v is Product {
  return (
    isObject(v) &&
    isString(v.id) &&
    isString(v.name) &&
    isNullableString(v.category) &&
    isNullableString(v.description) &&
    isInt(v.price_cents) &&
    isInt(v.inventory_count)
  );
}

function isPagination(v: unknown): v is Pagination {
  return isObject(v) && isInt(v.page) && isInt(v.limit) && isInt(v.total_count);
}

function isProductListResponse(v: unknown): v is ProductListResponse {
  return (
    isObject(v) &&
    Array.isArray(v.products) &&
    v.products.every(isProduct) &&
    isPagination(v.pagination)
  );
}

function isLineItem(v: unknown): v is LineItem {
  return (
    isObject(v) &&
    isString(v.product_id) &&
    isString(v.name) &&
    isInt(v.quantity) &&
    isInt(v.unit_price_cents) &&
    isInt(v.total_cents)
  );
}

function isQuoteResponse(v: unknown): v is QuoteResponse {
  return (
    isObject(v) &&
    Array.isArray(v.items) &&
    v.items.every(isLineItem) &&
    isInt(v.subtotal_cents) &&
    isInt(v.tax_cents) &&
    isInt(v.total_cents)
  );
}

function isCompleteResponse(v: unknown): v is CompleteResponse {
  return isObject(v) && isString(v.order_id) && isInt(v.total_cents);
}

function isErrorResponse(v: unknown): v is ErrorResponse {
  return (
    isObject(v) &&
    isString(v.error) &&
    (v.details === undefined || (Array.isArray(v.details) && v.details.every(isString)))
  );
}

// ---------- HTTP and check helpers ----------

interface ApiResponse {
  status: number;
  body: unknown;
}

async function request(method: "GET" | "POST", path: string, payload?: unknown): Promise<ApiResponse> {
  const res = await fetch(`${BASE_URL}${path}`, {
    method,
    headers: payload === undefined ? undefined : { "Content-Type": "application/json" },
    body: payload === undefined ? undefined : JSON.stringify(payload),
  });

  const text = await res.text();
  let body: unknown = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = text;
  }
  return { status: res.status, body };
}

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function expectStatus(res: ApiResponse, expected: number): void {
  assert(
    res.status === expected,
    `Expected HTTP ${expected}, got ${res.status}: ${JSON.stringify(res.body)}`
  );
}

function shapeError(name: string, body: unknown): string {
  return `Response does not match ${name}: ${JSON.stringify(body)}`;
}

let passed = 0;
let failed = 0;

async function check(name: string, fn: () => Promise<void>): Promise<void> {
  try {
    await fn();
    passed++;
    console.log(`  ✓ ${name}`);
  } catch (err) {
    failed++;
    console.error(`  ✗ ${name}`);
    console.error(`      ${err instanceof Error ? err.message : String(err)}`);
  }
}

async function waitForApi(attempts = 30, delayMs = 1000): Promise<void> {
  for (let i = 1; i <= attempts; i++) {
    try {
      const res = await fetch(`${BASE_URL}/up`);
      if (res.ok) return;
    } catch {
      // Not reachable yet; retry.
    }
    await new Promise((resolve) => setTimeout(resolve, delayMs));
  }
  throw new Error(`API not reachable at ${BASE_URL} after ${attempts} attempts. Is it running (docker compose up)?`);
}

function requireProduct(product: Product | undefined): Product {
  if (!product) throw new Error("Skipped: no usable product found by the product list check");
  return product;
}

const expectedTax = (subtotal: number): number => Math.round(subtotal * 0.08);

// ---------- Checks ----------

async function main(): Promise<void> {
  console.log(`Verifying API at ${BASE_URL}\n`);
  await waitForApi();

  let product: Product | undefined;

  console.log("Products");

  await check("GET /products returns products with pagination", async () => {
    const res = await request("GET", "/products");
    expectStatus(res, 200);
    const body = res.body;
    assert(isProductListResponse(body), shapeError("ProductListResponse", body));
    assert(body.products.length > 0, "Expected at least one product. Is seed data loaded?");
    assert(body.pagination.page === 1, `Expected page 1, got ${body.pagination.page}`);

    product = body.products.find((p) => p.inventory_count >= 2);
    assert(product, "Expected at least one product with inventory_count >= 2");
  });

  await check("GET /products?category= filters by category", async () => {
    const p = requireProduct(product);
    assert(p.category, "Selected product has no category to filter by");
    const res = await request("GET", `/products?category=${encodeURIComponent(p.category)}`);
    expectStatus(res, 200);
    const body = res.body;
    assert(isProductListResponse(body), shapeError("ProductListResponse", body));
    assert(
      body.products.every((item) => item.category === p.category),
      `Expected only category "${p.category}"`
    );
  });

  await check("GET /products?limit=2 respects the limit", async () => {
    const res = await request("GET", "/products?limit=2");
    expectStatus(res, 200);
    const body = res.body;
    assert(isProductListResponse(body), shapeError("ProductListResponse", body));
    assert(body.products.length <= 2, `Expected at most 2 products, got ${body.products.length}`);
    assert(body.pagination.limit === 2, `Expected limit 2, got ${body.pagination.limit}`);
  });

  await check("GET /products/:id returns the product", async () => {
    const p = requireProduct(product);
    const res = await request("GET", `/products/${p.id}`);
    expectStatus(res, 200);
    const body = res.body;
    assert(isProduct(body), shapeError("Product", body));
    assert(body.id === p.id, `Expected id ${p.id}, got ${body.id}`);
  });

  await check("GET /products/:id returns 404 for a missing product", async () => {
    const res = await request("GET", `/products/${MISSING_ID}`);
    expectStatus(res, 404);
    assert(isErrorResponse(res.body), shapeError("ErrorResponse", res.body));
  });

  console.log("\nCheckout");

  await check("POST /checkout/quote returns correct totals", async () => {
    const p = requireProduct(product);
    const res = await request("POST", "/checkout/quote", {
      items: [{ product_id: p.id, quantity: 2 }],
    });
    expectStatus(res, 200);
    const body = res.body;
    assert(isQuoteResponse(body), shapeError("QuoteResponse", body));

    const subtotal = p.price_cents * 2;
    assert(body.items[0]?.total_cents === subtotal, "Line item total is incorrect");
    assert(body.subtotal_cents === subtotal, `Expected subtotal ${subtotal}, got ${body.subtotal_cents}`);
    assert(body.tax_cents === expectedTax(subtotal), `Expected tax ${expectedTax(subtotal)}, got ${body.tax_cents}`);
    assert(
      body.total_cents === subtotal + body.tax_cents,
      `Total ${body.total_cents} does not equal subtotal + tax`
    );
  });

  await check("POST /checkout/quote rejects an empty cart with 400", async () => {
    const res = await request("POST", "/checkout/quote", { items: [] });
    expectStatus(res, 400);
    assert(isErrorResponse(res.body), shapeError("ErrorResponse", res.body));
    assert(res.body.error === "Cart is empty", `Unexpected error: ${res.body.error}`);
  });

  await check("POST /checkout/quote rejects quantity above inventory with 400", async () => {
    const p = requireProduct(product);
    const res = await request("POST", "/checkout/quote", {
      items: [{ product_id: p.id, quantity: p.inventory_count + 1 }],
    });
    expectStatus(res, 400);
    assert(isErrorResponse(res.body), shapeError("ErrorResponse", res.body));
    assert(res.body.error === "Insufficient inventory", `Unexpected error: ${res.body.error}`);
  });

  await check("POST /checkout/complete rejects an invalid email with 422", async () => {
    const p = requireProduct(product);
    const res = await request("POST", "/checkout/complete", {
      email: "not-an-email",
      items: [{ product_id: p.id, quantity: 1 }],
    });
    expectStatus(res, 422);
    assert(isErrorResponse(res.body), shapeError("ErrorResponse", res.body));
  });

  await check("POST /checkout/complete creates an order and decrements inventory", async () => {
    const p = requireProduct(product);

    const before = await request("GET", `/products/${p.id}`);
    expectStatus(before, 200);
    assert(isProduct(before.body), shapeError("Product", before.body));
    const startingInventory = before.body.inventory_count;

    const res = await request("POST", "/checkout/complete", {
      email: "verify@example.com",
      items: [{ product_id: p.id, quantity: 1 }],
    });
    expectStatus(res, 201);
    const body = res.body;
    assert(isCompleteResponse(body), shapeError("CompleteResponse", body));
    const expectedTotal = p.price_cents + expectedTax(p.price_cents);
    assert(body.total_cents === expectedTotal, `Expected total ${expectedTotal}, got ${body.total_cents}`);

    const after = await request("GET", `/products/${p.id}`);
    expectStatus(after, 200);
    assert(isProduct(after.body), shapeError("Product", after.body));
    assert(
      after.body.inventory_count === startingInventory - 1,
      `Expected inventory ${startingInventory - 1}, got ${after.body.inventory_count}`
    );
  });

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed > 0 ? 1 : 0);
}

main().catch((err: unknown) => {
  console.error(`\nVerification aborted: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
