# One environment (dev or prod) of the backend on Cloudflare.
#
# Terraform owns the resources; the Worker's code, versions and migrations are
# deployed by pywrangler from GitHub Actions, so the Worker here is a shell.

terraform {
  required_providers {
    cloudflare = {
      source  = "cloudflare/cloudflare"
      version = "~> 5.0"
    }
  }
}

variable "account_id" {
  type = string
}

variable "environment" {
  type = string
  validation {
    condition     = contains(["dev", "prod"], var.environment)
    error_message = "environment must be dev or prod."
  }
}

# The Postgres that Hyperdrive fronts (Neon, Singapore, per ADR 0001). Null
# until the environment has a database: then no Hyperdrive is created, so an
# environment can be planned before its database exists.
variable "postgres" {
  type = object({
    host     = string
    port     = number
    user     = string
    database = string
  })
  default = null
}

variable "postgres_password" {
  type      = string
  sensitive = true
  default   = null
}

locals {
  prefix = "forever-${var.environment}"
}

# Photos, receipts and documents. Asia-Pacific, near the database.
resource "cloudflare_r2_bucket" "files" {
  account_id = var.account_id
  name       = "${local.prefix}-files"
  location   = "apac"
}

# Query caching off: the app reads what it just wrote.
resource "cloudflare_hyperdrive_config" "postgres" {
  count      = var.postgres == null ? 0 : 1
  account_id = var.account_id
  name       = "${local.prefix}-neon"
  origin = {
    scheme   = "postgres"
    host     = var.postgres.host
    port     = var.postgres.port
    user     = var.postgres.user
    password = var.postgres_password
    database = var.postgres.database
  }
  caching = {
    disabled = true
  }
}

resource "cloudflare_worker" "api" {
  account_id = var.account_id
  name       = "forever-api-${var.environment}"

  # Serve on forever-api-<env>.<account>.workers.dev; the Google redirect URI
  # points there until a custom domain arrives (#19).
  subdomain = {
    enabled          = true
    previews_enabled = false
  }

  # Wrangler tags the Worker on every deploy (cf:environment, cf:service).
  lifecycle {
    ignore_changes = [tags]
  }
}

output "worker_name" {
  value = cloudflare_worker.api.name
}

output "files_bucket" {
  value = cloudflare_r2_bucket.files.name
}

output "hyperdrive_id" {
  value = one(cloudflare_hyperdrive_config.postgres[*].id)
}
