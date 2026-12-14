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
