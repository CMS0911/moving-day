#!/usr/bin/env python3
"""Local smoke test of the static site with Playwright (chromium)."""
import sys, time, subprocess, pathlib
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / "docs" / "screenshots"
OUT.mkdir(parents=True, exist_ok=True)

def main():
    port = 8765
    server = subprocess.Popen([sys.executable, "-m", "http.server", str(port), "--bind", "127.0.0.1", "-d", str(ROOT / "public")],
                              stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    time.sleep(1.2)
    errors = []
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch()
            ctx = browser.new_context(viewport={"width": 1280, "height": 900}, device_scale_factor=1)
            page = ctx.new_page()
            page.on("pageerror", lambda e: errors.append("pageerror: " + str(e)))
            page.on("console", lambda m: errors.append("console." + m.type + ": " + m.text) if m.type == "error" else None)
            page.goto(f"http://127.0.0.1:{port}/", wait_until="networkidle")
            page.screenshot(path=str(OUT / "local-01-home.png"), full_page=True)

            page.click("#example-btn")
            page.wait_for_timeout(600)
            page.screenshot(path=str(OUT / "local-02-timeline.png"), full_page=True)

            # mark first item done, verify progress text changes
            page.locator("input[data-done]").first.check()
            page.wait_for_timeout(300)
            summary = page.inner_text("#result-summary")
            print("SUMMARY:", summary)

            # ask (fallback path, no AI endpoint configured locally)
            page.fill("#ask-input", "전입신고 늦으면 과태료 얼마야?")
            page.click("#ask-btn")
            page.wait_for_timeout(800)
            print("ASK:", page.inner_text("#ask-result")[:200])

            # ics download works
            with page.expect_download() as dl:
                page.click("#ics-btn")
            d = dl.value
            print("DOWNLOAD:", d.suggested_filename)
            browser.close()
    finally:
        server.terminate()
    print("ERRORS:", errors if errors else "none")
    if errors:
        sys.exit(1)

if __name__ == "__main__":
    main()
