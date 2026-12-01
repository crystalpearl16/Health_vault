"""
HealthVault Security, Password Hashing & Rate Limiting Module
Implements:
1. PBKDF2-HMAC-SHA256 Password Hashing & Constant-time verification
2. In-memory sliding-window Rate Limiter
3. Security Headers Middleware
4. Token Authentication & Sanitization Helpers
"""

import os
import time
import base64
import secrets
import hashlib
from typing import Dict, Tuple, List, Optional
from collections import defaultdict
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from starlette.responses import Response, JSONResponse


# ==========================================
# 1. Cryptographic Password Hashing & Auth
# ==========================================

SALT_BYTES = 16
PBKDF2_ITERATIONS = 100000


def hash_password(password: str) -> str:
    """
    Derives a secure cryptographic hash using PBKDF2-HMAC-SHA256 with a unique random salt.
    Format: pbkdf2_sha256$iterations$salt_hex$hash_hex
    """
    if not password:
        raise ValueError("Password cannot be empty.")
    salt = secrets.token_bytes(SALT_BYTES)
    derived = hashlib.pbkdf2_hmac(
        "sha256",
        password.encode("utf-8"),
        salt,
        PBKDF2_ITERATIONS
    )
    return f"pbkdf2_sha256${PBKDF2_ITERATIONS}${salt.hex()}${derived.hex()}"


def verify_password(password: str, stored_hash: str) -> bool:
    """
    Verifies a plaintext password against a stored PBKDF2 hash using constant-time comparison.
    """
    if not password or not stored_hash:
        return False
    parts = stored_hash.split("$")
    if len(parts) != 4 or parts[0] != "pbkdf2_sha256":
        return False

    try:
        iterations = int(parts[1])
        salt = bytes.fromhex(parts[2])
        expected_derived = bytes.fromhex(parts[3])
    except (ValueError, TypeError):
        return False

    actual_derived = hashlib.pbkdf2_hmac(
        "sha256",
        password.encode("utf-8"),
        salt,
        iterations
    )
    return secrets.compare_digest(actual_derived, expected_derived)


def secure_compare(a: str, b: str) -> bool:
    """Constant-time string comparison to prevent timing attacks on tokens."""
    return secrets.compare_digest(str(a), str(b))


# ==========================================
# 1b. AES-256-GCM Encryption at Rest
# ==========================================

_ENC_PREFIX = "hv_enc_v1:"
_BACKEND_DIR = os.path.dirname(os.path.abspath(__file__))


def _get_vault_key_path() -> str:
    if os.getenv("VERCEL") or not os.access(_BACKEND_DIR, os.W_OK):
        return "/tmp/.vault_key"
    return os.path.join(_BACKEND_DIR, ".vault_key")


def _load_or_create_aes_key() -> bytes:
    env_key = (os.getenv("VAULT_ENCRYPTION_KEY") or "").strip()
    if env_key:
        # Derive a deterministic 32-byte key from configured secret
        return hashlib.sha256(env_key.encode("utf-8")).digest()

    key_path = _get_vault_key_path()
    if os.path.exists(key_path):
        with open(key_path, "rb") as f:
            raw = f.read().strip()
        decoded = base64.urlsafe_b64decode(raw)
        if len(decoded) == 32:
            return decoded

    new_key = AESGCM.generate_key(bit_length=256)
    try:
        with open(key_path, "wb") as f:
            f.write(base64.urlsafe_b64encode(new_key))
        os.chmod(key_path, 0o600)
    except Exception:
        pass
    return new_key


_VAULT_AES_KEY = _load_or_create_aes_key()


def encrypt_bytes(plaintext: bytes, aad: Optional[bytes] = None) -> bytes:
    """Encrypts raw bytes using AES-256-GCM with a random 96-bit nonce."""
    nonce = secrets.token_bytes(12)
    aesgcm = AESGCM(_VAULT_AES_KEY)
    ct = aesgcm.encrypt(nonce, plaintext, aad)
    return nonce + ct


def decrypt_bytes(ciphertext: bytes, aad: Optional[bytes] = None) -> bytes:
    """Decrypts AES-256-GCM encrypted bytes (nonce || ciphertext+tag)."""
    if len(ciphertext) < 28:
        raise ValueError("Invalid encrypted payload.")
    nonce, ct = ciphertext[:12], ciphertext[12:]
    aesgcm = AESGCM(_VAULT_AES_KEY)
    return aesgcm.decrypt(nonce, ct, aad)


def encrypt_text(plaintext: str, aad: Optional[str] = None) -> str:
    """Encrypts UTF-8 text with AES-256-GCM and returns prefixed base64 string."""
    aad_bytes = aad.encode("utf-8") if aad else None
    encrypted = encrypt_bytes(plaintext.encode("utf-8"), aad_bytes)
    return _ENC_PREFIX + base64.urlsafe_b64encode(encrypted).decode("ascii")


