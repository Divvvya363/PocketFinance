import hashlib
import secrets

# Standard recommended iterations for PBKDF2-HMAC-SHA256
ITERATIONS = 100_000

def hash_password(password: str) -> str:
    """
    Hashes a password using PBKDF2 with HMAC-SHA256.
    Generates a cryptographically secure random salt.
    Format stored in DB: salt$hex_hash
    """
    salt = secrets.token_hex(16)
    key = hashlib.pbkdf2_hmac(
        "sha256",
        password.encode("utf-8"),
        salt.encode("utf-8"),
        ITERATIONS
    )
    return f"{salt}${key.hex()}"

def verify_password(plain_password: str, stored_hash: str) -> bool:
    """
    Verifies a password against the stored salt$hex_hash.
    Uses secrets.compare_digest to prevent timing attacks.
    """
    try:
        salt, expected_hash = stored_hash.split("$", 1)
        key = hashlib.pbkdf2_hmac(
            "sha256",
            plain_password.encode("utf-8"),
            salt.encode("utf-8"),
            ITERATIONS
        )
        return secrets.compare_digest(key.hex(), expected_hash)
    except (ValueError, AttributeError):
        return False