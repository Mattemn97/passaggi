// Inviti: schermata per chi entra la prima volta e scheda admin per crearli.
import { ref, onMounted, onBeforeUnmount, inject } from 'https://unpkg.com/vue@3.5.13/dist/vue.esm-browser.prod.js';
import { auth } from '../firebase.js';
import { createProfile } from '../services/users.js';
import { createInvite, watchInvites, deleteInvite, checkInvite, inviteUrl, formatCode, cleanCode } from '../services/invites.js';
import { messaggio, formatDate } from '../util.js';

/** Codice arrivato col link #/invito/CODICE, conservato anche durante il login. */
export function codiceDalLink() {
  const m = /^#\/invito\/([A-Za-z0-9-]+)/.exec(location.hash);
  if (m) sessionStorage.setItem('invito', cleanCode(m[1]));
  return sessionStorage.getItem('invito') ?? '';
}

export const InvitoRichiesto = {
  template: `
    <div class="card narrow" style="margin-top:2rem">
      <h1>Serve un invito</h1>
      <p class="muted">Passaggi è riservato al nostro gruppo. Chiedi a un amministratore un link o un codice d'invito: vale 24 ore.</p>
      <label>Codice d'invito</label>
      <input v-model="codice" placeholder="es. K7QM-PX4R-9TNA" autocapitalize="characters" autocomplete="off">
      <div class="actions"><button :disabled="busy || !codice" @click="entra">Entra nel gruppo</button></div>
      <p v-if="err" class="error">{{ err }}</p>
      <p class="muted"><small>Accesso come {{ email }}</small></p>
    </div>`,
  setup() {
    const codice = ref(codiceDalLink()); const busy = ref(false); const err = ref('');
    const entra = async () => {
      busy.value = true; err.value = '';
      const code = cleanCode(codice.value);
      try {
        const stato = await checkInvite(code);
        if (stato === 'inesistente') throw new Error('Codice non valido.');
        if (stato === 'scaduto') throw new Error('Invito scaduto: chiedine uno nuovo.');
        await createProfile(auth.currentUser, code);
        sessionStorage.removeItem('invito');
        location.hash = '#/';
      } catch (e) { err.value = messaggio(e); } finally { busy.value = false; }
    };
    return { codice, busy, err, entra, email: auth.currentUser?.email };
  },
};

export const InvitiAdmin = {
  template: `
    <div class="grid wide">
      <div class="card">
        <h2>Nuovo invito</h2>
        <p class="muted">Crea un link da mandare ai colleghi (anche su WhatsApp o per email). Chiunque lo usi entro 24 ore può iscriversi; poi scade da solo.</p>
        <div class="actions"><button :disabled="busy" @click="crea">Crea invito valido 24 ore</button></div>
        <div v-if="ultimo" style="margin-top:1rem">
          <label>Link</label>
          <div class="line"><input class="grow" :value="link(ultimo)" readonly @focus="$event.target.select()"><button class="secondary" @click="copia(link(ultimo))">Copia</button></div>
          <label>Codice</label>
          <div class="line"><strong class="price grow">{{ fmt(ultimo) }}</strong><button class="secondary" @click="copia(ultimo)">Copia</button></div>
        </div>
        <p v-if="msg" :class="ok ? 'ok' : 'error'">{{ msg }}</p>
      </div>
      <div class="card">
        <h2>Inviti</h2>
        <p v-if="!inviti.length" class="muted">Nessun invito.</p>
        <div class="list-row" v-for="i in inviti" :key="i.id">
          <span class="grow"><strong>{{ fmt(i.id) }}</strong>
            <span class="pill" :class="valido(i) ? 'ok' : ''">{{ valido(i) ? 'valido fino a ' + data(i.expiresAt) : 'scaduto' }}</span><br>
            <small>creato da {{ i.createdByName }}</small></span>
          <button v-if="valido(i)" class="secondary" @click="copia(link(i.id))">Copia link</button>
          <button class="danger" @click="annulla(i)">{{ valido(i) ? 'Annulla' : 'Elimina' }}</button>
        </div>
      </div>
    </div>`,
  setup() {
    const ctx = inject('ctx');
    const inviti = ref([]); const ultimo = ref(''); const busy = ref(false); const msg = ref(''); const ok = ref(false);
    let stop = null;
    onMounted(() => { stop = watchInvites((l) => { inviti.value = l; }, (e) => { msg.value = messaggio(e); }); });
    onBeforeUnmount(() => stop?.());
    const esegui = async (fn, testo) => {
      busy.value = true; msg.value = '';
      try { await fn(); ok.value = true; msg.value = testo; } catch (e) { ok.value = false; msg.value = messaggio(e); } finally { busy.value = false; }
    };
    return {
      inviti, ultimo, busy, msg, ok,
      crea: () => esegui(async () => { ultimo.value = await createInvite(ctx.me); }, 'Invito creato.'),
      annulla: (i) => esegui(() => deleteInvite(i.id), 'Invito rimosso.'),
      copia: (t) => esegui(() => navigator.clipboard.writeText(t), 'Copiato.'),
      valido: (i) => i.expiresAt?.toMillis() > Date.now(),
      link: inviteUrl, fmt: formatCode, data: formatDate,
    };
  },
};
