# Moving Day (이삿날): one move-in date in, thirty administrative deadlines out — sorted

**Category:** `#daily-life-enhancement`
**Live app:** https://moving-day.amplify.app · **Code:** https://github.com/CMS0911/moving-day · **Demo video (1:58):** https://youtu.be/WzgLzeE-Ht0

## Overview — and why it matters

In 2025, **6.118 million people** in Korea changed their registered address, and the most common reason was housing (33.7%), according to the national statistics agency's *2025 Internal Migration Statistics* (published January 2026). **39.3% of Korean households rent** — 24.1% on a deposit-based monthly rent and 13.3% on jeonse — and in Seoul that share is 55.4% (2025 Population and Housing Census, sample). A full **16.3% of households have lived at their current home for less than a year**, more than any other tenure bracket. Moving is not an edge case here; it is a recurring routine.

But a move is not one task. It is twenty to thirty small administrative tasks with different clocks running at the same time. You must report your move-in (**전입신고**) to the local office **within 14 days** (Resident Registration Act, Article 16; failure carries a fine of up to ₩50,000). You must file a housing lease report (**주택임대차 신고**) **within 30 days** of the contract when the deposit exceeds ₩60 million or the monthly rent exceeds ₩300,000 — and since June 2025 late filing carries a fine. You need a **fixed date (확정일자)** on your lease to protect your deposit, mail forwarding, a change of address on your car and driver's licence, health insurance, utilities, internet, bulky-waste pickup, school transfer, pet registration, and the window to request a lease renewal.

Each rule is public. Nowhere is the list **sorted by my dates**.

**Moving Day (이삿날)** takes one move-in date and turns it into a personal, deadline-ordered timeline. I enter the move date, pick my housing type and region, optionally add deposit and rent, tick car / pet / child / business, and the app generates only the items that apply to me — each with a D-day badge, the deadline counted from my date, the documents to bring, the penalty if I miss it, the statute it comes from, and the official link. I can tick items off, export every deadline to my calendar as an `.ics` file with D-3 alarms, and share the whole timeline with a link (the state is encoded in the URL; nothing is stored on a server).

Two pieces use AI. **Amazon Bedrock (Amazon Nova Lite)** reads a lease contract — pasted text or a photo — and fills in the contract date, move-in date, address, deposit and monthly rent. And a plain-language question ("How much is the fine if I report my move-in late?") is answered strictly from the app's own rule base, with the rule it used cited in brackets.

## The "aha" moment

The surprise was not in the AI. It was in the rule base.

While writing the rule for the housing lease report I found that several errands people treat as separate visits collapse into one: **if you hand your lease contract in when you report your move-in, the local office treats that as your lease report and grants the fixed date on your lease at the same time** (전입신고 시 임대차계약서 제출 → 임대차 신고 의제 + 확정일자 부여). But if you only ask for the fixed date without filing the lease report, you can still be fined. And there is a second one: for a car whose registered "place of use" is the owner's registered address, **the move-in report itself counts as the change of registration** (자동차등록령 제22조 제2항 제5호) — unless, for example, you move across provinces and keep a regional licence plate.

A language model that "sounds right" would never tell you that. Only a rule base written from the statute and the municipal guidance would. So I decided early: the model must never decide a deadline. Code computes every date from the rule base. The model only (1) reads the messy contract and (2) explains the rule it is given.

## How it is built

