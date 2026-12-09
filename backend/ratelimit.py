"""In-process sliding-window rate limiter for authentication and AI endpoints.

Proportionate protection for a single-process prototype: per-IP limits on all
authentication attempts, per-account limits on failed ones, and a per-farmer
limit on AI requests. Damage reports are never rate limited, so an SOS cannot be
refused. State lives in memory and resets on restart; a multi-instance
deployment would need a shared store.
"""

import threading
import time
from collections import deque

# (max events, window seconds)
LOGIN_PER_IP = (30, 5 * 60)
LOGIN_FAILURES_PER_PHONE = (8, 15 * 60)
CLAIM_PER_IP = (10, 15 * 60)
AI_PER_USER = (30, 5 * 60)
# The floating assistant is public (visitors use it too), so it is limited per IP.
CHAT_PER_IP = (20, 5 * 60)
MAX_BUCKETS = 10_000


class SlidingWindowLimiter:
    def __init__(self, max_events: int, window_s: float) -> None:
        self.max_events = max_events
        self.window_s = window_s
        self._events: dict[str, deque[float]] = {}
        self._lock = threading.Lock()

    def _prune(self, key: str, now: float) -> deque[float]:
        bucket = self._events.setdefault(key, deque())
        cutoff = now - self.window_s
        while bucket and bucket[0] <= cutoff:
            bucket.popleft()
        return bucket

    def is_limited(self, key: str) -> bool:
        with self._lock:
            return len(self._prune(key, time.monotonic())) >= self.max_events

    def hit(self, key: str) -> bool:
        """Record an event. Returns True if the key was already at its limit."""
        with self._lock:
            now = time.monotonic()
            bucket = self._prune(key, now)
            if len(bucket) >= self.max_events:
                return True
            bucket.append(now)
            if len(self._events) > MAX_BUCKETS:
                # Bound memory: drop buckets that are empty or wholly expired.
                cutoff = now - self.window_s
                for stale in [k for k, v in self._events.items() if not v or v[-1] <= cutoff]:
                    del self._events[stale]
            return False

    def reset(self, key: str) -> None:
        with self._lock:
            self._events.pop(key, None)


login_ip_limiter = SlidingWindowLimiter(*LOGIN_PER_IP)
login_phone_failure_limiter = SlidingWindowLimiter(*LOGIN_FAILURES_PER_PHONE)
claim_ip_limiter = SlidingWindowLimiter(*CLAIM_PER_IP)
ai_user_limiter = SlidingWindowLimiter(*AI_PER_USER)
chat_ip_limiter = SlidingWindowLimiter(*CHAT_PER_IP)
