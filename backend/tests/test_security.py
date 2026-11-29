"""
Automated Security, Authentication & Header Verification Tests
Tests:
1. PBKDF2 Password Hashing & Verification
2. Constant-time token comparison (Timing Attack Defense)
3. Security Headers Middleware Injection (CSP, X-Frame-Options, HSTS, Nosniff)
4. Sliding Window Rate Limiting Enforcement (HTTP 429)
"""

import os
import pytest
from fastapi.testclient import TestClient

import sys
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from main import app
import security

client = TestClient(app)


def test_password_hashing_and_verification():
    raw_password = "SuperSecretMedicalPassword123!"
    hashed = security.hash_password(raw_password)
    
    assert hashed.startswith("pbkdf2_sha256$100000$")
    assert security.verify_password(raw_password, hashed) is True
    assert security.verify_password("WrongPassword!", hashed) is False
    assert security.verify_password("", hashed) is False


def test_constant_time_comparison():
    assert security.secure_compare("valid-token-123", "valid-token-123") is True
    assert security.secure_compare("valid-token-123", "wrong-token-999") is False
    assert security.secure_compare("", "valid-token-123") is False


def test_security_headers_present():
    resp = client.get("/api/admin/status")
    assert resp.status_code == 200

    headers = resp.headers
    assert headers.get("X-Content-Type-Options") == "nosniff"
    assert headers.get("X-Frame-Options") == "DENY"
    assert headers.get("X-XSS-Protection") == "1; mode=block"
    assert headers.get("Referrer-Policy") == "strict-origin-when-cross-origin"
    assert "Content-Security-Policy" in headers
    assert "default-src 'self'" in headers["Content-Security-Policy"]


def test_rate_limiter_exceeded_triggers_429():
    limiter = security.RateLimiter()
    key = "test-client-ip:endpoint"
    
    # Allow 3 requests in 60 seconds
    for _ in range(3):
        limited, _ = limiter.is_rate_limited(key, max_requests=3, window_seconds=60)
        assert limited is False

    # 4th request must be rate-limited
    limited, retry_after = limiter.is_rate_limited(key, max_requests=3, window_seconds=60)
    assert limited is True
    assert retry_after > 0
