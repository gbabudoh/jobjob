# JOBJOB

Free job board for candidates and employers, funded by paid top-region sponsorships.

- **`jobjob-api/`** — Node.js + Express REST API on PostgreSQL, plus a password-protected
  web console for selling and scheduling sponsor banners.
- **`jobjob-app/`** — React Native (Expo) app for iOS and Android.

**Stack:** Node 18+ / Express 4 / PostgreSQL 16 · Expo SDK 58 (React Native 0.88, React 19).
The app runs on iOS, Android **and in the browser** via react-native-web.

Candidates never pay: they build one CV and apply to anything. Employers get two free
listings, then pay £4.99 for each further 30-day listing (Stripe; set `STRIPE_SECRET_KEY`).
Sponsorship banners sit above the candidate feed and the employer Submit Box.

---

## 1. Run the API

```bash
cd jobjob-api
npm install
cp .env.example .env          # then fill in DATABASE_URL, JWT_SECRET, ADMIN_SECRET
createdb jobjob               # or create the database in your Postgres tool
npm run migrate               # applies schema.sql (idempotent)
npm start                     # http://localhost:4000
```

Check it is alive: `curl http://localhost:4000/api/health`

Required `.env` values:

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | `postgres://user:pass@host:5432/jobjob` |
| `JWT_SECRET` | Long random string; signs session tokens |
| `ADMIN_SECRET` | Password for the `/admin` sponsorship console |
| `PUBLIC_BASE_URL` | Public URL of the API; used to build banner image URLs |
| `CORS_ORIGIN` | `*` is fine for a mobile-only client |

### Verify every endpoint

```bash
cd jobjob-api
BASE=http://localhost:4000 ADMIN_SECRET=your_secret bash test-api.sh
```

It registers throwaway accounts, exercises the job cap, CV upsert, duplicate-apply guard,
the Submit Box, sponsorship admin auth and the GDPR delete cascade, then cleans up after
itself.

### Sell a sponsorship

Open `http://localhost:4000/admin`, paste the `ADMIN_SECRET`, upload a banner creative and
set the run dates and audience. Live campaigns appear in the app within one refresh.

---

## 2. Run the app

```bash
cd jobjob-app
npm install
npx expo start
```

Point the app at your API by editing `expo.extra.apiBaseUrl` in
[jobjob-app/app.json](jobjob-app/app.json). It currently reads `http://localhost:4000`
for local testing — **change it to your live API before any release build.** On a
physical phone, `localhost` will not resolve; use your machine's LAN address, e.g.
`http://192.168.1.20:4000`.

### Test it in a browser

```bash
cd jobjob-app
npm run web                   # opens http://localhost:8081
```

Start the API first, or the feed will be empty. Everything works in the browser:
sign-up, sign-in, the sponsor banner, category filters, search, the CV builder,
posting roles, the Submit Box and account deletion.

Two things behave differently on web, by design:

| Feature | Native | Web |
|---|---|---|
| Session storage | Keychain / Keystore via `expo-secure-store` | `localStorage` (SecureStore has no web implementation) |
| CV export | PDF file + native share sheet | Browser print dialog, which offers "Save as PDF" |

To produce a deployable static site:

```bash
npm run build:web             # writes ./dist — serve it from any static host
```

Screens have their own URLs (`/jobs/:id`, `/cv`, `/roles/new`), so the host must serve
`index.html` for unknown paths. In nginx: `try_files $uri /index.html;`

### How the app is organised

| Folder in `jobjob-app/src` | Holds |
|---|---|
| `theme.js` | Every colour, spacing and radius value |
| `navigation/` | Stacks, tabs and web URLs |
| `session/` | Who is signed in, where that is stored, and the tab badges |
| `screens/` | `auth`, `candidate`, `employer` and `shared` |
| `components/` | Shared UI: header, cards, sheets, fields, dialogs |
| `hooks/` | List loading, and the "discard changes?" guard |

**Back:** `AppHeader` draws the back arrow. Stack screens return to the previous screen and
tabs return to the first tab. Forms opened over the tabs use `useDiscardGuard`.

Seed a demo banner to see the sponsor slot working:

```bash
npm run seed:ads        # from jobjob-api, after dropping a demo-banner.png into uploads/
```

### Builds

```bash
npm install -g eas-cli
eas login
eas build -p android --profile preview   # installable APK
eas build -p ios     --profile preview   # TestFlight
```

---

## 3. Deploy to a VPS

```bash
# on the server
sudo -u postgres createuser jobjob --pwprompt
sudo -u postgres createdb jobjob -O jobjob

git clone <your-repo> /var/www/jobjob-api && cd /var/www/jobjob-api
npm ci --omit=dev
cp .env.example .env && nano .env
npm run migrate

sudo mkdir -p /var/log/jobjob
pm2 start deploy/ecosystem.config.js && pm2 save && pm2 startup

sudo cp deploy/nginx-jobjob.conf /etc/nginx/sites-available/jobjob
sudo ln -s /etc/nginx/sites-available/jobjob /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d api.jobjob.co.uk
```

