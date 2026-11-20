Rails.application.routes.draw do
  # Health check used to confirm the app is running
  get "up" => "rails/health#show", as: :rails_health_check

  resources :products, only: [:index, :show]

  resource :checkout, only: [] do
    post :quote
    post :complete
  end
end
