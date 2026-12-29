# Evaluating Ask CivicLens

From `backend/`, run `python -m scripts.eval_ask` in the pinned development environment. The default run builds an in-memory SQLite index from synthetic test data. It uses the hashing embedder and extractive generator, and warms the local snapshots before collecting total answer times.

For a staging candidate populated with the same synthetic records, use `python -m scripts.eval_ask --endpoint https://example.test/ask`. Limit this to an approved staging target. The runner sends the labelled synthetic prompts and expects the same underlying observations. Endpoint times include network and server time. Use repeated runs under equivalent staging conditions to compare hosted candidates.

The report splits prompts used to diagnose the initial failures from held-out prompts and shows route, directness, evidence coverage, citation attribution and abstention. Citation checks validate evidence IDs and geography. They do not establish textual entailment. Review the resulting answers and sources for correct units, periods, provenance and causal caveats before a release. Report supported-answer success separately from unsupported answers that were incorrectly marked grounded.

## Baseline

On main at `865686f`, offline fixture evaluation answered 1 of 5 calibration questions and 3 of 6 supported held-out questions according to all checks. It marked 1 of 4 held-out unsupported questions grounded. The earlier chunk-level test found its expected item in 26 of 26 standard prompts.

Run the full report after each substantive change. The proposed release target is at least 90% direct, evidence-supported answers on supported held-out cases and zero critical errors, including incorrect geography, units, periods or unsupported causes. Expand the held-out set independently before using it as a release gate.
