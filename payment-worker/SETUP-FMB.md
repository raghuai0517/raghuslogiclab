# FMB to DWG Converter: paid DWG download (switch-on guide)

The tool (`tools/fmb-dwg/`) takes payment through the same **rll-pay** worker and Razorpay account as the ₹10 PDFs,
AP DSC 2026 and Pahani. Customers check sheets, see the coloured map and save the 4K image free, then pay the
offer price **per DWG** (default **₹40**, shown against a struck-out regular price of **₹100**). The DWG files
download by themselves after payment. Nothing else changes for the existing tools.

## 1. Update the worker (5 min)
1. dash.cloudflare.com → **Workers & Pages → rll-pay → Edit code**.
2. Replace everything with `payment-worker/worker.js` from this repository → **Deploy**.
3. **Settings → Variables and Secrets → Add** (keep all the existing ones):

| Name | Type | Value |
|---|---|---|
| `FMB_KEY` | **Secret** | the value given to you in the Claude chat (also in `FMB-PRIVATE.zip` → `FMB_KEY.txt`) |

   Deploy again if Cloudflare asks.
4. Check: open `https://rll-pay.raghusreenivas-pudeti.workers.dev/fmb/config` →
   `{"ok":true,"price":40,"mrp":100,"ready":true}`. `"ready":false` means the `FMB_KEY` secret is missing or misspelled.

The Razorpay webhook already covers these payments; nothing to add there.

## 2. Change the prices (any time)
Open the tool → **Admin login** (bottom of the page) → the admin password (same as the AP DSC 2026 admin panel).
The admin bar shows **Regular price ₹ ___** and **Offer price ₹ ___ → Save prices**. Customers pay the offer price
per DWG and see the regular price struck out with the % off. Set both to the same amount to show no discount.
In admin mode, downloads are free for you. The home-page card's badge text ("Free preview · ₹40 per DWG") is in
`data/site-data.js` → `t-fmb-dwg` → `badge`; change it there if you change the offer price. Payments show in **Site Admin** as "FMB to DWG Converter · DWG · N sheets".

## How it is protected
- The DWG writer (`dwg.enc`) and the DXF template (`tpl.enc`) are encrypted. The worker gives the key only for a paid
  order (24 hours after payment, up to 60 unlocks, for the sheets that were paid for), and to the admin.
- The plain files and `FMB_KEY.txt` are in `FMB-PRIVATE.zip` (given in the Claude chat). **Never put them in this
  repository** — it is public. To rebuild after a change: `node build-fmb.mjs <website>/tools/fmb-dwg`, commit the new
  `dwg.enc` / `tpl.enc` and change `ENC_V` in `fmb-app.js` so phones load the new files.
- Conversion still happens inside the visitor's browser, so a person with technical skill can get around any
  browser-side lock; this keeps ordinary visitors on the paid path.

## Licences
The PDF reader is MuPDF (AGPL-3.0) and the DWG writer is LibreDWG (GPL-3.0); the page footer credits both.
If you sell the tool commercially at scale, read their licence terms (Artifex also sells commercial MuPDF licences).

---

# Resurvey Correlation Check & 9(2) Notices: paid downloads per village

The tool (`tools/resurvey-correlation/`, now in **SURVEY TOOLS**) uses the same worker and Razorpay account.
Checking the correlation statement, all the problem tables and the 9(2) notice preview (marked PREVIEW) are free.
**One payment per village** (default **₹99**, shown against a struck-out **₹200**) opens every download for that
village for 24 hours in that browser: the Excel check report, the problems CSV / copy, 9(2) notice printing / PDF
and the notice register. A corrected version of the same statement (60% or more of its survey numbers with the
same old extent) is covered by the same payment; a different village needs a new payment. The example village
on the page is look-only.

**Switch-on:** only the new `worker.js` is needed. The unlock key is derived from `FMB_KEY`
(HMAC-SHA256(FMB_KEY, "resurvey-92")), so there is no new secret. Check:
`https://rll-pay.raghusreenivas-pudeti.workers.dev/rs/config` → `{"ok":true,"price":99,"mrp":200,"ready":true}`.

**Prices:** open the tool → **Admin login** at the bottom → admin bar in the price box → Regular ₹ / Offer ₹ →
Save prices (per village). Admin downloads are free. The home-page badge ("Free check · ₹99 per village") is in
`data/site-data.js` → `t-resurvey-correlation` → `badge`. Payments show in **Site Admin** as
"Resurvey Correlation & 9(2) Notices · Village downloads · <village>".

**Protection:** the download code (Excel report, CSV, register, print without the PREVIEW mark) is in `pro.enc`,
encrypted with the key above; the build script `build-rs.mjs` and its source `rs-pro.src.js` stay in the private
FMB-PRIVATE folder, never in this repository.

---

# Offer code for the survey tools (FMB to DWG + Resurvey)

A box **Offer code** sits in the price box of both survey tools. When a visitor types a valid code it is checked
with the worker as they type (no Apply button), the price drops at once (default code **RAGHUSLOGICLAB = 50% off**
the offer price: ₹40 → ₹20 per DWG, ₹99 → ₹49.50 per village) and the Razorpay payment is for the reduced amount.
The worker takes the % off itself when it makes the order, so the discount can't be faked in the browser.
The code is remembered in that browser for both tools, and a link like
`https://raghuslogiclab.com/tools/fmb-dwg/?code=RAGHUSLOGICLAB` fills it in automatically.

**Change it:** Admin login on either tool → admin bar → **Offer code**: code, % off (1–90), On/Off → Save code.
One code is shared by both tools. Payments made with a code show "· code RAGHUSLOGICLAB" in Site Admin and in the
Razorpay order notes. Nothing to set up in Cloudflare beyond the new `worker.js`.
