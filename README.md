# TIKIT

Keep a tab with every friend. It runs in Safari and sits on your iPhone's Home Screen like any other app.

What you owe goes on the left of the T, what your friend owes goes on the right, and the T tips toward the bigger side.

## Put it online

**1. Host it on GitHub.** In this repository open Settings, then Pages. Under "Build and deployment" choose "Deploy from a branch", pick `main` and `/ (root)`, and press Save. After a minute your app is at `https://YOUR-NAME.github.io/tikit/`.

**2. Make the shared database.** Create a free project at [supabase.com](https://supabase.com). Open SQL Editor, paste in everything from [`database/setup.sql`](database/setup.sql), and press Run.

**3. Join the two.** In Supabase press Connect and copy the Project URL and the publishable key. Put them between the quotes in [`config.js`](config.js) and save. The publishable key is meant to be public. Never put the secret key here.

**4. Open it.** Open your app in Safari and make your account. TIKIT then walks you through putting it on your Home Screen. Send the same address to friends, and they can each make their own account.

**5. Turn on notifications (optional).** In Supabase open Edge Functions, choose "Deploy a new function", then "Via Editor". Name it `push`, replace the sample with everything from [`database/push.ts`](database/push.ts), and deploy. Then turn off JWT verification in that function's settings. Each person switches notifications on in TIKIT's Settings, from the Home Screen version.

## Good to know

- **Accounts.** Anyone who has your app's address can make one. It takes a name and a username, and it starts empty. There's no password: a phone stays logged in, and the Home Screen icon opens logged in too.
- **Logging out and in.** Settings has Log out. The phone remembers the account, so one tap gets you back in, or you can use another one. To log in on another phone, or in Safari as well as on your Home Screen, tap Log in elsewhere in Settings and type the code it shows you over there. A code works once, for 15 minutes. The same place has a private link that always works, to keep in your Notes in case you lose your phone.
- **Can't get in?** Open the link to a tab you're on and tap "Yes, that's me". The friend on that tab gets asked, and once they say yes you have your account back. If you also have tabs that friend can't see, their word only opens the ones they started. Anywhere you're still logged in asks whether that was you, and can log the other one out.
- **Adding people.** Start a tab under any name you like and use it on your own for as long as you want. When you're ready, tap Invite on it.
  - If they have TIKIT, type their username. The tab reaches their phone when they accept.
  - If they don't, send them the link. It lets them make an account and opens the tab.
  - Together right now? Scan their code, or let them scan yours. Or bump phones: both open Bump phones, knock them together, and both say yes.
- **Who can see what.** You see only the tabs you're in, whether that's one-on-one or a group. A one-on-one link opens what you keep under that name, so send it only to that friend. A group link opens that group and nothing else. You can switch off an old code of yours from My code.
- **Leaving.** You can leave a tab someone else started, from its three dots. It comes off your phone, and they keep their side of it.
- **Changes.** Each line on a tab is a tik. Whoever added a tik can change or delete it, and everyone sees what changed. Anyone else can dispute it, which pauses it until it's sorted.
- **Deleted tiks.** They're off the tab and don't count, but nothing disappears without a trace. A tab with deleted tiks has "Show deleted tiks" at the end and in its three dots. It shows who deleted what and when, and whoever added one can bring it back.
- **Interest.** Either person on a tik can ask for interest on it, and it starts only when the other agrees on their own phone. It's added each week or month, on what's still owed. A dispute pauses it, changing the amount means agreeing again, and whoever is owed can stop it.
- **Leaderboard.** Who tiks the least, who pays the fastest, who's the most generous. Paying back is timed from the oldest debt first, and covering something for the other person counts. Disputed tiks and interest don't count.
- **Bank numbers.** Yours is in Settings. Friends you share a tab with see it when they go to pay you, and it isn't stored on their phones. A flag stays on the first screen until you add it.
- **Reminders.** They go to whoever owes: one after a week, one a day for the next week, then two a day (10 am and 6 pm). The week starts as soon as someone owes, and starts again after each payment.
- **A friend with a new phone.** Open their tab, press the three dots, choose "can't get in", and send them the link again. TIKIT asks you when they open it.
- **Browsers inside other apps.** Facebook, Instagram and others open links in a browser of their own that can forget people when it's closed, so TIKIT asks to be opened in Safari instead.
- **Receipts.** They're read on the phone itself, so it's free and works with no signal. Check the items before you save.
- **Limits.** Because anyone can join, TIKIT takes at most 60 new accounts an hour, and stops taking photos and then new accounts before the free 500 MB is full. Friends with an invite link can still join when it's busy.
- **Updates.** Phones pick up changes made here by themselves, usually the next time TIKIT is opened. If `database/setup.sql` changes, run it again in Supabase first. It's safe to run twice.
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
| `sw.js` | Opening with no signal, keeping up to date, and showing notifications |
| `database/` | The shared database and the notification sender |
