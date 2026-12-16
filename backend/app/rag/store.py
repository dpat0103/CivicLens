"""
Vector store.

Architecture note
-----------------
Chunks and their embeddings live in the same database as the metrics they
describe, rather than in a dedicated vector service. That removes the sync
problem entirely: there is no second datastore that can drift out of date
when the metrics table is refreshed, and retrieval can filter by FIPS using
the same indexes the rest of the API already uses.

The corpus is small by design (locations x categories, plus a handful of
methodology docs), so cosine similarity is computed in NumPy over the
candidate set after metadata filtering. At 564 New Jersey municipalities
that is a little over 2k vectors, cheaper to rank in process than a
network hop to an external index. A pgvector index would only pay off at a
much larger corpus, and `search` is the one function it would replace.

The decoded corpus is held in process (see snapshot cache below) and
reloaded only when the rag_chunks table changes, so a question costs one
small aggregate query instead of a scan that decodes every embedding.
"""

from __future__ import annotations

import json
import hashlib
import logging
from dataclasses import asdict, dataclass, field

import numpy as np
from sqlalchemy import Column, Integer, String, Text, delete, func, select
from sqlalchemy.orm import Session

from ..database import Base
from .cache import SnapshotCache
from .corpus import Chunk
from .embeddings import EmbeddingProvider, embedding_identity, normalized_vectors
from .lexical import BM25Index, reciprocal_rank_fusion

logger = logging.getLogger(__name__)


class RagChunk(Base):
    __tablename__ = "rag_chunks"

    id = Column(Integer, primary_key=True, index=True)
    chunk_id = Column(String(120), unique=True, index=True, nullable=False)
    kind = Column(String(20), nullable=False, index=True)
    text = Column(Text, nullable=False)

    fips = Column(String(20), nullable=True, index=True)
    location_name = Column(String(120), nullable=True)
    category = Column(String(30), nullable=True, index=True)

    metric_keys = Column(Text, nullable=False, default="[]")
    periods = Column(Text, nullable=False, default="[]")
    sources = Column(Text, nullable=False, default="[]")
    source_urls = Column(Text, nullable=False, default="[]")
    provenance = Column(String(12), nullable=False, default="measured")

    embedding = Column(Text, nullable=False)
    embedding_dim = Column(Integer, nullable=False)
    embedding_provider = Column(String(40), nullable=False)


def _to_row(chunk: Chunk, vector: np.ndarray, provider: str) -> dict:
    return dict(
        chunk_id=chunk.chunk_id,
        kind=chunk.kind,
        text=chunk.text,
        fips=chunk.fips,
        location_name=chunk.location_name,
        category=chunk.category,
        metric_keys=json.dumps(chunk.metric_keys),
        periods=json.dumps(chunk.periods),
        sources=json.dumps(chunk.sources),
        source_urls=json.dumps(chunk.source_urls),
        provenance=chunk.provenance,
        embedding=json.dumps([round(float(x), 6) for x in vector]),
        embedding_dim=int(vector.shape[0]),
        embedding_provider=provider,
    )


def index_corpus(db: Session, chunks: list[Chunk], embedder) -> int:
    """Embed and persist the corpus, replacing whatever was there before.

    Full replace rather than upsert: the corpus is cheap to rebuild and a
    partial update is how stale rows survive behind fresh ones without any
    error surfacing.
    """
    vectors = normalized_vectors(embedder.embed([c.text for c in chunks]), len(chunks), embedder.dim)
    # The existing provider column has room for the supported provider/model
    # identifier and corpus fingerprint. The fingerprint changes even during
    # a same-size rebuild when SQLite reuses the old row IDs.
    fingerprint = hashlib.blake2s(digest_size=6)
    for chunk in chunks:
        fingerprint.update(json.dumps(asdict(chunk), sort_keys=True).encode("utf-8"))
    fingerprint.update(vectors.tobytes())
    provider = f"{embedding_identity(embedder)}@{fingerprint.hexdigest()}"

    db.execute(delete(RagChunk))
    db.bulk_insert_mappings(
        RagChunk,
        [_to_row(c, vectors[i], provider) for i, c in enumerate(chunks)],
    )
    db.commit()
    return len(chunks)


