class ApplicationController < ActionController::API
  rescue_from ActionController::BadRequest, with: :render_bad_request
  rescue_from Mongoid::Errors::DocumentNotFound, with: :render_not_found
  rescue_from Mongoid::Errors::Validations, with: :render_unprocessable

  private

  # 400: invalid request (empty cart, invalid quantity, insufficient inventory, etc.)
  def render_bad_request(error)
    render json: { error: error.message }, status: :bad_request
  end

  # 404: record doesn't exist (or, for products, isn't active)
  def render_not_found(error)
    render json: { error: "#{error.klass.name} not found" }, status: :not_found
  end

  # 422: record failed model validations (e.g. invalid email on checkout)
  def render_unprocessable(error)
    render json: {
      error: "Validation failed",
      details: error.document.errors.full_messages
    }, status: :unprocessable_content
  end
end
