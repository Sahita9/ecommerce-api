require "test_helper"

class CheckoutsTest < ActionDispatch::IntegrationTest
  setup do
    @product = create_product(name: "Gin", price_cents: 1000, inventory_count: 5)
  end

  def cart(quantity: 1, product_id: @product.id.to_s)
    { items: [{ product_id: product_id, quantity: quantity }] }
  end

  test "quote returns line items and totals with 8% tax" do
    post quote_checkout_path, params: cart(quantity: 3), as: :json

    assert_response :ok
    body = response.parsed_body
    assert_equal 3000, body["subtotal_cents"]
    assert_equal 240, body["tax_cents"]
    assert_equal 3240, body["total_cents"]
    assert_equal 3, body["items"].first["quantity"]
    assert_equal 1000, body["items"].first["unit_price_cents"]
  end

  test "quote does not change inventory" do
    post quote_checkout_path, params: cart(quantity: 2), as: :json

    assert_equal 5, @product.reload.inventory_count
  end

  test "quote rejects an empty cart" do
    post quote_checkout_path, params: { items: [] }, as: :json

    assert_response :bad_request
    assert_equal "Cart is empty", response.parsed_body["error"]
  end

  test "quote rejects an unknown product" do
    post quote_checkout_path, params: cart(product_id: BSON::ObjectId.new.to_s), as: :json

    assert_response :bad_request
    assert_equal "Product not found", response.parsed_body["error"]
  end

  test "quote rejects an invalid quantity" do
    post quote_checkout_path, params: cart(quantity: 0), as: :json

    assert_response :bad_request
    assert_equal "Invalid quantity", response.parsed_body["error"]
  end

  test "quote rejects quantity above inventory" do
    post quote_checkout_path, params: cart(quantity: 6), as: :json

    assert_response :bad_request
    assert_equal "Insufficient inventory", response.parsed_body["error"]
  end

  test "complete creates an order and decrements inventory" do
    assert_difference -> { Order.count }, 1 do
      post complete_checkout_path, params: cart(quantity: 2).merge(email: "buyer@example.com"), as: :json
    end

    assert_response :created
    body = response.parsed_body
    assert_equal 2160, body["total_cents"]

    order = Order.find(body["order_id"])
    assert_equal "buyer@example.com", order.email
    assert_equal "completed", order.status
    assert_equal 3, @product.reload.inventory_count
  end

  test "complete rejects an invalid email without creating an order or changing inventory" do
    assert_no_difference -> { Order.count } do
      post complete_checkout_path, params: cart.merge(email: "not-an-email"), as: :json
    end

    assert_response :unprocessable_content
    assert_includes response.parsed_body["details"], "Email is invalid"
    assert_equal 5, @product.reload.inventory_count
  end
end
