# Aletsch Live for iPhone

A small iPhone app that opens the Aletsch Live web app
(https://mauritsreijnen97.github.io/Apps/aletsch-live/) full screen. Every change to the
web app shows up in the iPhone app at once, with no new build.

## Getting it onto TestFlight

1. Join the Apple Developer Program (developer.apple.com, 99 USD a year).
2. In the developer portal, under Identifiers, register the App ID
   `com.mauritsreijnen.aletschlive`.
3. In App Store Connect, under Apps, add a new iOS app named "Aletsch Live" with that bundle ID.
4. In App Store Connect, under Users and Access, Integrations, App Store Connect API,
   create a key with the Admin role and download the .p8 file (it can be downloaded once).
5. In this GitHub repo, under Settings, Secrets and variables, Actions, add these
   repository secrets:
   - `ASC_KEY_ID`: the key's Key ID
   - `ASC_ISSUER_ID`: the Issuer ID shown above the keys list
   - `ASC_KEY_P8`: the whole text of the .p8 file, including the BEGIN and END lines
   - `APPLE_TEAM_ID`: your Team ID, from developer.apple.com, Account, Membership details
6. Under Actions, open "Aletsch Live to TestFlight" and press Run workflow.
   After about 15 minutes the build appears in App Store Connect, TestFlight.

## Notes

- Lift alerts (push notifications) don't work inside the iPhone app, because iOS only
  allows web push for web apps added to the Home Screen from Safari.
- Apple may reject a public App Store release of an app that only shows a website;
  TestFlight for yourself and your family has no review for internal testers.
