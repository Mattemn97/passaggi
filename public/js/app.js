// Avvio dell'app: autenticazione, profilo, aspetto e navigazione a hash (#/saldi, #/admin, ...).
import { createApp, reactive, ref, computed, provide, inject } from 'https://unpkg.com/vue@3.5.13/dist/vue.esm-browser.prod.js';
import {
  auth, onAuthStateChanged, signInWithPopup, GoogleAuthProvider, signInWithEmailAndPassword,
  createUserWithEmailAndPassword, sendPasswordResetEmail, signOut, updateProfile,
} from './firebase.js';
import { watchProfile, updateMyProfile, setFavoriteRoutes, listUsers, getSettings } from './services/users.js';
import { watchRides, watchSettlements } from './services/rides.js';
import { messaggio } from './util.js';
import { ACCENTI, TEMI, leggiAspetto, applicaAspetto, aggiornaColoreBarra } from './tema.js';
import { routeList } from './core/tratte.js';
import { formatEuro } from './core/saldi.js';
import { Viaggi, NuovoViaggio, QrViaggio, Scansiona, Join } from './views/viaggi.js';
import { Statistiche, Saldi } from './views/personale.js';
import { Admin } from './views/admin.js';
import { InvitoRichiesto, codiceDalLink } from './views/inviti.js';

