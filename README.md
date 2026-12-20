# 이삿날 (Moving Day)

**One move date in → every Korean moving-day errand out, sorted by its own deadline.**

Live app: **https://moving-day.amplify.app** · Demo video (1:58): **https://youtu.be/WzgLzeE-Ht0** · Builder Center article: **https://builder.aws.com/project/3Nj2I3wfg5wJpcmJFRZuoZXDBJL/moving-day-one-move-in-date-in-thirty-administrative-deadlines-out-sorted**

Built for the **AWS Amplify Your Ideas** hackathon (`#AWSAmplifyCompetition`) — category `#daily-life-enhancement`.

![이삿날 홈 화면](docs/screenshots/live-01-home.png)

---

## What it does

Moving in Korea is not one task — it is 20–30 administrative errands with different clocks running at the same time.

* Report your move-in (**전입신고**) to the local office **within 14 days** — up to ₩50,000 fine (Resident Registration Act, Art. 16).
* File a housing lease report (**주택임대차 신고**) **within 30 days** when the deposit exceeds ₩60 million or monthly rent exceeds ₩300,000 — fines since June 2025.
* Get a fixed date (**확정일자**) on the lease, forward your mail, change your car's registered address, your driver's licence, health insurance, utilities, internet, pet registration, school, deposit-return guarantee, lease-renewal window…

Each rule is public. Nowhere is the list **sorted by my dates**.

**Moving Day (이삿날)** takes one move-in date (+ optional lease type, region, deposit/rent, car/pet/child/business flags) and produces a personal **D-day timeline**:

| In the app | What it does |
|---|---|
| **타임라인** | Only the rules that apply to *you*, sorted by deadline, each with D-day badge, official link, documents, penalty and the statute it comes from |
| **계약서 AI 읽기** | Paste text or upload a photo of the lease → **Amazon Bedrock (Amazon Nova Lite)** extracts contract date, move-in date, address, deposit and monthly rent into a strict schema; unknown fields stay `null` and are marked **"확인 필요"** |
| **행정 질문하기** | Ask in plain Korean ("전입신고 늦으면 과태료 얼마야?") → an answer **only from the app's own rule base**, with citations `[jeip]` and the official link |
| **캘린더(.ics)** | Export every deadline as all-day events with a D-3 alarm |
| **공유 링크** | The whole timeline is encoded in the URL hash — no server-side storage |
| **진행률** | Tick items off; progress is saved in `localStorage` |

The "aha" that shaped the rule base: **if you hand your lease contract in when you report your move-in, the local office treats that as your lease report and grants the fixed date at the same time** — but asking for a fixed date alone without filing the lease report still leaves you exposed to a fine. An LLM that "sounds right" would never tell you that. So the rule base was written from statutes and municipal guidance, and the LLM was kept out of the deadlines.

---

## How it is built (AWS)

```
 ┌────────────────────────── AWS Amplify Gen 3 (Basic plan, $0) ──────────────────────────┐
 │  https://moving-day.amplify.app   (production leader, static site: HTML/CSS/JS)         │
 │  public/index.html · rules.js (rule base + pure date math) · app.js · styles.css        │
 └───────────────────────────────────────────┬─────────────────────────────────────────────┘
                                             │ fetch POST (JSON, CORS on Function URL)
                                             ▼
 ┌──────────────────── AWS Lambda (Node.js 22) — Function URL (public) ───────────────────┐
 │  moving-day-ai  ·  action "extract" | "ask" | GET health                               │
 │  prompts + strict output validation (core.mjs) — rejects unknown fields, bad dates,     │
 │  negative amounts; only cites rule ids that were sent                                   │
 └───────────────────────────────────────────┬─────────────────────────────────────────────┘
                                             │ bedrock:InvokeModel (IAM role, least privilege)
                                             ▼
                                 Amazon Bedrock · amazon.nova-lite-v1:0
                                 (ap-southeast-2, on-demand, temperature 0)
```

* **Hosting** — AWS Amplify Gen 3 (`amplify.jsonc`, `aws amplifygen3 create / deploy --prebuilt public`), **Basic plan: $0/month** with 5 vCPU-hrs compute, 100 GB transfer, 1 M CDN requests, 25 apps; overages pause, they are never billed on Basic. Deployed to both `preview` and `production` environments.
* **AI backend** — AWS Lambda `moving-day-ai` (Node.js 22, 256 MB, 45 s timeout) exposed via a **Function URL** with CORS. It has **no npm dependencies**: the Node.js runtime ships AWS SDK v3. IAM role `moving-day-ai-role` can only `bedrock:InvokeModel` on `arn:aws:bedrock:ap-southeast-2::foundation-model/amazon.nova-lite-v1:0`, plus CloudWatch Logs.
* **Model** — Amazon Bedrock **Amazon Nova Lite** (`amazon.nova-lite-v1:0`), two grounded jobs only:
  1. *extract* — lease text or photo → `{contractDate, moveInDate, address, depositKRW, monthlyRentKRW, uncertain[], note}`; the response is parsed as JSON and validated field-by-field (`lambda/core.mjs`). Anything invalid or absent → `null` + `uncertain`.
  2. *ask* — question + the applicable rules' text → a 2–4 sentence Korean answer that must cite rule ids in brackets; the handler keeps only ids it actually sent.
