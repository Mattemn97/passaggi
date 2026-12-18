# Passaggi

Web app mobile-first per il carpooling tra colleghi: l'autista crea il viaggio e mostra un QR, i passeggeri lo scansionano, il costo della tratta (tariffa fissa decisa dagli admin) si divide in parti uguali tra autista e passeggeri e i saldi si compensano con il minimo numero di pagamenti (PayPal.me, zero commissioni).

**Demo live:** https://passaggi-trentini.web.app

Gira tutto su Firebase **piano Spark gratuito**: Authentication, Firestore e Hosting. Niente Cloud Functions: i calcoli avvengono nel browser e le `firestore.rules` impediscono le scritture non permesse.

## Funzionalità

- **Tratte fisse:** nella scheda Admin > Tratte gli admin creano, modificano, disattivano ed eliminano le tratte, ognuna con nome, partenza, arrivo, km, tariffa fissa e note. Chi guida sceglie la tratta da un elenco: niente conti a mano.
- **Viaggi con QR:** l'autista sceglie una tratta fissa o inserisce i km, vede il costo e mostra un QR valido 4 ore. Il passeggero lo scansiona dall'app o con la fotocamera del telefono.
- **Controlli anti-errore:** niente check-in sul proprio viaggio, niente doppioni, niente QR scaduti o viaggi chiusi. Lo garantiscono le regole di Firestore, non solo l'interfaccia.
- **Saldi:** costo diviso in parti uguali tra autista e passeggeri, saldo netto e pagamenti suggeriti con il minimo numero di trasferimenti.
- **Pagamenti a zero commissioni:** pulsante PayPal.me con importo precompilato; chi paga segna "Ho pagato", chi riceve conferma.
- **Statistiche:** totale, mese corrente o intervallo a scelta; viaggi e km da autista e da passeggero, con grafico mensile.
- **Solo su invito:** per entrare serve un link o un codice d'invito creato da un admin, valido 24 ore; senza invito non si vede nulla, nemmeno dopo il login.
- **Ritorno con un tocco:** dall'andata l'autista crea il ritorno con gli stessi passeggeri e lo stesso costo; ogni tratta si definisce una volta sola.
- **Tratte preferite:** si scelgono in Profilo e compaiono in cima quando si crea un viaggio; con molte tratte compare la ricerca.
- **Classifica e CO2:** in Statistiche il riepilogo del gruppo, la classifica degli autisti e la CO2 risparmiata.
- **Solleciti:** chi deve ricevere soldi manda un promemoria WhatsApp già scritto, con il link PayPal.
- **App sul telefono:** il sito si installa sulla schermata Home (PWA).
- **Sondaggio serale:** in Admin > Sondaggio l'admin sceglie tratte e orari fissi (più "Altro orario") per il giorno lavorativo successivo e ottiene il messaggio WhatsApp e le voci del sondaggio da incollare.
- **Aspetto:** tema chiaro, scuro o automatico e sei colori d'accento; layout pensato per il telefono che si allarga su PC.
- **Admin:** ruoli e blocco utenti, modifica di qualsiasi viaggio con registro delle modifiche, gestione pagamenti e tratte, export CSV con separatore `;`.

## Requisiti

- Node.js 20 o superiore (con npm)
- Un account Google

Non serve installare altro: `firebase-tools` viene lanciato con `npx`.

## Installazione e pubblicazione

```bash
git clone https://github.com/Mattemn97/passaggi.git
cd passaggi
npm run setup
```

Lo script:

1. controlla Node e il login a Firebase (se manca apre il browser);
2. crea un nuovo progetto Firebase o ne collega uno esistente (`npm run setup -- --project <id>`);
3. crea il database Firestore (regione `eur3`, modificabile con `--location`);
4. crea la web app e genera `public/js/firebase-config.js` (escluso da git);
5. ti chiede di abilitare in console gli accessi **Google** ed **Email/Password**;
6. pubblica regole, indici e sito su `https://<id>.web.app`.

Per le modifiche successive basta `npm run deploy`.

## Primo amministratore

1. Entra nel sito una volta (con Google o registrandoti con email). Il primo accesso chiede un invito: per il primo admin non serve, ci pensa il comando del punto 2.
2. Dal PC lancia `npm run admin -- tua@email.it`.
3. Ricarica il sito: compare la sezione **Admin**, da cui gestisci ruoli e blocchi degli altri utenti, tratte, viaggi ed export.

## Comandi

| Comando | Cosa fa |
|---|---|
| `npm run setup` | Configurazione guidata e primo deploy |
| `npm run admin -- <email>` | Rende admin un utente già registrato |
| `npm run deploy` | Test e deploy di regole, indici e sito |
| `npm run dev` | Sito in locale su http://localhost:5000 (usa il progetto reale) |
| `npm test` | Test della logica di calcolo e dello script |

## Struttura

```
public/            sito statico (Vue 3 da CDN, niente build)
  js/core/         logica pura: costi, saldi, Minimum Cash Flow, statistiche, CSV
  js/services/     accesso a Firestore
scripts/           setup e deploy locale
firestore.rules    sicurezza: ruoli, check-in con token, pagamenti
tests/             test con node --test
```

## Licenza

MIT
