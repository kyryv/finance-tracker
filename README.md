# Finance Tracker

A personal finance tracker for PC and phone: spending and income in several currencies. Plain HTML, CSS and JavaScript in `docs/`, no build step. Data is kept in Cloud Firestore under the person's own Google account and works offline.

## Run and test

```
node tools/serve.mjs     # then open http://localhost:5180/?demo (invented data, nothing is saved)
npm test                 # or: node --test tests/*.test.mjs
```

## Import

Menu → Import a file reads two kinds of `.json` files:

- the backup of the [old app](https://github.com/kyryv/finance_tracking) (`version: 1`), with all amounts in CZK
- the backup of this app (`version: 2`): `{ app: "finance-tracker", version: 2, entries, categories, balances }`; the items are described in `docs/js/model.js`

The app shows what will be added before it saves. Importing a file again adds only what is new, and an import never deletes anything.

## Connect a Firebase project

1. [Firebase console](https://console.firebase.google.com/) → Create a project. Analytics is not needed.
2. Authentication → Get started → Google → Enable. Then Settings → Authorized domains → add the address of the site, such as `name.github.io`.
3. Firestore Database → Create database, in production mode, in a European location.
4. Firestore → Rules: paste `firestore.rules` and publish.
5. Firestore → Data: start a collection `allowed`. Add one document whose ID is your Google email address in lowercase. It can have any field, for example `ok: true`.
6. Project settings → Your apps → Web: register an app and copy its `firebaseConfig` values into `docs/firebase-config.js`. They are not secret.

Never commit backup files: they are personal data. `.gitignore` leaves out `finance-backup-*.json`.

The fonts are Sofia Sans and Commissioner, under the SIL Open Font License (`docs/fonts/`).
