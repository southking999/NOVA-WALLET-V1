#!/usr/bin/env python3
"""Apply NOVA V1's seven-chain allowlist to pinned Unstoppable source trees.

The patch is intentionally revision-pinned and fails closed when upstream source
changes. It removes XMR (and other non-V1 modules) from product registration,
module wiring, creation defaults, watch-address routing and supported-chain lists.
It does not delete upstream vendor files or bypass their licences.
"""
from __future__ import annotations

import argparse
import re
import subprocess
from pathlib import Path

ANDROID_REV = "7427c0698059bab3ce67f62b36dc79dab9f544e5"
IOS_REV = "9e9891264094c102394f5e1a4326771f9c517bd9"
V1_UIDS = ["ethereum", "binance-smart-chain", "tron", "bitcoin", "solana", "stellar", "xrp"]


def verify_revision(source: Path, expected: str) -> None:
    actual = subprocess.check_output(
        ["git", "-C", str(source), "rev-parse", "HEAD"], text=True
    ).strip()
    if actual != expected:
        raise SystemExit(
            f"Refusing to patch unexpected upstream revision: expected {expected}, got {actual}"
        )


def read(source: Path, relative: str) -> str:
    path = source / relative
    if not path.is_file():
        raise SystemExit(f"Required pinned source file is missing: {path}")
    return path.read_text(encoding="utf-8")


def write(source: Path, relative: str, content: str) -> None:
    (source / relative).write_text(content, encoding="utf-8")


def replace_exact(content: str, old: str, new: str, label: str) -> str:
    count = content.count(old)
    if count == 1:
        return content.replace(old, new, 1)
    if count == 0 and new in content:
        return content
    raise SystemExit(f"Refusing to patch {label}: expected one exact source match, found {count}")


def replace_regex(content: str, pattern: str, replacement: str, label: str) -> str:
    updated, count = re.subn(pattern, replacement, content, count=1, flags=re.MULTILINE | re.DOTALL)
    if count == 1:
        return updated
    if replacement in content:
        return content
    raise SystemExit(f"Refusing to patch {label}: expected one source block, found {count}")


def scrub_android_build_credentials(source: Path) -> None:
    """Blank upstream provider credentials before compiling any local reference build."""
    p = "app/build.gradle.kts"
    content = read(source, p)
    content, count = re.subn(
        r'(buildConfigFieldString\("[A-Z0-9_]*KEY[A-Z0-9_]*",\s*)"[^"]*"(\))',
        r'\1""\2',
        content,
    )
    if count < 10:
        raise SystemExit(f"Refusing Android build: expected to scrub at least 10 upstream key fields, found {count}")

    for variable in ("uswapApiKeyAndroid", "uswapApiKeyFdroid"):
        content, replaced = re.subn(
            rf'(val {variable}\s*=\s*)"[^"]*"',
            r'\1""',
            content,
            count=1,
        )
        if replaced != 1:
            raise SystemExit(f"Refusing Android build: expected one {variable} definition, found {replaced}")

    for old, new in (
        ('storePassword = "testKeystore123"', 'storePassword = ""'),
        ('keyPassword = "testKeystore123"', 'keyPassword = ""'),
        ('keyAlias = "testKeystore"', 'keyAlias = "nova-reference-test"'),
    ):
        content = replace_exact(content, old, new, "Android upstream test signing credential")
    write(source, p, content)
    print(f"Scrubbed {count} embedded upstream provider-key fields and test signing credentials.")