* **Front end:** a static site (HTML, CSS, vanilla JS — no build step, no external requests, no analytics) deployed on **AWS Amplify Gen 3**. The rule base (`public/rules.js`) is 22 rules plus pure date functions: 14-day and 30-day deadlines, a 6–2 month lease-renewal window with month-end clamping, threshold checks for the lease report (deposit > ₩60M or rent > ₩300k, and only in reportable regions), and conditional items for car, pet, child, business and jeonse.
* **AI back end:** an **AWS Lambda** function (`moving-day-ai`, Node.js 22, no zip dependencies — SDK v3 ships with the runtime) behind a **Function URL** with CORS. Its IAM role can only `bedrock:InvokeModel` on `amazon.nova-lite-v1:0` in `ap-southeast-2` plus CloudWatch Logs.
* **Validation, not trust:** the handler parses the model's reply as a single JSON object and rebuilds it field by field (`lambda/core.mjs`): dates must be real `YYYY-MM-DD` values, amounts must be finite and non-negative, any other key is dropped, and anything missing or invalid becomes `null` plus an entry in `uncertain` — which the UI shows as **"확인 필요"**. For questions, the handler passes the applicable rules' text as context and keeps only bracketed citations that match a rule id it actually sent. Temperature is 0 and responses are capped at 400–500 tokens.
* **Graceful offline fallbacks:** if the Function URL is unreachable, contract text falls back to a conservative regex extraction (clearly labelled "AI 아님") and questions fall back to keyword scoring over the rule base. The timeline, `.ics` export and share link never need the network.
* **Tests:** 19 `node --test` tests (12 on the rule base: deadlines, thresholds, month-end maths, ICS, fallbacks; 7 on the Lambda's validation and citation logic), plus Playwright smoke tests of the local site and an end-to-end check of the deployed site that makes real Bedrock calls.
* **AWS Agent Toolkit:** I installed the Amplify skill with `aws agent-toolkit add-skill --skill-name aws-amplify` (v3, installed to Claude Code and Kiro) and used it for every Amplify step: `aws amplifygen3 create --name moving-day`, `aws amplifygen3 deploy --prebuilt public`, `aws amplifygen3 deploy -e production --prebuilt public`.

## A tip for the builder community

**Keep the language model out of the rules.** Let code decide *what* the deadline is (a small deterministic function over a data-only rule base) and let Amazon Bedrock decide only *how to read* the contract and *how to explain* the result. Every answer carries the official link the rule was built from. If the model returns a field it was not shown — or a date that isn't a real date — reject it and show "please check" instead of silently filling it in.

Two small things that saved time: the Amplify skill's `--prebuilt public` deploy turned a static folder into a live `amplify.app` URL in about four seconds with no build config at all; and validating the model's output with a strict schema before it reached the browser made the whole AI feature easy to unit-test without calling Bedrock.

## What I learned, and what I would do differently

* Most of a "life admin" problem is a **data-modelling** problem. The hard part was not the AI call; it was encoding dates relative to a move date (14/30 days, month-end anniversaries, an optional contract date) and deciding honestly what a missing input means — an unknown deposit turns the lease-report item into "needs checking", not a guess.
* I would start with **one household type** (a first-time sole renter) instead of four, and widen only after the core timeline felt right. I would also put the source URL on every rule row from the first commit — every card ends up displaying it.
* I capped the contract photo at about 4.5 MB of base64 in the Function URL call. A real phone photo is often larger, so the app asks for text pasted instead; the next version should compress the image in the browser first.
* I would not hard-code a model id: the Lambda reads `BEDROCK_MODEL_ID`, so moving to a newer Nova model is an environment-variable change.

## What it costs to run (measured, 2026-12-20, ap-southeast-2)

* **AWS Amplify Gen 3 — Basic plan: $0/month.** Up to 25 apps, 5 vCPU-hours of compute, 100 GB transfer and 1M CDN requests; when an allowance runs out the resource pauses — *Amplify never bills you on Basic*. My builds took under a second; both the `preview` and `production` environments run inside the allowance.
* **AWS Lambda:** a handful of invocations at ~0.7 s each on 256 MB, covered by the free tier and the new-customer **$100 Free-plan credits** (valid 6 months or until the credits run out).
* **Amazon Bedrock — Nova Lite, on-demand ($0.063 / $0.252 per 1M input / output tokens in ap-southeast-2):** measured on the live app, reading one lease contract used **504–541 input and 130–136 output tokens → about $0.00007 per lease**, and a question with the full 18-rule context used **1,955 input and 99 output tokens → about $0.00015 per question**. CloudWatch's hour bucket for all tests showed 3,484 input and 473 output tokens: **$0.00034 in total**. At 1,000 lease reads and 1,000 questions a month that is roughly **$0.22/month**, entirely inside the credits. Cost Explorer for the day showed an estimated **$0** (billing data lags).
* **CloudWatch Logs:** a few kilobytes, inside the 5 GB free tier. No database, no S3 bucket, no custom domain.

## What's next

Next I want to add more household types, an English/Chinese/Vietnamese mode for foreign residents (the lease-report and move-in rules are the same, the guidance is not), and a browser-share option that stores a family's shared checklist without a server account. Feedback is very welcome — this is my own original work, built for the **AWS Amplify Your Ideas** competition (`#AWSAmplifyCompetition`).

---

`#daily-life-enhancement` · **Live app:** https://moving-day.amplify.app · **Code:** https://github.com/CMS0911/moving-day · **Demo video:** https://youtu.be/WzgLzeE-Ht0
