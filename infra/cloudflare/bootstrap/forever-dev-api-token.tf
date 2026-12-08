# Record of the Cloudflare API token "forever-dev", created by hand in the
# dashboard on 8 Dec 2026 (scripts/setup-credentials.sh, stage 2), exported as
# Terraform. Its value lives only in .env and the GitHub secret
# CLOUDFLARE_API_TOKEN, never here.
#
# This folder is NOT applied: it has no provider or backend, and the dev and
# prod Terraform (#4, #5) live elsewhere. Keep it as the reference for what the
# token can do, and use it to recreate the token if it's lost or expires.
#
# Expires 2027-01-07T18:29:59Z (7 Jan 2027, 23:59 IST).

resource "cloudflare_api_token" "forever_dev" {
  name       = "forever-dev"

  policies = [{
    effect = "allow"
    permission_groups = [{
      id = "c8fed203ed3043cba015a93ad1616f1f"
      }, {
      id = "4755a26eedb94da69e1066d98aa820be"
      }, {
      id = "82e64a83756745bbbb1c9c2701bf816b"
      }, {
      id = "2072033d694d415a936eaeb94e6405b8"
      }, {
      id = "28f4b596e7d643029c524985477ae49a"
    }]
    resources = jsonencode({
      "com.cloudflare.api.account.zone.*" = "*"
    })
  }, {
    effect = "allow"
    permission_groups = [{
      id = "4dc8917b4b40457d88d3035d5dadb054"
      }, {
      id = "01aab63d6e064d7a8160339985d2db19"
      }, {
      id = "2dd44e425a914fb98f8d1ddbbcd66915"
      }, {
      id = "7ea222f6d5064cfa89ea366d7c1fee89"
      }, {
      id = "b05b28e839c54467a7d6cba5d3abb5a3"
      }, {
      id = "08e61dabe81a422dab0dea6fdef1a98a"
      }, {
      id = "0f4841f80adb4bada5a09493300e7f8d"
      }, {
      id = "abe9cecdf3234d5da2a8d7a6adc9aebf"
      }, {
      id = "9c35051ed89842839a637f81448d8c7c"
      }, {
      id = "0974adb35b73411a84ebcc8e91cc29eb"
      }, {
      id = "4f3196a5c95747b6ad82e34e1d0a694f"
      }, {
      id = "b219cc392cc843cfab473cf3abd06c5b"
      }, {
      id = "26bc23f853634eb4bff59983b9064fde"
      }, {
      id = "84b9a6a947474555aeb43a82300ce145"
      }, {
      id = "b8b7514ce5364cd8ac0455f3eb16eb5f"
      }, {
      id = "796da9664bba4f03b2fc934b5ee86091"
      }, {
      id = "e985ca9351db460faebbe8681c48e560"
      }, {
      id = "de99c87e48d642ce8c985d027905b475"
      }, {
      id = "99ff99e4e30247a99d3777a8c4c18541"
      }, {
      id = "91f7ce32fa614d73b7e1fc8f0e78582b"
      }, {
      id = "f6f99815bf8f4f7abffe6bc73873a5b9"
      }, {
      id = "7a3629ac278d41adbfac30094a94f778"
      }, {
      id = "05a2a65760a546439ed29762b163cece"
      }, {
      id = "1d9f8b86d5d84ce497fc64a620be96e5"
      }, {
      id = "b89a480218d04ceb98b4fe57ca29dc1f"
      }, {
      id = "d2211ced11a34102bd128dd5b3910a7c"
      }, {
      id = "c549844593894d73b03ed3c17b2af00c"
      }, {
      id = "c57ea647ef654b47bc8944fa739b570d"
      }, {
      id = "cfa964bcdafc4ab39704e7476154e41b"
      }, {
      id = "de7a688cc47d43bd9ea700b467a09c96"
      }, {
      id = "4f1071168de8466e9808de86febfc516"
      }, {
      id = "fb39996ee9044d2a8725921e02744b39"
      }, {
      id = "ece81d7757ff406cad61f221a4920d55"
      }, {
      id = "188050337e3b4ede82ccf6fb9c2e5849"
      }, {
      id = "c1fde68c7bcc44588cbb6ddbc16d6480"
      }, {
      id = "56b2af4817c84ad99187911dc3986c23"
      }, {
      id = "3e4e20ee40b9475dae22201c468fdb70"
      }, {
      id = "a7a233f9604845c787d4c8c39ac09c21"
      }, {
      id = "d07270cea5484b08ad6440c985af2148"
      }, {
      id = "f3604047d46144d2a3e9cf4ac99d7f16"
      }, {
      id = "d79c5e2a405b4516a322432287d40c31"
      }, {
      id = "71b0df4c5b6c4d3196f4428d7a6580ea"
      }, {
      id = "477938ebf30f4bc781d5cb94a8710606"
      }, {
      id = "7cf72faf220841aabcfdfab81c43c4f6"
      }, {
      id = "374b03fa229f4eb6b011bb1cd7f235ee"
      }, {
      id = "da5fe84b9c5446a0a5955b673fafa288"
      }, {
      id = "47b936e2027140c0a474cac8887b8c29"
      }, {
      id = "686ab9a8b3854f25a1474f302d14b68d"
      }, {
      id = "9ade9cfc8f8949bcb2371be2f0ec8db1"
      }, {
      id = "9e5a9912439940fca5898b5b8dc6d1a5"
      }, {
      id = "cfcbe618502b47378b5f93927ece1add"
      }, {
      id = "65ec50cbde3d4c838bbe7500024d5745"
      }, {
      id = "00ec19a0d4fa4e4aae23b50bf04c0630"
      }, {
      id = "3b376e0aa52c41cbb6afc9cab945afa8"
      }, {
      id = "1cd960c063a0448481343372c963d8c7"
      }, {
      id = "c1968d31028d4239976ec3bc4750bbf6"
      }, {
      id = "07cf1c1952a84b13b2cd542f3d2f29ab"
      }, {
      id = "4f1276d1e7e34c32a5012bbe02ece86d"
      }, {
      id = "efea2ab8357b47888938f101ae5e053f"
      }, {
      id = "cf9353ed7978436e8fb20c03fce26449"
      }, {
      id = "8764961c1edb4274be129d630b0b2671"
      }, {
      id = "eeffa4d16812430cb4a0ae9e7f46fc24"
      }, {
      id = "ce47b3e926ba4fb2804528f59d5bf680"
      }, {
      id = "192192df92ee43ac90f2aeeffce67e35"
      }, {
      id = "dee7c22a57674abea8f942110b094717"
      }, {
      id = "af1c363c35ba45b9a8c682ae50eb3f99"
      }, {
      id = "04e557c45f60434c88a23b9f7c8169af"
      }, {
      id = "5f48a472240a4b489a21d43bd19a06e1"
      }, {
      id = "95d69e8d6d5144bfb0923667355d9f11"
      }, {
      id = "29eefa0805f94fdfae2b058b5b52f319"
      }, {
      id = "5272e56105d04b5897466995b9bd4643"
      }, {
      id = "2d5b4b1f6c89487bb7184c2c1dcd3bf1"
      }, {
      id = "23b43337688744f7b87905848733e335"
      }, {
      id = "fa4f07d72d5546aabb6bec9a4a399045"
      }, {
      id = "a9846a16265d4c9aa9729043886269fd"
      }, {
      id = "6b60a5a87cae475da7e76e77e4209dd5"
      }, {
      id = "4d62ccf834df44808bc9283d65c4e4e9"
      }, {
      id = "212c9ff247b9406d990c017482afb3a5"
      }, {
      id = "e763fae6ee95443b8f56f19213c5f2a5"
      }, {
      id = "27beb7f8333b41e2b946f0e23cd8091e"
      }, {
      id = "0cf6473ad41449e7b7b743d14fc20c60"
      }, {
      id = "df1577df30ee46268f9470952d7b0cdf"
      }, {
      id = "9159aeca78b949818ec1556aa42ffd2e"
      }, {
      id = "4657621393f94f83b8ef94adba382e48"
      }, {
      id = "59059f0c977b44f8b1c18e0aaf91c369"
      }, {
      id = "9d24387c6e8544e2bc4024a03991339f"
      }, {
      id = "6a315a56f18441e59ed03352369ae956"
      }, {
      id = "b84a912ebb4a418888fec65f65c8ff3b"
      }, {
      id = "3a46c728a0a040d5a65cd8e2f3bc6935"
      }, {
      id = "02b71f12bb0748e9af8126494e181342"
      }, {
      id = "3d85e9514f944bb4912c5871d92e5af5"
      }, {
      id = "967ecf860a244dd1911a0331a0af582a"
      }, {
      id = "17fc856c4ebe49d4bb70f8e4744398cf"
      }, {
      id = "429a068902904c5a9ed9fc267c67da9a"
      }, {
      id = "9903141175024a20a4aced2a7cbf6a2c"
      }, {
      id = "ce18edbdcebf465e9d6d1d2fc80ffd42"
      }, {
      id = "0b7793327a1a417681e4d49ee233e184"
      }, {
      id = "42ef6300d09f4177b9b2ca522c418847"
      }, {
      id = "050531528b044d58bbb71666fef7c07c"
      }, {
      id = "e247aedd66bd41cc9193af0213416666"
      }, {
      id = "14b9cf2f410f4c0c9a16bb10a81c0e0b"
      }, {
      id = "fd7f886c75a244389e892c4c3c068292"
      }, {
      id = "84a7755d54c646ca87cd50682a34bf7c"
      }, {
      id = "dfe525ec7b07472c827d8d009178b2ac"
      }, {
      id = "b0568182c2d546f998c2ea17999e3334"
      }, {
      id = "9bb90620717647a39679e1d951f140d6"
      }, {
      id = "b9588b65fdc04d5f9170816e2fef96e2"
      }, {
      id = "58abbad6d2ce40abb2594fbe932a2e0e"
      }, {
      id = "1d80f6f165ea47f2b55d4a393fd697de"
      }, {
      id = "5e33b7d77788455c9fdf18cbd38ee5a0"
      }, {
      id = "595409c54a24444b80a495620b2d614c"
      }, {
      id = "de21485a24744b76a004aa153898f7fe"
      }, {
      id = "18ac4526dc844013a799d8406a0ebb12"
      }, {
      id = "a9a99455bf3245f6a5a244f909d74830"
      }, {
      id = "f0ba3733e746429182fcd40ec648c066"
      }, {
      id = "5d78fd7895974fd0bdbbbb079482721b"
      }, {
      id = "5d613a610b294788a29572aaac2f254d"
      }, {
      id = "1799edaae5db489294430e20d9b519e0"
      }, {
      id = "a92d2450e05d4e7bb7d0a64968f83d11"
      }, {
      id = "ad99c5ae555e45c4bef5bdf2678388ba"
      }, {
      id = "cfd39eebc07c4e3ea849e4b3d2644637"
      }, {
      id = "8b47d2786a534c08a1f94ee8f9f599ef"
      }, {
      id = "66c1ed49f4ed46098b75696a6d4ee3c9"
      }, {
      id = "45db74139a62490b9b60eb7c4f34994b"
      }, {
      id = "f45430d92e2b4a6cb9f94f2594c141b8"
      }, {
      id = "b4992e1108244f5d8bfbd5744320c2e1"
      }, {
      id = "1a71c399035b4950a1bd1466bbe4f420"
      }, {
      id = "05880cd1bdc24d8bae0be2136972816b"
      }, {
      id = "3f376c8e6f764a938b848bd01c8995c4"
      }, {
      id = "07f91e3e32b647ffae0178d884f23ee0"
      }, {
      id = "f5d857f67f144e3c8bacea88c17d4a13"
      }, {
      id = "bf7481a1826f439697cb59a20b22293e"
      }, {
      id = "e086da7e2179491d91ee5f35b3ca210a"
      }, {
      id = "09b2857d1c31407795e75e3fed8617a1"
      }, {
      id = "721b2f51fba74871bd361de65aeb7e03"
      }, {
      id = "1af1fa2adc104452b74a9a3364202f20"
    }]
    resources = jsonencode({
      "com.cloudflare.api.account.*" = "*"
    })
  }, {
    effect = "allow"
    permission_groups = [{
      id = "3518d0f75557482e952c6762d3e64903"
      }, {
      id = "8acbe5bb0d54464ab867149d7f7cf8ac"
    }]
    resources = jsonencode({
      "com.cloudflare.api.user.87a26653d3847fcf17b4403003e1f9b3" = "*"
    })
  }]

  expires_on = "2027-01-07T18:29:59Z"
}
