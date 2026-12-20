// Builds docs/screenshot.png (16:10) for the Labs card from the evidence screenshots.
// Run after an evidence run: node scripts/listing-image.mjs
import { chromium } from "playwright";
import fs from "node:fs";
const b64 = (p) => fs.readFileSync(p).toString("base64");
await (async () => {
  const font = b64(
    "node_modules/@fontsource-variable/space-grotesk/files/space-grotesk-latin-wght-normal.woff2",
  );
  const a = b64(".factory/evidence/buyer-invoice-390.png");
  const b = b64(".factory/evidence/owner-sales-390.png");
  const browser = await chromium.launch(
    process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {},
  );
  const page = await browser.newPage({
    viewport: { width: 800, height: 500 },
    deviceScaleFactor: 2,
  });
  await page.setContent(`<!doctype html><html><head><style>
    @font-face{font-family:SG;src:url(data:font/woff2;base64,${font}) format("woff2");font-weight:300 700}
    body{margin:0;width:800px;height:500px;background:#232326;color:#f4f2f7;font-family:SG,system-ui;overflow:hidden;position:relative}
    .rule{position:absolute;left:0;right:0;top:0;height:5px;background:linear-gradient(90deg,#7b5ccf,#9b7be0,#8fc8ff,#7fe0c3)}
    .t{position:absolute;left:44px;top:130px;width:330px}
    h1{font-size:50px;margin:0 0 14px;letter-spacing:-1px;white-space:nowrap}
    p{font-size:21px;line-height:1.35;color:#c9c7d1;margin:0 0 18px}
    .tags{font-size:16px;color:#c9b6ff}
    .ph{position:absolute;width:190px;height:400px;border-radius:22px;border:6px solid #3a3a40;background-size:cover;background-position:top;box-shadow:0 20px 50px rgba(0,0,0,.5)}
    .a{left:380px;top:40px;background-image:url(data:image/png;base64,${a})}
    .b{left:590px;top:80px;background-image:url(data:image/png;base64,${b})}
  </style></head><body><div class="rule"></div>
  <div class="t"><h1>Honor Stand</h1><p>Buyers scan, see today's prices and pay you. Every sale is a numbered invoice.</p>
  <div class="tags">Free · No reprints · Venmo, Cash App, PayPal, Square, cash</div></div>
  <div class="ph a"></div><div class="ph b"></div></body></html>`);
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await page.screenshot({ path: "docs/screenshot.png" });
  await browser.close();
})();
