# The dev environment. Run through ../tf.sh dev <command>.
# After an apply, copy the hyperdrive_id output into backend/wrangler.jsonc.

terraform {
  required_version = ">= 1.6"
  required_providers {
    cloudflare = {
      source  = "cloudflare/cloudflare"
      version = "~> 5.0"
    }
  }
  # State in the R2 bucket forever-tfstate (S3 API). tf.sh passes the bucket
  # and the account's endpoint at init; credentials are the R2 key pair in
  # AWS_ACCESS_KEY_ID / AWS_SECRET_ACCESS_KEY.
  backend "s3" {
    key                         = "dev/terraform.tfstate"
    region                      = "auto"
    skip_credentials_validation = true
    skip_region_validation      = true
    skip_requesting_account_id  = true
    skip_metadata_api_check     = true
    skip_s3_checksum            = true
    use_path_style              = true
  }
}

provider "cloudflare" {} # reads CLOUDFLARE_API_TOKEN

variable "account_id" {
  type = string
}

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

module "env" {
  source            = "../modules/environment"
  account_id        = var.account_id
  environment       = "dev"
  postgres          = var.postgres
  postgres_password = var.postgres_password
}

output "worker_name" { value = module.env.worker_name }
output "files_bucket" { value = module.env.files_bucket }
output "backups_bucket" { value = module.env.backups_bucket }
output "hyperdrive_id" { value = module.env.hyperdrive_id }