// Icone (tracciati SVG 24x24) per la navigazione
const ICONE = {
  auto: 'M5 17h14M6.5 17l1.6-5.2A2 2 0 0 1 10 10.4h4a2 2 0 0 1 1.9 1.4L17.5 17M7 17v2M17 17v2M8 14h.01M16 14h.01',
  saldi: 'M4 7h16v10H4zM4 10h16M8 14h3',
  grafico: 'M5 19V11M12 19V5M19 19v-6',
  utente: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 20a8 8 0 0 1 16 0',
  admin: 'M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6z',
};
const Icona = {
  props: ['nome'],
  template: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path :d="d"/></svg>`,
  setup: (p) => ({ d: ICONE[p.nome] }),
};

const Login = {
  template: `
    <div class="card narrow" style="margin-top:2rem">
      <h1>Benvenuto in Passaggi</h1>
      <p class="muted">I passaggi in auto tra colleghi, senza fogli di calcolo: check-in con QR e conti che tornano da soli.</p>
      <div class="actions"><button @click="google">Accedi con Google</button></div>
      <p class="muted" style="text-align:center;margin-top:1.25rem">oppure con email</p>
      <label>Nome e cognome (solo per registrarti)</label><input v-model="name" autocomplete="name">
      <div class="fields">
        <div><label>Email</label><input v-model="email" type="email" autocomplete="email"></div>
        <div><label>Password</label><input v-model="password" type="password" autocomplete="current-password"></div>
      </div>
      <div class="actions">
        <button @click="login">Entra</button>
        <button class="secondary" @click="register">Registrati</button>
        <button class="ghost" @click="reset">Password dimenticata?</button>
      </div>
      <p v-if="err" class="error">{{ err }}</p>
      <p v-if="info" class="ok">{{ info }}</p>
    </div>`,
  setup() {
    const s = reactive({ name: '', email: '', password: '', err: '', info: '' });
    const run = async (fn) => { s.err = ''; s.info = ''; try { await fn(); } catch (e) { s.err = messaggio(e); } };
    return {
      ...toRefsLite(s),
      google: () => run(() => signInWithPopup(auth, new GoogleAuthProvider())),
      login: () => run(() => signInWithEmailAndPassword(auth, s.email, s.password)),
      register: () => run(async () => {
        if (!s.name.trim()) throw new Error('Inserisci nome e cognome.');
        const cred = await createUserWithEmailAndPassword(auth, s.email, s.password);
        await updateProfile(cred.user, { displayName: s.name.trim() });
      }),
      reset: () => run(async () => {
        if (!s.email) throw new Error('Scrivi prima la tua email.');
        await sendPasswordResetEmail(auth, s.email);
        s.info = 'Email di recupero inviata.';
      }),
    };
  },
};

const Profilo = {
  props: ['profile'],
  template: `
    <div class="page-head"><h1>Profilo</h1></div>
    <div class="grid cols">
      <div class="card">
        <h2>I miei dati</h2>
        <p class="muted">{{ profile.email }} <span class="pill accent" v-if="profile.role === 'admin'">admin</span></p>
        <label>Nome e cognome</label><input v-model="f.name">
        <label>Username PayPal.me</label><input v-model="f.paypalMeUsername" placeholder="es. mariorossi">
        <small>Serve per ricevere i pagamenti con un clic: paypal.me/<strong>{{ f.paypalMeUsername || 'username' }}</strong></small>
        <div class="fields">
          <div><label>Telefono (opzionale)</label><input v-model="f.phone" type="tel"></div>
          <div><label>IBAN (opzionale)</label><input v-model="f.iban"></div>
        </div>
        <div class="actions"><button @click="save">Salva</button></div>
        <p v-if="msg" :class="ok ? 'ok' : 'error'">{{ msg }}</p>
      </div>
      <div class="card">
        <h2>Aspetto</h2>
        <label>Tema</label>
        <div class="segmented" role="group" aria-label="Tema">
          <button v-for="t in temi" :key="t.id" :class="{ on: aspetto.tema === t.id }" @click="aspetto.tema = t.id; applica()">{{ t.nome }}</button>
        </div>
        <label>Colore</label>
        <div class="swatches">
          <button v-for="a in accenti" :key="a.id" class="swatch" :class="{ on: aspetto.accento === a.id }"
            :style="{ background: a.colore }" :title="a.nome" :aria-label="a.nome" @click="aspetto.accento = a.id; applica()"></button>
        </div>
        <small style="display:block;margin-top:.75rem">Vale per questo dispositivo.</small>
      </div>
      <div class="card">
        <h2>Tratte preferite</h2>
        <p class="muted">Le tratte scelte compaiono in cima quando crei un viaggio, e la prima è già selezionata.</p>
        <p v-if="!tratte.length" class="muted">Nessuna tratta disponibile.</p>
        <label class="check list-row" v-for="t in tratte" :key="t.id" style="margin:0">
          <input type="checkbox" :checked="preferite.includes(t.id)" @change="preferita(t.id, $event.target.checked)">
          <span class="grow">{{ t.name }}</span><span class="muted">{{ euro(t.costCents) }} euro</span>
        </label>
        <p v-if="errPref" class="error">{{ errPref }}</p>
      </div>
    </div>`,
  setup(props) {
    const p = props.profile;
    const f = reactive({ name: p.name, paypalMeUsername: p.paypalMeUsername ?? '', phone: p.phone ?? '', iban: p.iban ?? '' });
    const msg = ref(''); const ok = ref(false);
    const save = async () => {
      try {
        await updateMyProfile(p.id, { ...f, name: f.name.trim().slice(0, 80), paypalMeUsername: f.paypalMeUsername.trim().replace(/^.*paypal\.me\//i, '') });
        ok.value = true; msg.value = 'Salvato.';
      } catch (e) { ok.value = false; msg.value = messaggio(e); }
    };
    const aspetto = reactive(leggiAspetto());
    const ctx = inject('ctx'); const errPref = ref('');
    const tratte = computed(() => routeList(ctx.settings.routes).filter((t) => t.active !== false));
    const preferite = computed(() => ctx.me?.favoriteRoutes ?? []);
    const preferita = async (id, si) => {
      errPref.value = '';
      const nuove = si ? [...preferite.value.filter((x) => x !== id), id] : preferite.value.filter((x) => x !== id);
      try { await setFavoriteRoutes(p.id, nuove); } catch (e) { errPref.value = messaggio(e); }
    };
    return { tratte, preferite, preferita, errPref, euro: formatEuro, f, msg, ok, save, aspetto, temi: TEMI, accenti: ACCENTI, applica: () => applicaAspetto(aspetto) };
  },
};

/** Converte un reactive in ref singoli per v-model nei template. */
function toRefsLite(obj) {
  return Object.fromEntries(Object.keys(obj).map((k) => [k, computed({ get: () => obj[k], set: (v) => { obj[k] = v; } })]));
}

const App = {
  components: { Icona, Login, InvitoRichiesto, Profilo, Admin, Viaggi, NuovoViaggio, QrViaggio, Scansiona, Join, Statistiche, Saldi },
  template: `
    <header class="topbar" :class="{ scrolled }">
      <div class="topbar-in">
        <a class="brand" href="#/">
          <span class="brand-mark"><Icona nome="auto" style="width:22px;height:22px" /></span>
          <span>Passaggi<small class="muted">tra colleghi</small></span>
        </a>
        <nav class="nav" v-if="ready">
          <a v-for="v in voci" :key="v.id" :href="'#/' + v.id" :class="{ on: sezione === v.id }" :aria-current="sezione === v.id ? 'page' : null">
            <Icona :nome="v.icona" />{{ v.nome }}
          </a>
        </nav>
        <button v-if="user" class="ghost" @click="logout">Esci</button>
      </div>
    </header>
    <main v-if="loading"><p class="muted">Caricamento...</p></main>
    <main v-else-if="!user"><Login /></main>
    <main v-else-if="senzaProfilo"><InvitoRichiesto /></main>
    <main v-else-if="profile && profile.disabled"><div class="card narrow error">Account bloccato. Contatta un amministratore.</div></main>
    <main v-else-if="ready">
      <p v-if="err" class="error">{{ err }}</p>
      <NuovoViaggio v-if="page === 'nuovo'" />
      <QrViaggio v-else-if="page === 'qr'" :ride-id="parts[1]" :key="parts[1]" />
      <Scansiona v-else-if="page === 'scansiona'" />
      <Join v-else-if="page === 'join'" :ride-id="parts[1]" :token="parts[2]" />
      <Saldi v-else-if="page === 'saldi'" />
      <Statistiche v-else-if="page === 'statistiche'" />
      <Profilo v-else-if="page === 'profilo'" :profile="profile" :key="profile.id" />
      <Admin v-else-if="page === 'admin' && profile.role === 'admin'" />
      <Viaggi v-else />
    </main>
    <main v-else><p class="muted">{{ err || 'Caricamento dati...' }}</p></main>`,
  setup() {
    const user = ref(null); const profile = ref(null); const loading = ref(true); const err = ref('');
    const senzaProfilo = ref(false);
    codiceDalLink();
    const ctx = reactive({ me: null, rides: [], settlements: [], users: [], usersById: {}, settings: { routes: {} }, reloadUsers: null });
    provide('ctx', ctx);
    const loaded = reactive({ rides: false, settlements: false, base: false });
    const ready = computed(() => profile.value && !profile.value.disabled && loaded.rides && loaded.settlements && loaded.base);

    // Top app bar: cambia superficie quando il contenuto scorre sotto di essa
    const scrolled = ref(false);
    window.addEventListener('scroll', () => { scrolled.value = window.scrollY > 0; }, { passive: true });
    aggiornaColoreBarra();

    const hash = ref(location.hash.slice(2));
    window.addEventListener('hashchange', () => { hash.value = location.hash.slice(2); window.scrollTo(0, 0); });
    const parts = computed(() => hash.value.split('/'));
    const page = computed(() => parts.value[0]);
    // Le pagine dei viaggi (nuovo, qr, scansiona, join) evidenziano la voce Viaggi
    const sezione = computed(() => (['saldi', 'statistiche', 'profilo', 'admin'].includes(page.value) ? page.value : ''));
    const voci = computed(() => [
      { id: '', nome: 'Viaggi', icona: 'auto' },
      { id: 'saldi', nome: 'Saldi', icona: 'saldi' },
      { id: 'statistiche', nome: 'Statistiche', icona: 'grafico' },
      { id: 'profilo', nome: 'Profilo', icona: 'utente' },
      ...(profile.value?.role === 'admin' ? [{ id: 'admin', nome: 'Admin', icona: 'admin' }] : []),
    ]);

    const reloadUsers = async () => {
      ctx.users = await listUsers();
      ctx.usersById = Object.fromEntries(ctx.users.map((u) => [u.id, u]));
    };
    ctx.reloadUsers = reloadUsers;

    let stops = [];
    const stopAll = () => { stops.forEach((f) => f()); stops = []; };
    const fail = (e) => { err.value = messaggio(e); };
    // Avvia gli ascolti solo con profilo attivo: le regole negano la lettura agli utenti bloccati
    const startData = async () => {
      if (stops.length > 1) return;
      stops.push(watchRides((r) => { ctx.rides = r; loaded.rides = true; }, fail));
      stops.push(watchSettlements((s) => { ctx.settlements = s; loaded.settlements = true; }, fail));
      try {
        await reloadUsers();
        ctx.settings = await getSettings();
        loaded.base = true;
      } catch (e) { fail(e); }
    };

    onAuthStateChanged(auth, async (u) => {
      stopAll(); profile.value = null; user.value = u; senzaProfilo.value = false; loading.value = true;
      Object.assign(loaded, { rides: false, settlements: false, base: false });
      if (u) {
        // Senza profilo serve un invito; il profilo nasce dalla schermata d'invito
        stops.push(watchProfile(u.uid, (p) => {
          profile.value = p; ctx.me = p; senzaProfilo.value = !p; loading.value = false;
          if (p && !p.disabled) startData();
        }));
      } else loading.value = false;
    });
    return { scrolled, user, profile, loading, ready, err, senzaProfilo, page, parts, sezione, voci, logout: () => signOut(auth) };
  },
};

createApp(App).mount('#app');
