# Idempotent seeds: safe to run multiple times.
# Each product is matched by name and reset to these values.

products = [
  { name: "Cabernet Sauvignon 2021", category: "wine", description: "Full-bodied red with notes of blackcurrant.", price_cents: 2499, inventory_count: 50, active: true },
  { name: "Pinot Noir 2022", category: "wine", description: "Light red with cherry and earthy notes.", price_cents: 2199, inventory_count: 30, active: true },
  { name: "Sauvignon Blanc 2023", category: "wine", description: "Crisp white with citrus notes.", price_cents: 1599, inventory_count: 40, active: true },
  { name: "Small Batch Bourbon", category: "spirits", description: "Kentucky bourbon with caramel and oak.", price_cents: 4599, inventory_count: 100, active: true },
  { name: "London Dry Gin", category: "spirits", description: "Juniper-forward classic gin.", price_cents: 3299, inventory_count: 15, active: true },
  { name: "Rare Single Malt Scotch", category: "spirits", description: "Limited release, low stock.", price_cents: 8999, inventory_count: 2, active: true },
  { name: "Craft IPA 6-Pack", category: "beer", description: "Hoppy India pale ale.", price_cents: 1299, inventory_count: 60, active: true },
  { name: "Seasonal Stout 4-Pack", category: "beer", description: "Out of stock until next season.", price_cents: 1499, inventory_count: 0, active: true },
  { name: "Discontinued Rose", category: "wine", description: "Inactive product, hidden from the API.", price_cents: 1799, inventory_count: 25, active: false }
]

products.each do |attrs|
  product = Product.find_or_initialize_by(name: attrs[:name])
  product.update!(attrs)
end

puts "Seeded #{Product.count} products (#{Product.where(active: true).count} active)"