def apply_android(source: Path) -> None:
    verify_revision(source, ANDROID_REV)

    p = "settings.gradle.kts"
    content = read(source, p)
    for module in ("zano", "monero", "zcash", "near", "ton", "thorchain"):
        line = f'include(":walletkit-chain-{module}")\n'
        content = content.replace(line, "")
    write(source, p, content)

    p = "app/build.gradle.kts"
    content = read(source, p)
    for module in ("zano", "monero", "zcash", "near", "ton", "thorchain"):
        line = f'    implementation(project(":walletkit-chain-{module}"))\n'
        content = content.replace(line, "")
    write(source, p, content)
    scrub_android_build_credentials(source)

    p = "walletkit/src/main/java/io/horizontalsystems/walletkit/core/managers/EvmBlockchainManager.kt"
    content = read(source, p)
    content = replace_regex(
        content,
        r"        val blockchainTypes = listOf\([\s\S]*?\n        \)",
        """        val blockchainTypes = listOf(
            BlockchainType.Ethereum,
            BlockchainType.BinanceSmartChain,
        )""",
        "Android EVM V1 chain list",
    )
    write(source, p, content)

    # Keep the product-wide supported list aligned with the EVM manager allowlist.
    # The upstream extension maintains a separate EVM list; changing only the manager
    # leaves Polygon and other EVM networks exposed through BlockchainType.supported.
    p = "walletkit/src/main/java/io/horizontalsystems/walletkit/core/MarketKitExtensions.kt"
    content = read(source, p)
    content = replace_regex(
        content,
        r"val BlockchainType\\.Companion\\.supported: List<BlockchainType>\\s+get\\(\\) = listOf\\([\\s\\S]*?\\n    \\)\\.plus\\(ChainRegistry\\.all\\.map \\{ it\\.blockchainType \\}\\)\\.distinct\\(\\)",
        """val BlockchainType.Companion.supported: List<BlockchainType>
    get() = listOf(
        BlockchainType.Ethereum,
        BlockchainType.BinanceSmartChain,
    ).plus(ChainRegistry.all.map { it.blockchainType }).distinct()""",
        "Android product-wide supported-chain allowlist",
    )
    write(source, p, content)

    p = "app/src/main/java/io/horizontalsystems/bankwallet/MainApp.kt"
    main_app = """package io.horizontalsystems.bankwallet

import io.horizontalsystems.bankwallet.core.providers.AppConfigProvider
import io.horizontalsystems.marketkit.models.BlockchainType
import io.horizontalsystems.walletkit.chain.bitcoin.BitcoinChainPlugin
import io.horizontalsystems.walletkit.chain.evm.EvmChainPlugin
import io.horizontalsystems.walletkit.chain.solana.SolanaChainPlugin
import io.horizontalsystems.walletkit.chain.stellar.StellarChainPlugin
import io.horizontalsystems.walletkit.chain.tron.TronChainPlugin
import io.horizontalsystems.walletkit.chain.xrp.XrpChainPlugin
import io.horizontalsystems.walletkit.core.ILocalStorage
import io.horizontalsystems.walletkit.core.chain.ChainRegistry
import io.horizontalsystems.walletkit.core.managers.EvmBlockchainManager
import io.horizontalsystems.walletkit.core.providers.IAppConfigProvider

/**
 * NOVA V1 app composition root.
 *
 * Only BTC, ETH, BNB, TRX, SOL, XLM and XRP are registered. EVM networks
 * are deliberately restricted to Ethereum and BNB Smart Chain.
 */
class MainApp : io.horizontalsystems.walletkit.core.App() {
    override fun createAppConfigProvider(localStorage: ILocalStorage): IAppConfigProvider =
        AppConfigProvider(localStorage)

    override fun registerChainPlugins() {
        EvmBlockchainManager.blockchainTypes.forEach { blockchainType ->
            ChainRegistry.register(EvmChainPlugin(blockchainType))
        }
        ChainRegistry.register(TronChainPlugin())
        ChainRegistry.register(BitcoinChainPlugin())
        ChainRegistry.register(SolanaChainPlugin({ BuildConfig.ALCHEMY_API_KEY }, { BuildConfig.SOLANA_JUPITER_API_KEY }))
        ChainRegistry.register(StellarChainPlugin())
        ChainRegistry.register(XrpChainPlugin())
    }
}
"""
    write(source, p, main_app)

    p = "walletkit/src/main/java/io/horizontalsystems/walletkit/modules/createaccount/CreateAccountModule.kt"
    content = read(source, p)
    content = replace_regex(
        content,
        r"    val defaultTokenQueries = listOf\([\s\S]*?\n    \)",
        """    val defaultTokenQueries = listOf(
        TokenQuery(BlockchainType.Bitcoin, TokenType.Derived(TokenType.Derivation.Bip84)),
        TokenQuery(BlockchainType.Ethereum, TokenType.Native),
        TokenQuery(BlockchainType.BinanceSmartChain, TokenType.Native),
        TokenQuery(BlockchainType.Tron, TokenType.Native),
        TokenQuery(BlockchainType.Solana, TokenType.Native),
        TokenQuery(BlockchainType.Stellar, TokenType.Native),
        TokenQuery(BlockchainType.Xrp, TokenType.Native),
    )""",
        "Android new-wallet default token list",
    )
    write(source, p, content)

    p = "walletkit/src/main/java/io/horizontalsystems/walletkit/modules/watchaddress/WatchAddressModule.kt"
    content = read(source, p)
    content = replace_regex(
        content,
        r"    val supportedBlockchainTypes = buildList \{[\s\S]*?\n    \}",
        """    val supportedBlockchainTypes = listOf(
        BlockchainType.Ethereum,
        BlockchainType.BinanceSmartChain,
        BlockchainType.Tron,
        BlockchainType.Bitcoin,
        BlockchainType.Stellar,
        BlockchainType.Xrp,
        BlockchainType.Solana,
    )""",
        "Android watch-address allowlist",
    )
    write(source, p, content)

    p = "app/src/main/java/io/horizontalsystems/bankwallet/core/providers/AppConfigProvider.kt"
    content = read(source, p)
    content = "".join(
        line for line in content.splitlines(keepends=True)
        if "BlockchainType.Monero to" not in line
    )
    write(source, p, content)

    p = "app/src/test/java/io/horizontalsystems/bankwallet/ChainBehaviorParityTest.kt"
    content = read(source, p)
    excluded_imports = (
        "BitcoinCashChainPlugin", "DashChainPlugin", "ECashChainPlugin",
        "LitecoinChainPlugin", "MoneroChainPlugin", "NearChainPlugin",
        "ZanoChainPlugin", "ZcashChainPlugin", "MayachainChainPlugin",
        "ThorchainChainPlugin", "TonChainPlugin",
    )
    content = "".join(
        line for line in content.splitlines(keepends=True)
        if not any(name in line for name in excluded_imports)
    )
    content = replace_regex(
        content,
        r"    @Before\s+fun registerChainPlugins\(\) \{[\s\S]*?\n    \}",
        """    @Before
    fun registerChainPlugins() {
        ChainRegistry.register(TronChainPlugin())
        ChainRegistry.register(BitcoinChainPlugin())
        ChainRegistry.register(SolanaChainPlugin(
            { error("Alchemy key is not available in unit tests") },
            { error("Jupiter key is not available in unit tests") },
        ))
        ChainRegistry.register(StellarChainPlugin())
        ChainRegistry.register(XrpChainPlugin())
    }""",
        "Android parity-test V1 plugin registration",
    )
    for account_or_token in (
        "Jetton", "Nep141", "ThorchainAsset", "ZanoAsset",
        "MoneroMnemonic", "TonAddress", "NearAddress", "ThorchainAddress",
        "MayachainAddress", "MoneroWatchAccount", "ZcashViewingKey",
    ):
        content = "".join(
            line for line in content.splitlines(keepends=True)
            if f'"{account_or_token}" to ' not in line
        )
    assertion = """    @Test
    fun onlySevenNovaV1ChainsAreExposed() {
        assertEquals(
            listOf("ethereum", "binance-smart-chain", "tron", "bitcoin", "solana", "stellar", "xrp"),
            BlockchainType.supported.map { it.uid }
        )
        assertEquals(false, BlockchainType.supported.any { it.uid == "monero" })
    }

"""
    content = replace_exact(
        content,
        "    private fun dump(): String = buildString {",
        assertion + "    private fun dump(): String = buildString {",
        "Android parity-test seven-chain assertion",
    )
    write(source, p, content)

    # The allowlist is the source of truth for the generated parity fixture.
    print("Android V1 overlay applied: app wiring is restricted to BTC/ETH/BNB/TRX/SOL/XLM/XRP.")
    print("Regenerate chain-behavior-parity.txt by running ChainBehaviorParityTest with -PupdateParityFixture=true.")


