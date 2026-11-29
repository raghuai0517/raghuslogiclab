# Live Polling Dashboard: feed source

`Code.gs` is the Google Apps Script project **"Polling Dashboard feed"** (account raghuslogiclab@gmail.com, deployed as a web app: Execute as Me, Who has access Anyone). It reads the hourly polling
Google Sheet (one tab per Gram Panchayat, header row 3, data from row 5, a "Panchayat Total" row at the
bottom; the `Mandal Summary` tab is skipped) and returns every polling station's Men / Women figures
for each time slot as JSON. It never writes to the sheet.

The sheet's link is **not** in this repo or on the website: the polling sheet is editable by anyone
with its link, so the ID is kept only in the script's Script properties.

## Set up (once)
1. Signed in as the sheet's owner, open <https://script.google.com> → **New project**, name it
   "Polling Dashboard feed" and paste `Code.gs`.
2. Project Settings (gear) → **Script properties** → add `SHEET_ID` = the ID in the sheet's address
   (the long part between `/d/` and `/edit`).
   For a private dashboard also add `ACCESS_KEY` = the access code; the feed then answers only
   requests that send it (`?key=`). The page checks the same code against `ACCESS_HASH` (its SHA-256).
3. Run `selfTest` once and allow access. The log shows the number of GPs, stations and voters.
4. **Deploy → New deployment → Web app**: Execute as **Me**, Who has access **Anyone** → Deploy.
5. Put the `/exec` URL in `FEED_URL` near the top of the script in `../polling-dashboard/index.html`.

After editing the code: **Deploy → Manage deployments → Edit → Version: New version**, so the same
URL serves the new code.

## Next election
Point `SHEET_ID` at the new sheet. The tab layout must stay the same: PS No / Ward No / Voters /
Polling Station in columns A–D, then one 4-column block per time slot (Men, Women, Total, Poll %)
with the slot label (for example `9 AM to 10 AM`) in row 3. Slots are read from row 3, so adding or
splitting a slot needs no code change.
