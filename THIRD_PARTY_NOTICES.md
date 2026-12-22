# Third-Party Notices

NOVA Wallet V1 combines NOVA-authored code with separately licensed upstream source. The root `LICENSE` applies to NOVA-authored project code, not to independently licensed third-party repositories, dependencies, datasets, fonts, icons or assets.

## Pinned upstream source repositories

| Component | Local path | Upstream repository | Pinned commit | Upstream license |
| --- | --- | --- | --- | --- |
| Trust Wallet Core | `third_party/trust-wallet-core` | https://github.com/trustwallet/wallet-core | `71059267f03eaf5f4024da36aa9717857ebdadc7` | Apache-2.0 |
| Gem Wallet | `third_party/gem-wallet` | https://github.com/gemwalletcom/wallet | `49603a31d38a5139ff5a8937c464f7bfb4a7d6f9` | GPL-3.0 at repository root; inspect component-level licenses |
| Unstoppable Android | `apps/android-native/upstream` | https://github.com/horizontalsystems/unstoppable-wallet-android | `12f51833051b9616f5788dd1c0fad83faec2ad76` | MIT |
| Unstoppable iOS | `apps/ios-native/upstream` | https://github.com/horizontalsystems/unstoppable-wallet-ios | `9e9891264094c102394f5e1a4326771f9c517bd9` | MIT |

The source revisions are pinned as Git submodules. Clone with `git clone --recurse-submodules` and run `git submodule update --init --recursive` to obtain the corresponding source trees.

## License handling rules

- Preserve each upstream repository's original license, copyright headers, `NOTICE` files, third-party license texts and attribution.
- Do not claim that NOVA owns or relicenses upstream contributions.
- Apache-2.0 is compatible with GPLv3 for inclusion in a GPLv3-covered combined work. MIT code may also be included subject to its notice conditions. This does not make every transitive dependency automatically compatible.
- NOVA-authored source and the combined distributed NOVA application are intended to comply with GPL-3.0, including providing the corresponding source for distributed binaries.
- Before release, generate a complete SBOM and a file/package-level SPDX inventory. Review every nested submodule, Gradle/Maven artifact, Swift Package, CocoaPod, Cargo crate, npm package, font, icon, image, dataset and SDK.
- Any component without an identified license, with incompatible terms, or carrying brand/API terms that do not permit NOVA's use must be replaced, isolated only after legal review, or used under written permission.
- Open-source licenses do not grant rights to use Gem, Unstoppable, Trust Wallet or other third-party trademarks, logos, product names, store assets or implied endorsements. NOVA must replace upstream product branding while retaining legal attribution.

## Release-source obligations

For each binary release, publish or provide the complete corresponding source for that exact release, including the NOVA commit, submodule commit pins, build scripts and required installation/build information under GPLv3 where applicable. Legal review is required for mobile marketplace distribution and any GPLv3 Section 6 installation-information obligations.

This file is an engineering license register, not a legal opinion or a completed SBOM. The current pinned source is not yet approved for production distribution.
