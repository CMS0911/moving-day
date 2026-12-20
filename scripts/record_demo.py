#!/usr/bin/env python3
"""Record the ≤3 min demo video of https://moving-day.amplify.app with Playwright.

Timing follows the narration segments (docs/video/seg*.mp3), which were
generated with `speech`. Writes docs/video/timing.json and the raw .webm.
"""
import json, pathlib, time
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
VID = ROOT / "docs" / "video"
URL = "https://moving-day.amplify.app/"

LEAD = 0.4
GAP = 0.7
TAIL = 1.4
SEG = [18.59, 24.70, 18.67, 18.02, 18.86, 14.36]

starts = []
t = LEAD
for d in SEG:
    starts.append(t)
    t += d + GAP
TOTAL = starts[-1] + SEG[-1] + TAIL

CONTRACT = ("주택 임대차 계약서\n소재지: 서울특별시 강남구 테헤란로 1길 2, 301호\n"
            "계약일: 2026년 12월 19일\n잔금일(입주일): 2027년 1월 5일\n"
            "보증금: 금 일억오천만원정\n월세: 55만원")


def main():
    timing = {"seg": SEG, "lead": LEAD, "gap": GAP, "tail": TAIL, "starts": starts, "total": TOTAL}
    vid_dir = VID / "raw"
    vid_dir.mkdir(parents=True, exist_ok=True)
    for f in vid_dir.glob("*.webm"):
        f.unlink()

    with sync_playwright() as p:
        browser = p.chromium.launch()
        ctx = browser.new_context(viewport={"width": 1280, "height": 720},
                                  record_video_dir=str(vid_dir),
                                  record_video_size={"width": 1280, "height": 720})
        t_created = time.monotonic()
        page = ctx.new_page()
        page.goto(URL, wait_until="networkidle")
        t_ready = time.monotonic()
        origin = t_ready  # content t=0

        def at(target):
            """Sleep until `target` seconds after content t=0."""
            delta = (origin + target) - time.monotonic()
            if delta > 0:
                page.wait_for_timeout(int(delta * 1000))

        def now():
            return time.monotonic() - origin

        # ---------- S1: hero ----------
        at(starts[0])
        page.wait_for_timeout(1500)
        # gentle scroll down toward the form
        for _ in range(10):
            page.mouse.wheel(0, 60)
            page.wait_for_timeout(700)

        # ---------- S2: timeline ----------
        at(starts[1])
        page.click("#example-btn")
        page.wait_for_timeout(1200)
        for _ in range(16):
            page.mouse.wheel(0, 120)
            page.wait_for_timeout(750)
        page.locator("#rule-jeip").scroll_into_view_if_needed()
        page.wait_for_timeout(400)
        try:
            page.locator("#rule-jeip details summary").click()
        except Exception:
            pass
        page.wait_for_timeout(1500)
        page.locator("#result .result-head").scroll_into_view_if_needed()
        page.wait_for_timeout(800)

        # ---------- S3: AI contract extraction ----------
        at(starts[2])
        page.locator("#setup").scroll_into_view_if_needed()
        page.wait_for_timeout(400)
        if not page.eval_on_selector("#ai-extract", "e => e.open"):
            page.click("#ai-extract summary")
        page.wait_for_timeout(400)
        page.click("#contractText")
        page.type("#contractText", CONTRACT, delay=10)
        page.wait_for_timeout(300)
        page.click("#ai-extract-btn")
        try:
            page.wait_for_function(
                "document.querySelector('#ai-extract-status').textContent.includes('읽었') || document.querySelector('#ai-extract-status').textContent.includes('못해')",
                timeout=45000)
        except Exception:
            pass
        page.wait_for_timeout(600)
        page.locator("#ai-extract-result").scroll_into_view_if_needed()
        page.wait_for_timeout(1500)
        page.locator("#setup").scroll_into_view_if_needed()
        page.wait_for_timeout(1200)

        # ---------- S4: Q&A + progress ----------
        at(starts[3])
        page.locator("#ask").scroll_into_view_if_needed()
        page.wait_for_timeout(400)
        page.click("button.suggestion[data-q='전입신고랑 확정일자를 한 번에 할 수 있어?']")
        try:
            page.wait_for_function("!document.querySelector('#ask-result').textContent.includes('찾는 중')", timeout=45000)
        except Exception:
            pass
        page.wait_for_timeout(1800)
        page.locator("#ask-result").scroll_into_view_if_needed()
        page.wait_for_timeout(2000)
        page.locator("#result .result-head").scroll_into_view_if_needed()
        page.wait_for_timeout(600)
        try:
            page.locator("input[data-done]").first.click()
        except Exception:
            pass
        page.wait_for_timeout(1200)
        page.locator("#result .result-head").scroll_into_view_if_needed()
        page.wait_for_timeout(800)

        # ---------- S5: architecture / about ----------
        at(starts[4])
        page.locator("#about").scroll_into_view_if_needed()
        page.wait_for_timeout(1000)
        for _ in range(6):
            page.mouse.wheel(0, 70)
            page.wait_for_timeout(900)
        page.wait_for_timeout(500)

        # ---------- S6: outro ----------
        at(starts[5])
        page.evaluate("window.scrollTo({top: 0, behavior: 'smooth'})")
        page.wait_for_timeout(1500)
        page.evaluate("window.scrollTo({top: document.body.scrollHeight, behavior: 'smooth'})")
        page.wait_for_timeout(2500)
        at(TOTAL - 0.3)

        timing["video_created_to_ready"] = round(t_ready - t_created, 3)
        timing["content_seconds_recorded"] = round(now(), 2)
        ctx.close()
        browser.close()

    vids = sorted(vid_dir.glob("*.webm"))
    timing["raw_video"] = str(vids[0]) if vids else None
    (VID / "timing.json").write_text(json.dumps(timing, indent=1))
    print(json.dumps(timing, indent=1))


if __name__ == "__main__":
    main()
