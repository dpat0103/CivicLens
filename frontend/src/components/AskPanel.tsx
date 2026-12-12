"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  askQuestion,
  MAX_QUESTION_LENGTH,
  ApiError,
  type AskResponse,
  type Citation,
} from "@/lib/api";
import { buttonClass } from "@/components/ui";
import { Icon } from "@/components/Icon";
import {
  INTENT_LABELS,
  answerExplanation,
  intentTone,
  isSimulated,
  metricKeyLabel,
} from "@/lib/format";

function CitationChip({ citation }: { citation: Citation }) {
  const simulated = isSimulated(citation.provenance);
  const metrics = citation.metric_keys
    .slice(0, 3)
    .map(metricKeyLabel)
    .join(", ");
  const overflow = citation.metric_keys.length - 3;

  const label = citation.location_name
    ? citation.location_name
    : citation.chunk_id.startsWith("meth:")
      ? "Methodology"
      : "Reference";

  const body = (
    <>
      <span className="font-medium text-ink">{label}</span>
      {metrics && (
        <span className="text-ink-faint">
          {" "}
          {metrics}
          {overflow > 0 ? ` +${overflow}` : ""}
        </span>
      )}
      {simulated && (
        <span className="ml-1 bg-flag-soft px-1 text-xs font-medium text-flag">
          Demo data
        </span>
      )}
    </>
  );

  if (citation.fips) {
    return (
      <Link
        href={`/report/${citation.fips}`}
        className="rounded-lg border border-rule bg-surface px-3 py-2 text-sm transition-colors hover:border-accent"
      >
        {body}
      </Link>
    );
  }

  const href = citation.source_urls[0];
  if (href) {
    return (
      <a
        href={href}
        target="_blank"
        rel="noreferrer"
        className="rounded-lg border border-rule bg-surface px-3 py-2 text-sm transition-colors hover:border-accent"
      >
        {body}
      </a>
    );
  }

  return (
    <span className="rounded-lg border border-rule bg-surface px-3 py-2 text-sm">
      {body}
    </span>
  );
}

// The API returns comparison prose in town order. Break only at exact
// town headings, leaving the SQL text and any explanation intact.
function AnswerText({ result }: { result: AskResponse }) {
  const { answer, resolved_places: places } = result;
  if (result.intent !== "compare" || !places.length) return answer;
  const starts = places.map(({ name }) => answer.indexOf(`${name}: `));
  if (starts[0] !== 0 || starts.some((start, i) => i > 0 && start <= starts[i - 1])) return answer;

  return places.map(({ name, fips }, i) => (
    <span key={fips} className="block border-l-4 border-series-1 pl-4 even:border-series-2">
      <strong className="block font-semibold">{name}</strong>
      {answer.slice(starts[i] + name.length + 2, starts[i + 1])}
    </span>
  ));
}

