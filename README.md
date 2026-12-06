# JOBJOB

Free job board for candidates and employers, funded by paid top-region sponsorships.

- **`jobjob-api/`** — Node.js + Express REST API on PostgreSQL, plus a password-protected
  web console for selling and scheduling sponsor banners.
- **`jobjob-app/`** — React Native (Expo) app for iOS and Android.

**Stack:** Node 18+ / Express 4 / PostgreSQL 16 · Expo SDK 58 (React Native 0.88, React 19).
The app runs on iOS, Android **and in the browser** via react-native-web.

Nobody pays to use JOBJOB. Candidates build one CV and apply to anything; employers keep
two roles live at a time for free. Revenue comes from sponsorship banners pinned above the
candidate feed and the employer Submit Box.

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
campaigns and an audit log. Create the first admin with:

```bash
cd jobjob-api
ADMIN_EMAIL=you@example.com ADMIN_PASSWORD='a-strong-password' ADMIN_NAME='Your Name' npm run create-admin
```

Further admins can be added from the console itself. Verify it with
`bash test-admin.sh` (38 checks).

## API reference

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
| GET | `/api/jobs` | public | Active roles; `category_id`, `search`, `limit`, `offset` |
| GET | `/api/jobs/:id` | public | One role |
| POST | `/api/jobs` | employer | Publish a role (403 at the cap) |
| POST | `/api/jobs/:jobId/apply` | candidate | Apply (400 `NO_CV`, 409 duplicate) |
| GET / POST | `/api/cv` | candidate | Read / upsert the structured CV |
| GET | `/api/employer/jobs` | employer | Own roles, cap and applicant counts |
| PATCH | `/api/employer/jobs/:id/status` | employer | Open or close a role |
| DELETE | `/api/employer/jobs/:id` | employer | Remove a role |
| GET | `/api/employer/submit-box` | employer | Applicants with full CVs |
| PATCH | `/api/employer/applications/:id/status` | employer | pending/reviewed/shortlisted/rejected |
| GET | `/api/ads/active?audience=` | public | Live banners (counts an impression) |
| POST | `/api/ads/:id/click` | public | Counts a click |
| GET/POST/PATCH/DELETE | `/api/admin/sponsorships` | admin secret | Manage campaigns |
| GET | `/api/admin/stats` | admin secret | Platform totals |

Admin routes accept the secret as an `X-Admin-Secret` header, `?admin_secret=` or a body field.
