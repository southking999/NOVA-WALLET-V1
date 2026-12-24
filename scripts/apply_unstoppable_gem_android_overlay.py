#!/usr/bin/env python3
"""Attach the pinned Unstoppable seven-chain Android WalletKit modules to Gem's app build.

This is a build-time source overlay. It does not activate the modules at runtime or
move signing authority away from NOVA Trust Wallet Core.
"""
from __future__ import annotations

import hashlib
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
GEM = ROOT / "third_party/gem-wallet"
UNSTOPPABLE = ROOT / "apps/android-native/upstream"
GEM_PIN = "49603a31d38a5139ff5a8937c464f7bfb4a7d6f9"
UNSTOPPABLE_PIN = "12f51833051b9616f5788dd1c0fad83faec2ad76"

GEM_ANDROID_SETTINGS_BLOB = "7f2616fbd5a7701b3a088431ce5082a7a19791fc"
GEM_ANDROID_BUILD_BLOB = "28e3357b33f843080c82dc8fce90a03078fb7381"
GEM_ANDROID_APP_BLOB = "a9cdd4993c30744aa640c97568f4aae9771f7daf"

MODULES = (
    "walletkit-chain-bitcoin",
    "walletkit-chain-evm",
    "walletkit-chain-tron",
    "walletkit-chain-xrp",
    "walletkit-chain-solana",
    "walletkit-chain-stellar",
)

SETTINGS_MARKER = "// NOVA-UNSTOPPABLE-COMPOSITE-BUILD"
APP_MARKER = "// NOVA-UNSTOPPABLE-CHAIN-MODULES"
AGP_MARKER = "# NOVA-GEM-AGP-ALIGNMENT"
GEM_AGP_VERSION = "9.5.3"
UNSTOPPABLE_AGP_VERSION = "9.4.1"


def fail(message: str) -> None:
    print(f"FAIL: {message}", file=sys.stderr)
    raise SystemExit(1)


def git_head(path: Path) -> str:
    try:
        return subprocess.check_output(
            ["git", "-C", str(path), "rev-parse", "HEAD"],
            cwd=ROOT,
            text=True,
            stderr=subprocess.STDOUT,
        ).strip()
    except subprocess.CalledProcessError as exc:
        fail(f"Cannot read source revision at {path}: {exc.output}")
        raise AssertionError("unreachable")


def git_blob_sha(data: bytes) -> str:
    header = f"blob {len(data)}\0".encode("ascii")
    return hashlib.sha1(header + data).hexdigest()


def read_utf8(path: Path) -> str:
    try:
        return path.read_text(encoding="utf-8")
    except (OSError, UnicodeDecodeError) as exc:
        fail(f"Cannot read {path.relative_to(ROOT)}: {exc}")
        raise AssertionError("unreachable")


def write_utf8(path: Path, value: str) -> None:
    path.write_text(value, encoding="utf-8", newline="\n")


def verify_pins() -> None:
    if git_head(GEM) != GEM_PIN:
        fail(f"Gem revision mismatch: expected {GEM_PIN}, got {git_head(GEM)}")
    if git_head(UNSTOPPABLE) != UNSTOPPABLE_PIN:
        fail(f"Unstoppable Android revision mismatch: expected {UNSTOPPABLE_PIN}, got {git_head(UNSTOPPABLE)}")


