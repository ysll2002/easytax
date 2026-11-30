# MTD Buddy app: release checklist

Native iOS and Android app built with Expo (React Native), in `mobile/`. It talks only to our server through `/api/mobile/v1/*` (`app/api/mobile/v1`), which reuses the website's route handlers via `lib/mobile-session.ts`.

## What v1 does

- Email and password sign-in and sign-up (individual accounts only).
- Home: next quarterly deadline, HMRC connection, this tax year's quarters.
- Records: list by quarter, sort into business income, business expense or personal, add, delete, and import a bank CSV (same parser as the website).
- Quarterly update: totals from records, year-to-date figures, then send to HMRC.
- Sent to HMRC: filings with HMRC's reference.
- Account: NI number, privacy, terms, support, sign out, delete account.

Not in v1: Google sign-in, VAT returns, property income, year-end, push notifications, agent accounts.

## Before anything reaches HMRC production from the app

1. **HMRC (SDST)** must confirm we may use connection method `MOBILE_APP_VIA_SERVER` on production application `50b9bae2-5fa2-4145-a932-cb087495a255`. The email draft asking this is in Gmail (subject "MTD Buddy - adding native iOS and Android apps").
2. Test the mobile header set against HMRC's Test Fraud Prevention Headers API in the sandbox.
3. Only then set `MOBILE_HMRC_ENABLED=1` in Vercel production. Until then the app's HMRC routes return `hmrc_from_app_not_enabled` in production, and the app tells users to connect and send on mtdbuddy.com. Records work either way.

Known gap: `Gov-Client-Public-Port` is not sent from the app (see the SDST email, question 2).

## Server settings (Vercel)

| Variable | Needed | Notes |
|---|---|---|
| `MOBILE_TOKEN_SECRET` | Recommended | Signs app tokens. Falls back to `AUTH_SECRET`. Changing it signs every app user out. |
| `MOBILE_HMRC_ENABLED` | Only after SDST agrees | `1` allows HMRC calls from the app in production. Sandbox is always allowed. |

## Accounts the owner must create

| | Apple | Google Play |
|---|---|---|
| Programme | Apple Developer Program, **Organization** (Finance Panda Limited). Apple expects finance and tax apps to come from a company | Play Console, **Organisation** account |
| Needs | D-U-N-S number for Finance Panda Limited, company website, a work email on mtdbuddy.com | Same D-U-N-S number |
| Cost | $99 a year | $25 once |
| Also | App Store Connect app record, bundle ID `com.mtdbuddy.app` | App with package `com.mtdbuddy.app` |

Also an Expo account (free) for cloud builds and store submission (`eas build`, `eas submit`), because this Mac has no Android Studio.

## Store listing

- **Name**: MTD Buddy: MTD tax returns (or "MTD Buddy" if taken)
- **Subtitle (iOS, 30 chars)**: Free MTD quarterly updates
- **Short description (Play, 80 chars)**: Free Making Tax Digital quarterly updates for UK sole traders. HMRC recognised.
- **Category**: Finance
- **Wording rules** (same as the website): say "HMRC recognised" only. Never "approved", "accredited", "certified" or "official", and no HMRC logo or crown in screenshots or the icon. Don't claim year-end, property income or bank connection.
- **Privacy policy**: https://mtdbuddy.com/privacy
- **Support**: https://mtdbuddy.com and support@mtdbuddy.com
- **Account deletion URL (Play requirement)**: a web page where people can ask for deletion without the app. Not built yet: add `/delete-account` on the website before submitting to Play.

### Privacy labels (App Store) and Data safety (Play)

Collected and linked to the user, not used for tracking, not sold:

- Contact info: name, email address.
- Financial info: income and expense records, National Insurance number (sent to HMRC).
- Identifiers: device ID (a random UUID, required by HMRC's fraud prevention rules).
- Diagnostics/device data: OS, device model, screen size, IP addresses (sent to HMRC with each submission, as HMRC requires).

Encrypted in transit: yes. Deletion: in app (Account → Delete account) and by email.

## Building

```bash
cd mobile
npm install
npx tsc --noEmit
npx expo run:ios                 # local simulator build (Xcode)
npx eas-cli@latest build --platform all --profile production   # cloud builds, needs Expo account
npx eas-cli@latest submit --platform ios                         # needs Apple account
```

To test against a local server: `EXPO_PUBLIC_API_BASE=http://<mac-ip>:3000 npx expo start`.

`patches/expo-modules-jsi+58.0.24.patch` (applied by `patch-package` on `npm install`) compiles Expo's JSI module in Swift 5 language mode, working around an Xcode 26.3 build error ("sending 'slot' risks causing data races"). Delete the patch when Expo ships a fixed `expo-modules-jsi`.

## Before public release (owner says go)

1. TestFlight and Play internal testing with real accounts.
2. Screenshots (6.7" and 6.5" iPhone, Play phone), with sample data only.
3. App Review notes: a demo account with sample records, and a note that HMRC sign-in needs a real Government Gateway account, so reviewers can't send a live update.
4. Submit for review only when the owner says so.
