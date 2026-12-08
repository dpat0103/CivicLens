"""Per-database snapshots of tables that change only when data is reloaded.

Ask reads the whole retrieval index and the whole location list for every
question. Both change only when a release is loaded or the index is rebuilt,
so each is loaded once per database and reused while a cheap signature query
(row count, highest id and a size measure) returns the same result. A rebuild
changes the signature, and the next request reloads.
"""

from __future__ import annotations

import threading
import weakref
from typing import Callable, Generic, TypeVar

from sqlalchemy import Select
from sqlalchemy.orm import Session

T = TypeVar("T")


class SnapshotCache(Generic[T]):
    def __init__(self, signature: Select, load: Callable[[Session], T]):
        self._signature = signature
        self._load = load
        self._lock = threading.Lock()
        # Keyed by engine, so tests and tools that open several databases
        # in one process each get their own snapshot.
        self._entries: weakref.WeakKeyDictionary = weakref.WeakKeyDictionary()

    def get(self, db: Session) -> T:
        engine = db.get_bind()
        signature = tuple(db.execute(self._signature).one())
        entry = self._entries.get(engine)
        if entry is not None and entry[0] == signature:
            return entry[1]
        with self._lock:
            entry = self._entries.get(engine)
            if entry is None or entry[0] != signature:
                entry = (signature, self._load(db))
                self._entries[engine] = entry
            return entry[1]
