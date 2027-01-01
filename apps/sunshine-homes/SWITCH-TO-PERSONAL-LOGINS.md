# Sunshine Homes: switch to a separate password for each resident

Do this on a computer, at a quiet time. Residents can't use the app from step 3 until you send them their new logins.

## Before you start
1. **Download both backups.** In the live app: Committee login → Settings → Backup → Excel, and the full `.json` copy.
2. **Check the owners list.** In Flats & Owners, every owner's mobile number must be correct, because each password goes to that number.

## Switch over
3. **Put in the new database rules.** Firebase console → project *sunshine-homes* → Firestore Database → Rules. Copy the present rules into a Notepad file first. Then delete them, paste everything from `firestore.rules`, and press **Publish**.
4. **Allow new logins.** Firebase console → Authentication → Settings → User actions → tick **Enable create (sign-up)** → Save.
5. **Publish the new app.** Tell Claude: "rules are published, switch on the separate logins".
6. **Log in as the committee straight away**, with the same committee password. This registers your account as the only committee account.
7. **Move the data.** Overview → **Move the data**. Wait for "Moved ✓". Check that the number of payments and the approved total match your Excel backup.
8. **Make one login first.** Logins → **Make login** for your own flat → Send on WhatsApp. Log in with it on another phone and check the dues.
9. **Make the other logins** the same way and send each one.
10. **Update the Google Sheet.** Extensions → Apps Script → replace everything with the new `Code.gs` → Save. Then 🌇 Sunshine Homes → Sync now.
11. **Delete the old shared login.** Firebase console → Authentication → Users → delete `residents@sunshine-homes-d5e7b.firebaseapp.com`. Don't delete `admin@…`.

## If something goes wrong
Before step 9, you can go back: paste the old rules from Notepad, publish them, and ask Claude to put the previous app back. The old data is never changed or deleted. Anything entered after the switch would have to be entered again.
