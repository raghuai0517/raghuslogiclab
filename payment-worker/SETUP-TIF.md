# TIF to CAD Converter: ₹20 payment and Free on/off switch

The tool (`tools/tif-to-cad/`) takes payment through the same **rll-pay** worker and Razorpay account as your other
tools. Opening a scan, tracing, editing and measuring are free. A customer pays once per drawing (default **₹20**) and
can download DWG, DXF, PDF, SVG and CSV of that drawing for 24 hours in that browser.

## 1. Switch it on (5 minutes, once)
1. dash.cloudflare.com → **Workers & Pages → rll-pay → Edit code**.
2. Replace everything with `payment-worker/worker.js` from this repository → **Deploy**.
3. **Settings → Variables and Secrets → Add** (keep all the existing ones):

| Name | Type | Value |
|---|---|---|
| `TIF_KEY` | **Secret** | the text inside `TIF_KEY.txt` in `TIF-PRIVATE.zip` (given in the Claude chat) |

   Press **Deploy** again if Cloudflare asks.
4. Check: open `https://rll-pay.raghusreenivas-pudeti.workers.dev/tif/config` →
   `{"ok":true,"price":20,"free":false,"ready":true}`. `"ready":false` means `TIF_KEY` is missing or misspelled.

Until this is done the tool opens and works, but downloads say "not available right now". No one can be charged.
The Razorpay webhook already covers these payments.

## 2. Free on/off and price (any time)
- **Site Admin** (`site-admin.html`) → **Tool prices** tab → **Free downloads** switch, and the price box.
- Or in the tool: side panel → **Admin login** at the bottom → the Admin box appears at the top with the same switch.

ON: everyone downloads free and no payment can be started. OFF: customers pay the price. Visitors see the change
within about a minute. When you are signed in as admin your own downloads are always free.
Payments show in **Site Admin → Payments** as "TIF to CAD Converter · CAD files · drawing name".

## How it is protected
- The DWG / DXF / PDF writers (`pro.enc`) are encrypted. The worker gives the key only for a paid order (24 hours,
  up to 60 unlocks), to the admin, or to everyone while Free is ON.
- The drawing is converted in the visitor's browser, so a person with technical skill who once had the key (by paying,
  or while Free was ON) could keep using it. To lock out old keys: put a new value in `TIF_KEY.txt`, rebuild,
  publish the new `pro.enc`, and change the `TIF_KEY` secret.
- `TIF-PRIVATE.zip` (key and sources) must **never** be put in this repository, which is public.

## Rebuild after a change
`node build-tif.mjs <website>/tools/tif-to-cad 2` (raise the number each time so phones load the new files).
