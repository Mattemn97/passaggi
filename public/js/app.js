// Avvio dell'app: autenticazione, profilo e navigazione a hash (#/profilo, #/admin).
import { createApp, reactive, ref, onMounted, computed } from 'https://unpkg.com/vue@3.5.13/dist/vue.esm-browser.prod.js';
import {
  auth, onAuthStateChanged, signInWithPopup, GoogleAuthProvider, signInWithEmailAndPassword,
  createUserWithEmailAndPassword, sendPasswordResetEmail, signOut, updateProfile,
} from './firebase.js';
import {
  ensureProfile, watchProfile, updateMyProfile, listUsers, setUserAdminFields, getSettings, saveSettings,
} from './services/users.js';

/** Traduce i codici d'errore Firebase più comuni. */
function messaggio(e) {
  const map = {
    'auth/invalid-credential': 'Email o password errate.',
    'auth/email-already-in-use': 'Email già registrata.',
    'auth/weak-password': 'Password troppo corta (minimo 6 caratteri).',
    'auth/popup-closed-by-user': 'Accesso annullato.',
    'permission-denied': 'Operazione non permessa.',
  };
  return map[e?.code] ?? e?.message ?? String(e);
}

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

const Admin = {
  props: ['profile'],
  template: `
    <div class="card">
      <h2>Utenti</h2>
      <p class="muted">Scegli il ruolo dall'elenco. Un utente bloccato non può più usare il sito.</p>
      <table>
        <tr><th>Nome</th><th>Ruolo</th><th></th></tr>
        <tr v-for="u in users" :key="u.id">
          <td>{{ u.name }}<br><small class="muted">{{ u.email }}</small></td>
          <td>
            <select :value="u.role" :disabled="u.id === profile.id" @change="setRole(u, $event.target.value)">
              <option value="user">user</option><option value="admin">admin</option>
            </select>
          </td>
          <td>
            <button v-if="u.id !== profile.id" :class="u.disabled ? 'secondary' : 'danger'" @click="toggle(u)">
              {{ u.disabled ? 'Sblocca' : 'Blocca' }}
            </button>
          </td>
        </tr>
      </table>
    </div>
    <div class="card">
      <h2>Impostazioni</h2>
      <label>Tariffa al km (centesimi)</label><input v-model.number="settings.costPerKmCents" type="number" min="1" step="1">
      <label>Divisione del costo</label>
      <select v-model="settings.splitMode">
        <option value="tutti">Tra autista e passeggeri</option>
        <option value="passeggeri">Solo tra i passeggeri</option>
      </select>
      <div class="row" style="margin-top:1rem"><button @click="saveSet">Salva impostazioni</button></div>
    </div>
    <p v-if="msg" class="error">{{ msg }}</p>`,
  setup() {
    const users = ref([]); const msg = ref('');
    const settings = reactive({ costPerKmCents: 25, splitMode: 'tutti', routes: [] });
    const load = async () => {
      try { users.value = await listUsers(); Object.assign(settings, await getSettings()); } catch (e) { msg.value = messaggio(e); }
    };
    const act = async (fn) => { msg.value = ''; try { await fn(); await load(); } catch (e) { msg.value = messaggio(e); } };
    onMounted(load);
    return {
      users, msg, settings,
      setRole: (u, role) => act(() => setUserAdminFields(u.id, { role })),
      toggle: (u) => {
        if (!u.disabled && !confirm(`Bloccare ${u.name}?`)) return;
        act(() => setUserAdminFields(u.id, { disabled: !u.disabled }));
      },
      saveSet: () => act(() => saveSettings({ ...settings, costPerKmCents: Math.round(settings.costPerKmCents) })),
    };
  },
};

const Home = {
  template: `<div class="card"><h2>Viaggi</h2><p class="muted">Creazione viaggi e check-in con QR in arrivo nella prossima fase.</p></div>`,
};

/** Converte un reactive in ref singoli per v-model nei template. */
function toRefsLite(obj) {
  return Object.fromEntries(Object.keys(obj).map((k) => [k, computed({ get: () => obj[k], set: (v) => { obj[k] = v; } })]));
}

const App = {
  components: { Login, Profilo, Admin, Home },
  template: `
    <header><h1>Passaggi</h1><button v-if="user" class="secondary" @click="logout">Esci</button></header>
    <main v-if="loading"><p class="muted">Caricamento...</p></main>
    <main v-else-if="!user"><Login /></main>
    <main v-else-if="profile && profile.disabled"><div class="card error">Account bloccato. Contatta un amministratore.</div></main>
    <template v-else-if="profile">
      <nav>
        <a href="#/" :class="{ on: route === '/' }">Viaggi</a>
        <a href="#/profilo" :class="{ on: route === '/profilo' }">Profilo</a>
        <a v-if="profile.role === 'admin'" href="#/admin" :class="{ on: route === '/admin' }">Admin</a>
      </nav>
      <main>
        <Profilo v-if="route === '/profilo'" :profile="profile" :key="profile.id" />
        <Admin v-else-if="route === '/admin' && profile.role === 'admin'" :profile="profile" />
        <Home v-else />
      </main>
    </template>`,
  setup() {
    const user = ref(null); const profile = ref(null); const loading = ref(true);
    const route = ref(location.hash.slice(1) || '/');
    window.addEventListener('hashchange', () => { route.value = location.hash.slice(1) || '/'; });
    let stop = null;
    onAuthStateChanged(auth, async (u) => {
      stop?.(); stop = null; profile.value = null; user.value = u;
      if (u) {
        await ensureProfile(u);
        stop = watchProfile(u.uid, (p) => { profile.value = p; });
      }
      loading.value = false;
    });
    return { user, profile, loading, route, logout: () => signOut(auth) };
  },
};

createApp(App).mount('#app');
