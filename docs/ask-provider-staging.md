# Evaluate Ask providers in staging

Use a disposable SQLite copy with the same observations for each candidate. Keep the baseline and hosted copy separate so an index rebuild cannot change the baseline. To create an input file from the same synthetic observations as the Ask evaluation, run this from `backend/` with the pinned development environment.

```python
import sqlite3
from contextlib import closing
from pathlib import Path

from tests.conftest import _make_session, populate

target = Path("ask-eval-fixture.db")
if target.exists():
    raise FileExistsError(target)

with _make_session() as session, closing(sqlite3.connect(target)) as copy:
    populate(session)
    session.connection().connection.driver_connection.backup(copy)
```

Duplicate that fixture file for each candidate. Set `DATABASE_URL` to the appropriate local copy for each index build and API. Run `python -m ingestion.build_index` to populate each copy's index, then serve it with `python -m uvicorn app.main:app` on a distinct port. For this isolated fixture evaluation, use a per-visitor rate limit above the number of prompts in the evaluation. Restore ordinary rate limits for shared environments.

Start with `EMBEDDING_PROVIDER=hashing` and `LLM_PROVIDER=extractive`. To isolate retrieval improvements, test a hosted embedding candidate with the extractive generator before adding hosted narration. Existing hosted options are `voyage` with `VOYAGE_API_KEY` or `openai` with `OPENAI_API_KEY`. Set the candidate model consistently on both the indexing and query processes using `VOYAGE_EMBEDDING_MODEL` or `OPENAI_EMBEDDING_MODEL`. If the model differs in default output dimensions, set `EMBEDDING_DIMENSION` to match on both processes. Voyage receives document embeddings during indexing and query embeddings during retrieval. [Voyage embeddings API](https://docs.voyageai.com/reference/embeddings-api)

After a build, record the provider, index ID and dimensions from `/ask/corpus`, and the Git commit and input fixture or release identifier you started from. The index ID fingerprints the model and the actual indexed corpus and vectors. It can change when you rebuild a candidate even if its input data release is the same. The `retrieval.ranking` field on a supported Ask query shows which ranker was used. A provider/model or dimension mismatch, an unavailable provider, or invalid returned embeddings yields lexical ranking with the same evidence eligibility rules. A legacy hashing index remains usable.

Run the endpoint evaluation using the same fixture data in each API.

```sh
python -m scripts.eval_ask --endpoint http://127.0.0.1:8008/ask > ask-baseline.json
python -m scripts.eval_ask --endpoint http://127.0.0.1:8009/ask > ask-hosted.json
```

Warm each staging API with one supported request and repeat the labelled evaluation under equivalent conditions. Record direct and supported answer rates, unsupported questions marked grounded, missed paraphrases, and changes in ranking and generator fallback. Calculate warm p50 and p95 from the per-question times. Record provider-metered calls, tokens or other billing units for the evaluation window, and separate one-time index cost from query cost. Check the observed quality and cost against the approved release targets before choosing a provider.

Exercise failure by stopping access to the hosted embedding API or running the staging API with the candidate key omitted. Verify a supported explanation still retrieves eligible evidence with lexical ranking and that an exact SQL lookup still answers. Roll back by restoring the previous API provider settings and its matching database and index, then repeat both checks. Keep the baseline database available throughout the experiment.

Indexing sends the synthetic or published evidence passages to the candidate embedder. Hosted query embeddings send the normalized query with resolved town names removed. Hosted selection, when enabled, receives the original question and up to twelve eligible findings. Index and query setup can change the evidence returned and the number of paid calls. Ask logs include durations for evidence assembly and model selection and omit the original question. Keep real visitor traffic outside the staging evaluation and record the approved data retention policy before enabling a hosted provider for public use.