def apply_ios(source: Path) -> None:
    verify_revision(source, IOS_REV)

    p = "packages/WalletCore/Sources/WalletCore/Extensions/BlockchainType.swift"
    content = read(source, p)
    old_supported = """    static let supported: [BlockchainType] = [
        .bitcoin,
        .bitcoinCash,
        .ecash,
        .litecoin,
        .dash,
        .zcash,
        .monero,
        .zano,
        .ethereum,
        .polygon,
        .avalanche,
        .optimism,
        .arbitrumOne,
        .gnosis,
        .fantom,
        .base,
        .zkSync,
        .robinhood,
        .arc,
        .binanceSmartChain,
        .tron,
        .thorChain,
        .mayaChain,
        .ton,
        .stellar,
        .xrp,
        .near,
        .solana,
    ]"""
    new_supported = """    static let supported: [BlockchainType] = [
        .bitcoin,
        .ethereum,
        .binanceSmartChain,
        .tron,
        .solana,
        .stellar,
        .xrp,
    ]"""
    content = replace_exact(content, old_supported, new_supported, "iOS V1 supported-chain list")
    content = replace_exact(content, "            .monero,\n", "", "iOS V1 chain ordering")
    content = replace_exact(
        content,
        "        case .zcash, .monero, .zano: return [.birthdayHeight]",
        "        case .zcash, .zano: return [.birthdayHeight]",
        "iOS restore setting routing",
    )
    content = replace_exact(
        content,
        """        case .moneroWatchAccount:
            return self == .monero
        case .moneroMnemonic:
            return self == .monero""",
        """        case .moneroWatchAccount, .moneroMnemonic:
            return false""",
        "iOS Monero account-type support",
    )
    content = replace_exact(content, '        case .monero: return "XMR"\n', "", "iOS XMR description")
    content = replace_exact(content, "        case .monero: return 120\n", "", "iOS XMR block-time route")
    content = replace_exact(
        content,
        "        case .solana, .unsupported: return nil",
        "        case .monero, .solana, .unsupported: return nil",
        "iOS unsupported-chain block-time fallback",
    )
    write(source, p, content)

    p = "packages/WalletCore/Sources/WalletCore/Core/Address/BlockchainType+UriScheme.swift"
    content = read(source, p)
    content = replace_exact(content, '        case .monero: return "monero"\n', "", "iOS Monero URI scheme")
    content = replace_exact(
        content,
        "        case .bitcoin, .litecoin, .dash, .zcash, .tron, .ton, .monero, .zano, .stellar, .solana, .xrp: return true",
        "        case .bitcoin, .litecoin, .dash, .zcash, .tron, .ton, .zano, .stellar, .solana, .xrp: return true",
        "iOS Monero URI prefix handling",
    )
    write(source, p, content)

    p = "Unstoppable/Tests/Address/AddressUriParserBaselineTests.swift"
    content = read(source, p)
    content = replace_exact(
        content,
        "    @Test\\n    func parseBitcoinCashKeepsSchemePrefix()",
        '    @Test(.disabled("NOVA V1 excludes Bitcoin Cash; upstream regression test retained."))\\n    func parseBitcoinCashKeepsSchemePrefix()',
        "iOS non-V1 Bitcoin Cash test exclusion",
    )
    content = replace_exact(
        content,
        "    @Test\\n    func parseECashKeepsSchemePrefix()",
        '    @Test(.disabled("NOVA V1 excludes eCash; upstream regression test retained."))\\n    func parseECashKeepsSchemePrefix()',
        "iOS non-V1 eCash test exclusion",
    )
    content = replace_regex(
        content,
        r"    @Test\s+func parseMonero\(\) throws \{[\s\S]*?\n    \}\n",
        "",
        "iOS Monero URI positive test",
    )
    content = replace_regex(
        content,
        r"    @Test\s+func customSchemeHandlingPreservesOriginalScheme\(\) throws \{[\s\S]*?\n    \}\n",
        "",
        "iOS Monero custom-scheme positive test",
    )
    monero_disabled_test = """    @Test
    func moneroIsExcludedFromNovaV1SupportedNetworks() {
        #expect(!BlockchainType.supported.contains(.monero))
        #expect(BlockchainType.monero.uriScheme == nil)
    }

"""
    content = replace_exact(
        content,
        "    @Test\n    func parseGarbageNoColonThrowsNoUri()",
        monero_disabled_test + "    @Test\n    func parseGarbageNoColonThrowsNoUri()",
        "iOS Monero exclusion test",
    )
    write(source, p, content)

    p = "Unstoppable/Tests/ThorChain/ThorChainKitManagerTests.swift"
    content = read(source, p)
    content = replace_exact(
        content,
        "    @Test func concurrentSameAccountConstructionReturnsOneWrapper()",
        '    @Test(.disabled("NOVA V1 excludes THORChain; upstream concurrency regression test retained.")) func concurrentSameAccountConstructionReturnsOneWrapper()',
        "iOS non-V1 THORChain concurrency test exclusion",
    )
    write(source, p, content)

    p = "Unstoppable/Tests/ThorChain/ThorChainWatchAccountTests.swift"
    content = read(source, p)
    content = replace_exact(
        content,
        "    @Test func thorWatchSeesRuneAndThorAssets()",
        '    @Test(.disabled("NOVA V1 excludes THORChain; upstream watch-account test retained.")) func thorWatchSeesRuneAndThorAssets()',
        "iOS non-V1 THORChain watch test exclusion",
    )
    content = replace_exact(
        content,
        "    @Test func mayaWatchSeesCacaoOnly()",
        '    @Test(.disabled("NOVA V1 excludes MayaChain; upstream watch-account test retained.")) func mayaWatchSeesCacaoOnly()',
        "iOS non-V1 MayaChain watch test exclusion",
    )
    write(source, p, content)

    print("iOS V1 overlay applied: supported chains and URI routing are restricted to the seven NOVA chains.")
    print("Unreferenced upstream Monero implementation files are left intact; they are not in the supported product registry.")


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--platform", choices=("android", "ios", "all"), required=True)
    parser.add_argument("--source", type=Path, required=True)
    args = parser.parse_args()

    if args.platform in ("android", "all"):
        apply_android(args.source)
    if args.platform in ("ios", "all"):
        apply_ios(args.source)


if __name__ == "__main__":
    main()
