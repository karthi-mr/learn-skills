"""Makes the key pair for signed unlock codes (app/signed_codes.py). Run through scripts/coupon-keys.sh, which writes
the public key into the image's source (app/coupon_public_key.txt) and the private key into .env."""

from .signed_codes import new_key_pair

if __name__ == "__main__":
    private, public = new_key_pair()
    print(private)
    print(public)
