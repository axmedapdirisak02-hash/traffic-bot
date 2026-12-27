const fs = require("fs");
const puppeteer = require("puppeteer-extra");
const StealthPlugin = require("puppeteer-extra-plugin-stealth");

puppeteer.use(StealthPlugin());

const TARGETS_FILE = "targets.txt";
const ROUNDS = Math.max(1, parseInt(process.env.ROUNDS || "1", 10));
const WORKERS = 3;
const MIN_WAIT = 8000;
const MAX_WAIT = 22000;

const rand = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;
const pick = (arr) => arr[rand(0, arr.length - 1)];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const proxy = process.env.PROXY_URL ? new URL(process.env.PROXY_URL) : null;
const proxyAuth =
  proxy && proxy.username
    ? {
        username: decodeURIComponent(proxy.username),
        password: decodeURIComponent(proxy.password),
      }
    : null;

const REFERRERS = [
  "https://www.google.com/",
  "https://www.bing.com/",
  "https://duckduckgo.com/",
  "https://www.facebook.com/",
  "https://t.co/",
  "",
];

const UAS = [
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36",
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0.0.0 Safari/537.36",
  "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1",
];

function loadTargets() {
  if (!fs.existsSync(TARGETS_FILE)) {
    console.error(`Ma jiro ${TARGETS_FILE}`);
    process.exit(1);
  }
  const list = fs
    .readFileSync(TARGETS_FILE, "utf8")
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("#"));

  if (!list.length) {
    console.error("Liiska targets.txt waa madhan.");
    process.exit(1);
  }
  return list;
}

async function visit(browser, url, label) {
  const context = await browser.createBrowserContext();
  const page = await context.newPage();

  try {
    if (proxyAuth) await page.authenticate(proxyAuth);

    const ua = pick(UAS);
    const mobile = /Mobile|Android|iPhone/.test(ua);

    await page.setUserAgent(ua);
    await page.setViewport({
      width: mobile ? rand(360, 430) : rand(1280, 1920),
      height: mobile ? rand(700, 900) : rand(800, 1080),
      isMobile: mobile,
      hasTouch: mobile,
      deviceScaleFactor: 1,
    });

    const referer = pick(REFERRERS);
    if (referer) await page.setExtraHTTPHeaders({ Referer: referer });

    await page.goto(url, { waitUntil: "domcontentloaded", timeout: 60000 });
    await sleep(rand(1500, 4000));

    const steps = rand(3, 7);
    for (let i = 0; i < steps; i++) {
      await page.evaluate(() => {
        window.scrollBy(0, Math.floor(Math.random() * 500) + 200);
      });
      await sleep(rand(400, 1500));
    }

    await page.evaluate(() => window.scrollTo(0, 0));
    await sleep(rand(1000, 3000));

    if (Math.random() < 0.4) {
      const links = await page.$$eval("a[href]", (as) =>
        as
          .map((a) => a.href)
          .filter((h) => h.startsWith("http") && !h.includes("#"))
          .slice(0, 25)
      );
      if (links.length) {
        const next = pick(links);
        await page.goto(next, { waitUntil: "domcontentloaded", timeout: 45000 }).catch(() => {});
        await sleep(rand(3000, 7000));
        await page.evaluate(() => {
          window.scrollBy(0, Math.floor(Math.random() * 700) + 300);
        });
        await sleep(rand(1000, 3000));
      }
    }

    await sleep(rand(MIN_WAIT, MAX_WAIT));
    console.log(`OK  ${label} -> ${url}`);
  } catch (err) {
    console.log(`FAIL ${label} -> ${url} :: ${err.message}`);
  } finally {
    await context.close().catch(() => {});
  }
}

(async () => {
  const targets = loadTargets();
  const queue = [];
  for (let r = 0; r < ROUNDS; r++) for (const t of targets) queue.push(t);

  console.log(
    `Targets: ${targets.length} | Rounds: ${ROUNDS} | Visits: ${queue.length} | Proxy: ${proxy ? proxy.hostname : "la'aan"}`
  );

  const args = [
    "--no-sandbox",
    "--disable-setuid-sandbox",
    "--disable-dev-shm-usage",
    "--disable-blink-features=AutomationControlled",
    "--proxy-bypass-list=<-loopback>",
  ];
  if (proxy) args.push(`--proxy-server=${proxy.protocol}//${proxy.hostname}:${proxy.port}`);

  const browser = await puppeteer.launch({ headless: "new", args });

  let i = 0;
  const worker = async (id) => {
    while (i < queue.length) {
      const idx = i++;
      await visit(browser, queue[idx], `w${id}`);
    }
  };

  await Promise.all(Array.from({ length: Math.min(WORKERS, queue.length) }, (_, k) => worker(k + 1)));

  await browser.close();
  console.log("Dhammaystiran.");
})();
