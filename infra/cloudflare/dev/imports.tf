# The #4 feasibility test created these with its own Terraform state
# (prototype/dev.tfstate). Dev adopts them instead of recreating them, which
# keeps the Worker's workers.dev URL (the Google redirect URI depends on it)
# and the Hyperdrive id. Once applied these blocks are no-ops; they can be
# deleted after the import has reached the dev state.

import {
  to = module.env.cloudflare_r2_bucket.files
  id = "${var.account_id}/forever-dev-files/default"
}

import {
  to = module.env.cloudflare_hyperdrive_config.postgres[0]
  id = "${var.account_id}/5e356f5722dc479389d014df5fd34b14"
}

import {
  to = module.env.cloudflare_worker.api
  id = "${var.account_id}/614e3f8dd62246839056a7b7960e1583"
}
