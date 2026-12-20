#!/usr/bin/env python3
"""End-to-end check of the deployed site (https://moving-day.amplify.app)."""
import sys, time, pathlib
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / "docs" / "screenshots"
OUT.mkdir(parents=True, exist_ok=True)
URL = "https://moving-day.amplify.app/"

def main():
    errors = []
    with sync_playwright() as p:
        b = p.chromium.launch()
        ctx = b.new_context(viewport={"width": 1280, "height": 900})
        page = ctx.new_page()
        page.on("pageerror", lambda e: errors.append("pageerror: " + str(e)))
        page.on("console", lambda m: errors.append("console.error: " + m.text) if m.type == "error" else None)

        r = page.goto(URL, wait_until="networkidle")
        print("HTTP", r.status if r else None, page.title())
        page.screenshot(path=str(OUT / "live-01-home.png"), full_page=True)

        # 1) example timeline
        page.click("#example-btn")
        page.wait_for_timeout(500)
        print("SUMMARY:", page.inner_text("#result-summary"))

        # 2) AI contract extraction (real Bedrock through the Lambda Function URL)
        page.click("#ai-extract summary")
        page.fill("#contractText", "주택 임대차 계약서\n소재지: 서울특별시 강남구 테헤란로 1길 2, 301호\n계약일: 2026년 12월 19일\n잔금일(입주일): 2027년 1월 5일\n보증금: 금 일억오천만원정\n월세: 55만원")
        page.click("#ai-extract-btn")
        page.wait_for_function("document.querySelector('#ai-extract-status').textContent.includes('읽었') || document.querySelector('#ai-extract-status').textContent.includes('못해')", timeout=60000)
        print("EXTRACT STATUS:", page.inner_text("#ai-extract-status"))
        print("EXTRACT RESULT:", page.inner_text("#ai-extract-result")[:400].replace("\n", " | "))
        print("FORM after AI:", page.eval_on_selector("#moveDate", "e=>e.value"), page.eval_on_selector("#contractDate", "e=>e.value"), page.eval_on_selector("#deposit", "e=>e.value"), page.eval_on_selector("#monthlyRent", "e=>e.value"))
        page.evaluate("window.scrollTo(0, 0)")
        page.wait_for_timeout(200)
        page.click("#ai-extract summary") if not page.eval_on_selector("#ai-extract", "e=>e.open") else None
        page.screenshot(path=str(OUT / "live-02-ai-extract.png"), full_page=False)

        # 3) grounded Q&A (real Bedrock)
        page.fill("#ask-input", "전입신고 늦으면 과태료 얼마야?")
        page.click("#ask-btn")
        page.wait_for_function("!document.querySelector('#ask-result').textContent.includes('찾는 중')", timeout=60000)
        print("ASK:", page.inner_text("#ask-result")[:500].replace("\n", " | "))
        page.locator("#ask").scroll_into_view_if_needed()
        page.wait_for_timeout(200)
        page.screenshot(path=str(OUT / "live-03-ask.png"), full_page=False)

        # 4) timeline screenshot (cropped top part)
        page.evaluate("document.getElementById('result').scrollIntoView()")
        page.wait_for_timeout(200)
        page.screenshot(path=str(OUT / "live-04-timeline.png"), full_page=False)

        b.close()
    print("ERRORS:", errors if errors else "none")
    if errors:
        sys.exit(1)

if __name__ == "__main__":
    main()
