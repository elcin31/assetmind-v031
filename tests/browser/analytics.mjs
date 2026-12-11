// Isolated fixtures only: no login, live accounts, or production writes.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE_PATH || "playwright"
);
const server = process.env.ANALYTICS_TEST_URL
  ? null
  : spawn(
      process.execPath,
      [
        "node_modules/vite/bin/vite.js",
        "--host",
        "127.0.0.1",
        "--port",
        "5184",
        "--strictPort",
      ],
      { stdio: ["ignore", "pipe", "pipe"] },
    );
let browser;
try {
  if (server)
    await new Promise((resolve, reject) => {
      const timeout = setTimeout(
        () => reject(Error("Vite startup timeout")),
        20000,
      );
      server.stdout.on("data", (d) => {
        if (d.toString().includes("Local:")) {
          clearTimeout(timeout);
          resolve();
        }
      });
      server.on("exit", (code) => {
        clearTimeout(timeout);
        reject(Error(`Vite exited ${code}`));
      });
    });
  browser = await chromium.launch({
    ...(process.env.BROWSER_EXECUTABLE
      ? { executablePath: process.env.BROWSER_EXECUTABLE }
      : {}),
    headless: true,
    args: ["--no-sandbox", "--disable-gpu"],
  });
  const base = process.env.ANALYTICS_TEST_URL || "http://127.0.0.1:5184";
  const symbols = [
    "AAPL",
    "MSFT",
    "NVDA",
    "AMD",
    "GOOG",
    "META",
    "TSLA",
    "SPY",
    "QQQ",
    "DIA",
    "IWM",
  ];
  const histories = new Map(
    symbols.map((symbol, j) => {
      let close = 100 + j * 20;
      const bars = [];
      for (let day = 0; day < 1000; day++) {
        const date = new Date(Date.UTC(2024, 0, 2 + day));
        if (date.toISOString().slice(0, 10) > "2026-09-24") break;
        if (![0, 6].includes(date.getUTCDay())) {
          close *= 1 + Math.sin(day * 0.43 + j) * 0.016 + 0.0005;
          bars.push({ date: date.toISOString().slice(0, 10), close });
        }
      }
      return [symbol, bars];
    }),
  );
  async function open(mode = "") {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 1000 },
      hasTouch: true,
    });
    const page = await context.newPage();
    await page.clock.install({ time: new Date("2026-09-24T12:00:00Z") });
    const errors = [];
    const requests = new Map();
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (e) => {
      if (
        e.type() === "error" &&
        !e.text().includes("Failed to load resource") &&
        e.text() !==
          "[AssetMind Auth] Authentication is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY."
      )
        errors.push(e.text());
    });
    await page.route("**/*", route => {
      const url = new URL(route.request().url());
      if (url.origin !== new URL(base).origin) return route.abort();
      if (url.pathname.startsWith("/api/")) return route.fulfill({ status: 503, json: { error: "Источник недоступен" } });
      return route.continue();
    });
    await page.route("**/api/history?*", (route) => {
      const query = new URL(route.request().url()).searchParams;
      const symbol = query.get("symbol");
      requests.set(symbol, (requests.get(symbol) || 0) + 1);
      if (
        (mode === "benchmark" && symbol === "SPY") ||
        (mode === "history" && symbol === "MSFT")
      )
        return route.fulfill({
          status: 502,
          json: { code: "PROVIDER_UNAVAILABLE" },
        });
      let bars = histories.get(symbol) || [];
      if (mode === "insufficient") bars = bars.slice(0, 15);
      if (mode === "flat") bars = bars.map(bar => ({ ...bar, close: 100 }));
      return route.fulfill({
        json: {
          symbol,
          period: query.get("period"),
          bars,
          valuationBars: bars,
          valuationPriceType: "raw_close",
          splits: [],
        },
      });
    });
    await page.route("**/api/quote?*", (route) =>
      route.fulfill({
        json: {
          symbol: new URL(route.request().url()).searchParams.get("symbol"),
          price: 150,
        },
      }),
    );
    await page.goto(
      `${base}/tests/browser/analytics-fixture.html?mode=${mode}`,
    );
    await page
      .getByRole("heading", { name: "Портфель и рынок", exact: true })
      .waitFor();
    await page.waitForFunction(
      () => !document.body.innerText.includes("Загружаем историю"),
    );
    return { page, context, errors, requests };
  }
  async function healthy(page, label) {
    assert.equal(await page.locator("vite-error-overlay").count(), 0, label);
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
      `${label}: page overflow`,
    );
    assert(
      !/NaN|Infinity/.test(await page.locator("body").innerText()),
      `${label}: finite UI`,
    );
    assert(
      await page
        .locator(".overview-page")
        .evaluate((el) =>
          [...el.querySelectorAll(".overview-value,dd,strong,b")].every(
            (n) =>
              n.scrollWidth <= n.clientWidth + 1 ||
              getComputedStyle(n).display === "inline",
          ),
        ),
      `${label}: number overflow`,
    );
  }
  const current = await open();
  const { page, requests } = current;
  await page.locator(".overview-performance svg").waitFor();
  assert.equal(await page.locator(".overview-metric").count(), 4);
  assert.equal(await page.locator(".overview-holding").count(), 5);
  assert.equal(
    await page.locator(".overview-secondary .alloc-legend>span").count(),
    4,
  );
  assert.equal(await page.locator(".overview-contributor").count(), 3);
  await page.getByRole("button", { name: "Источники убытка", exact: true }).click();
  assert.equal(await page.locator(".overview-contributor").count(), 3);
  assert((await page.locator(".overview-insights li").count()) <= 3);
  assert(
    /XIRR/.test(
      await page.locator(".overview-page").innerText(),
    ),
  );
  assert.equal(await page.locator(".portfolio-history").count(), 1);
  for (const width of [320, 375, 390, 430, 768, 1440]) {
    await page.setViewportSize({ width, height: 950 });
    await healthy(page, `Overview ${width}`);
    await page
      .getByRole("button", { name: "Аналитика", exact: true })
      .click();
    for (const name of [
      "Диагностика",
      "Доходность",
      "Риск",
      "Диверсификация",
      "Бенчмарк",
      "Атрибуция",
      "Сценарии",
    ]) {
      await page.getByRole("button", { name, exact: true }).click();
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
      const offenders = overflow ? await page.evaluate(() => [...document.querySelectorAll('.attribution-table-scroll,.attribution-table-scroll *')].filter((element) => element.getBoundingClientRect().right > innerWidth + 1).slice(0,8).map((element) => ({ tag: element.tagName, className: typeof element.className === 'string' ? element.className : 'svg', right: Math.round(element.getBoundingClientRect().right), width: Math.round(element.getBoundingClientRect().width), parentWidth: Math.round(element.parentElement.getBoundingClientRect().width), parentOverflow: getComputedStyle(element.parentElement).overflowX, ownOverflow: getComputedStyle(element).overflowX }))) : [];
      assert(!overflow, `${name} ${width}: no overflow ${JSON.stringify(offenders)}`);
      assert(!/NaN|Infinity/.test(await page.locator("body").innerText()));
    }
    await page.getByRole("button", { name: "Диагностика", exact: true }).click();
    await page.getByRole("heading", { name: "Портфель под микроскопом", exact: true }).waitFor();
    assert.equal(await page.locator(".data-quality-card").count(), 1);
    assert((await page.locator(".xray-summary").innerText()).includes("Доходность счёта (TWR)"));
    await page.getByRole("button", { name: "Риск", exact: true }).click();
    await page.getByRole("heading", { name: "Распределение риска", exact: true }).waitFor();
    assert.equal(await page.locator(".risk-budget-row").count(), 7);
    assert((await page.locator(".risk-budget-summary").innerText()).includes("Крупнейший источник риска"));
    await page.getByRole("button", { name: "Диверсификация", exact: true }).click();
    await page.getByRole("heading", { name: "Корреляции позиций", exact: true }).waitFor();
    assert.equal(await page.locator(".heatmap tbody tr").count(), 7);
    await page.getByRole("button", { name: "Бенчмарк", exact: true }).click();
    await page.getByRole("heading", { name: "Портфель и рынок", exact: true }).waitFor();
    assert((await page.locator(".benchmark-rolling").innerText()).includes("Скользящая бета"));
    await page.getByRole("button", { name: "Обзор", exact: true }).click();
    await page
      .getByRole("button", { name: "Все активы →", exact: true })
      .scrollIntoViewIfNeeded();
    const button = await page
      .getByRole("button", { name: "Все активы →", exact: true })
      .boundingBox();
    const nav = await page.locator(".site-nav").boundingBox();
    if (width <= 760)
      assert(
        button.y + button.height <= nav.y,
        "navigation does not cover content",
      );
  }
  await page.getByRole("button", { name: "Аналитика", exact: true }).click();
  await page.getByRole("button", { name: "Атрибуция", exact: true }).click();
  await page.getByRole("heading", { name: "Атрибуция результата", exact: true }).waitFor();
  assert.equal(await page.locator(".attribution-table tbody tr").count(), 7);
  await page.getByRole("button", { name: "Сценарии", exact: true }).click();
  await page.getByRole("button", { name: "Стресс-тест", exact: true }).waitFor();
  await page.getByRole("button", { name: "Исторический сценарий", exact: true }).click();
  await page.getByRole("heading", { name: "Сценарий для текущих позиций", exact: true }).waitFor();
  assert((await page.locator("body").innerText()).includes("Результат относится к сегодняшнему составу"));
  await page.getByRole("button", { name: "Модельный портфель", exact: true }).click();
  await page.getByRole("heading", { name: "Текущий и модельный портфели", exact: true }).waitFor();
  await page.getByRole("button", { name: "Нормировать веса", exact: true }).click();
  assert.match(await page.locator(".whatif-actions").innerText(), /100(?:[,.]0+)?%/);
  await page.getByRole("button", { name: "Вернуть текущие веса", exact: true }).click();
  await page.getByRole("button", { name: "Эффективная граница", exact: true }).click();
  await page.getByText("Условия модели:").waitFor();
  assert((await page.locator("body").innerText()).includes("Наибольший коэффициент Шарпа"));
  await page.getByText('Ограничения по активам', {exact:true}).click();
  await page.getByLabel('AAPL · максимум, %', {exact:true}).fill('0');
  await page.locator('.frontier-specials').getByRole('button', {name:/Минимальная дисперсия/}).click();
  const limited = page.locator('.frontier-layout tr').filter({has:page.getByRole('rowheader',{name:'AAPL',exact:true})});
  assert.match(await limited.locator('td').nth(1).innerText(), /^0(?:[.,]0+)?%$/);
  await page.setViewportSize({ width: 320, height: 900 });
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), "Scenarios 320: no viewport overflow");
  assert(!/NaN|Infinity/.test(await page.locator("body").innerText()), "Scenarios 320: finite values");
  await page.getByRole("button", { name: "Обзор", exact: true }).click();
  for (const period of ["1M", "3M", "6M", "YTD", "1Y", "ALL"]) {
    await page
      .getByRole("group", { name: "Период аналитики", exact: true })
      .getByRole("button", { name: period, exact: true })
      .click();
    await healthy(page, period);
  }
  assert.equal(requests.size, 8);
  assert(
    [...requests.values()].every((n) => n === 1),
    "shared history cache",
  );
  await page.getByLabel("Портфель и рынок: дата", { exact: true }).fill("20");
  for (const symbol of ["QQQ", "DIA", "IWM", "SPY"]) {
    await page.getByLabel("Эталон сравнения").selectOption(symbol);
    await page.locator(".overview-performance svg").waitFor();
    assert.equal(requests.get(symbol), 1);
  }
  for (const horizon of ["60D", "1Y", "20D"]) {
    await page
      .getByRole("group", { name: "Горизонт риска", exact: true })
      .getByRole("button", { name: horizon, exact: true })
      .click();
    assert(
      (await page.locator(".overview-metric").last().innerText()).includes(
        horizon,
      ),
    );
  }
  await page.getByRole("button", { name: "Все активы →", exact: true }).click();
  assert.equal(await page.locator(".holding-toggle").count(), 7);
  await page.locator(".holding-toggle").first().click();
  await page
    .locator(".holding-detail")
    .getByRole("heading", { name: "Скорректированная цена · AAPL", exact: true })
    .waitFor();
  await page.getByRole("button", { name: "Аналитика", exact: true }).click();
  await page.getByRole("button", { name: "Диагностика", exact: true }).click();
  await page.getByRole("heading", { name: "Портфель под микроскопом", exact: true }).waitFor();
  assert.equal(await page.locator(".data-quality-card").count(), 1);
  await page.getByRole("button", { name: "Риск", exact: true }).click();
  assert((await page.locator("body").innerText()).includes("Сортино"));
    await page.getByRole("button", { name: "Сценарии", exact: true }).click();
  await page.getByLabel("Шаблон сценария").selectOption("broad");
  assert.equal(await page.getByLabel("Изменение цены AAPL, %").inputValue(), "-10.0");
  await page.getByLabel("Изменение цены AAPL, %").fill("-30");
  assert((await page.locator(".stress-result").innerText()).includes("Изменение портфеля"));
  assert((await page.locator(".stress-disclaimer").innerText()).includes("не прогноз"));
  await page.getByRole("button", { name: "Обзор", exact: true }).click();
  for (const [width, theme] of [
    [390, "light"],
    [1440, "light"],
    [390, "dark"],
  ]) {
    await page.setViewportSize({ width, height: 950 });
    await page.evaluate(
      (theme) => (document.documentElement.dataset.theme = theme),
      theme,
    );
    await page.screenshot({
      path: `/tmp/overview-${width}-${theme}.png`,
      fullPage: true,
    });
    await page.getByRole("button", { name: "Аналитика", exact: true }).click();
    await page.getByRole("button", { name: "Диагностика", exact: true }).click();
    await page.screenshot({ path: `/tmp/laboratory-xray-${width}-${theme}.png`, fullPage: true });
    await page.getByRole("button", { name: "Риск", exact: true }).click();
    await page.screenshot({ path: `/tmp/laboratory-risk-${width}-${theme}.png`, fullPage: true });
    await page.getByRole("button", { name: "Обзор", exact: true }).click();
  }
  assert.deepEqual(current.errors, []);
  await current.context.close();
  for (const mode of [
    "empty",
    "single",
    "insufficient",
    "flat",
    "incomplete",
    "benchmark",
    "history",
    "trades",
    "large",
  ]) {
    const test = await open(mode);
    for (const width of [320, 1440]) {
      await test.page.setViewportSize({ width, height: 950 });
      await healthy(test.page, `${mode} ${width}`);
    }
    if (mode === "empty") {
      assert.equal(await test.page.locator(".overview-holding").count(), 0);
      await test.page
        .getByRole("heading", { name: "Ваш портфель начинается здесь" })
        .waitFor();
    }
    if (mode === "incomplete")
      assert.equal(
        await test.page.getByTestId("portfolio-value").innerText(),
        "—",
      );
    if (mode === "single") {
      await test.page.getByRole("button", { name: "Аналитика", exact: true }).click();
      await test.page.getByRole("button", { name: "Риск", exact: true }).click();
      assert.equal(await test.page.locator(".risk-budget-row").count(), 1);
      await test.page.getByRole("button", { name: "Диверсификация", exact: true }).click();
      assert.equal(await test.page.locator(".heatmap tbody tr").count(), 0);
      assert((await test.page.locator(".correlation-explorer").innerText()).includes("хотя бы две позиции"));
      await test.page.getByRole("button", { name: "Сценарии", exact: true }).click();
      await test.page.getByRole("button", { name: "Модельный портфель", exact: true }).click();
      assert((await test.page.locator("body").innerText()).includes("Недостаточно данных"));
    }
    if (mode === "insufficient" || mode === "flat") {
      await test.page.getByRole("button", { name: "Аналитика", exact: true }).click();
      await test.page.getByRole("button", { name: "Риск", exact: true }).click();
      assert.equal(await test.page.locator(".risk-budget-row").count(), 0, `${mode}: risk budget unavailable`);
      assert(!/NaN|Infinity/.test(await test.page.locator("body").innerText()));
    }
    if (["benchmark", "history", "trades"].includes(mode)) {
      assert.equal(
        await test.page.locator(".overview-performance svg").count(),
        0,
      );
      assert(
        await test.page
          .locator(".overview-performance .chart-placeholder")
          .innerText(),
      );
    }
    assert.deepEqual(test.errors, []);
    await test.context.close();
  }

  const planning = await open('planning');
  const pp = planning.page;
  assert.deepEqual(await pp.locator('.site-nav button span').allTextContents(), ['Обзор','Портфель','Аналитика','Компании','Рынок','Стратегия','Журнал']);
  await pp.getByRole('button',{name:'Стратегия',exact:true}).click();
  for (const width of [320,375,390,430,768,1440]) {
    await pp.setViewportSize({width,height:950});
    for (const name of ['Цели и ребалансировка','Новый капитал','What-If','Advanced']) {
      await pp.getByRole('group',{name:'Раздел плана'}).getByRole('button',{name,exact:true}).click();
      assert(await pp.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1), `Planning ${name} ${width}: no overflow`);
      assert(!/NaN|Infinity|Solver iterations/.test(await pp.locator('.planning-page').innerText()));
    }
  }
  await pp.getByRole('button',{name:'Цели и ребалансировка',exact:true}).click();
  await pp.getByLabel('Target AAPL, %',{exact:true}).fill('30');
  await pp.getByRole('button',{name:'Сохранить цели',exact:true}).click();
  await pp.getByText('Цели сохранены.',{exact:true}).waitFor();
  await pp.waitForFunction(()=>!document.body.innerText.includes('Загружаем историю'));
  await pp.getByRole('button',{name:'Новый капитал',exact:true}).click();
  await pp.getByLabel('Новый капитал',{exact:true}).fill('1000');
  assert((await pp.locator('.planning-page').innerText()).includes('Остаток нового капитала'));
  assert(!(await pp.locator('.planning-page tbody').innerText()).includes('SELL'));
  await pp.getByRole('button',{name:'What-If',exact:true}).click();
  await pp.getByRole('group',{name:'Горизонт риска',exact:true}).getByRole('button',{name:'20D',exact:true}).click();
  await pp.getByRole('button',{name:'Рассчитать сценарий',exact:true}).click();
  await pp.getByRole('heading',{name:'Влияние решения',exact:true}).waitFor();
  assert.equal(await pp.locator('.decision-table tbody tr').count(),9);
  assert((await pp.locator('.decision-table').innerText()).includes('60 общих наблюдений'));
  await pp.getByRole('group',{name:'Горизонт риска',exact:true}).getByRole('button',{name:'60D',exact:true}).click();
  assert(!(await pp.locator('.decision-table').innerText()).includes('60 общих наблюдений'));
  await pp.getByLabel('Объём сценария',{exact:true}).fill('999999');
  assert.equal(await pp.locator('.decision-table').count(),0,'editing inputs invalidates old result');
  await pp.getByRole('button',{name:'Рассчитать сценарий',exact:true}).click();
  assert((await pp.locator('.planning-page [role=alert]').innerText()).includes('недостаточно'));
  await pp.getByLabel('Объём сценария',{exact:true}).fill('1');
  await pp.getByRole('button',{name:'Рассчитать сценарий',exact:true}).click();
  await pp.setViewportSize({width:390,height:950});
  await pp.screenshot({path:'/tmp/planning-whatif-mobile.png',fullPage:true});
  await pp.getByRole('button',{name:'Цели и ребалансировка',exact:true}).click();
  await pp.setViewportSize({width:1440,height:1000});
  await pp.screenshot({path:'/tmp/planning-desktop.png',fullPage:true});
  assert.deepEqual(planning.errors,[]);
  await planning.context.close();
  console.log('PASS Planning: navigation, six widths, targets save, capital buys only, 9 What-If metrics, unavailable VaR, horizon updates, stale result invalidation, insufficient cash and Advanced');
  console.log(
    "PASS Overview: six widths, both themes, periods, benchmarks, risk horizons, navigation, limits, preserved analytics, empty/incomplete/unavailable states, large values, cache and no console exceptions",
  );
} finally {
  await browser?.close();
  server?.kill();
}
