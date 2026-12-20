#!/usr/bin/env bash
# Runs the web app against the LOCAL Supabase stack in Docker (never production).
#
#   npm run dev:local          → http://localhost:3100
#
# Shell variables beat .env files in Next.js, so this overrides the Supabase
# URL and keys with the local ones and disables every outbound sender
# (Resend email, Twilio WhatsApp, Stripe, Inngest, PostHog). Builds go to
# .next-local so a normal `npm run dev` can keep running alongside.
set -euo pipefail
cd "$(dirname "$0")/.."

status="$(supabase status -o env 2>/dev/null)" || {
  echo "Local Supabase is not running. Start it with: supabase start" >&2
  exit 1
}
get() { printf '%s\n' "$status" | sed -n "s/^$1=\"\{0,1\}\([^\"]*\)\"\{0,1\}$/\1/p"; }

export NEXT_PUBLIC_SUPABASE_URL="$(get API_URL)"
export NEXT_PUBLIC_SUPABASE_ANON_KEY="$(get ANON_KEY)"
export SUPABASE_SERVICE_ROLE_KEY="$(get SERVICE_ROLE_KEY)"
export NEXT_DIST_DIR=".next-local"

for v in RESEND_API_KEY TWILIO_ACCOUNT_SID TWILIO_AUTH_TOKEN TWILIO_WHATSAPP_FROM TWILIO_REVIEW_TEMPLATE_SID \
         STRIPE_SECRET_KEY STRIPE_WEBHOOK_SECRET INNGEST_EVENT_KEY INNGEST_SIGNING_KEY NEXT_PUBLIC_POSTHOG_KEY; do
  export "$v=disabled-local"
done
export WHATSAPP_DRY_RUN="true"

case "$NEXT_PUBLIC_SUPABASE_URL" in
  http://127.0.0.1:*|http://localhost:*) ;;
  *) echo "Refusing to start: Supabase URL is not local ($NEXT_PUBLIC_SUPABASE_URL)" >&2; exit 1 ;;
esac

echo "Web app on local DB: $NEXT_PUBLIC_SUPABASE_URL"
exec npx next dev --port 3100 --hostname 0.0.0.0 "$@"
