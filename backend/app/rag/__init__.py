"""Evidence-backed questions over the CivicLens dataset.

The resolver identifies towns by FIPS and the query router classifies intent
and reporting windows. Lookups and comparisons read SQL directly, with
matched reporting periods where a comparison requires them.

Explanations retrieve eligible methodology and fact-card metadata. The
grounding layer renders observations from SQL and uses reviewed methodology
text. A hosted model can select from those findings by ID. The service
validates those IDs and renders the findings itself. The offline fallback
uses the same findings in deterministic order.
"""
