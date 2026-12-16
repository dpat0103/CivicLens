from unittest.mock import Mock

import numpy as np
import pytest
import requests
from sqlalchemy import update

from app.rag import store
from app.rag.corpus import Chunk
from app.rag.embeddings import HashingEmbedder, VoyageEmbedder

CHUNK = Chunk("meth:test", "methodology", "Countywide labor reporting.")


def test_legacy_hashing_index_still_supports_hybrid_ranking(empty_db):
    embedder = HashingEmbedder()
    store.index_corpus(empty_db, [CHUNK], embedder)
    empty_db.execute(update(store.RagChunk).values(embedding_provider="HashingEmbedder"))
    empty_db.commit()

    query = store.prepare_search(empty_db, embedder, "countywide labor")
    assert query.ranking == "hybrid"
    assert store.search(query)[0].row.chunk_id == CHUNK.chunk_id


def test_mismatched_provider_never_sends_a_query_to_the_hosted_service(empty_db, monkeypatch):
    store.index_corpus(empty_db, [CHUNK], HashingEmbedder())
    post = Mock(side_effect=AssertionError("embedding API should not be reached"))
    monkeypatch.setattr(requests, "post", post)

    query = store.prepare_search(empty_db, VoyageEmbedder("test-key"), "countywide labor")
    assert query.ranking == "lexical"
    assert store.search(query)[0].row.chunk_id == CHUNK.chunk_id
    post.assert_not_called()


def test_hosted_query_uses_compatible_index_and_lexical_fallback_after_failure(empty_db, monkeypatch):
    reply = Mock()
    reply.json.return_value = {"data": [{"index": 0, "embedding": [1, 2, 3]}]}
    post = Mock(return_value=reply)
    monkeypatch.setattr(requests, "post", post)
    embedder = VoyageEmbedder("test-key", model="test-model", dim=3)
    store.index_corpus(empty_db, [CHUNK], embedder)
    query = store.prepare_search(empty_db, embedder, "countywide labor")
    assert query.ranking == "hybrid"
    assert [call.kwargs["json"]["input_type"] for call in post.call_args_list] == ["document", "query"]

    other_model = VoyageEmbedder("test-key", model="other-model", dim=3)
    assert store.prepare_search(empty_db, other_model, "countywide labor").ranking == "lexical"
    assert post.call_count == 2
    post.side_effect = requests.Timeout
    query = store.prepare_search(empty_db, embedder, "countywide labor")
    assert query.ranking == "lexical"
    assert store.search(query)[0].row.chunk_id == CHUNK.chunk_id


@pytest.mark.parametrize("bad", [[[1, 2]], [[1, np.nan, 3]], [[0, 0, 0]]])
def test_invalid_embeddings_do_not_replace_last_good_index(empty_db, monkeypatch, bad):
    embedder = HashingEmbedder(dim=3)
    original = Mock(return_value=[[1, 2, 3]])
    monkeypatch.setattr(embedder, "embed", original)
    store.index_corpus(empty_db, [CHUNK], embedder)
    before = store.corpus_stats(empty_db)

    original.return_value = bad
    with pytest.raises(ValueError):
        store.index_corpus(empty_db, [CHUNK], embedder)
    assert store.corpus_stats(empty_db) == before
    query = store.prepare_search(empty_db, embedder, "countywide labor")
    assert query.ranking == "lexical"
    assert store.search(query)[0].row.chunk_id == CHUNK.chunk_id


def test_same_size_rebuild_reloads_cached_text_and_changes_index_identity(empty_db):
    embedder = HashingEmbedder()
    before = Chunk("meth:test", "methodology", "Paid work counts.")
    after = Chunk("meth:test", "methodology", "Home sale prices.")
    assert len(before.text) == len(after.text)

    store.index_corpus(empty_db, [before], embedder)
    old = store.corpus_stats(empty_db)
    first = store.search(store.prepare_search(empty_db, embedder, "work counts"))[0]
    store.index_corpus(empty_db, [after], embedder)
    second = store.search(store.prepare_search(empty_db, embedder, "sale prices"))[0]

    assert first.row.text == before.text
    assert second.row.text == after.text
    assert store.corpus_stats(empty_db)["embedding_index_id"] != old["embedding_index_id"]
