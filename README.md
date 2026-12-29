# Finance Tracker

A personal finance tracker for PC and phone: spending and income in several currencies. Plain HTML, CSS and JavaScript in `docs/`, no build step. Data is kept in Cloud Firestore under the person's own Google account and works offline. It shares the Firebase project of the old app, with its own space: `tracker/{person}/`.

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

## Firebase

`docs/firebase-config.js` points to the project of the old app. `firestore.rules` contains the rules of both apps, because a project has only one set. After a change: [Firebase console](https://console.firebase.google.com/) → the project → Firestore Database → Rules → replace everything with the file → Publish.

Never commit backup files: they are personal data. `.gitignore` leaves out `finance-backup-*.json`.

The fonts are Sofia Sans and Commissioner, under the SIL Open Font License (`docs/fonts/`).
