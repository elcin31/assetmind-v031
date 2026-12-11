"""Exercise the seven navigation buttons at each supported width in two engines."""

from playwright.sync_api import sync_playwright
from local_network import chromium_options, isolate

WIDTHS = (320, 375, 390, 430, 768, 1024, 1440, 1920)
SECTIONS = (
    "Обзор",
    "Портфель",
    "Аналитика",
    "Компании",
    "Рынок",
    "Стратегия",
    "Журнал",
)

with sync_playwright() as pw:
    for engine, options in [(pw.chromium, chromium_options()), (pw.webkit, {})]:
        browser = engine.launch(**options)
        context = browser.new_context(has_touch=True, service_workers="block")
        isolate(context, {4173})
        page = context.new_page()
        errors = []
        page.on("pageerror", lambda error: errors.append(type(error).__name__))
        for path, labels in [
            ("/", ("Вход",)),
            ("/tests/browser/analytics-fixture.html?mode=planning", SECTIONS),
        ]:
            page.goto("http://127.0.0.1:4173" + path, wait_until="domcontentloaded")
            page.locator("h1").first.wait_for()
            for width in WIDTHS:
                page.set_viewport_size({"width": width, "height": 900})
                for label in labels:
                    if label != "Вход":
                        button = page.get_by_role(
                            "navigation", name="Разделы сайта"
                        ).get_by_role("button", name=label, exact=True)
                        button.tap()
                        assert button.get_attribute("aria-current") == "page", (
                            engine.name,
                            width,
                            label,
                        )
                    extent = page.evaluate("document.documentElement.scrollWidth")
                    assert extent <= width, (engine.name, width, label, extent)
        assert not errors, (engine.name, errors)
        print(
            f"PASS {engine.name}: login and seven sections, eight widths, touch navigation, overflow and page errors",
            flush=True,
        )
        browser.close()
