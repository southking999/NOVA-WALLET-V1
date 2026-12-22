#!/usr/bin/env python3
"""Verify the pinned NOVA integrated wallet sources and required seven-chain coverage.

This is a source-integrity gate only. It does not prove runtime functionality,
signing compatibility, security audit completion, or physical-device readiness.
"""
from __future__ import annotations

import configparser
import json
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
EXPECTED = {
    "apps/android-native/upstream": (
        "https://github.com/horizontalsystems/unstoppable-wallet-android.git",
        "12f51833051b9616f5788dd1c0fad83faec2ad76",
    ),
    "apps/ios-native/upstream": (
        "https://github.com/horizontalsystems/unstoppable-wallet-ios.git",
        "9e9891264094c102394f5e1a4326771f9c517bd9",
    ),
    "third_party/gem-wallet": (
        "https://github.com/gemwalletcom/wallet.git",
        "49603a31d38a5139ff5a8937c464f7bfb4a7d6f9",
    ),
    "third_party/trust-wallet-core": (
        "https://github.com/trustwallet/wallet-core.git",
        "71059267f03eaf5f4024da36aa9717857ebdadc7",
    ),
}
REQUIRED_COIN_IDS = {
    "bitcoin": 0,
    "ethereum": 60,
    "smartchain": 20000714,
    "tron": 195,
    "ripple": 144,
    "solana": 501,
    "stellar": 148,
}


def fail(message: str) -> None:
    print(f"FAIL: {message}", file=sys.stderr)
    raise SystemExit(1)


def command(*args: str, cwd: Path = ROOT) -> str:
    try:
        return subprocess.check_output(args, cwd=cwd, text=True, stderr=subprocess.STDOUT).strip()
    except subprocess.CalledProcessError as exc:
        fail(f"Command failed: {' '.join(args)}\n{exc.output}")
        raise AssertionError("unreachable")


def main() -> None:
    gitmodules = ROOT / ".gitmodules"
    if not gitmodules.is_file():
        fail(".gitmodules is missing")

    config = configparser.ConfigParser()
    config.read(gitmodules, encoding="utf-8")
    actual: dict[str, tuple[str, str]] = {}
    for section in config.sections():
        path = config.get(section, "path", fallback="")
        url = config.get(section, "url", fallback="")
        if path:
            actual[path] = (url, section)

    for path, (expected_url, expected_sha) in EXPECTED.items():
        if path not in actual:
            fail(f"Submodule path is not registered: {path}")
        url, _section = actual[path]
        if url != expected_url:
            fail(f"Unexpected upstream URL for {path}: {url}")
        source = ROOT / path
        if not (source / ".git").exists() and not source.is_dir():
            fail(f"Submodule checkout is missing: {path}")
        actual_sha = command("git", "-C", str(source), "rev-parse", "HEAD")
        if actual_sha != expected_sha:
            fail(f"Wrong source pin for {path}: expected {expected_sha}, got {actual_sha}")
        print(f"OK: {path}@{actual_sha}")

    # Root GPL-3.0 applies to NOVA-authored source. Third-party licenses remain distinct.
    root_license = (ROOT / "LICENSE").read_text(encoding="utf-8")
    if "GNU GENERAL PUBLIC LICENSE" not in root_license or "Version 3, 29 June 2007" not in root_license:
        fail("Root LICENSE is not the expected GPL-3.0 text")

    license_files = (
        "third_party/gem-wallet/LICENSE",
        "third_party/trust-wallet-core/LICENSE",
        "apps/android-native/upstream/LICENSE",
        "apps/ios-native/upstream/LICENSE",
        "THIRD_PARTY_NOTICES.md",
    )
    for relative in license_files:
        if not (ROOT / relative).is_file():
            fail(f"Required third-party license/notice file is missing: {relative}")
    print("OK: GPL-3.0 root license and upstream license files are present")

    registry_path = ROOT / "third_party/trust-wallet-core/registry.json"
    registry = json.loads(registry_path.read_text(encoding="utf-8"))
    entries = {item.get("id"): item for item in registry}
    for chain_id, coin_id in REQUIRED_COIN_IDS.items():
        item = entries.get(chain_id)
        if item is None or item.get("coinId") != coin_id:
            fail(f"Trust Wallet Core registry entry mismatch for {chain_id}: expected coinId {coin_id}")
        print(f"OK: Trust Wallet Core registry {chain_id} -> {coin_id}")

    gem_features = (ROOT / "third_party/gem-wallet/docs/FEATURES.md").read_text(encoding="utf-8")
    for chain_name in ("Bitcoin", "Ethereum", "BNB Chain", "Tron", "XRP Ledger", "Solana", "Stellar"):
        if f"| {chain_name} |" not in gem_features:
            fail(f"Gem feature matrix does not list required chain: {chain_name}")
    print("OK: Gem feature matrix lists all seven NOVA target networks")

    android_settings = (ROOT / "apps/android-native/upstream/settings.gradle.kts").read_text(encoding="utf-8")
    for module in ("bitcoin", "evm", "tron", "xrp", "solana", "stellar"):
        include = f'include(":walletkit-chain-{module}")'
        if include not in android_settings:
            fail(f"Unstoppable Android source does not include required chain module: {module}")
    print("OK: Unstoppable Android source contains all seven target chain families")

    print("PASS: source pins, licenses and seven-chain source coverage verified.")
    print("NOTE: this check does not certify build success, address compatibility, transaction support, security or production readiness.")


if __name__ == "__main__":
    main()
