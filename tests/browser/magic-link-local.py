from local_network import isolate, chromium_options
from playwright.sync_api import sync_playwright
import urllib.request, json, secrets, time, re, html

base = "http://127.0.0.1:4175"
email = "qa-" + secrets.token_hex(4) + "@example.test"


def get(url):
    return json.load(urllib.request.urlopen(url, timeout=10))


payload = json.dumps({"email": email, "password": secrets.token_urlsafe(18)}).encode()
req = urllib.request.Request(
    "http://127.0.0.1:15431/auth/v1/signup",
    payload,
    headers={"Content-Type": "application/json"},
)
with urllib.request.urlopen(req) as r:
    assert r.status == 200
with sync_playwright() as pw:
    b = pw.chromium.launch(**chromium_options())
    context = b.new_context(service_workers="block")
    isolate(context, {4175, 15431})
    p = context.new_page()
    p.goto(base, wait_until="domcontentloaded")
    p.get_by_label("Email", exact=True).fill(email)
    p.get_by_role("button", name="Отправить ссылку").click()
    p.get_by_text("Проверьте почту и откройте ссылку для входа.").wait_for(
        timeout=10000
    )
    for i in range(25):
        mail = next(
            (
                m
                for m in get("http://127.0.0.1:18025/api/v1/messages")["messages"]
                if m["To"][0]["Address"] == email
            ),
            None,
        )
        if mail:
            break
        time.sleep(0.2)
    assert mail, "No local email"
    detail = get("http://127.0.0.1:18025/api/v1/message/" + mail["ID"])
    links = re.findall(r'href="([^"]+)"', detail["HTML"])
    verify = next(html.unescape(s) for s in links if "verify" in s)
    from urllib.parse import urlparse

    parsed = urlparse(verify)
    assert (
        parsed.scheme == "http"
        and parsed.netloc == "127.0.0.1:15431"
        and parsed.path in ("/verify", "/auth/v1/verify")
    )
    try:
        p.goto(verify, wait_until="domcontentloaded")
    except Exception:
        raise AssertionError("Local Magic Link navigation failed") from None
    p.get_by_role("heading", name="Обзор", exact=True).wait_for(timeout=15000)
    p.reload(wait_until="domcontentloaded")
    p.get_by_role("heading", name="Обзор", exact=True).wait_for(timeout=15000)
    print("PASS Magic Link via isolated GoTrue and SMTP; session restored", flush=True)
    p.locator("nav").get_by_role("button", name="Журнал", exact=True).click()
    p.get_by_text("Сохранение в аккаунте Supabase.", exact=False).wait_for()
    p.get_by_label("Компания", exact=True).fill("AAPL")
    p.get_by_label("Инвестиционный тезис", exact=True).fill(
        "Проверка изолированного тестового счёта"
    )
    p.get_by_role("button", name="Сохранить", exact=True).click()
    p.get_by_text("Запись сохранена в аккаунте.").wait_for()
    p.reload(wait_until="domcontentloaded")
    p.locator("nav").get_by_role("button", name="Журнал", exact=True).click()
    p.locator("article").get_by_text(
        "Проверка изолированного тестового счёта"
    ).wait_for()
    print("PASS account journal persisted through PostgREST and reload", flush=True)
    p.locator("nav").get_by_role("button", name="Портфель", exact=True).click()
    p.get_by_role("button", name="Операции", exact=True).click()
    cash = p.locator(".cash-ledger-card")
    cash.get_by_label("Сумма", exact=True).fill("1000")
    cash.get_by_label("Дата и время", exact=True).fill("2026-01-02T09:00")
    cash.get_by_role("button", name="Добавить cash event").click()
    cash.locator("tbody").get_by_text("DEPOSIT").wait_for()
    p.locator("#transaction-symbol").fill("AAPL")
    p.locator("#transaction-quantity").fill("1.5")
    p.locator("#transaction-price").fill("100")
    p.locator("#transaction-date").fill("2026-01-02T11:00")
    p.get_by_role("button", name="Добавить покупку").click()
    p.locator("tr").filter(has_text="AAPL").get_by_text("BUY", exact=True).wait_for()
    split = p.locator("section").filter(
        has=p.get_by_role("heading", name="Сплиты", exact=True)
    )
    split.get_by_label("Тикер сплита").fill("AAPL")
    split.get_by_label("Дата и время, UTC").fill("2026-01-05T13:30")
    split.get_by_label("Новых акций").fill("2")
    split.get_by_label("На старых акций").fill("1")
    split.get_by_role("button", name="Добавить сплит").click()
    split.get_by_text("2026-01-05 · AAPL · 2 к 1").wait_for()
    p.get_by_role("button", name="SELL", exact=True).click()
    p.locator("#transaction-symbol").fill("AAPL")
    p.locator("#transaction-quantity").fill("3")
    p.locator("#transaction-price").fill("60")
    p.locator("#transaction-date").fill("2026-01-06T11:00")
    p.get_by_role("button", name="Добавить продажу").click()
    p.locator("tr").filter(has_text="AAPL").get_by_text("SELL", exact=True).wait_for()
    cash.get_by_role("combobox", name="Тип операции", exact=True).select_option("TAX")
    cash.get_by_label("Сумма", exact=True).fill("3")
    cash.get_by_label("Дата и время", exact=True).fill("2026-01-06T12:00")
    cash.get_by_role("button", name="Добавить cash event").click()
    cash.locator("tbody").get_by_text("TAX").wait_for()
    p.reload(wait_until="domcontentloaded")
    p.get_by_role("heading", name="Обзор", exact=True).wait_for()
    p.get_by_test_id("portfolio-value").filter(
        has_text=re.compile(r"1[ ,\s]?027")
    ).wait_for()
    val = p.get_by_test_id("portfolio-value").inner_text()
    assert "1,027.00" in val or "1027" in val.replace(" ", "").replace(" ", ""), val
    print(
        "PASS deposit 1000, fractional BUY 1.5 x 100, split 2:1, SELL 3 x 60, tax 3 -> account $1,027 after reload",
        flush=True,
    )
    p.get_by_role("button", name="Настройки", exact=True).click()
    p.get_by_role("button", name="Выйти", exact=True).click()
    p.get_by_role("heading", name="Вход в портфель").wait_for()
    print("PASS sign out", flush=True)
    b.close()
