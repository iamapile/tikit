# TIKIT

Keep a tab with every friend. It runs in Safari and sits on your iPhone's Home Screen like any other app.

What you owe goes on the left of the T, what your friend owes goes on the right, and the T tips toward the bigger side.

## Put it online

**1. Host it on GitHub.** In this repository open Settings, then Pages. Under "Build and deployment" choose "Deploy from a branch", pick `main` and `/ (root)`, and press Save. After a minute your app is at `https://YOUR-NAME.github.io/tikit/`.

**2. Make the shared database.** Create a free project at [supabase.com](https://supabase.com). Open SQL Editor, paste in everything from [`database/setup.sql`](database/setup.sql), and press Run.

**3. Join the two.** In Supabase press Connect and copy the Project URL and the publishable key. Put them between the quotes in [`config.js`](config.js) and save. The publishable key is meant to be public. Never put the secret key here.

**4. Open it first.** Open your app in Safari and type your name. The first person in runs it, and everyone after that needs an invite link. Then go to Settings, "Put TIKIT on your Home Screen".

**5. Turn on notifications (optional).** In Supabase open Edge Functions, choose "Deploy a new function", then "Via Editor". Name it `push`, replace the sample with everything from [`database/push.ts`](database/push.ts), and deploy. Then turn off JWT verification in that function's settings. Each person switches notifications on in TIKIT's Settings, from the Home Screen version.

## Good to know

- **Adding people.** Everyone gets a username, which they can change in Settings.
  - Type @username and that person gets a request. The tab reaches their phone when they accept.
  - Scan their code, or let them scan yours, and the tab starts for both of you straight away. If they're new, their iPhone's camera can scan it too.
  - Bump phones: both open Bump phones and knock them together, then check the name that comes up.
  - Not on TIKIT? Use their name, and send them the invite link later.
- **Who can see what.** You see only the tabs you're in, whether that's one-on-one or a group. An invite link or a code lets in whoever has it, so share it only with that friend. You can switch an old code off from My code.
- **Changes.** Each line on a tab is a tik. Whoever added a tik can change or delete it, and everyone sees what changed. Anyone else can dispute it, which pauses it until it's sorted.
- **Interest.** Either person on a tik can ask for interest on it, and it starts only when the other agrees on their own phone. It's added each week or month, on what's still owed. A dispute pauses it, changing the amount means agreeing again, and whoever is owed can stop it.
- **Leaderboard.** Who tiks the least, who pays the fastest, who's the most generous. Paying back is timed from the oldest debt first, and covering something for the other person counts. Disputed tiks and interest don't count.
- **Bank numbers.** Yours is in Settings. Friends you share a tab with see it when they go to pay you, and it isn't stored on their phones. A flag stays on the first screen until you add it.
- **Reminders.** They go to whoever owes: one after a week, one a day for the next week, then two a day (10 am and 6 pm). The week starts as soon as someone owes, and starts again after each payment.
- **New phone.** Open the friend's tab, press the three dots, choose "has a new phone", and send the invite link again.
- **Receipts.** They're read on the phone itself, so it's free and works with no signal. Check the items before you save.
- **Quiet weeks.** Supabase pauses a free project that nobody uses for a week. With step 5 done, the reminder clock normally keeps it awake. If it does pause, you can restore it from the Supabase dashboard for up to a year.

## What's in here

| File | What it does |
| --- | --- |
| `config.js` | The two values that connect the app to your database |
| `app.js`, `app.css`, `icons.js` | The screens and the look |
| `core.js` | The sums: tabs, splits, settling up, reading receipts |
| `store.js` | Saving on the phone, and sharing with friends |
| `people.js` | Your code, the code scanner and bumping phones |
| `scan.js` | The receipt reader |
| `vendor/` | Open-source parts: [Tesseract](https://github.com/naptha/tesseract.js) and [jsQR](https://github.com/cozmo/jsQR) (Apache 2.0), [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) (MIT) |
| `sw.js` | Opening with no signal, and showing notifications |
| `database/` | The shared database and the notification sender |