@dataclass(frozen=True)
class ChunkRecord:
    """A stored chunk without its embedding, safe to share across requests."""

    chunk_id: str
    kind: str
    text: str
    fips: str | None
    location_name: str | None
    category: str | None
    metric_keys: str
    periods: str
    sources: str
    source_urls: str
    provenance: str


@dataclass
class _Corpus:
    records: list[ChunkRecord]
    matrix: np.ndarray | None
    identity: str | None
    # BM25 statistics depend on the documents indexed, so each distinct
    # filter gets its own index. Filters are one or a few towns, so these
    # stay small; the unfiltered index is the one worth keeping.
    lexical: dict[tuple, BM25Index] = field(default_factory=dict)

    def bm25(self, key: tuple, positions: list[int]) -> BM25Index:
        index = self.lexical.get(key)
        if index is None:
            if len(self.lexical) >= 256:
                self.lexical.clear()
            index = self.lexical[key] = BM25Index([self.records[i].text for i in positions])
        return index


def _load_corpus(db: Session) -> _Corpus:
    rows = db.execute(select(RagChunk).order_by(RagChunk.id)).scalars().all()
    records = [
        ChunkRecord(
            chunk_id=r.chunk_id,
            kind=r.kind,
            text=r.text,
            fips=r.fips,
            location_name=r.location_name,
            category=r.category,
            metric_keys=r.metric_keys,
            periods=r.periods,
            sources=r.sources,
            source_urls=r.source_urls,
            provenance=r.provenance,
        )
        for r in rows
    ]
    identities = {(row.embedding_provider, row.embedding_dim) for row in rows}
    if len(identities) != 1:
        return _Corpus(records, None, None)
    provider, dim = identities.pop()
    try:
        matrix = normalized_vectors([json.loads(row.embedding) for row in rows], len(rows), dim)
    except (TypeError, ValueError):
        logger.warning("Ask corpus contains invalid embeddings")
        return _Corpus(records, None, None)
    return _Corpus(records, matrix, provider.partition("@")[0])


# index_corpus replaces every row, so the row count, highest id and total
# text length change together whenever the index is rebuilt with new data.
_corpus_cache = SnapshotCache(
    select(
        func.count(RagChunk.id),
        func.max(RagChunk.id),
        func.sum(func.length(RagChunk.text)),
        func.min(RagChunk.embedding_provider),
        func.max(RagChunk.embedding_provider),
    ),
    _load_corpus,
)


class Retrieved:
    __slots__ = ("row", "score")

    def __init__(self, row: ChunkRecord, score: float):
        self.row = row
        self.score = score

    def as_citation(self) -> dict:
        return {
            "chunk_id": self.row.chunk_id,
            "kind": self.row.kind,
            "fips": self.row.fips,
            "location_name": self.row.location_name,
            "category": self.row.category,
            "metric_keys": json.loads(self.row.metric_keys),
            "periods": json.loads(self.row.periods),
            "sources": json.loads(self.row.sources),
            "source_urls": json.loads(self.row.source_urls),
            "provenance": self.row.provenance,
            "score": round(self.score, 4),
        }


@dataclass(frozen=True)
class SearchQuery:
    corpus: _Corpus
    text: str
    vector: np.ndarray | None = None

    @property
    def ranking(self) -> str:
        return "hybrid" if self.vector is not None else "lexical"


def prepare_search(
    db: Session,
    embedder: EmbeddingProvider | None,
    text: str,
) -> SearchQuery:
    corpus = _corpus_cache.get(db)
    if embedder is None or not corpus.records:
        return SearchQuery(corpus, text)
    if (
        corpus.matrix is None
        or corpus.identity != embedding_identity(embedder)
        or corpus.matrix.shape[1] != embedder.dim
    ):
        logger.warning("Ask uses lexical retrieval: embedding model or dimension mismatch")
        return SearchQuery(corpus, text)

    try:
        embed_query = getattr(embedder, "embed_query", None)
        vectors = embed_query(text) if embed_query is not None else embedder.embed([text])
        vector = normalized_vectors(vectors, 1, embedder.dim)[0]
    except Exception as exc:
        # Exception bodies from providers may include inputs or credentials.
        logger.warning("Ask uses lexical retrieval: embedding request failed (%s)", type(exc).__name__)
        return SearchQuery(corpus, text)
    return SearchQuery(corpus, text, vector)


