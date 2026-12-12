#!/usr/bin/env bash
# LinkedIn Job Finder: one-step setup.
#
# Checks Node.js, npm and Google Chrome, installs the packages (safely: never
# "npm audit fix --force", which breaks the Excel report), checks the Excel library
# version, runs the type check and the unit tests, then tells you how to start.
#
# Run from anywhere (Git Bash on Windows, or a terminal on macOS/Linux):
#   bash tools/setup.sh            set up and test
#   bash tools/setup.sh --start    set up, test, then start the tool
#   bash tools/setup.sh --no-tests set up without the type check and tests
#   bash tools/setup.sh --help
#
# It never logs in to LinkedIn, never deletes your settings, reports or browser-profile folder.

set -euo pipefail

START=false
TESTS=true
for arg in "$@"; do
  case "$arg" in
    --start) START=true ;;
    --no-tests) TESTS=false ;;
    -h | --help)
      sed -n '2,15p' "$0" | sed 's/^# \{0,1\}//'
      exit 0
      ;;
    *)
      echo "Unknown option: $arg (use --help)" >&2
      exit 2
      ;;
  esac
done

# Colours only when the output is a terminal.
if [ -t 1 ]; then
  BOLD=$'\e[1m' GREEN=$'\e[32m' YELLOW=$'\e[33m' RED=$'\e[31m' RESET=$'\e[0m'
else
  BOLD='' GREEN='' YELLOW='' RED='' RESET=''
fi
step() { printf '\n%s==> %s%s\n' "$BOLD" "$1" "$RESET"; }
ok() { printf '%s  ok%s  %s\n' "$GREEN" "$RESET" "$1"; }
warn() { printf '%s  !%s   %s\n' "$YELLOW" "$RESET" "$1"; }
fail() {
  printf '%s  x%s   %s\n' "$RED" "$RESET" "$1" >&2
  exit 1
}

# Work in the project folder (the one above tools/), wherever the script is run from.
PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$PROJECT_DIR"
[ -f package.json ] || fail "package.json not found in $PROJECT_DIR. Keep setup.sh inside the tools folder of the project."

printf '%sLinkedIn Job Finder setup%s\nFolder: %s\n' "$BOLD" "$RESET" "$PROJECT_DIR"

# ---------------------------------------------------------------- Node and npm
step "Checking Node.js and npm"
MIN_NODE=20
command -v node > /dev/null 2>&1 || fail "Node.js is not installed. Install the LTS version from https://nodejs.org, then run this again."
command -v npm > /dev/null 2>&1 || fail "npm is not installed (it comes with Node.js). Reinstall Node.js from https://nodejs.org."
NODE_VERSION="$(node --version)"
NODE_MAJOR="${NODE_VERSION#v}"
NODE_MAJOR="${NODE_MAJOR%%.*}"
if [ "$NODE_MAJOR" -lt "$MIN_NODE" ]; then
  fail "Node.js $NODE_VERSION is too old. Version $MIN_NODE or newer is needed: https://nodejs.org"
fi
ok "Node.js $NODE_VERSION, npm $(npm --version)"

# ---------------------------------------------------------------- Google Chrome
step "Checking Google Chrome"
# The tool opens your installed Chrome (BROWSER_SETTINGS.channel = 'chrome' in src/config/search-config.ts).
CHROME=""
for candidate in \
  "/c/Program Files/Google/Chrome/Application/chrome.exe" \
  "/c/Program Files (x86)/Google/Chrome/Application/chrome.exe" \
  "${LOCALAPPDATA:-}/Google/Chrome/Application/chrome.exe" \
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"; do
  if [ -n "$candidate" ] && [ -f "$candidate" ]; then
    CHROME="$candidate"
    break
  fi
done
if [ -z "$CHROME" ]; then
  for name in google-chrome google-chrome-stable chrome; do
    if command -v "$name" > /dev/null 2>&1; then
      CHROME="$(command -v "$name")"
      break
    fi
  done
fi
if [ -n "$CHROME" ]; then
  ok "Chrome found: $CHROME"
else
  warn "Google Chrome was not found. Install it from https://www.google.com/chrome/"
  warn "or set channel to undefined in src/config/search-config.ts and run: npx playwright install chromium"
fi

# ---------------------------------------------------------------- Packages
step "Installing packages (npm install)"
# Plain install only. "npm audit fix --force" swaps exceljs 4.4.0 for a very old version.
npm install --no-fund --no-audit
ok "Packages installed"
warn "Do not run \"npm audit fix --force\": it breaks the Excel report. The one moderate glob warning is not used here (see README)."
warn "The esbuild \"allow-scripts\" note from npm can be ignored."

step "Checking the Excel library version"
EXCELJS_VERSION="$(node -p "require('exceljs/package.json').version" 2> /dev/null || echo missing)"
if [ "$EXCELJS_VERSION" = "4.4.0" ]; then
  ok "exceljs $EXCELJS_VERSION"
else
  warn "exceljs is $EXCELJS_VERSION, expected 4.4.0 (the Excel report needs it). Fixing..."
  npm install exceljs@4.4.0 --save-exact --no-fund --no-audit
  ok "exceljs 4.4.0 installed"
fi

# ---------------------------------------------------------------- Checks
if [ "$TESTS" = true ]; then
  step "Type check (npm run typecheck)"
  npm run --silent typecheck
  ok "No type errors"

  step "Unit tests (npm test, no browser needed)"
  npm test --silent -- --reporter=dot
  rm -rf test-results
  ok "All tests passed"
else
  warn "Type check and tests skipped (--no-tests)"
fi

# ---------------------------------------------------------------- Done
step "Setup finished"
[ -f settings.json ] && ok "Your saved settings.json is kept" || ok "Default settings will be used (save your own in the interface)"
cat << EOF

Start the tool:
  npm start
Then open http://127.0.0.1:3210 (it opens by itself), check Search settings,
click Start Automation and log in to LinkedIn yourself in the Chrome window.
Stop the tool with Ctrl+C in this window.
EOF

if [ "$START" = true ]; then
  step "Starting the tool (npm start)"
  exec npm start
fi