def main() -> None:
    verify_pins()

    settings_path = GEM / "android/settings.gradle.kts"
    build_path = GEM / "android/build.gradle.kts"
    app_path = GEM / "android/app/build.gradle.kts"
    settings = read_utf8(settings_path)
    build_gradle = read_utf8(build_path)
    app = read_utf8(app_path)
    upstream_versions_path = UNSTOPPABLE / "gradle/libs.versions.toml"
    upstream_versions = read_utf8(upstream_versions_path)

    # The pinned Gem host build restricts project dependency repositories to
    # Google Maven and Maven Central. The pinned Unstoppable WalletKit modules
    # publish their commit-pinned artifacts through JitPack. Add that upstream
    # repository to Gem's project dependency graph (not pluginManagement).
    jitpack_marker = "// NOVA-UNSTOPPABLE-JITPACK-REPOSITORY"
    jitpack_repo = '        maven { url = uri("https://jitpack.io") } ' + jitpack_marker
    if jitpack_marker in build_gradle:
        if jitpack_repo not in build_gradle:
            fail("NOVA JitPack marker exists but its repository declaration is missing")
    else:
        raw = build_path.read_bytes()
        if git_blob_sha(raw) != GEM_ANDROID_BUILD_BLOB:
            fail("Gem android/build.gradle.kts changed from the pinned, reviewed source blob")
        marker = 'allprojects {\n    repositories {\n        google()\n        mavenCentral()\n    }'
        if build_gradle.count(marker) != 1:
            fail("Gem allprojects repository insertion point is missing or ambiguous")
        build_gradle = build_gradle.replace(
            marker,
            marker.replace('\n    }', '\n' + jitpack_repo + '\n    }'),
            1,
        )
        write_utf8(build_path, build_gradle)

    # Resolve overlapping upstream protobuf and Bouncy Castle artifacts in the
    # single Android runtime graph. These substitutions are intentionally applied
    # before app compilation; CI must compile all six WalletKit modules and the
    # Gem app against the selected APIs before this alignment can be accepted.
    dependency_marker = "// NOVA-ANDROID-CRYPTO-DEPENDENCY-ALIGNMENT"
    dependency_block = '''    // NOVA-ANDROID-CRYPTO-DEPENDENCY-ALIGNMENT
    configurations.configureEach {
        resolutionStrategy.eachDependency {
            val groupName = requested.group
            val moduleName = requested.name
            if (groupName == "com.google.protobuf") {
                when (moduleName) {
                    "protobuf-java" -> useVersion("4.33.5")
                    "protobuf-javalite" -> useTarget("com.google.protobuf:protobuf-java:4.33.5")
                }
            }
            if (groupName == "org.bouncycastle") {
                when (moduleName) {
                    "bcprov-jdk15on", "bcprov-jdk15to18" ->
                        useTarget("org.bouncycastle:bcprov-jdk18on:1.87")
                    "bcutil-jdk15on" ->
                        useTarget("org.bouncycastle:bcutil-jdk18on:1.87")
                    "bcpkix-jdk15on" ->
                        useTarget("org.bouncycastle:bcpkix-jdk18on:1.87")
                    "bcprov-jdk18on", "bcutil-jdk18on", "bcpkix-jdk18on" ->
                        useVersion("1.87")
                }
            }
        }
    }
'''
    if dependency_marker not in build_gradle:
        dependency_anchor = "allprojects {\n"
        if build_gradle.count(dependency_anchor) != 1:
            fail("Gem allprojects dependency-alignment insertion point is missing or ambiguous")
        build_gradle = build_gradle.replace(
            dependency_anchor,
            dependency_anchor + dependency_block,
            1,
        )
        write_utf8(build_path, build_gradle)
    elif dependency_block.strip() not in build_gradle:
        fail("NOVA crypto dependency-alignment marker exists with unexpected contents")

    # Gem is the host build and pins AGP 9.5.3. Unstoppable's included build
    # pins 9.4.1; Gradle rejects mixed AGP versions across included projects.
    # Align only this exact catalog entry. KSP is deliberately untouched.
    if AGP_MARKER in upstream_versions:
        if 'agp = "' + GEM_AGP_VERSION + '" ' + AGP_MARKER not in upstream_versions:
            fail("NOVA AGP alignment marker exists but the expected host AGP version is missing")
    else:
        expected_agp = 'agp = "' + UNSTOPPABLE_AGP_VERSION + '"'
        if upstream_versions.count(expected_agp) != 1:
            fail("Pinned Unstoppable AGP catalog entry changed or is ambiguous")
        upstream_versions = upstream_versions.replace(
            expected_agp,
            'agp = "' + GEM_AGP_VERSION + '" ' + AGP_MARKER,
            1,
        )
        write_utf8(upstream_versions_path, upstream_versions)

    settings_block = f'''
{SETTINGS_MARKER}
includeBuild("../../../apps/android-native/upstream") {{
    dependencySubstitution {{
{chr(10).join(f'        substitute(module("com.nova.unstoppable:{module}")).using(project(":{module}"))' for module in MODULES)}
    }}
}}
'''
    app_block = f'''    {APP_MARKER}
{chr(10).join(f'    implementation("com.nova.unstoppable:{module}:0.0.0-nova")' for module in MODULES)}
'''

    if SETTINGS_MARKER in settings:
        if settings_block.strip() not in settings:
            fail("An unexpected NOVA Unstoppable block already exists in Gem settings.gradle.kts")
    else:
        raw = settings_path.read_bytes()
        if git_blob_sha(raw) != GEM_ANDROID_SETTINGS_BLOB:
            fail("Gem android/settings.gradle.kts changed from the pinned, reviewed source blob")
        marker = 'rootProject.name = "wallet"\n'
        if settings.count(marker) != 1:
            fail("Gem settings root-name insertion point is missing or ambiguous")
        settings = settings.replace(marker, marker + settings_block, 1)
        write_utf8(settings_path, settings)

    if APP_MARKER in app:
        if app_block.strip() not in app:
            fail("An unexpected NOVA Unstoppable module block already exists in Gem app dependencies")
    else:
        raw = app_path.read_bytes()
        if git_blob_sha(raw) != GEM_ANDROID_APP_BLOB:
            fail("Gem android/app/build.gradle.kts changed from the pinned, reviewed source blob")
        marker = 'dependencies {\n    implementation(project(":ui"))\n'
        if app.count(marker) != 1:
            fail("Gem app dependency insertion point is missing or ambiguous")
        app = app.replace(marker, "dependencies {\n" + app_block + '    implementation(project(":ui"))\n', 1)
        write_utf8(app_path, app)

    # Confirm the exact seven target modules now participate in the Gem app graph.
    for module in MODULES:
        if f'project(":{module}")' not in settings or f'com.nova.unstoppable:{module}:0.0.0-nova' not in app:
            fail(f"Unstoppable module is not wired into Gem: {module}")

    print("PASS: Gem Android app now compiles against the pinned Unstoppable WalletKit modules:")
    for module in MODULES:
        print(f"  - {module}")
    print("NOTE: This is compile-time integration only. Runtime adapter initialization, watch-only account mapping, and Trust Core-only signing remain separate acceptance gates.")


if __name__ == "__main__":
    main()
