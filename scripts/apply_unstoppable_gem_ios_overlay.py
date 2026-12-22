#!/usr/bin/env python3
"""Attach the pinned Unstoppable iOS WalletCore package to Gem's native app.

This is an explicit compile-time integration seam. Runtime account mapping,
service initialization and Trust Core-only signing remain acceptance gates.
"""
from __future__ import annotations

import hashlib
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
GEM = ROOT / "third_party/gem-wallet"
UNSTOPPABLE = ROOT / "apps/ios-native/upstream"
GEM_PIN = "49603a31d38a5139ff5a8937c464f7bfb4a7d6f9"
UNSTOPPABLE_PIN = "9e9891264094c102394f5e1a4326771f9c517bd9"
PROJECT_BLOB = "e5fefcddcb1c74243dd738c1857f177cc41d0238"
MARKER = "NOVA-UNSTOPPABLE-IOS-BRIDGE"

PACKAGE_DIR = GEM / "ios/Packages/NOVAUnstoppableBridge"
PROJECT_FILE = GEM / "ios/Gem.xcodeproj/project.xcproj"


def fail(message: str) -> None:
    print(f"FAIL: {message}", file=sys.stderr)
    raise SystemExit(1)


def head(path: Path) -> str:
    return subprocess.check_output(
        ["git", "-C", str(path), "rev-parse", "HEAD"],
        cwd=ROOT,
        text=True,
    ).strip()


def blob_sha(data: bytes) -> str:
    return hashlib.sha1(f"blob {len(data)}\\0".encode() + data).hexdigest()


def main() -> None:
    if head(GEM) != GEM_PIN:
        fail("Gem source revision does not match the reviewed pin")
    if head(UNSTOPPABLE) != UNSTOPPABLE_PIN:
        fail("Unstoppable iOS source revision does not match the reviewed pin")

    raw = PROJECT_FILE.read_bytes()
    if blob_sha(raw) != PROJECT_BLOB and MARKER.encode() not in raw:
        fail("Gem project.xcproj differs from the reviewed upstream project; refusing an unsafe edit")
    project = raw.decode("utf-8")

    package_group = '''        { "path": "NativeProviderService" },
      ],'''
    package_group_new = '''        { "path": "NativeProviderService" },
        { "path": "NOVAUnstoppableBridge" },
      ],'''
    if MARKER not in project:
        if project.count(package_group) != 1:
            fail("Gem Packages group insertion point is missing or ambiguous")
        project = project.replace(package_group, package_group_new, 1)

    product_marker = '''        {
          "product-name": "WalletConnectorService",
          "build-phase": { "build-phase": "frameworks" },
        }, {'''
    product_new = '''        {
          "product-name": "WalletConnectorService",
          "build-phase": { "build-phase": "frameworks" },
        }, {
          "product-name": "NOVAUnstoppableBridge",
          "build-phase": { "build-phase": "frameworks" },
        }, {'''
    if '"product-name": "NOVAUnstoppableBridge"' not in project:
        if project.count(product_marker) != 1:
            fail("Gem app package-product insertion point is missing or ambiguous")
        project = project.replace(product_marker, product_new, 1)

    if MARKER not in project:
        project = project.replace('"default-configuration": "Release",',
                                  '"default-configuration": "Release",\\n  // ' + MARKER + ': local WalletCore package is pinned by NOVA submodule.', 1)
    PROJECT_FILE.write_text(project, encoding="utf-8", newline="\\n")

    PACKAGE_DIR.mkdir(parents=True, exist_ok=True)
    wallet_core_path = Path(__import__("os").path.relpath(
        UNSTOPPABLE / "packages/WalletCore", PACKAGE_DIR
    )).as_posix()
    manifest = f'''// swift-tools-version: 5.10
// SPDX-License-Identifier: GPL-3.0-or-later
import PackageDescription

let package = Package(
    name: "NOVAUnstoppableBridge",
    platforms: [.iOS(.v17)],
    products: [
        .library(name: "NOVAUnstoppableBridge", targets: ["NOVAUnstoppableBridge"]),
    ],
    dependencies: [
        .package(path: "{wallet_core_path}"),
    ],
    targets: [
        .target(
            name: "NOVAUnstoppableBridge",
            dependencies: [.product(name: "WalletCore", package: "WalletCore")]
        ),
    ]
)
'''
    (PACKAGE_DIR / "Package.swift").write_text(manifest, encoding="utf-8", newline="\\n")
    source_dir = PACKAGE_DIR / "Sources/NOVAUnstoppableBridge"
    source_dir.mkdir(parents=True, exist_ok=True)
    source = '''// SPDX-License-Identifier: GPL-3.0-or-later
import Foundation
import WalletCore

/// Chain identities exposed by the pinned Unstoppable iOS WalletCore source.
/// This catalog is intentionally metadata-only until each runtime adapter has
/// passed account, read-service, transaction and Trust Core signer acceptance.
public enum NOVAUnstoppableChain: String, CaseIterable, Sendable {
    case bitcoin
    case ethereum
    case bnbSmartChain
    case tron
    case xrpLedger
    case solana
    case stellar
}

public enum NOVAUnstoppableBridge {
    public static let upstreamRevision = "9e9891264094c102394f5e1a4326771f9c517bd9"
    public static let supportedChains = NOVAUnstoppableChain.allCases
    /// Compile-time proof that the upstream WalletCore module is linked.
    public static let walletCoreModuleName = String(reflecting: WalletCore.self)
}
'''
    (source_dir / "NOVAUnstoppableBridge.swift").write_text(source, encoding="utf-8", newline="\\n")
    print("PASS: Gem iOS app project now links the pinned Unstoppable WalletCore package.")
    print("NOTE: This is compile-time integration; runtime service wiring and Trust Core-only signing remain pending.")


if __name__ == "__main__":
    main()
