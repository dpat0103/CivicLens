"""Ask reads the retrieval index and location list from a per-database
snapshot, so a question costs a fixed handful of queries however large the
corpus is."""

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import event

from app.database import get_db
from app.main import app
from app.rag import store
from app.rag.corpus import build_corpus
from app.rag.embeddings import HashingEmbedder
from tests.fixture_data import populate


@pytest.fixture
def indexed(empty_db):
    populate(empty_db)
    store.index_corpus(empty_db, build_corpus(empty_db), HashingEmbedder())
    app.dependency_overrides[get_db] = lambda: empty_db
    yield empty_db, TestClient(app)
    app.dependency_overrides.clear()


def _queries(db, send):
    statements = []

    def record(*args):
        statements.append(args[2])

    event.listen(db.bind, "before_cursor_execute", record)
    try:
        response = send()
    finally:
        event.remove(db.bind, "before_cursor_execute", record)
    assert response.status_code == 200
    return statements, response.json()


@pytest.mark.parametrize(
    "question, intent, expected",
    [
        # The router's empty-index check, the place snapshot signature and
        # the corpus snapshot signature.
        ("How are percent changes calculated?", "methodology", 3),
        ("Tell me about housing in Hoboken", "explanatory", 3),
        # The empty-index check, the place snapshot signature, then one
        # query for every requested series together.
        ("What is the median rent and population in Montclair?", "lookup", 3),
    ],
)
def test_a_question_costs_a_fixed_number_of_queries(indexed, question, intent, expected):
    db, client = indexed
    client.post("/ask", json={"question": question})  # loads the snapshots
    statements, body = _queries(db, lambda: client.post("/ask", json={"question": question}))
    assert body["intent"] == intent
    assert len(statements) == expected, statements


def test_a_rebuilt_index_is_used_by_the_next_question(indexed):
    db, client = indexed
    question = "Tell me about housing in Hoboken"
    before = client.post("/ask", json={"question": question}).json()["retrieval"]["chunks"]
    assert any("3401732250" in chunk for chunk in before)

    chunks = [c for c in build_corpus(db) if c.fips != "3401732250"]
    store.index_corpus(db, chunks, HashingEmbedder())
    after = client.post("/ask", json={"question": question}).json()["retrieval"]["chunks"]
    assert not any("3401732250" in chunk for chunk in after)