Back up the database and the `uploads/` directory — banner creatives live on disk.

---

## Social sign-in

Candidates can sign in with Google or Apple; employers and admins keep email and
password. Both providers are **off until you add client IDs** — see
[SOCIAL-SIGNIN-SETUP.md](SOCIAL-SIGNIN-SETUP.md) for the Google Cloud and Apple
Developer steps.

## Admin console

A separate web back office at `/admin`: dashboard, candidate/employer/admin
directories, per-employer listing caps, job moderation, applications, sponsorship
campaigns and an audit log. The dashboard shows what needs attention, this week against
last, daily activity (7, 30 or 90 UK days) and where every application is. *Find a person
or job* (Ctrl K) works on every page. Create the first admin with:

```bash
cd jobjob-api
ADMIN_EMAIL=you@example.com ADMIN_PASSWORD='a-strong-password' ADMIN_NAME='Your Name' npm run create-admin
```

Further admins can be added from the console itself. Verify it with
`bash test-admin.sh` (45 checks).

## Inbox and password resets

Both run on this API and database; no email service is involved. **Run `npm run migrate`
before deploying them**, which adds the `messages`, `password_resets`, `invites`, `interviews`,
`push_tokens`, `blocks` and `reports` tables, `cvs.is_searchable` and the extra application statuses.

- **Inbox:** each application is one conversation. The app checks for new messages every
  5 seconds in an open chat and every 30 seconds elsewhere.
- **Application journey:** Applied, Reviewed, Shortlisted, Interview, then Hired or Not selected.
  Opening an applicant marks them reviewed. Each step posts an automatic message in the
  conversation, so the candidate is told in their inbox. Candidates accept an interview, ask for
  another time or decline; a new time replaces the old one. All of it lives in
  `jobjob-api/src/utils/journey.js`; check it with `node test-journey.js`.
- **Report and block:** the ⋮ button in a conversation. A block stops messages, invites, interview
  replies and new applications in both directions, and hides a candidate's email and phone from an
  employer they blocked. Steps an employer takes to tidy up (Reviewed, Not selected) still work but
  send nothing. Reports appear in the admin console under *Reports* with a copy of the last 50
  messages, where you can suspend the person or close the report. Suspending an employer also hides
  their roles. *Report this job* on a role's page works the same way before anyone has applied, with
  a copy of the listing. A role an admin closes stays closed: the employer cannot re-open or repost it. Check it with `node test-safety.js`.
- **Forgot password:** requests appear in the admin console under *Password resets*. Create a
  code there and send it to the email address shown, from your own mailbox. Codes work once,
  last 24 hours and lock after 5 wrong tries. Never give a code out over the phone or to a
  different address: whoever has it can take over the account.

## Locations

Roles are placed in a UK town, or marked remote. Employers pick the town from a list and
candidates filter by nation, then region (England) or council area (elsewhere), then town, with
the number of live roles beside each. The list of about 5,900 towns ships with the API in
`jobjob-api/data/uk-places.json`; `scripts/build-places.js` rebuilds it. Check it with
`node test-places.js`.

`npm run migrate` adds the columns and places existing roles whose typed location is clear. Unclear
ones still appear under *All of the UK*. Every role also has a `country`, always `GB` for now.

