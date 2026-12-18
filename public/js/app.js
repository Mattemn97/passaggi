// Avvio dell'app: autenticazione, profilo e navigazione a hash (#/profilo, #/admin).
import { createApp, reactive, ref, computed, provide } from 'https://unpkg.com/vue@3.5.13/dist/vue.esm-browser.prod.js';
import {
  auth, onAuthStateChanged, signInWithPopup, GoogleAuthProvider, signInWithEmailAndPassword,
  createUserWithEmailAndPassword, sendPasswordResetEmail, signOut, updateProfile,
} from './firebase.js';
import { ensureProfile, watchProfile, updateMyProfile, listUsers, getSettings } from './services/users.js';
import { watchRides, watchSettlements } from './services/rides.js';
import { messaggio } from './util.js';
import { Viaggi, NuovoViaggio, QrViaggio, Scansiona, Join } from './views/viaggi.js';
import { Statistiche, Saldi } from './views/personale.js';
import { Admin } from './views/admin.js';

const Login = {
  template: `
    <div class="card">
      <h2>Accedi</h2>
      <button @click="google" style="width:100%">Accedi con Google</button>
      <p class="muted" style="text-align:center">oppure con email</p>
      <label>Nome (solo per registrarti)</label><input v-model="name" autocomplete="name">
      <label>Email</label><input v-model="email" type="email" autocomplete="email">
      <label>Password</label><input v-model="password" type="password" autocomplete="current-password">
      <div class="row" style="margin-top:1rem">
        <button @click="login">Entra</button>
        <button class="secondary" @click="register">Registrati</button>
      </div>
      <p><a href="#" @click.prevent="reset">Password dimenticata?</a></p>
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
        if (!s.name.trim()) throw new Error('Inserisci il nome.');
        const cred = await createUserWithEmailAndPassword(auth, s.email, s.password);
        await updateProfile(cred.user, { displayName: s.name.trim() });
        await ensureProfile({ ...cred.user, displayName: s.name.trim() });
      }),
      reset: () => run(async () => {
        await sendPasswordResetEmail(auth, s.email);
        s.info = 'Email di recupero inviata.';
      }),
    };
  },
};

const Profilo = {
  props: ['profile'],
  template: `
    <div class="card">
      <h2>Il mio profilo</h2>
      <p class="muted">{{ profile.email }} - ruolo: {{ profile.role }}</p>
      <label>Nome</label><input v-model="f.name">
      <label>Username PayPal.me (opzionale)</label><input v-model="f.paypalMeUsername" placeholder="es. mariorossi">
      <label>Telefono (opzionale)</label><input v-model="f.phone" type="tel">
      <label>IBAN (opzionale)</label><input v-model="f.iban">
      <div class="row" style="margin-top:1rem"><button @click="save">Salva</button></div>
      <p v-if="msg" :class="ok ? 'ok' : 'error'">{{ msg }}</p>
    </div>`,
  setup(props) {
    const p = props.profile;
    const f = reactive({ name: p.name, paypalMeUsername: p.paypalMeUsername ?? '', phone: p.phone ?? '', iban: p.iban ?? '' });
    const msg = ref(''); const ok = ref(false);
    const save = async () => {
      try { await updateMyProfile(p.id, { ...f, name: f.name.trim().slice(0, 80) }); ok.value = true; msg.value = 'Salvato.'; } catch (e) { ok.value = false; msg.value = messaggio(e); }
    };
    return { f, msg, ok, save };
  },
};

/** Converte un reactive in ref singoli per v-model nei template. */
function toRefsLite(obj) {
  return Object.fromEntries(Object.keys(obj).map((k) => [k, computed({ get: () => obj[k], set: (v) => { obj[k] = v; } })]));
}

const App = {
  components: { Login, Profilo, Admin, Viaggi, NuovoViaggio, QrViaggio, Scansiona, Join, Statistiche, Saldi },
  template: `
    <header><h1>Passaggi</h1><button v-if="user" class="secondary" @click="logout">Esci</button></header>
    <main v-if="loading"><p class="muted">Caricamento...</p></main>
    <main v-else-if="!user"><Login /></main>
    <main v-else-if="profile && profile.disabled"><div class="card error">Account bloccato. Contatta un amministratore.</div></main>
    <template v-else-if="ready">
      <nav>
        <a href="#/" :class="{ on: page === '' }">Viaggi</a>
        <a href="#/saldi" :class="{ on: page === 'saldi' }">Saldi</a>
        <a href="#/statistiche" :class="{ on: page === 'statistiche' }">Statistiche</a>
        <a href="#/profilo" :class="{ on: page === 'profilo' }">Profilo</a>
        <a v-if="profile.role === 'admin'" href="#/admin" :class="{ on: page === 'admin' }">Admin</a>
      </nav>
      <main>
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
    </template>
    <main v-else><p class="muted">Caricamento dati...</p></main>`,
  setup() {
    const user = ref(null); const profile = ref(null); const loading = ref(true); const err = ref('');
    const ctx = reactive({ me: null, rides: [], settlements: [], users: [], usersById: {}, settings: {}, reloadUsers: null });
    provide('ctx', ctx);
    const loaded = reactive({ rides: false, settlements: false, base: false });
    const ready = computed(() => profile.value && loaded.rides && loaded.settlements && loaded.base);

    const hash = ref(location.hash.slice(2));
    window.addEventListener('hashchange', () => { hash.value = location.hash.slice(2); });
    const parts = computed(() => hash.value.split('/'));
    const page = computed(() => parts.value[0]);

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
      stopAll(); profile.value = null; user.value = u;
      Object.assign(loaded, { rides: false, settlements: false, base: false });
      if (u) {
        try { await ensureProfile(u); } catch (e) { fail(e); }
        stops.push(watchProfile(u.uid, (p) => {
          profile.value = p; ctx.me = p;
          if (p && !p.disabled) startData();
        }));
      }
      loading.value = false;
    });
    return { user, profile, loading, ready, err, page, parts, logout: () => signOut(auth) };
  },
};

createApp(App).mount('#app');
