"""In-process sliding-window rate limits for /ask.

The API runs as a single instance, so counters in memory are enough and
need no extra service. With several instances each would count on its own,
and the real limit would be that many times higher.

Two limits apply. One is per visitor, so one person cannot use up the
service for everyone else. The other is a ceiling across all visitors,
because a model costs money per call and a visitor address can be spoofed
or rotated.
"""

from __future__ import annotations

from collections import deque
import os
import threading
import time
from typing import Callable

from fastapi import Request


class RateLimiter:
    """Allow at most ``limit`` hits per key in any ``window`` seconds.

    A limit of 0 turns the limiter off.
    """

    SWEEP_EVERY = 1000

    def __init__(self, limit: int, window: float, clock: Callable[[], float] = time.monotonic):
        if limit < 0 or window <= 0:
            raise ValueError("A rate limit needs a count of 0 or more and a positive window.")
        self.limit = limit
        self.window = window
        self.clock = clock
        self._hits: dict[str, deque[float]] = {}
        self._lock = threading.Lock()
        self._calls = 0

    def hit(self, key: str) -> float | None:
        """Record a hit. Return the seconds to wait if the key is over its limit."""
        if not self.limit:
            return None
        now = self.clock()
        with self._lock:
            self._calls += 1
            if self._calls % self.SWEEP_EVERY == 0:
                self._sweep(now)
            hits = self._hits.setdefault(key, deque())
            while hits and hits[0] <= now - self.window:
                hits.popleft()
            if len(hits) >= self.limit:
                return max(hits[0] + self.window - now, 0.0)
            hits.append(now)
            return None

    def _sweep(self, now: float) -> None:
        """Drop visitors with no hits left in the window, so memory stays bounded."""
        stale = [key for key, hits in self._hits.items() if not hits or hits[-1] <= now - self.window]
        for key in stale:
            del self._hits[key]


def limiter_from_env(name: str, default: str) -> RateLimiter:
    """Read a limit written as ``count/seconds``, such as ``10/60``. ``0`` turns it off."""
    raw = os.getenv(name, default).strip()
    try:
        if raw == "0":
            return RateLimiter(0, 1)
        count, seconds = raw.split("/")
        return RateLimiter(int(count), float(seconds))
    except ValueError as exc:
        raise ValueError(f"{name} must look like 10/60 (count/seconds) or 0, not '{raw}'") from exc


def client_key(request: Request) -> str:
    """The visitor's address, as seen by the nearest trusted proxy.

    Behind a proxy every request arrives from the proxy's own address.
    RATE_LIMIT_PROXY_HOPS says how many proxies append to X-Forwarded-For.
    The address they appended is read from the right, because anything to
    its left came from the client and can be forged.
    """
    hops = int(os.getenv("RATE_LIMIT_PROXY_HOPS", "0"))
    forwarded = [
        part.strip() for part in request.headers.get("x-forwarded-for", "").split(",") if part.strip()
    ]
    if hops and len(forwarded) >= hops:
        return forwarded[-hops]
    return request.client.host if request.client else "unknown"
