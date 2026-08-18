#!/usr/bin/env bash
set -euo pipefail
./scripts/verify.sh
npm run soak:ci
