require "test_helper"

class ProductsTest < ActionDispatch::IntegrationTest
  test "index returns only active products, sorted by name, with pagination" do
    create_product(name: "Bourbon")
    create_product(name: "Ale")
    create_product(name: "Hidden Wine", active: false)

    get products_path

    assert_response :ok
    body = response.parsed_body
    assert_equal ["Ale", "Bourbon"], body["products"].map { |p| p["name"] }
    assert_equal({ "page" => 1, "limit" => 25, "total_count" => 2 }, body["pagination"])
  end

  test "index filters by category" do
    create_product(name: "Cabernet", category: "wine")
    create_product(name: "Gin", category: "spirits")

    get products_path, params: { category: "spirits" }

    assert_response :ok
    assert_equal ["Gin"], response.parsed_body["products"].map { |p| p["name"] }
  end

  test "index searches by name, case-insensitively" do
    create_product(name: "Pinot Noir")
    create_product(name: "Cabernet")

    get products_path, params: { query: "PINOT" }

    assert_response :ok
    assert_equal ["Pinot Noir"], response.parsed_body["products"].map { |p| p["name"] }
  end

  test "index paginates results" do
    %w[A B C].each { |name| create_product(name: name) }

    get products_path, params: { limit: 1, page: 2 }

    body = response.parsed_body
    assert_equal ["B"], body["products"].map { |p| p["name"] }
    assert_equal 3, body["pagination"]["total_count"]
  end

  test "index caps limit at 100" do
    get products_path, params: { limit: 500 }

    assert_equal 100, response.parsed_body["pagination"]["limit"]
  end

  test "show returns an active product" do
    product = create_product(name: "Gin", price_cents: 3299)

    get product_path(product.id.to_s)

    assert_response :ok
    body = response.parsed_body
    assert_equal product.id.to_s, body["id"]
    assert_equal "Gin", body["name"]
    assert_equal 3299, body["price_cents"]
  end

  test "show returns 404 for an inactive product" do
    product = create_product(active: false)

    get product_path(product.id.to_s)

    assert_response :not_found
    assert_equal "Product not found", response.parsed_body["error"]
  end

  test "show returns 404 for a missing product" do
    get product_path(BSON::ObjectId.new.to_s)

    assert_response :not_found
  end
end