* **No database.** Progress lives in the browser (`localStorage`); sharing is a URL hash (`#p=…`). Nothing about a user's move is stored on a server.

### AWS Agent Toolkit — Amplify skill (hackathon requirement)

The app was built and deployed using the Amplify skill installed in the **AWS Agent Toolkit** with the AWS CLI:

```console
$ aws --version
aws-cli/2.44.5 Python/3.14.10 Linux exe/x86_64

$ aws agent-toolkit add-skill --skill-name aws-amplify
  Installed aws-amplify (v3) to Claude Code — ~/.claude/skills.
  Installed aws-amplify (v3) to Kiro — ~/.kiro/skills.
```

The installed skill (`~/.claude/skills/aws-amplify/SKILL.md` + 90 reference files) drove every Amplify step: `aws amplifygen3 create --name moving-day`, `aws amplifygen3 deploy --prebuilt public`, `aws amplifygen3 deploy -e production --prebuilt public`, and `aws amplifygen3 env get -e production`. Command transcript: [`docs/evidence/agent-toolkit-install.txt`](docs/evidence/agent-toolkit-install.txt), deploy transcript: [`docs/evidence/amplify-deploy.txt`](docs/evidence/amplify-deploy.txt), terminal capture: [`docs/evidence/agent-toolkit-amplify-deploy.png`](docs/evidence/agent-toolkit-amplify-deploy.png).

---

## Repository layout

```
amplify.jsonc            Amplify Gen 3 app config (name: moving-day)
public/                  the deployed site (no build step)
  index.html             single page: form, timeline, Q&A, about
  rules.js               rule base (22 rules) + pure date math, .ics, fallbacks, keyword search
  app.js                 UI state, rendering, AI calls, share link, localStorage
  styles.css             responsive styles
  config.js              public Lambda Function URL (no secrets)
  assets/                hero.jpg, og.png, favicon.svg
lambda/
  index.mjs              Function URL handler (Bedrock Converse, input validation)
  core.mjs               prompts, JSON extraction/validation, citation collector (pure, tested)
tests/
  rules.test.cjs         12 rule-base tests (deadlines, thresholds, .ics, fallbacks)
  lambda.test.mjs        7 Lambda core tests (schema validation, citations, prompts)
docs/
  article_EN.md         the Builder Center article (also published there)
  architecture.md       engineering notes & decisions
  cover.png             Builder Center project cover (1200×675)
  screenshots/          live app screenshots
  evidence/             command transcripts, Agent Toolkit + Amplify deploy image, YouTube thumb
  video/                moving-day-demo.mp4 (1:58, 1280×720), moving-day-demo.srt, narration script
scripts/
  deploy-lambda.sh      idempotent: IAM role + Lambda + Function URL + CORS
  local_preview.py      local Playwright smoke test
  live_check.py         end-to-end check of the deployed site (incl. real Bedrock calls)
  record_demo.py        records the demo video against the live site
```

## Run locally

No build step, no dependencies:

```bash
python3 -m http.server 8080 -d public
# open http://localhost:8080 — the timeline, .ics and share link work without any AWS call;
# without a reachable AI endpoint the app falls back to a conservative text heuristic and
# keyword search over the rule base and says so in the UI.
```

## Tests

```bash
node --test tests/
# 19 tests: rule-base deadlines/thresholds/ICS/fallback + Lambda output validation
python3 scripts/live_check.py   # (Playwright) end-to-end against https://moving-day.amplify.app
```

## Deploy it yourself

Prerequisites: AWS CLI v2 (latest, for `aws agent-toolkit` and `aws amplifygen3`) signed in to a Free-plan account in `ap-southeast-2`, Node.js for tests.

```bash
# 1) (optional, hackathon requirement) install the Amplify skill
aws agent-toolkit add-skill --skill-name aws-amplify

# 2) deploy the AI helper (IAM role + Lambda + Function URL), prints FUNCTION_URL
bash scripts/deploy-lambda.sh
#    → paste the URL into public/config.js (aiEndpoint)

# 3) create the Amplify Gen 3 app once, then deploy
aws amplifygen3 create --name moving-day
aws amplifygen3 deploy --prebuilt public                 # preview
aws amplifygen3 deploy -e production --prebuilt public    # production → https://moving-day.amplify.app
```