def search(
    query: SearchQuery,
    top_k: int = 6,
    fips_filter: list[str] | None = None,
    kinds: list[str] | None = None,
    *,
    categories: list[str] | None = None,
    metric_keys: list[str] | None = None,
    chunk_ids: list[str] | None = None,
    period: int | None = None,
) -> list[Retrieved]:
    """Metadata filter, then hybrid rank, then take the top k.

    Three stages, each doing a different job:

    1. Metadata filter. Fact cards for neighbouring municipalities are
       near-identical in shape, so similarity alone will return
       Bloomfield's card for a question about Montclair. Constraining on a
       resolved FIPS code removes that whole class of wrong answer rather
       than making it less likely.

    2. Hybrid ranking. Dense cosine similarity catches paraphrase, BM25
       catches exact terms, and reciprocal rank fusion combines the two
       rankings. With a mismatched index or unavailable embedding endpoint,
       BM25 alone ranks the same eligible candidates.

    3. Truncate to top_k.
    """
    corpus = query.corpus
    wanted_fips = set(fips_filter or ())
    wanted_kinds = set(kinds or ())
    wanted_categories = set(categories or ())
    wanted_metrics = set(metric_keys or ())
    wanted_chunks = set(chunk_ids or ())
    positions = [
        i
        for i, r in enumerate(corpus.records)
        # Methodology docs have no FIPS and must stay reachable.
        if (not wanted_fips or r.fips in wanted_fips or r.fips is None)
        and (not wanted_kinds or r.kind in wanted_kinds)
        and (not wanted_categories or r.category in wanted_categories)
        and (not wanted_metrics or wanted_metrics.intersection(json.loads(r.metric_keys)))
        and (not wanted_chunks or r.chunk_id in wanted_chunks)
        and (period is None or period in json.loads(r.periods))
    ]
    if not positions:
        return []
    rows = [corpus.records[i] for i in positions]

    lexical_scores = corpus.bm25(tuple(positions), positions).scores(query.text)
    if query.vector is None or corpus.matrix is None:
        # Metadata admitted these rows before ranking. A stable tie break
        # keeps explicit topic aliases useful when no exact term overlaps.
        order = sorted(range(len(rows)), key=lambda i: -lexical_scores[i])[:top_k]
        return [Retrieved(rows[i], lexical_scores[i]) for i in order]

    # Vectors are L2-normalized, so the dot product is the cosine.
    dense_scores = corpus.matrix[positions] @ query.vector
    dense_ranking = sorted(range(len(rows)), key=lambda i: -float(dense_scores[i]))
    # Zero lexical matches carry no lexical evidence. Ranking them by row
    # order lets unrelated passages receive the same boost as real matches.
    lexical_ranking = sorted(
        (i for i, score in enumerate(lexical_scores) if score), key=lexical_scores.__getitem__, reverse=True
    )
    fused = reciprocal_rank_fusion([dense_ranking, lexical_ranking])

    order = sorted(fused, key=lambda i: -fused[i])[:top_k]

    # Expose the raw cosine for diagnostics. The candidate filters establish
    # eligibility and the fused order controls display.
    return [Retrieved(rows[i], float(dense_scores[i])) for i in order]


def corpus_stats(db: Session) -> dict:
    counts = db.execute(
        select(
            RagChunk.kind, RagChunk.embedding_provider, RagChunk.embedding_dim, func.count(RagChunk.id)
        ).group_by(RagChunk.kind, RagChunk.embedding_provider, RagChunk.embedding_dim)
    ).all()
    by_kind: dict[str, int] = {}
    for kind, _, _, n in counts:
        by_kind[kind] = by_kind.get(kind, 0) + n
    return {
        "total_chunks": sum(by_kind.values()),
        "by_kind": by_kind,
        "embedding_provider": sorted(
            {provider.split(":", 1)[0].split("@", 1)[0] for _, provider, _, _ in counts}
        ),
        "embedding_index_id": sorted({provider for _, provider, _, _ in counts}),
        "embedding_dim": sorted({dim for _, _, dim, _ in counts}),
    }
