#!/usr/bin/env bash
# Puts SoraPay online. Sends the test keys and the Gemini key to Vercel as encrypted settings; they are never printed.
set -euo pipefail; cd "$(dirname "$0")"
value() { grep "^$1=" .env.local | cut -d= -f2- | tr -d '\r\n'; }
for n in STELLAR_SECRET_KEY EVM_PRIVATE_KEY GEMINI_API_KEY; do [ -n "$(value $n)" ] || { echo "$n is missing from .env.local"; exit 1; }; done
grep -q '^CRON_SECRET=.' .env.local || node -e 'require("fs").appendFileSync(".env.local", "CRON_SECRET=" + require("crypto").randomBytes(24).toString("hex") + "\n")'
echo "1/4 project"; npx vercel project add sorapay >/dev/null 2>&1 || true
npx vercel link --yes --project sorapay >/dev/null 2>&1 || { echo "Couldn't link the sorapay project"; exit 1; }
echo "2/4 settings"; have=$(npx vercel env ls production 2>/dev/null || true)
for n in STELLAR_SECRET_KEY EVM_PRIVATE_KEY GEMINI_API_KEY CRON_SECRET; do
  echo "$have" | grep -q "$n" || printf '%s' "$(value $n)" | npx vercel env add "$n" --environment production --sensitive --yes >/dev/null 2>&1 || { echo "Couldn't save $n"; exit 1; }
done
echo "3/4 deploying, this takes a few minutes"; npx vercel deploy --prod --yes
echo "4/4 address"; for n in sorapay sorapay-app sorapay-stellar; do npx vercel domains add $n.vercel.app sorapay >/dev/null 2>&1 && { echo "Live at https://$n.vercel.app"; break; }; done || true
