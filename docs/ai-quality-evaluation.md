# AI grading quality evaluation

Offline evaluation of AI grading suggestions against a teacher gold standard,
using only the deterministic mock provider. This document defines what the
harness measures, how uncertainty is judged, and what its results do and do
not prove.

## Scope and safety

- The dataset (`tests/fixtures/ai-quality/dataset.json`, dataset
  `korekto-ai-quality-eval-v1`, version 1) is fully synthetic and anonymized:
  invented assignments, invented student work, invented teacher gold scores,
  and pseudonymous student identifiers. It contains no real student, school,
  or teacher data, and no binary artifacts — student work is represented only
  as text transcripts.
- The harness (`tests/unit/ai-quality/harness.ts`) runs only against the
  deterministic mock provider (`mock` / `mock-deterministic`). It refuses any
  other provider, makes no live AI calls, touches no database, and persists
  nothing.
- Mock scores are derived from hashes of file and criterion identifiers, not
  from the content of the work. A mock evaluation therefore checks harness
  plumbing, rubric coverage, error accounting, and uncertainty handling. It
  is **not** evidence that a real provider grades well, and its numbers must
  never be used to tune real grading thresholds or to claim grading quality.

## Dataset

24 cases across 4 synthetic assignments, 6 cases per assignment:

| Assignment                                 | Cases |
| ------------------------------------------ | ----- |
| Linear equation (`aiq-linear-equations`)   | 6     |
| Pipe fill time (`aiq-pipe-fill`)           | 6     |
| Why ice floats (`aiq-ice-floats`)          | 6     |
| Find the maximum (`aiq-maximum-algorithm`) | 6     |

Quality-band distribution: 4 full credit, 9 partial, 3 incorrect, 4 blank,
4 ambiguous (illegible or truncated). Each rubric is scored 0–10 in total
(4/3/3 per criterion), with scoring anchors written into the dataset so the
gold scores are auditable.

Gold is the synthetic teacher judgment for the case, per criterion, with a
rationale. Gold uncertainty is flagged per criterion where the transcript is
illegible or truncated (8 criteria across the 4 ambiguous cases). The harness
rejects any dataset whose rubric totals, gold totals, criterion coverage,
blank-work markers, or uncertainty flags are inconsistent.

## Running the harness

```bash
npm run test -- tests/unit/ai-quality/evaluation.test.ts
```

The test suite runs the full evaluation twice and requires identical results,
checks that every case is evaluated against every rubric criterion, and
verifies the metric math on hand-crafted inputs. A human-readable report can
be generated from the same evaluation with `renderEvalReport`; do not commit
generated reports — they are reproducible on demand and would go stale when
the dataset or mock changes.

## Input construction

For each case the harness builds a provider input from the dataset:

- Assignment title, description, grading notes, max points, and criteria are
  passed through unchanged, in rubric order, with the dataset's criterion
  identifiers. Preserving those identifiers keeps the mock's hash-derived
  output stable and reproducible.
- Present student work is passed as `ocrText` (the transcript a provider
  would see after OCR). Blank cases pass `ocrText: null`.
- The single file entry carries only the synthetic filename and MIME type
  from the dataset, with `sha256: null`. No real file bytes are stored or
  transmitted; the byte content is derived at runtime from the transcript
  solely so the provider input is well-formed.

Provider output is validated before scoring: it must identify as the mock,
cover every rubric criterion exactly once, and keep scores inside
`0 <= score <= maxPoints` and confidence inside `[0, 1]`. Anything else fails
the evaluation instead of producing a partial report.

## Accuracy and error metrics

Per criterion, with `error = predicted - gold`:

- **Signed error** and **absolute error** are reported per case in the
  evaluation record.
- **MAE** — mean absolute error across criteria.
- **RMSE** — root mean square error; weights large misses more heavily than
  MAE.
- **Bias** — mean signed error. Positive bias means the provider over-awards
  relative to gold; negative bias means it under-awards.
- **Exact-match rate** — fraction of criteria where the predicted score
  equals the gold score.
- **Within-one-point rate** — fraction within ±1 point of gold. This is a
  tolerance band for borderline rubric disagreements, not a pass mark.
- **Maximum absolute error** — worst single-criterion miss.

The same metrics are computed for **case totals** (predicted total vs gold
total), which measures how criterion-level errors compound into the number a
teacher would see. Results are broken down by assignment and by quality band
so a provider that is accurate on full-credit work but systematically wrong
on partial or blank work is visible rather than averaged away.

## Uncertainty protocol

Uncertainty is judged against the same rule the product uses: a suggestion is
**predicted uncertain** iff its confidence is below
`AI_UNCERTAIN_CONFIDENCE_THRESHOLD` (0.7, from `shared/utils/ai`). Gold
uncertainty is the dataset's per-criterion flag for illegible or truncated
work. Comparing the two gives a confusion matrix:

- **True positive** — provider flagged, gold is uncertain (correct flag).
- **False positive** — provider flagged, gold is not uncertain (unnecessary
  teacher-review burden).
- **False negative** — provider did not flag, gold is uncertain (missed flag;
  the most important failure mode, since the teacher is the safety net).
- **True negative** — neither flagged.

From these: precision, recall, and F1 for the flagging decision, plus flag
rate and gold-uncertain rate. Confidence summaries are also reported by
exact vs inexact criteria and by gold-uncertain vs benign criteria, so
whether confidence tracks correctness at all can be inspected. Precision,
recall, and F1 are reported as `null` when their denominator is empty rather
than as a misleading 0.

Interpretation rule: a missed flag on an ambiguous case is a protocol failure
even when the score happens to be close to gold, because the teacher-review
workflow depends on the flag to route the case. A false flag only costs
review time. Do not "fix" flagging by lowering scores on ambiguous cases —
the flag, not the score, is the safety mechanism.

## Changing the dataset

- Keep the dataset at 24 cases across 4 assignments (6 per assignment) with
  the global quality-band distribution above: 4 full, 9 partial, 3 incorrect,
  4 blank, and 4 ambiguous. Individual assignments do not each cover every
  band — for example, pipe-fill has no incorrect case — so do not describe or
  rebalance the dataset as per-assignment band coverage. Keep gold totals
  equal to the sum of gold criterion scores. The harness's
  `parseEvalDataset` validation enforces these invariants (including
  band/workPresent and ambiguous/uncertainty consistency) and the test suite
  checks the distribution.
- Add scoring anchors to any new rubric before adding cases; gold without an
  anchor is not auditable.
- Never add real student work, names, or school data. Transcripts must stay
  synthetic and pseudonymous.
- If the rubric or gold changes, re-run the evaluation tests before trusting
  any comparison with previous numbers. Mock scores change whenever a
  criterion identifier or file identifier changes, so cross-version score
  comparisons are only meaningful when the dataset version is unchanged.

## Related code

- Dataset: `tests/fixtures/ai-quality/dataset.json`
- Harness: `tests/unit/ai-quality/harness.ts`
- Tests: `tests/unit/ai-quality/evaluation.test.ts`
- Mock provider: `server/utils/ai/providers/mock.ts`
- Uncertainty threshold: `shared/utils/ai` (`AI_UNCERTAIN_CONFIDENCE_THRESHOLD`)
- Product handling of uncertain suggestions: `docs/api-contracts.md` and
  `docs/data-model.md` (§3.5)
