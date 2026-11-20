ENV["RAILS_ENV"] ||= "test"
require_relative "../config/environment"
require "rails/test_help"

module ActiveSupport
  class TestCase
    # Mongoid has no transactional fixtures, so wipe the test database
    # before each test to keep tests independent.
    setup do
      Mongoid.purge!
    end

    # Creates a valid product; override any attribute per test.
    def create_product(**attrs)
      Product.create!({
        name: "Test Product",
        category: "wine",
        description: "A test product",
        price_cents: 1000,
        inventory_count: 10,
        active: true
      }.merge(attrs))
    end
  end
end
