# Jim on the App Store: listing and submission kit

Everything App Store Connect asks for, ready to paste in. Items marked **(you)** need the owner's account or a decision.

## Name

The App Store name must be unique across the store and at most 30 characters. The home-screen name is set separately (`CFBundleDisplayName`, already **Jim**) and can be shorter. Apple's guidance is that the two should be similar, which "Jim: ..." satisfies.

Plain "Jim" is almost certainly taken (December 2026). Existing fitness apps include *Jim Fitness* (Jim Jimmy GmbH, a German company), *Jim - Workout & Activity*, *Jim: AI Personal Trainer*, *JIM | AI Gym & Fitness Tracker* and *Jim: Get Better Abs*. A longer name gets past the uniqueness rule, but not past a **trademark**. A company that has built a fitness app called "Jim" may well have registered it in the EU for software and fitness services. Search before paying for anything with the name on it:

- EU: [TMview](https://www.tmdn.org/tmview/) (covers EUIPO and the national offices), searching "JIM" in classes 9, 41 and 42.
- US: [USPTO trademark search](https://tmsearch.uspto.gov/).

Candidates, all within 30 characters:

| Store name | Chars | Notes |
|---|---|---|
| Jim: Workout Log | 16 | Recommended if "Jim" is clear of trademarks |
| Jim: Gym Log & Lift Tracker | 27 | More search keywords in the name |
| Jim: Private Workout Log | 24 | Leads with the privacy angle |

Whether a name is free can only be confirmed by creating the app record in App Store Connect **(you)**, which reserves it. If the trademark search turns up a conflict, it is cheaper to rename now (the wordmark is one file, `scripts/jim-logo.json`) than after launch.

## Listing text

**Subtitle** (30 max): `Private gym log, no account` (27)

**Promotional text** (170 max, can change without a review):
> Log sets in seconds, see what actually works for you, and keep every workout on your own phone. No account, no ads, no tracking.

**Description** (4000 max):

> Jim is a fast, focused workout log for the gym, and everything you log stays on your iPhone. There's no account to make, no ads and no tracking.
>
> LOG FAST
> - Templates and folders for the workouts you repeat
> - Your previous session next to every set, and a hint for what to try next
> - Warm-up sets and plate loading worked out for you
> - Rest timer that alerts you even with the phone locked
> - Supersets, drop sets, left and right sides, RPE, cable heights, notes
>
> SEE YOUR PROGRESS
> - Records and PRs for every exercise, with estimated one-rep maxes
> - A body map of the sets each muscle got this week, against your target
> - Monthly and yearly recaps you can share as images
> - Race your last session as you train
> - Plateau alerts, and lighter comeback weights after a break
>
> LEARN WHAT WORKS FOR YOU
> Jim looks for patterns in your own training, like the time of day you lift best or how quickly you get back after a break. It only shows one when your data supports it.
>
> MORE THAN ONE GYM
> Machines differ between gyms. Jim learns the difference and converts your weights.
>
> YOUR DATA IS YOURS
> Everything stays on your iPhone, with automatic daily backups on the device. Export a full backup or a CSV of every set whenever you like, and import backups from Jim on another phone.
>
> Over 240 exercises come with how-to steps, form cues and photos, and you can add your own.

**Keywords** (100 max, comma-separated, no spaces after commas; never other apps' names, which Apple rejects):
`gym,lifting,strength,weightlifting,training,log,tracker,sets,reps,1rm,progress,bodybuilding,offline` (99)

**Category:** Health & Fitness. No secondary category needed.

**Copyright field:** `2026 <seller name>` **(you)**. It shows the seller, so with an individual account it is your legal name. See "Seller identity" below.

**Support URL / Privacy policy URL:** host `store-assets/site/` (from `npm run legal:site`) somewhere public **(you)**, then use `.../index.html` and `.../privacy.html`. Static hosts such as Cloudflare Pages or Netlify work and don't need your name on the page. Re-run the script after setting `SUPPORT_EMAIL` so the pages show the address.

## Screenshots

`npm run build && npm run preview`, then `npm run store:screens`. It writes 1320 x 2868 PNGs (the 6.9-inch size Apple requires; smaller iPhones scale from it) in dark and light, to `store-assets/screenshots/`. Upload one set, 3 to 10 images, in this order: 08-workout, 01-home, 02-insights, 03-muscles, 04-records, 05-recap, 06-exercise, 07-calendar.

They use the demo data. The insights screen says "From the demo data" on purpose, because Apple requires screenshots to show the real app. Captions or device frames can be added later in a design tool.

## App Store Connect answers

**App Privacy ("nutrition label"): Data Not Collected.** Apple counts data as collected when it is sent off the device in a way the developer or a third party can access. Jim sends nothing. Exports and error reports leave only through the share sheet, chosen by the user, to an app they pick. If accounts, sync, analytics or crash reporting are ever added, this answer and the privacy policy change first.

**Age rating:** answer None or No to everything, which gives 4+. Jim has no user-generated content shared with others, no web browsing, no gambling, and no medical treatment information (the health and safety notice is general guidance).

**Content rights:** "Contains third-party content": yes. The exercise photos are public domain or Creative Commons, credited in Settings, About, Credits and licences.

**Export compliance:** answered in the build (`ITSAppUsesNonExemptEncryption` = NO), so App Store Connect won't ask.

**EU Digital Services Act trader status (you):** a trader's address, phone number and email are shown publicly on the EU App Store. A free app with no commercial activity is arguably not a trader. Once paid features arrive it is. Get advice if unsure. A company, or a business address service, keeps your home address off the page.

**Pricing:** free. Paid features later must use Apple In-App Purchase, which needs the Paid Apps Agreement and banking and tax details.

**Notes for App Review** (paste as is):

> Jim needs no login: it has no account system and stores all data on the device. To see the app with a realistic history, open Settings, tap the "Version" line in the App section 7 times to show developer options, then tap Load next to "Load demo data". Notifications are only used for the optional rest timer between sets.

## Seller identity (you)

- An **individual** developer account shows your legal name as the seller and in the copyright line.
- An **organisation** account shows the company name. It needs a registered legal entity and a D-U-N-S number (free from Dun & Bradstreet; Apple's lookup tool links to it). Company registries are often public and list directors, so this hides your name from casual users but not from someone who looks.
- Either way the account costs $99 a year.

## Checklist

Done in the code:
- [x] Native iPhone project, home-screen name Jim, iPhone and portrait only, iOS 17+ (`docs/native-ios.md`)
- [x] Privacy policy, terms, health and safety, credits and licences in the app; first-run welcome with terms acceptance
- [x] Automatic on-device backups and the restore offer; exports through the share sheet
- [x] App icon (1024, no transparency) and launch screen
- [x] Support and legal web pages, generated (`npm run legal:site`)
- [x] Screenshots, generated (`npm run store:screens`)
- [x] Listing text, keywords, privacy label and age rating answers (above)

Needs you:
- [ ] Trademark search for "Jim" (TMview, USPTO), and pick the store name
- [ ] Install Xcode (Mac App Store, free), then `npm run ios:sync && npm run ios:open`, and run in the simulator
- [ ] Decide individual or organisation account; enrol in the Apple Developer Program
- [ ] Support mailbox, put in `SUPPORT_EMAIL` (`src/lib/errorLog.ts`)
- [ ] Host `store-assets/site/` publicly
- [ ] Final bundle ID (`app.jimlog.ios` is a placeholder) before creating the App Store Connect record
- [ ] TestFlight on your own phone, then submit
- [ ] A lawyer's read of the privacy policy and terms