export default function AskPanel({
  locationName,
  initialQuestion,
}: {
  locationName?: string;
  // Asked automatically on mount, for links such as /ask?q=…
  initialQuestion?: string;
}) {
  const [question, setQuestion] = useState("");
  const [result, setResult] = useState<AskResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showTrace, setShowTrace] = useState(false);

  const suggestions = locationName
    ? [
        `What is the average property tax in ${locationName}?`,
        `What is the median rent in ${locationName}?`,
        "Why do Census estimates cover five years?",
      ]
    : [
        "What was the median rent in Montclair in 2023?",
        "Compare Hoboken and Camden",
        "Why is employment reported at the county level?",
      ];

  async function submit(text: string) {
    const trimmed = text.trim();
    if (!trimmed || loading) return;

    setLoading(true);
    setError(null);
    setResult(null);
    setShowTrace(false);

    try {
      setResult(await askQuestion(trimmed));
    } catch (e) {
      if (e instanceof ApiError && e.status === 429) {
        const wait = e.retryAfter
          ? `about ${e.retryAfter < 60 ? `${e.retryAfter} seconds` : `${Math.ceil(e.retryAfter / 60)} minutes`}`
          : "a minute";
        setError(
          `That’s a lot of questions in a short time. Please wait ${wait} and ask again. Town reports and comparisons still work meanwhile.`,
        );
      } else if (e instanceof ApiError && e.status === 422) {
        setError(`Questions can be up to ${MAX_QUESTION_LENGTH} characters. Try a shorter one.`);
      } else if (e instanceof ApiError && e.status === 503) {
        setError(
          "Ask isn’t available right now. Town reports and comparisons still work.",
        );
      } else if (e instanceof ApiError) {
        setError(e.message);
      } else {
        setError(
          "No answer came back. The data server may be waking up. Try again in a minute.",
        );
      }
    } finally {
      setLoading(false);
    }
  }

  // The ref keeps React's development double-mount from asking twice.
  const askedInitial = useRef(false);
  useEffect(() => {
    if (!initialQuestion || askedInitial.current) return;
    askedInitial.current = true;
    setQuestion(initialQuestion);
    submit(initialQuestion);
    // submit is recreated every render; this should run once on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialQuestion]);

  return (
    <div>
      <form className="rounded-2xl border border-rule-strong bg-surface p-4 shadow-[0_5px_20px_#14332a0a] focus-within:border-accent sm:p-6"
        onSubmit={(event) => { event.preventDefault(); submit(question); }}>
        <textarea value={question} onChange={(e) => setQuestion(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              submit(question);
            }
          }}
          aria-label="Question" rows={3} maxLength={MAX_QUESTION_LENGTH}
          placeholder={locationName ? `Ask about ${locationName}` : "What is the median rent in Hoboken?"}
          className="block w-full resize-y text-lg leading-relaxed text-ink outline-none placeholder:text-ink-faint sm:text-xl"
        />
        <div className="mt-3 flex items-center justify-between gap-3 border-t border-rule pt-4">
          <span className="tabular text-sm text-ink-faint">{question.length} / {MAX_QUESTION_LENGTH}</span>
          <button disabled={loading || !question.trim()} className={`${buttonClass.primary} min-w-28`}>
            {loading ? "Asking…" : "Ask"} <Icon name="arrow" size={18} />
          </button>
        </div>
      </form>

      {!result && !error && !loading && (
        <section className="mt-9">
          <h2 className="serif text-2xl font-semibold tracking-tight">Try a question</h2>
          <div className="mt-4 grid gap-4 md:grid-cols-3">
            {suggestions.map((s, i) => (
              <button key={s} onClick={() => { setQuestion(s); submit(s); }}
                className={`group flex flex-col items-start gap-4 rounded-2xl p-5 text-left transition-transform hover:-translate-y-1 ${
                  ["bg-accent-soft text-accent", "bg-[#e3edf5] text-[#2d6089]", "bg-[#fdefd3] text-[#96500c]"][i]
                }`}>
                <span className="flex w-full items-center gap-2 text-sm font-semibold">
                  <Icon name={i === 0 ? "town" : i === 2 ? "book" : locationName ? "home" : "compare"} />
                  {(locationName ? ["Property taxes", "Housing", "Methodology"] : ["Housing", "Comparison", "Methodology"])[i]}
                  <Icon name="arrow" className="ml-auto -rotate-45" size={18} />
                </span>
                <span className="font-medium leading-relaxed text-ink">{s}</span>
              </button>
            ))}
          </div>
        </section>
      )}

      <div aria-live="polite" className="[overflow-wrap:anywhere]">
        {result && result.question !== question.trim() && (
          <h2 className="serif mt-6 text-2xl font-semibold">{result.question}</h2>
        )}
        {loading && <p className="mt-4 text-ink-muted">Checking the data…</p>}
        {error && (
          <div className="mt-4 rounded-xl border-l-4 border-unfavourable bg-surface px-4 py-3 text-sm text-ink">
            {error}
          </div>
        )}

        {result && !result.grounded && (
          <div className="mt-4 rounded-xl border-l-4 border-flag bg-flag-soft px-4 py-3">
            <p className="text-sm text-ink">{result.answer}</p>
            {result.suggestions?.length > 0 && (
              <div className="mt-3">
                <p className="text-xs text-ink-muted">Try instead</p>
                <div className="mt-1.5 flex flex-wrap gap-2">
                  {result.suggestions.map((s) => (
                    <button
                      key={s}
                      onClick={() => {
                        setQuestion(s);
                        submit(s);
                      }}
                      className="rounded-lg border border-rule bg-surface px-3 py-2 text-sm text-ink-muted transition-colors hover:border-accent hover:text-accent"
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {result && result.grounded && (
          <div className="mt-6 rounded-2xl border border-rule bg-surface p-5 sm:p-7">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`rounded-full border px-3 py-1 text-sm font-medium ${intentTone(result.intent)}`}
              >
                {INTENT_LABELS[result.intent] ?? result.intent}
              </span>
              {result.provenance === "simulated" && (
                <span className="border border-flag/40 bg-flag-soft px-2.5 py-0.5 text-xs font-medium text-flag">
                  Demonstration data
                </span>
              )}
            </div>

            <p className="mt-4 max-w-[68ch] space-y-4 text-lg whitespace-pre-line leading-relaxed text-ink">
              <AnswerText result={result} />
            </p>

            <p className="mt-5 border-l-2 border-series-1 pl-3 text-sm leading-relaxed text-ink-muted">
              {answerExplanation(result)}
            </p>

            {result.citations.length > 0 && (
              <div className="mt-4 border-t border-rule pt-3">
                <div className="eyebrow">Sources</div>
                <div className="mt-2 flex flex-wrap gap-2">
                  {result.citations.map((c) => (
                    <CitationChip key={c.chunk_id} citation={c} />
                  ))}
                </div>
              </div>
            )}

            <button
              aria-expanded={showTrace}
              onClick={() => setShowTrace(!showTrace)}
              className="mt-5 text-sm text-ink-faint underline underline-offset-4 transition-colors hover:text-ink"
            >
              {showTrace ? "Hide retrieval trace" : "Show retrieval trace"}
            </button>

            {showTrace && (
              <div className="mt-2 border border-rule bg-paper p-3 text-xs text-ink-muted">
                <div>
                  Retrieval:{" "}
                  {result.retrieval.used
                    ? `${result.retrieval.chunks.length} chunks, top score ${result.retrieval.top_score}`
                    : "not used, answered by direct query"}
                </div>
                {result.retrieval.generator && (
                  <div className="mt-1">
                    Generator: {result.retrieval.generator}
                  </div>
                )}
                {result.resolved_places.length > 0 && (
                  <div className="mt-1">
                    Resolved:{" "}
                    {result.resolved_places
                      .map((p) => `${p.name} (${p.fips})`)
                      .join(", ")}
                  </div>
                )}
                <div className="tabular mt-1 break-words text-xs text-ink-faint">
                  {result.citations.map((c) => c.chunk_id).join("  ")}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