To change the model, set the `BEDROCK_MODEL_ID` environment variable on the function (any Bedrock text model that supports the Converse API in your region).

## Rule base & sources

Every rule in `public/rules.js` carries `basis` (the statute or official guidance) and one or more official links. Key sources:

| Rule | Basis | Official link |
|---|---|---|
| 전입신고 (14일) | 주민등록법 제16조 · 제40조 (5만원 이하 과태료) | [정부24 전입신고 안내](https://www.gov.kr/mw/AA020InfoCappView.do?CappBizCD=13100000016&tp_seq=01) · [법령](https://www.law.go.kr/lsLinkProc.do?chrClsCd=010202&joNo=001600000) |
| 확정일자 | 주택임대차보호법 제3조의2 | [인터넷등기소](https://www.iros.go.kr) |
| 주택임대차 신고 (계약일+30일) | 주택임대차보호법 제6조의2 (2025-06-01 계약분부터 과태료) | [부동산거래관리시스템](https://rtms.molit.go.kr/main/serviceInfo.do) |
| 자동차 사용본거지 변경 (30일, 전입신고로 갈음) | 자동차관리법 제11조 · 자동차등록령 제22조 | [자동차365](https://www.car365.go.kr) · [법령](https://www.law.go.kr/lsLinkCommonInfo.do?chrClsCd=010202&lsJoLnkSeq=1033476699) |
| 반려동물 등록정보 변경 (30일) | 동물보호법 제15조 | [국가동물보호정보시스템](https://www.animal.go.kr) |
| 계약갱신요구권 (만료 6~2개월 전) | 주택임대차보호법 제6조의3 | [찾기 쉬운 생활법령정보](https://www.easylaw.go.kr) |
| 우편물 전송 | 우편법 제31조의2 | [인터넷우체국](https://www.epost.go.kr) |

Demand evidence (official statistics): 2025년 국내인구이동통계 — 6.118 million people moved in 2025, #1 reason housing (33.7%); 2025 인구주택총조사(표본) — 39.3% of households rent (Seoul 55.4%), 16.3% have lived in their home for less than a year.

**Not legal or administrative advice.** Moving Day is a checklist that links to official sources. Deadlines and fines must be confirmed with the relevant office; the app says so in its footer and in its "About" panel.

## Cost of running the app (measured on 2026-12-20, ap-southeast-2)

| Item | Plan / price | Usage so far | Cost |
|---|---|---|---|
| AWS Amplify Gen 3 hosting | Basic **$0/month** (5 vCPU-hrs, 100 GB transfer, 1 M requests; pauses instead of billing) | 2 environments (preview + production), 3 deployments, builds < 1 s each | **$0.00** |
| AWS Lambda (`moving-day-ai`) | 1 M requests + 400,000 GB-s / month included in the AWS free tier; always within the $100 Free-plan credits | ~4 invocations, ~700 ms avg, 256 MB | cents-of-a-penny, covered by credits |
| Amazon Bedrock · Nova Lite (ap-southeast-2: $0.063 / $0.252 per 1 M input/output tokens) | pay per token | extract: 504–541 in / 130–136 out tokens → **$0.00007 per lease**; ask with 18 rules: 1,955 in / 99 out → **$0.00015 per question** | **≈ $0.0003** total for all tests |
| CloudWatch Logs | 5 GB / month free | a few KB | $0.00 |
| Cost Explorer for 2026-12-20 | — | Estimated **$0** at time of writing (billing data lags) | — |

At competition scale (say 1,000 lease reads + 1,000 questions a month) the metered part is **≈ $0.22/month**, entirely inside the new-customer **$100 Free Plan credits** (valid 6 months or until credits run out). Amplify on Basic never bills; the only metered component is Bedrock tokens.

## What I learned (and would do differently)

* Most of a "life admin" problem is a **data-modelling** problem: encoding deadlines relative to a move date (14/30 days, month-end anniversaries for the renewal window), and deciding what a missing input means (unknown deposit → mark the lease-report item "확인 필요" instead of guessing).
* Keeping the model out of the rules made the app **cheaper to run and far easier to test**: every deadline is covered by a unit test; the model's only contract is a small JSON schema or a citation format.
* Uploading a photo of a contract worked in the same extract call (Bedrock Converse image block) — but a phone photo is large, so the function caps payloads at ~4.5 MB of base64 and tells the user to paste text when too large.
* If I started again I would (1) put the source URL on every rule row from the first commit — every card ends up showing it, (2) start with one household type (first-time sole renter) and widen, (3) add an automated Lighthouse/accessibility pass to CI.
* I would not hard-code a single model id: pass `BEDROCK_MODEL_ID` so the function can move to a newer Nova model without a code change.

## License

[MIT](LICENSE) © 2026 Minseo Choi
