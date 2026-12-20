# Architecture & engineering notes — 이삿날 (Moving Day)

## 1. Why a rule base + an LLM that cannot invent rules

All administrative deadlines (14 days, 30 days, 6–2 months, "with the move-in report", …) are
computed by `public/rules.js` — a plain data array of 22 rules plus pure date functions.
Each rule has:

```
{ id, title, category, summary, deadlineText, basis, docs[], penalty, tip, links[],
  apply(input), due(input), window?(input), reminders[] }
```

`buildTimeline(input, { today, done })` returns items sorted by deadline with `daysLeft` and a
`status` of `overdue | urgent | soon | later | anytime | done`.

The model (Amazon Bedrock **Nova Lite**) never sees a date calculation. Its two jobs:

| action | input | output (validated in `lambda/core.mjs`) |
|---|---|---|
| `extract` | lease text and/or one image + today's date | `{contractDate, moveInDate, address, depositKRW, monthlyRentKRW, uncertain[], note}` |
| `ask` | question + the rules' text (id, title, deadlineText, summary, penalty) | Korean answer; must cite rule ids like `[jeip]` |

Guards:

* `extractJsonObject()` takes only the first `{…}` block (tolerates code fences).
* `sanitizeExtraction()` rebuilds the object field by field: dates must be real `YYYY-MM-DD`,
  money must be a finite number `0 ≤ v ≤ 1e12`, addresses are trimmed to 160 chars, any other
  key is dropped. Invalid/missing fields become `null` and are added to `uncertain`.
* `collectCitations()` keeps only ids that were actually sent as rules; unknown `[madeup]`
  citations are dropped from the `cited` list.
* Input limits: text ≤ 6,000 chars, question ≤ 500 chars, 40 rules max, image base64 ≤ 4.5 MB,
  body ≤ 6.5 MB, `temperature: 0`, `maxTokens` 400–500.
* On any AWS error the UI falls back to `heuristicExtract()` (regex dates/amounts from text, clearly
  labelled "AI 아님") and `searchRules()` (keyword scoring over the rule base). The timeline,
  `.ics` export and share link never depend on the network.

## 2. Deadline model

Dates are handled as `YYYY-MM-DD` strings and UTC-midnight `Date` objects to avoid timezone
drift; "today" is computed in KST (`todayStr()`).

* `after_move` rules: `moveDate + N` (전입신고 14, 자동차·반려동물·건강보험 등 30).
* `after_contract`: `contractDate + 30` (주택임대차 신고) — if the contract date is missing, the
  item is flagged `approx: true` with a note and uses `moveDate + 30`.
* `lease_end`: `addMonths(leaseEndDate, -2)` for the last day of the renewal request window
  (`window.start` = 6 months before). `addMonths` clamps to month end (Jan 31 − 1 month → Feb 28).
* Rules without a statutory date (`license`, …) have `due: null` → status `anytime`.

Threshold logic for 주택임대차 신고: applies when housing is 전세/월세, region is one of the
reportable regions (서울·경기·인천·광역시·세종·제주시/서귀포시), and deposit > 6,000만원 or
monthly rent > 30만원. When amounts are missing, the rule is kept with `check: true` ("대상 여부
확인 필요").

## 3. Front end

* Vanilla JS, no build step, no external requests (no fonts/CDNs/analytics). Total site ≈ 90 KB of
  text + ~430 KB images.
* `index.html` → `config.js` → `rules.js` → `app.js` (classic scripts; `rules.js` is UMD so the
  same file is `require`d by the Node tests).
* State = `{ input, done, hideDone }`; persisted in `localStorage` and (for share links) encoded as
  base64url JSON in the URL hash `#p=…`. `history.replaceState` keeps the URL shareable.
* Accessibility: labelled inputs, `aria-live` status regions, semantic articles/sections, focus
  outlines, colour is never the only signal (D-day text).
* XSS: every dynamic string goes through `esc()`; URLs come from the static rule base.

## 4. AWS resources created (ap-southeast-2, AWS Free plan)

| Resource | Detail |
|---|---|
| Amplify Gen 3 app `moving-day` | environments `preview` and `production`; production leader `https://moving-day.amplify.app`; preview leader `https://preview-vfe5--moving-day.amplify.app`; deploy = `--prebuilt public` upload (build service does no build step: ~0.5 s build, ~1.7 s deploy) |
| IAM role `moving-day-ai-role` | trust `lambda.amazonaws.com`; managed `AWSLambdaBasicExecutionRole`; inline `bedrock-nova-lite` → `bedrock:InvokeModel` on `arn:aws:bedrock:ap-southeast-2::foundation-model/amazon.nova-lite-v1:0` |
| Lambda `moving-day-ai` | nodejs22.x, 256 MB, 45 s timeout, no zipped deps (SDK v3 in runtime), env `BEDROCK_MODEL_ID=amazon.nova-lite-v1:0` |
| Function URL | auth `NONE`, CORS: origins `*`, headers `content-type`, methods `POST`; public invoke permissions added |
| CloudWatch Logs | `/aws/lambda/moving-day-ai` — one JSON line per call with action, ok, token counts (no user content) |

No database, no S3 bucket, no VPC, no custom domain. Amplify's managed WAF is on by default.

## 5. Measured token usage (from CloudWatch Logs, 2026-12-20)

| call | input tokens | output tokens | cost @ ap-southeast-2 Nova Lite ($0.063 / $0.252 per 1M) |
|---|---|---|---|
| extract (short lease text, 1st) | 541 | 130 | $0.0000669 |
| extract (2nd) | 504 | 136 | $0.0000661 |
| ask (2 rules) | 477 | 106 | $0.0000568 |
| ask (18 rules) | 1,955 | 99 | $0.0001482 |

CloudWatch `AWS/Bedrock` hour bucket for the tests: `InputTokenCount` 3,484, `OutputTokenCount` 473
→ **$0.00034**. Cost Explorer for 2026-12-20 reported an estimated **$0** (billing lag).

## 6. Deployment (reproducible)

See `scripts/deploy-lambda.sh` (idempotent; prints `FUNCTION_URL`) and README "Deploy it yourself".

Commands used for the first deployment (2026-12-20 KST):

```
aws agent-toolkit add-skill --skill-name aws-amplify
aws amplifygen3 create --name moving-day
aws amplifygen3 deploy --prebuilt public                 → preview-…--moving-day.amplify.app
aws amplifygen3 deploy -e production --prebuilt public    → moving-day.amplify.app
```

## 7. Known limitations

* The rule base covers a typical Korean move; it is not a complete catalogue of local rules or
  school-district rules. The UI links to official sources and says it is not legal advice.
* Lease-photo extraction relies on Nova Lite's vision; the client rejects photos whose base64
  exceeds 4.5 MB and asks for text instead.
* The Function URL is public and unauthenticated (as required for a static demo without sign-in).
  It is limited by input size, `maxTokens` and the Bedrock account quota; if it became popular it
  should get a WAF rate rule / API key / AppSync auth.
* Progress is per-browser (`localStorage`); sharing is a read/write URL encoding, not a server copy.
