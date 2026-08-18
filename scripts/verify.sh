#!/usr/bin/env bash
set -euo pipefail
npm run lint
npm run typecheck
npm run test
npm run beta:summary:test
npm run build
node scripts/release.mjs check
cargo check --manifest-path src-tauri/Cargo.toml
cargo test --manifest-path src-tauri/Cargo.toml --lib
