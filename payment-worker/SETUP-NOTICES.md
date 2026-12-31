# 9(2) Notice Maker on landproofap.com: price and Free on/off switch

The tool (https://landproofap.com/notices/) takes payment through the same **rll-pay** worker and Razorpay account.
Opening the Excel, checking, editing, the preview and the Excel files are free. The PDF costs one price per village
(default **₹10**). It covers every PDF of that village for 24 hours in that browser, corrections included.

## Price and Free switch (any time)
- On the tool: **Admin login** at the bottom of the page, then the price box and the **Free for everyone** switch.
- Or **Site Admin** (`site-admin.html`) > **Tool prices**.

The switch is ON until you turn it off the first time. ON: everyone makes the PDF free and no payment can start.
Your own PDFs are free while you are signed in as admin. Visitors see a change within about a minute.

## Before you switch Free off
Razorpay takes payments only from websites registered on your account. In the Razorpay Dashboard open
**Account & Settings > Business website detail > Add additional website/app details**, add `https://landproofap.com`
and wait for their approval. Then switch Free off and make one ₹10 test payment.

## Settings in the worker
| Name | Type | Value |
|---|---|---|
| `NTC_KEY` | **Secret** | already added. It locks the PDF maker file (`public/notices/pro.enc` on landproofap.com) |

If `NTC_KEY` is changed, the PDF maker must be rebuilt with the new value. The build script is in the LandProof
website repository, `tools/build-notices.mjs`.

Check: `https://rll-pay.raghusreenivas-pudeti.workers.dev/ntc/config` shows `"ready":true`.
The Razorpay webhook already covers these payments. They show in **Site Admin > Payments**.
