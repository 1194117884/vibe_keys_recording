#!/usr/bin/env bash
set -euo pipefail
cargo check --offline --manifest-path checks/windows-hook/Cargo.toml --target x86_64-pc-windows-msvc
