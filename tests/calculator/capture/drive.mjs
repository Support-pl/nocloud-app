// Drives the OLD calculator (pre-rewrite) through its UI and reads its state via the temporary window.__calc hook.
import { createRequire } from "node:module";
import fs from "node:fs";
import { createMock, isApi } from "./mock.mjs";

const { chromium } = createRequire(import.meta.url)("playwright-core");
const BASE = process.env.BASE ?? "http://localhost:8080";
const CONFIG = fs.readFileSync(new URL("../../../public/config.json", import.meta.url), "utf8");

export async function openScenario(opts = {}) {
  const mock = createMock(opts);
  const browser = await chromium.launch({ executablePath: "/usr/bin/chromium", args: ["--no-sandbox"] });
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });

  if (opts.logged) {
    await context.addCookies([{ name: "noCloudinApp-token", value: "fake", domain: "localhost", path: "/" }]);
  }
  await context.addInitScript(
    ([config, seed]) => {
      if (!sessionStorage.getItem("__seeded")) {
        localStorage.setItem("globalConfig", config);
        localStorage.setItem("consent_decision", "DECLINE");
        localStorage.setItem("lang", "en");
        localStorage.setItem("theme", "light");
        if (seed) localStorage.setItem("data", seed);
        sessionStorage.setItem("__seeded", "1");
      }
      window.__clipboard = [];
      Object.defineProperty(navigator, "clipboard", {
        value: { writeText: async (text) => void window.__clipboard.push(text) },
        configurable: true,
      });
    },
    [CONFIG, opts.localStorageData ? JSON.stringify(opts.localStorageData) : ""],
  );
  await context.route("**/*", (route) => {
    const url = route.request().url();

    if (url.startsWith(BASE)) return route.continue();
    if (isApi(url)) return mock.handle(route);
    return route.abort();
  });

  const page = await context.newPage();
  const errors = [];

  page.on("console", (m) => {
    if (m.type() === "error" && !/Failed to load resource|Wrong period/.test(m.text())) errors.push(m.text().slice(0, 300));
  });
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));

  const h = {
    logged: !!opts.logged,
    page, mock, errors, browser,
    async goto(query = "") {
      await page.goto(`${BASE}/cloud/newVM${query ? `?${query}` : ""}`, { waitUntil: "networkidle" });
      await page.waitForFunction(() => window.__calc?.snapshot().locationId && window.__calc.snapshot().locationId !== "Location");
      await h.settle();
    },
    async settle(ms = 700) {
      await page.waitForLoadState("networkidle");
      await page.waitForTimeout(ms);
    },
    snap: () => page.evaluate(() => window.__calc.snapshot()),
    pageState: () => page.evaluate(() => JSON.parse(JSON.stringify({ periods: window.__page.periods, panels: window.__page.panelsKeys, activeKey: window.__page.activeKey }))),
    async panel(title) {
      await page.locator(".ant-collapse-header", { hasText: new RegExp(`^\\s*${title}`, "i") }).first().click();
      await h.settle(400);
    },
    async next() {
      await page.locator(".newCloud__calculate button.ant-btn-primary").first().click();
      await h.settle(400);
    },
    async period(label) {
      await page.locator(".newCloud__calculate .ant-radio-button-wrapper", { hasText: new RegExp(`^\\s*${label}\\s*$`, "i") }).first().click();
      await h.settle(500);
    },
    async showcase(text) {
      await page.locator(".newCloud__inputs .ant-select").first().click();
      await page.locator(".ant-select-item-option", { hasText: text }).click();
      await h.settle(900);
    },
    async location(text) {
      await page.locator(".newCloud__inputs .ant-select").nth(1).click();
      await page.locator(".ant-select-item-option", { hasText: text }).click();
      await h.settle(1200);
    },
    // grid / slider product picks
    async product(title) {
      const grid = page.locator(".order__grid-item, .order__slider-item").filter({ hasText: new RegExp(`^\\s*${title}`) });

      if (await grid.count()) await grid.first().click();
      else await page.locator(".ant-slider-mark-text", { hasText: new RegExp(`^${title}$`) }).first().click();
      await h.settle(600);
    },
    async os(name) {
      await page.locator(".newCloud__template-item", { hasText: name }).first().locator(".newCloud__template-head").click();
      await h.settle(500);
    },
    async selectRow(label, optionText) {
      const row = page.locator(".newCloud__prop", { hasText: label });

      await row.locator(".ant-select").first().click();
      await page
        .locator(".ant-select-dropdown:not(.ant-select-dropdown-hidden) .ant-select-item-option", { hasText: optionText })
        .first()
        .click();
      await h.settle(500);
    },
    async selectSsh(optionText) {
      await page.locator(".newCloud__option-field .ant-select").first().click();
      await page
        .locator(".ant-select-dropdown:not(.ant-select-dropdown-hidden) .ant-select-item-option", { hasText: optionText })
        .first()
        .click();
      await h.settle(500);
    },
    async fillName(value) {
      await page.locator(".newCloud__option-field input:not([type=password]):not([disabled])").first().fill(value);
      await h.settle(300);
    },
    async fillPassword(value) {
      await page.locator("input[type=password]").first().fill(value);
      await h.settle(300);
    },
    async addon(title) {
      await page.locator(".addons .card-item", { hasText: title }).first().click();
      await h.settle(400);
    },
    async promocode(code) {
      await page.locator(".newCloud__calculate input[placeholder=Promocode]").fill(code);
      await page.locator(".newCloud__calculate .ant-btn:not(.ant-btn-primary)").last().click();
      await h.settle(1000);
    },
    async create() {
      await page.locator(".newCloud__calculate button.ant-btn-primary").last().click();
      await h.settle(300);
      await page.locator(".ant-modal .ant-btn-primary").click();
      await h.settle(1500);
    },
    async close() {
      await browser.close();
    },
  };

  return h;
}
