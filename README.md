# TIKIT

Keep a tab with every friend. It runs in Safari and sits on your iPhone's Home Screen like any other app.

What you owe goes on the left of the T, what your friend owes goes on the right, and the T tips toward the bigger side.

## Put it online

**1. Host it on GitHub.** In this repository open Settings, then Pages. Under "Build and deployment" choose "Deploy from a branch", pick `main` and `/ (root)`, and press Save. After a minute your app is at `https://YOUR-NAME.github.io/tikit/`.

**2. Make the shared database.** Create a free project at [supabase.com](https://supabase.com). Open SQL Editor, paste in everything from [`database/setup.sql`](database/setup.sql), and press Run.

**3. Join the two.** In Supabase press Connect and copy the Project URL and the publishable key. Put them between the quotes in [`config.js`](config.js) and save. The publishable key is meant to be public. Never put the secret key here.

**4. Open it.** Open your app in Safari and make your account. TIKIT then walks you through putting it on your Home Screen. Send the same address to friends, and they can each make their own account.

**5. Make yourself the admin.** In Supabase's SQL Editor, run this with your own username in it. It lets you help friends who get locked out.

```sql
update tikit.users set admin = true where handle = 'your_username';
```

**6. Turn on notifications (optional).** In Supabase open Edge Functions, choose "Deploy a new function", then "Via Editor". Name it `push`, replace the sample with everything from [`database/push.ts`](database/push.ts), and deploy. Then turn off JWT verification in that function's settings. Each person then says yes to them on their own phone, from the Home Screen version.

## Getting in, and back in

There are no passwords. A phone stays logged in, and the Home Screen icon opens logged in too.

**On a new phone, or logged out:**

1. Tap "I have an account" and type your username. A number shows on your screen.
2. Open TIKIT anywhere you're still logged in, or ask the admin to open it. It says you're logging in.
3. Tap the same number there. Your account opens, with everything on it.

Whoever taps the number should ask you which one you see, so nobody gets in by pretending to be you. If someone else let you in, anywhere you're still logged in asks whether that was you, and can log the other one out.

- **Don't know your username?** A friend can see it in the three dots on your tab. Or open the link to a tab you're on and tap your name.
- **Your private link** logs you in on any phone, any time. Copy it from Log in elsewhere in Settings and keep it in your Notes. It logs in as you, so don't send it to anyone.
- **Logging out.** Settings has Log out. The phone remembers the account, so one tap gets you back in, or you can use another one.
- **If you're the admin,** nobody else can let you in, so save your private link. If you ever lose every way in, run `select tikit.code_for('your_username');` in Supabase's SQL Editor. It gives you a code to type under "I have a code or a private link", and it works once, for 15 minutes.

## Good to know

- **Walkthrough and help.** The first time someone opens their account, TIKIT offers a quick look around. The ? at the top brings it back any time, along with short steps for everything.
- **Accounts.** Anyone who has your app's address can make one. It takes a name and a username, and it starts empty. If the username's taken, TIKIT asks whether that's you before it makes another.
- **What an admin can do.** Settings has Accounts, which lists everyone. An admin can let people back in, delete accounts with no tabs on them, and take someone off the public leaderboard. They can see usernames, how many tabs someone has, and when they last opened TIKIT. They can't see what's on tabs they aren't on, anyone's chats, or anyone's bank number. When they let someone into an account, anywhere it's still logged in asks whether that was really them.
- **Adding people.** Start a tab under any name you like and use it on your own for as long as you want. When you're ready, tap Invite on it.
  - If they have TIKIT, type their username. The tab reaches their phone when they accept.
  - If they don't, send them the link. It lets them make an account and opens the tab.
  - Together right now? Scan their code, or let them scan yours. Or bump phones: both open Bump phones, knock them together, and both say yes.
- **Who can see what.** You see only the tabs you're in, whether that's one-on-one or a group. A one-on-one link opens what you keep under that name, so send it only to that friend. A group link opens that group and nothing else. You can switch off an old code of yours from My code.
- **Leaving.** You can leave a tab someone else started, from its three dots. It comes off your phone, and they keep their side of it.
- **Changes.** Each line on a tab is a tik. Whoever added a tik can change or delete it, and everyone sees what changed. Anyone else can dispute it, which pauses it until it's sorted.
- **Requesting a tik.** For when someone else knows the amount, or you want them to say yes first. Tap Add, then Request. Say what it's for, and put in the amount if you know it. It's a dashed line on both your phones, and it doesn't count until they add it. They can change it first or say no, and you can take it back or add it yourself. In a group, ask whoever paid. If nobody answers, it goes away after two weeks.
- **Deleted tiks.** They're off the tab and don't count, but nothing disappears without a trace. A tab with deleted tiks has "Show deleted tiks" at the end and in its three dots. It shows who deleted what and when, and whoever added one can bring it back.
- **Simple settle.** You owe Sam $20, and Sam owes Max $20. So you pay Max, and that clears both. It's in Settle up on a friend's tab, and all three of you have to say yes before anything changes.
  - Everyone in it needs a one-on-one tab with the other two.
  - If the amounts are different, as much as fits moves across and the rest stays where it was. Nobody owes more than they did before.
  - What Sam owes is private. If you ask, you only see the amount once Sam has said yes, and Max only hears about it after that.
  - Afterwards, one person can't change it. All three can agree to undo it.
  - To know who it could work for, TIKIT shows you which of your friends have a tab with each other. It never shows what's on it.
- **Chat.** Friend tabs and group tabs have a chat once someone else has joined, from the speech bubble at the bottom. To ask about one tik, tap it, then "Ask about this". Only people on that tab can read it, and anyone who joins later sees only what's said from then on. Each chat keeps its newest 1,000 messages. Deleting a message removes the words from the database, and you can mute a chat from its three dots.
- **Notifications.** Each phone has to say yes to them first, and iPhones only allow that from the Home Screen. TIKIT offers on the first screen, in chats and in Settings. They cover messages, requests, new tiks, disputes, interest, payments and reminders. You don't get one about a chat you've muted, or one you're looking at. If they've been switched off in the iPhone's own Settings, TIKIT shows how to switch them back on.
- **Blocking.** It's in the three dots on a friend's tab and on your chat with them, and on an invite from someone new. They can't message you, request tiks, or start a tab with you, and they aren't told.
  - Your tab with them goes out of sight on your phone, and stays as it is on theirs. Nothing on it is wiped, so whatever's owed still stands.
  - Unblock them in Settings and the tab comes back, with anything they've added since. Messages they sent while they were blocked never arrive.
  - If you're in a group together, you both stay in it, but nothing they do there sends you a notification.
  - While someone's blocked, neither of you gets reminders about the other, and they can't see your bank number.
- **What the database holds.** Tabs, bank numbers and chats are kept in your Supabase project. The app only shows people what's theirs, but whoever runs that project could look inside it. So don't put passwords or card numbers in a chat.
- **Interest.** Either person on a tik can ask for interest on it, and it starts only when the other agrees on their own phone. It's added each week or month, on what's still owed. A dispute pauses it, changing the amount means agreeing again, and whoever is owed can stop it.
- **Leaderboard.** Who tiks the least, who pays the fastest, who's the most generous. Paying back is timed from the oldest debt first, and covering something for the other person counts. Disputed tiks and interest don't count.
- **The public leaderboard.** Everyone on TIKIT can see it. It shows usernames and places, with how many tiks and how fast people pay. Never amounts, or who a tab is with. Nobody's on it until they've been told, and anyone can come off it, there or in Settings. The ones for your own tabs and groups stay private.
- **Bank numbers.** Yours is in Settings. Friends you share a tab with see it when they go to pay you, and it isn't stored on their phones. A flag stays on the first screen until you add it.
- **Reminders.** They go to whoever owes: one after a week, one a day for the next week, then two a day (10 am and 6 pm). The week starts as soon as someone owes, and starts again after each payment.
- **A friend with a new phone.** Open their tab, press the three dots and choose "can't get in". It shows what to do, and has the link to send them. If they have tabs you can't see, the admin has to let them in instead.
- **Browsers inside other apps.** Facebook, Instagram and others open links in a browser of their own that can forget people when it's closed, so TIKIT asks to be opened in Safari instead.
- **Sums.** The number pad adds, takes away, times and divides, so you can type `15 + 22 + 40 ÷ 2` for a shop where some things were shared. Times and divide go first, like an iPhone's calculator, and = ties up everything so far. The sum is saved with the tik, so your friend can see how you got there.
- **Receipts.** Tap Add, then "Scan receipt", on a one-on-one tab or a group. Tap a person, then what they had. For whatever's left, pick who shares it, so someone who wasn't there isn't charged. Receipts are read on the phone itself, so it's free and works with no signal. Check the items before you save.
- **Limits.** Because anyone can join, TIKIT takes at most 60 new accounts an hour, and stops taking photos and then new accounts before the free 500 MB is full. Friends with an invite link can still join when it's busy.
- **Updates.** Phones pick up changes made here by themselves, usually the next time TIKIT is opened. If `database/setup.sql` changes, run it again in Supabase first. It's safe to run twice.
- **Quiet weeks.** Supabase pauses a free project that nobody uses for a week. With step 6 done, the reminder clock normally keeps it awake. If it does pause, you can restore it from the Supabase dashboard for up to a year.

## What's in here

| File | What it does |
| --- | --- |
| `config.js` | The two values that connect the app to your database |
| `app.js`, `app.css`, `icons.js` | The screens and the look |
| `core.js` | The sums: tabs, splits, settling up, reading receipts |
| `store.js` | Saving on the phone, and sharing with friends |
| `people.js` | Your code, the code scanner and bumping phones |
| `scan.js` | The receipt reader |
| `guide.js` | The walkthrough, and the steps in Help |
| `vendor/` | Open-source parts: [Tesseract](https://github.com/naptha/tesseract.js) and [jsQR](https://github.com/cozmo/jsQR) (Apache 2.0), [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) (MIT) |
| `sw.js` | Opening with no signal, keeping up to date, and showing notifications |
| `database/` | The shared database and the notification sender |
