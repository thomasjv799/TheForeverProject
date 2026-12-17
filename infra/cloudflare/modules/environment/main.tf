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

# The API's own hostname (e.g. api.example.com) on a zone in this account.
# Null until there is a domain: the Worker stays on workers.dev (#19).
variable "domain" {
  type = object({
    hostname = string
    zone_id  = string
  })
  default = null
}

# How long nightly backups are kept.
variable "backup_retention_days" {
  type    = number
  default = 30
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

# Nightly JSON exports of the database (forever_api.backup, the Worker's cron).
resource "cloudflare_r2_bucket" "backups" {
  account_id = var.account_id
  name       = "${local.prefix}-backups"
  location   = "apac"
}

resource "cloudflare_r2_bucket_lifecycle" "backups" {
  account_id  = var.account_id
  bucket_name = cloudflare_r2_bucket.backups.name
  rules = [{
    id         = "expire-old-backups"
    enabled    = true
    conditions = { prefix = "" }
    delete_objects_transition = {
      condition = {
        type    = "Age"
        max_age = var.backup_retention_days * 24 * 60 * 60 # seconds
      }
    }
  }]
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

  # Wrangler owns these on every deploy: its tags (cf:environment,
  # cf:service) and Workers Logs, from wrangler.jsonc's observability.
  lifecycle {
    ignore_changes = [tags, observability]
  }
}

resource "cloudflare_workers_custom_domain" "api" {
  count      = var.domain == null ? 0 : 1
  account_id = var.account_id
  hostname   = var.domain.hostname
  zone_id    = var.domain.zone_id
  service    = cloudflare_worker.api.name
}

output "worker_name" {
  value = cloudflare_worker.api.name
}

output "files_bucket" {
  value = cloudflare_r2_bucket.files.name
}

output "backups_bucket" {
  value = cloudflare_r2_bucket.backups.name
}

output "url" {
  value = var.domain == null ? null : "https://${var.domain.hostname}"
}

output "hyperdrive_id" {
  value = one(cloudflare_hyperdrive_config.postgres[*].id)
}