Town data: [GeoNames](https://www.geonames.org) (CC BY 4.0). Areas:
[postcodes.io](https://postcodes.io), containing OS, Royal Mail and National Statistics data
© Crown copyright and database right (Open Government Licence v3.0).

## Phone notifications

New messages, invites, applicants and journey steps also notify the person's phone. These go
through Expo's push service, then Apple or Google, so the wording never includes names, message
text or outcomes (`jobjob-api/src/utils/push.js`). If sending fails, nothing else is affected:
the inbox is the record. The app offers notifications once, after a first application or role;
after that they are under *Account*.

They stay off, and hidden in the app, until this one-off setup is done. They never run in a
browser, in Expo Go or on a build made before the setup.

```bash
cd jobjob-app
eas login
eas init                       # creates the project ID in app.json: commit that change
```

- **iPhone:** needs a paid Apple Developer account. `eas build -p ios` offers to create the
  push key; say yes.
- **Android:** create a Firebase project with an Android app called `uk.co.jobjob.app`. Put its
  `google-services.json` in `jobjob-app/` and add
  `"googleServicesFile": "./google-services.json"` under `android` in `app.json`. Then create a
  service account key in Firebase and upload it with `eas credentials` (Android, Google Service
  Account, FCM V1). Keep that key out of git.

## Busy times

- **Remembered answers:** the job list, place counts and banners are kept in memory for 10 seconds
  and categories for 5 minutes (`jobjob-api/src/utils/cache.js`), so a crowd costs one query. A new,
  closed or removed role shows at once on the copy of the API that changed it, and within 10
  seconds on any other. After editing roles directly in the database, allow 10 seconds.
- **Too busy:** a request waits at most 5 seconds for a database connection and 8 for a query.
  With 100 already waiting, new ones are turned away at once. Either way the app shows *JOBJOB is
  busy right now* (503, `BUSY`), and the job list keeps working from its last good answer for up to
  a minute.
- **Banner views** are saved together every 5 seconds. A crash can lose the last few.
- **Settings:** `DB_POOL_MAX` is per copy of the API. Copies times that number, plus anything else
  using the database server, must stay under its `max_connections`.
- **Search** has no text index on purpose: with 60,000 roles the slowest search took 0.15 seconds,
  and an index made common words 10 to 80 times slower. Measure again before adding one.

Check it with `node test-busy.js` (no server needed).

## API reference

**Who sees contact details:** `/api/jobs` never returns an employer's email or phone; candidates
apply, then message. Candidate search only covers CVs whose owner switched on *Let employers find
my CV* (`cvs.is_searchable`, off by default) and never returns their email or phone. An employer
gets an applicant's phone number when they accept a phone interview, and their phone and email when
hired. Until then, after *Not selected*, or if the candidate blocks them, the API sends `null`, so
the CV download leaves them out too. The rule is `EMAIL` and `PHONE` in
`jobjob-api/src/routes/employer.js`.


| Method | Endpoint | Who | Purpose |
|---|---|---|---|
| POST | `/api/auth/register` | public | Create a candidate or employer |
| POST | `/api/auth/google` | public | Google sign-in — candidates only |
| POST | `/api/auth/apple` | public | Apple sign-in — candidates only |
| GET | `/api/auth/providers` | public | Which social buttons the app should show |
| POST | `/api/auth/login` | public | Sign in |
| GET | `/api/auth/me` | any | Refresh the cached user on app boot |
| DELETE | `/api/auth/account` | any | Permanent delete, cascades all data |
| GET | `/api/categories` | public | Job categories |
| GET | `/api/jobs` | public | Active roles; `category_id`, `search`, `nation`, `region`, `town`, `remote=1`, `limit`, `offset` |
| GET | `/api/places?q=` | public | UK towns matching what was typed |
| GET | `/api/places/jobs` | public | Live role counts by nation, area and town |
| GET | `/api/jobs/:id` | public | One role |
| POST | `/api/jobs` | employer | Publish a role with a `place_id` or `remote: true` (402 when a listing must be bought) |
| POST | `/api/jobs/:jobId/apply` | candidate | Apply (400 `NO_CV`, 409 duplicate) |
| GET / POST | `/api/cv` | candidate | Read / upsert the structured CV |
| GET | `/api/employer/jobs` | employer | Own roles, cap and applicant counts |
| PATCH | `/api/employer/jobs/:id/status` | employer | Open or close a role |
| DELETE | `/api/employer/jobs/:id` | employer | Remove a role |
| GET | `/api/messages` | candidate, employer | Own conversations, newest first |
| GET | `/api/messages/badges` | candidate, employer | Unread messages and new applicants |
| GET / POST | `/api/messages/:applicationId` | the two people in it | Read (marks as read) / send |
| POST | `/api/auth/forgot-password` | public | Ask an admin for a reset code |
| POST | `/api/auth/reset-password` | public | Set a new password with that code |
| GET | `/api/employer/candidates` | employer | Search CVs whose owners opted in |
| GET | `/api/employer/candidates/:id` | employer | One CV, plus own live roles to invite them to |
| POST | `/api/employer/candidates/:id/invites` | employer | Invite to a role, once per role |
| GET | `/api/invites` | candidate | Open invites (marks as seen) |
| POST | `/api/invites/:id/dismiss` | candidate | Not interested |
| GET | `/api/blocks` | candidate, employer | People you have blocked |
| POST | `/api/blocks` | candidate, employer | Block the other person in a conversation (`application_id`) |
| DELETE | `/api/blocks/:userId` | candidate, employer | Unblock |
| POST | `/api/reports` | candidate, employer | Report a person (`application_id`) or a listing (`job_id`) with a `reason` and `note` (409 while one is open) |
| POST | `/api/push-tokens` | candidate, employer | Notify this phone |
| DELETE | `/api/push-tokens` | the phone itself | Stop notifying it |
| GET | `/api/employer/submit-box` | employer | Applicants with full CVs |
| GET | `/api/employer/applications/:id` | employer | One applicant with their CV (marks as reviewed) |
| PATCH | `/api/employer/applications/:id/status` | employer | reviewed/shortlisted/hired/rejected; tells the candidate |
| POST | `/api/employer/applications/:id/interviews` | employer | Invite to interview, or change the time |
| POST | `/api/interviews/:id/reply` | candidate | accepted/new_time/declined |
| GET | `/api/ads/active?audience=` | public | Live banners (counts an impression) |
| POST | `/api/ads/:id/click` | public | Counts a click |
| GET/POST/PATCH/DELETE | `/api/admin/sponsorships` | admin secret | Manage campaigns |
| GET | `/api/admin/stats` | admin secret | Platform totals |

Admin routes accept the secret as an `X-Admin-Secret` header, `?admin_secret=` or a body field.
