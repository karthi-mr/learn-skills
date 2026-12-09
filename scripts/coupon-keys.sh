#!/bin/sh
# Make the key pair for signed unlock codes — free-course codes this copy makes that other copies of SkillForge accept
# (see README → "Codes for other copies"). Run it ONCE, on the copy that will make codes:
#   - the private key goes into .env as COUPON_SIGNING_KEY (keep it secret; never in the image or in git),
#   - the public key goes into backend/app/coupon_public_key.txt (built into the image, so every copy can check codes).
# Then rebuild your copy, commit the public key file, and publish the image so the other copies get it.
# Making a new pair later makes every code made before it stop working.
set -eu
cd "$(dirname "$0")/.."
pub=backend/app/coupon_public_key.txt
if grep -q '^COUPON_SIGNING_KEY=.' .env 2>/dev/null; then
  echo "There's already a COUPON_SIGNING_KEY in .env — keeping it (a new pair would break every code made with it)." >&2
  echo "To start over on purpose, remove that line from .env and run this again." >&2
  exit 1
fi
keys="$(docker run --rm -v "$PWD/backend:/src:ro" -w /src --entrypoint python skillforge-backend -m app.coupon_keys)"
private="$(printf '%s\n' "$keys" | sed -n 1p)"
public="$(printf '%s\n' "$keys" | sed -n 2p)"
[ -n "$private" ] && [ -n "$public" ] || { echo "Couldn't make the keys (is the skillforge-backend image built?)" >&2; exit 1; }
touch .env
[ -z "$(tail -c 1 .env)" ] || echo >> .env
printf '\n# Signed unlock codes for other copies (scripts/coupon-keys.sh). Keep secret; back it up.\nCOUPON_SIGNING_KEY=%s\n' "$private" >> .env
chmod 600 .env
printf '%s\n' "$public" > "$pub"
echo "Done."
echo "  Private key: added to .env as COUPON_SIGNING_KEY (keep a private backup of it)."
echo "  Public key:  $pub"
echo "Next:"
echo "  docker compose up -d --build backend      # this copy can now make codes (Admin → Overview → Codes for other copies)"
echo "  git add $pub && git commit -m 'Signed unlock codes: public key'"
echo "  ./scripts/publish.sh                      # other copies get the public key with the new image"
