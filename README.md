# PageSpeed & Lighthouse Audit – Core Web Vitals for Many URLs, No API Key

[![Run on Apify](https://img.shields.io/badge/Run%20on-Apify%20Store-blue)](https://apify.com/rinveta/pagespeed-lighthouse-audit)  ![License](https://img.shields.io/badge/license-Apache--2.0-green)

> Source code of the [pagespeed-lighthouse-audit](https://apify.com/rinveta/pagespeed-lighthouse-audit) Actor on the Apify Store. Bulk Lighthouse / Core Web Vitals audit for many URLs, no Google API key (Apify Actor).
>
> **Try it:** https://apify.com/rinveta/pagespeed-lighthouse-audit
> **Price:** $0.005 per successful audit (one URL on one device), $5 per 1,000 audits. Failed audits are not charged. Pay-per-event, no subscription.

This repository contains the full source of the Actor (`src/`, `.actor/`), so you can read how it works, run it locally with the [Apify CLI](https://docs.apify.com/cli) (`npm install && apify run`) or push it to your own Apify account (`apify push`). The text below is the Actor's Store README.

**Bulk PageSpeed Insights–style audit.** Paste a list of page URLs and get, for each one, the **Lighthouse performance score, Core Web Vitals (LCP, CLS, TBT), FCP, Speed Index, page weight and the biggest time-saving fixes** – on **mobile or desktop**. It runs the same engine as Google PageSpeed Insights (Lighthouse, Apache-2.0) in a real Chrome, so you **don't need a Google API key**, quota or Google Cloud account.

Use it to monitor your own site, benchmark competitors, audit a client's landing pages, or check a whole sitemap's worth of URLs in one run and export the table to CSV, Excel or JSON.

## What can you do with it?

- **Check Core Web Vitals in bulk**: LCP, CLS, TBT with a good / needs-improvement / poor rating based on Google's published thresholds.
- **Run a Lighthouse audit on hundreds of URLs** without the PageSpeed Insights API key and its rate limits.
- **Compare mobile vs desktop** (`both` = two audits per URL).
- **Add SEO, accessibility and best-practices scores** to the same run.
- **Find the quick wins**: the top time-saving suggestions per page (render-blocking resources, unused JavaScript, image sizes…).
- **Schedule it** (Apify Schedules) and track the scores of your key pages over time via API or webhook.

## Input

| Field | Description |
|---|---|
| `urls` | Public page URLs (http/https). A missing protocol is completed with `https://`. |
| `strategy` | `mobile` (default; Lighthouse emulated phone, slow 4G), `desktop` or `both`. |
| `categories` | `performance` (default), `accessibility`, `best-practices`, `seo`. |
| `topOpportunities` | Number of biggest time-saving suggestions per page (default 5). |
| `maxUrls`, `timeoutSeconds` | Safety limits (defaults 100 URLs, 60 s per page). |
| `includeFullReport` | Also save the complete Lighthouse JSON of every audit in the key-value store. |

Example input:

```json
{
  "urls": ["https://example.com", "https://en.wikipedia.org/wiki/Web_performance"],
  "strategy": "both",
  "categories": ["performance", "seo"]
}
```

## Output

One dataset item per URL and device:

```json
{
  "url": "https://example.com",
  "strategy": "mobile",
  "status": "ok",
  "scores": { "performance": 100 },
  "metrics": { "lcpMs": 906, "fcpMs": 761, "tbtMs": 0, "cls": 0, "speedIndexMs": 761, "ttiMs": 906 },
  "ratings": { "lcpMs": "good", "fcpMs": "good", "tbtMs": "good", "cls": "good" },
  "opportunities": [{ "id": "render-blocking-resources", "title": "Eliminate render-blocking resources", "savingsMs": 150, "savingsBytes": 0 }],
  "pageWeightBytes": 2146,
  "requests": 2,
  "finalUrl": "https://example.com/",
  "lighthouseVersion": "12.8.2"
}
```

Failed audits (DNS error, timeout, blocked page) return `status: "failed"` with an `error` message and are **not charged**.

## Pricing

Pay per event: **$0.005 per successful audit** (one URL on one device), no subscription. Failed audits are free.

## Good to know

- **Lab data, not field data.** Results come from a fresh Lighthouse run from an Apify datacenter, like the "diagnose performance issues" part of PageSpeed Insights. They do not include the Chrome UX Report (real-user) numbers, and scores vary a few points between runs.
- Audits run one at a time on purpose, so the timings are not distorted by CPU contention.
- Only public hosts are audited: private/internal addresses are refused.
- Pages behind login or bot protection may fail or show the block page.

## Need a client-ready PDF report? Monitor competitor sitemaps?

This Actor returns raw audit data for developers. If you would rather get a finished deliverable, the author also runs two small done-for-you services (paid, with a free preview first):

- [Website technical audit as a PDF](https://rinveta.com/audit-website-pdf/?c=gh-exp-audit): basic technical and SEO checks and the fixes to make, in priority order. €29 per site, €99 for five. [See a sample report (PDF, a real audit of rinveta.com; in Italian)](https://rinveta.com/media/esempi/rinveta-audit-esempio-it.pdf?c=gh-exp-audit-sample).
- [Weekly competitor sitemap change report](https://rinveta.com/competitor-sitemap-monitor/?c=gh-exp-sitemap): the pages a competitor added, removed or updated, every Monday. From €19 per month per site.
