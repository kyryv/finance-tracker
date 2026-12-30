# Finance Tracker

Live: https://kyryv.github.io/finance-tracker/ ([demo](https://kyryv.github.io/finance-tracker/?demo) with invented data)

A personal finance tracker for PC and phone: spending and income in several currencies. Plain HTML, CSS and JavaScript in `docs/`, no build step. Data is kept in Cloud Firestore under the person's own Google account and works offline. It shares the Firebase project of the old app, with its own space: `tracker/{person}/`.

## Run and test

```
node tools/serve.mjs     # then open http://localhost:5180/?demo (invented data, nothing is saved)
npm test                 # or: node --test tests/*.test.mjs
```

## Exchange rates

Daily rates come from [Frankfurter](https://frankfurter.dev/) (central banks, no key). Each entry is converted with the rate of its own day; only the original amount is stored. The app asks for currency codes and whole years, never for anything about the entries, and keeps the rates on the device.

Monthly consumer prices come from the [International Monetary Fund](https://data.imf.org/) (no key), only when “Value over time” is open. The app asks for a country and a year.

## Import

Menu → Import a file reads a card statement from PrivatBank (Excel, `.xlsx`, from Privat24), an account statement from MONETA Money Bank (PDF), an invoice from Alza (PDF) and two kinds of `.json` files:

- the backup of the [old app](https://github.com/kyryv/finance_tracking) (`version: 1`), with all amounts in CZK
- the backup of this app (`version: 2`): `{ app: "finance-tracker", version: 2, entries, categories, balances, boxes, moves, rules, currencies }`; the items are described in `docs/js/model.js`

Several files can be chosen at once. Statements and invoices are shown together in one window; a backup gets its own window. The app shows what will be added before it saves. Importing a file again adds only what is new, and an import never deletes anything.

A statement is read on the device (`docs/js/xlsx.js`, `docs/js/pdf.js`, `docs/js/statement.js`, `docs/js/moneta.js`) and never uploaded; only the entries you add are saved. Every payment gets a category or is left out. “Always like this” saves the choice for that name, in `rules`; Menu → Automatic choices removes it. `tests/tools/make-xlsx.mjs`, `moneta-page.mjs` and `alza-page.mjs` make files with invented data.

In a PDF, text that is covered in the picture of the page (a drawn mark, a black or white box) is thrown away, although it is still inside the file. From MONETA only the table of payments, its totals and the currency are used. The app compares its result with the totals the bank printed. PDFs are read with [PDF.js](https://github.com/mozilla/pdf.js) (Apache 2.0, `docs/vendor/pdfjs/`), which is loaded only when it is needed.

An Alza invoice (`docs/js/alza.js`) becomes one entry per product. Discounts and rounding are shared between the products, so the sum is what was paid. If the bank payment of the order is already there, the products replace it; if the invoice came first, the payment is left out of the statement. The buyer's details are not used.

## Firebase

`docs/firebase-config.js` points to the project of the old app. `firestore.rules` contains the rules of both apps, because a project has only one set. After a change: [Firebase console](https://console.firebase.google.com/) → the project → Firestore Database → Rules → replace everything with the file → Publish.

Never commit backup files or bank statements: they are personal data. `.gitignore` leaves out `finance-backup-*.json`, Excel files and PDFs.

The fonts are Sofia Sans and Commissioner, under the SIL Open Font License (`docs/fonts/`).
