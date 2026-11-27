#!/usr/bin/env bash
set -e

# Seasar2ts Demo: One-shot Build, Convert, and Verification Pipeline
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"

echo "=================================================="
echo "  Seasar2ts Demo: End-to-End Pipeline Verification"
echo "=================================================="

cd "${REPO_ROOT}"

echo ""
echo "[Step 1] Building Core and Converter packages..."
npm run build

echo ""
echo "[Step 2] Running Seasar2ts Converter on classic-sample..."
rm -rf demo/converted-app/src demo/converted-app/docs
node packages/converter/dist/cli.js -i demo/classic-sample -o demo/converted-app

echo ""
echo "[Step 3] Introducing runnable project resources (template) into converted-app..."
cp -r demo/template/* demo/converted-app/

echo ""
echo "[Step 4] Running E2E Verification Tests on converted-app..."
npx vitest run demo/test/

echo ""
echo "=================================================="
echo "  🎉 All demo verifications PASSED! (Green)"
echo "=================================================="
