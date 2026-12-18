# Plan to 3D Home: ₹100 payment and Free on/off switch

The app (`apps/plan-to-3d/`) takes payment through the same **rll-pay** worker and Razorpay account as your other tools.
Uploading, correcting, building, walking and touring are free. A customer pays once per home (default **₹100**) and can
download the 3D home file and large pictures of that home for 24 hours in that browser, also after changing its layout or style.

## 1. Switch it on (5 minutes, once)
1. dash.cloudflare.com → **Workers & Pages → rll-pay → Edit code**.
2. Replace everything with `payment-worker/worker.js` from this repository → **Deploy**.
3. **Settings → Variables and Secrets → Add** (keep all the existing ones):

| Name | Type | Value |
|---|---|---|
| `PLAN3D_KEY` | **Secret** | the text inside `PLAN3D_KEY.txt` in `PLAN3D-PRIVATE.zip` (given in the Claude chat) |

   Press **Deploy** again if Cloudflare asks.
4. Check: open `https://rll-pay.raghusreenivas-pudeti.workers.dev/plan3d/config` →
   `{"ok":true,"price":100,"free":false,"ready":true}`. `"ready":false` means `PLAN3D_KEY` is missing or misspelled.

Until this is done the app opens and works, but downloads say "not available right now". No one can be charged.
The Razorpay webhook already covers these payments.

## 2. Free on/off and price (any time)
- **Site Admin** (`site-admin.html`) → **Tool prices** tab → Plan to 3D Home: the **Free downloads** switch and the price box.
- Or in the app: **⋯** menu → **Admin login**.

ON: everyone downloads free and no payment can be started. OFF: customers pay the price. Visitors see the change within
about a minute. When you are signed in as admin your own downloads are always free.
Payments show in **Site Admin → Payments** as "Plan to 3D Home · 3D home · 947 sq ft".

## How it is protected
- The download maker (`pro.enc`) is encrypted. The worker gives the key only for a paid order (24 hours, up to 60 unlocks),
  to the admin, or to everyone while Free is ON.
- The home is drawn in the visitor's browser, so a person with technical skill could still copy what the free preview shows,
  or keep a key once they have it. To lock out old keys: put a new value in `PLAN3D_KEY.txt`, rebuild, publish the new
  `pro.enc`, and change the `PLAN3D_KEY` secret.
- `PLAN3D-PRIVATE.zip` (key and sources) must **never** be put in this repository, which is public.

## Rebuild after a change
`node build-plan3d.mjs <website> 2` (raise the number each time so phones load the new files).