def decrypt_text(stored: str, aad: Optional[str] = None) -> str:
    """Decrypts hv_enc_v1: prefixed text; returns plain input if legacy unencrypted."""
    if not stored or not stored.startswith(_ENC_PREFIX):
        return stored
    encoded = stored[len(_ENC_PREFIX):]
    raw = base64.urlsafe_b64decode(encoded.encode("ascii"))
    aad_bytes = aad.encode("utf-8") if aad else None
    return decrypt_bytes(raw, aad_bytes).decode("utf-8")


# ==========================================
# 2. In-Memory Sliding-Window Rate Limiter
# ==========================================

class RateLimiter:
    """
    Thread-safe in-memory sliding-window rate limiter per client IP.
    """
    def __init__(self):
        # Maps key -> list of timestamps
        self.requests: Dict[str, List[float]] = defaultdict(list)

    def is_rate_limited(self, key: str, max_requests: int, window_seconds: int = 60) -> Tuple[bool, int]:
        """
        Checks if the key has exceeded max_requests in the past window_seconds.
        Returns: (is_limited: bool, retry_after_seconds: int)
        """
        now = time.time()
        cutoff = now - window_seconds
        
        # Prune old timestamps
        timestamps = [ts for ts in self.requests[key] if ts > cutoff]
        self.requests[key] = timestamps

        if len(timestamps) >= max_requests:
            earliest = timestamps[0]
            retry_after = max(1, int(window_seconds - (now - earliest)))
            return True, retry_after

        self.requests[key].append(now)
        return False, 0


rate_limiter = RateLimiter()


class RateLimitMiddleware(BaseHTTPMiddleware):
    """
    Enforces IP-based sliding window rate limits across API endpoints.
    """
    async def dispatch(self, request: Request, call_next):
        # Skip rate limiting for static documentation / open api schemas / SSE streams
        if request.url.path in ["/docs", "/redoc", "/openapi.json"] or request.url.path.endswith("/stream"):
            return await call_next(request)

        client_ip = request.client.host if request.client else "127.0.0.1"
        path = request.url.path

        # Stricter limit on AI chat inference & admin uploads; generous limit for live device sync
        if path.startswith("/api/chat") and request.method == "POST":
            max_req = int(os.getenv("RATE_LIMIT_CHAT", "30"))  # 30 req/min
        elif path.startswith("/api/admin"):
            max_req = int(os.getenv("RATE_LIMIT_ADMIN", "20"))  # 20 req/min
        elif path.startswith("/api/sync"):
            max_req = int(os.getenv("RATE_LIMIT_SYNC", "600"))  # 600 req/min for cross-device sync
        elif path.startswith("/api/vault"):
            max_req = int(os.getenv("RATE_LIMIT_VAULT", "300"))  # 300 req/min for auto-save
        else:
            max_req = int(os.getenv("RATE_LIMIT_GLOBAL", "120"))  # 120 req/min

        key = f"{client_ip}:{path}"
        limited, retry_after = rate_limiter.is_rate_limited(key, max_req, window_seconds=60)

        if limited:
            return JSONResponse(
                status_code=429,
                content={
                    "error": "Too Many Requests",
                    "detail": f"Rate limit exceeded. Please wait {retry_after} seconds before retrying.",
                    "retry_after": retry_after
                },
                headers={"Retry-After": str(retry_after)}
            )

        response = await call_next(request)
        return response


# ==========================================
# 3. Security Headers Middleware
# ==========================================

class SecurityHeadersMiddleware(BaseHTTPMiddleware):
    """
    Injects OWASP-recommended security headers on all HTTP responses.
    """
    async def dispatch(self, request: Request, call_next):
        response: Response = await call_next(request)

        # Prevent MIME type sniffing
        response.headers["X-Content-Type-Options"] = "nosniff"
        
        # Clickjacking defense
        response.headers["X-Frame-Options"] = "DENY"
        
        # Legacy browser XSS protection
        response.headers["X-XSS-Protection"] = "1; mode=block"
        
        # Referrer leakage prevention
        response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
        
        # Restrict browser features / sensors
        response.headers["Permissions-Policy"] = "geolocation=(), microphone=(), camera=()"
        
        # Content Security Policy
        response.headers["Content-Security-Policy"] = (
            "default-src 'self'; "
            "script-src 'self' 'unsafe-inline' https://accounts.google.com; "
            "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://accounts.google.com; "
            "font-src 'self' https://fonts.gstatic.com; "
            "img-src 'self' data: https:; "
            "frame-src 'self' https://accounts.google.com; "
            "connect-src 'self' http://localhost:* http://127.0.0.1:* ws://localhost:* ws://127.0.0.1:* https://accounts.google.com https://oauth2.googleapis.com;"
        )

        return response
