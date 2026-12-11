"""Verify the signup form against a simulated plaintext gateway failure."""

from playwright.sync_api import expect, sync_playwright
from local_network import chromium_options, isolate


with sync_playwright() as pw:
    browser = pw.chromium.launch(**chromium_options())
    context = browser.new_context(viewport={"width": 390, "height": 844}, service_workers="block")
    isolate(context, {4175})
    page = context.new_page()
    signup = "http://127.0.0.1:15431/auth/v1/signup?*"
    page.route(signup, lambda route: route.fulfill(status=526, content_type="text/plain", body="error code: 526"))
    page.goto("http://127.0.0.1:4175/")
    page.get_by_role("button", name="Создать аккаунт", exact=True).click()
    page.get_by_role("textbox", name="Email", exact=True).fill("fixture@example.invalid")
    page.get_by_label("Пароль", exact=True).fill("fixture-only-password")
    page.get_by_label("Повторите пароль", exact=True).fill("fixture-only-password")
    with page.expect_response(lambda r: r.request.method == "POST" and r.status == 526):
        page.get_by_role("button", name="Создать аккаунт", exact=True).click()
    expect(page.get_by_role("alert")).to_have_text(
        "Сервис входа недоступен. Шлюз не смог проверить сертификат сервера (HTTP 526). Попробуйте позже."
    )
    expect(page.get_by_role("button", name="Создать аккаунт", exact=True)).to_be_enabled()
    browser.close()
    print("PASS: signup displays the gateway TLS error")
