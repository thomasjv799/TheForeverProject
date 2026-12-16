# The prod environment. Run through ../tf.sh prod <command>.
#
# Applied at the production launch (#19; docs/prod-launch.md). Its Hyperdrive
# appears once PROD_POSTGRES_URL is set, its custom domain once `domain` is.

terraform {
  required_version = ">= 1.6"
  required_providers {
    cloudflare = {
      source  = "cloudflare/cloudflare"
      version = "~> 5.0"
    }
  }
  backend "s3" {
    key                         = "prod/terraform.tfstate"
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

# The API's hostname once there is a domain, e.g.
# TF_VAR_domain='{"hostname":"api.example.com","zone_id":"..."}'.
variable "domain" {
  type = object({
    hostname = string
    zone_id  = string
  })
  default = null
}

module "env" {
  source            = "../modules/environment"
  account_id        = var.account_id
  environment       = "prod"
  postgres          = var.postgres
  postgres_password = var.postgres_password
  domain            = var.domain
}

output "worker_name" { value = module.env.worker_name }
output "files_bucket" { value = module.env.files_bucket }
output "backups_bucket" { value = module.env.backups_bucket }
output "url" { value = module.env.url }
output "hyperdrive_id" { value = module.env.hyperdrive_id }
