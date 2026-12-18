# Passaggi

## Stack

- JavaScript ESM, Vue 3 da CDN, nessuna build: il sito è `public/` così com'è.
- Firebase piano Spark (Auth, Firestore, Hosting). Niente Cloud Functions, niente piano Blaze.
- `firebase-tools` solo via `npx --yes firebase-tools@15.34`, mai installato globalmente. Niente Java, niente emulatori.

## Commands

```bash
npm run setup    # configurazione guidata + primo deploy
npm run deploy   # test + deploy di regole, indici e hosting
npm test         # node --test su core e script
```

## Rules

- Niente GitHub Actions: tutto si pubblica dal PC con `npm run deploy`.
- `public/js/core/` è logica pura (niente Firebase, niente DOM), testata in `tests/`.
- Denaro sempre in centesimi interi. Solo tariffe fisse per tratta (`settings/global.routes`), niente calcoli a km; il costo si divide sempre tra autista e passeggeri.
- Colori solo tramite le variabili CSS di `public/css/app.css` (tema in `data-theme`, accento in `data-accent`, gestiti da `public/js/tema.js`).
- Ogni scrittura nuova su Firestore va permessa esplicitamente in `firestore.rules`: è l'unica barriera, perché la logica gira nel client.
- Ruoli in `users/{uid}.role`; il primo admin si imposta a mano dalla console, poi dalla sezione Admin.
- Check-in passeggero: token in `rides/{id}/private/join` (leggibile solo da autista e admin), il passeggero scrive `rides/{id}/joins/{uid}` con il token nello stesso batch in cui si aggiunge a `passengers`.
- Testi in italiano, codice commentato in italiano, niente emoji.
- `public/js/firebase-config.js` e `.firebaserc` sono generati e fuori da git.
