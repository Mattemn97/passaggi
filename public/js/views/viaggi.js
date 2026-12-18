// Viste dei viaggi: elenco, nuovo viaggio, QR dell'autista, scansione e check-in.
import { ref, reactive, computed, inject, onMounted, onBeforeUnmount } from 'https://unpkg.com/vue@3.5.13/dist/vue.esm-browser.prod.js';
import { createRide, getJoinToken, joinRide, closeRide } from '../services/rides.js';
import { setFavoriteRoutes } from '../services/users.js';
import { formatEuro, splitCents } from '../core/saldi.js';
import { joinUrl, parseJoinUrl } from '../core/qr.js';
import { routeList, reverseRoute } from '../core/tratte.js';
import { messaggio, toInputDateTime, formatDate } from '../util.js';

const STATI = { open: ['aperto', 'accent'], closed: ['chiuso', ''], annullato: ['annullato', 'danger'] };

/** Quota a testa: costo diviso tra autista e passeggeri. */
function quota(r) {
  const persone = (r.passengers?.length ?? 0) + 1;
  return splitCents(r.totalCostCents ?? 0, persone)[0];
}

/** Scheda di un viaggio, usata in elenco e nelle altre viste. */
export const SchedaViaggio = {
  props: ['r'],
  template: `
    <div class="line">
      <strong class="grow">{{ r.route }}</strong>
      <span class="pill" :class="stato[1]">{{ stato[0] }}</span>
    </div>
    <p class="muted">{{ data }} - autista {{ r.driverName }}</p>
    <div class="line" style="margin-top:.5rem">
      <span class="price">{{ euro(r.totalCostCents) }} euro</span>
      <span class="muted grow">{{ euro(q) }} a testa</span>
    </div>
    <p><small>A bordo:</small> {{ Object.values(r.passengerNames || {}).join(', ') || 'nessun passeggero' }}</p>`,
  setup(p) {
    return {
      stato: computed(() => STATI[p.r.status] ?? [p.r.status, '']),
      data: computed(() => formatDate(p.r.date)),
      q: computed(() => quota(p.r)),
      euro: formatEuro,
    };
  },
};

export const Viaggi = {
  components: { SchedaViaggio },
  template: `
    <div class="page-head">
      <h1>I miei viaggi</h1>
      <a class="btn" href="#/nuovo">Nuovo viaggio</a>
      <a class="btn secondary" href="#/scansiona">Scansiona QR</a>
    </div>
    <div class="tabs">
      <button :class="{ on: filtro === 'tutti' }" @click="filtro = 'tutti'">Tutti ({{ mine.length }})</button>
      <button :class="{ on: filtro === 'autista' }" @click="filtro = 'autista'">Da autista</button>
      <button :class="{ on: filtro === 'passeggero' }" @click="filtro = 'passeggero'">Da passeggero</button>
    </div>
    <div class="card empty" v-if="!lista.length">
      <p>Nessun viaggio qui.</p>
      <p>Se guidi tu crea un viaggio e mostra il QR; se sei passeggero scansiona il QR dell'autista.</p>
    </div>
    <div class="grid cols">
      <div class="card" v-for="r in lista" :key="r.id">
        <SchedaViaggio :r="r" />
        <div class="actions" v-if="r.driverId === ctx.me.id && r.status !== 'annullato'">
          <a class="btn" v-if="r.status === 'open'" :href="'#/qr/' + r.id">Mostra QR</a>
          <button class="secondary" v-if="ritorno(r)" :disabled="busy" @click="creaRitorno(r)">Crea ritorno</button>
          <button class="secondary" v-if="r.status === 'open'" @click="chiudi(r)">Chiudi viaggio</button>
        </div>
      </div>
    </div>
    <p v-if="err" class="error">{{ err }}</p>`,
  setup() {
    const ctx = inject('ctx'); const err = ref(''); const filtro = ref('tutti');
    const mine = computed(() => ctx.rides.filter((r) => r.driverId === ctx.me.id || (r.passengers ?? []).includes(ctx.me.id)));
    const lista = computed(() => mine.value.filter((r) => filtro.value === 'tutti'
      || (filtro.value === 'autista') === (r.driverId === ctx.me.id)));
    const chiudi = async (r) => {
      if (!confirm('Chiudere il viaggio? Nessuno potrà più aggiungersi.')) return;
      try { await closeRide(r.id); } catch (e) { err.value = messaggio(e); }
    };
    // Il ritorno si offre solo se esiste la tratta inversa e non è già stato creato
    const ritorno = (r) => (r.returnOf || ctx.rides.some((x) => x.returnOf === r.id) ? null : reverseRoute(ctx.settings.routes, r.routeId));
    const busy = ref(false);
    const creaRitorno = async (r) => {
      const t = ritorno(r);
      const chi = Object.values(r.passengerNames || {}).join(', ') || 'nessun passeggero';
      if (!confirm(`Creare il ritorno ${t.name} adesso, con ${chi}?`)) return;
      busy.value = true; err.value = '';
      try {
        const id = await createRide({ driver: ctx.me, date: new Date(), tratta: t, ritornoDi: r });
        location.hash = `#/qr/${id}`;
      } catch (e) { err.value = messaggio(e); } finally { busy.value = false; }
    };
    return { ctx, mine, lista, filtro, err, chiudi, ritorno, creaRitorno, busy };
  },
};

export const NuovoViaggio = {
  template: `
    <div class="page-head"><h1>Nuovo viaggio</h1></div>
    <div class="card narrow" v-if="!tratte.length">
      <p>Non ci sono ancora tratte disponibili.</p>
      <p class="muted">Le crea un amministratore nella sezione Admin, scheda Tratte.</p>
    </div>
    <div class="card narrow" v-else>
      <label>Tratta</label>
      <input v-if="tratte.length > 6" v-model="cerca" placeholder="Cerca una tratta..." style="margin-bottom:.5rem">
      <div class="grid" style="gap:.5rem">
        <div class="line" v-for="t in visibili" :key="t.id" style="flex-wrap:nowrap">
          <button class="secondary scelta" :class="{ scelta_on: f.routeId === t.id }" @click="f.routeId = t.id">
            <span>{{ t.name }}<br><small>{{ t.km }} km{{ t.note ? ' - ' + t.note : '' }}</small></span>
            <span class="price">{{ euro(t.costCents) }}</span>
          </button>
          <button class="ghost stella" :class="{ on: preferita(t.id) }" :aria-label="preferita(t.id) ? 'Togli dai preferiti' : 'Aggiungi ai preferiti'"
            :title="preferita(t.id) ? 'Togli dai preferiti' : 'Aggiungi ai preferiti'" @click="stella(t.id)">
            <svg viewBox="0 0 24 24" width="22" height="22" :fill="preferita(t.id) ? 'currentColor' : 'none'" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z"/></svg>
          </button>
        </div>
      </div>
      <small v-if="!preferite.length">Tocca la stella per mettere in cima le tratte che fai più spesso.</small>
      <label>Data e ora di partenza</label><input type="datetime-local" v-model="f.date">
      <p class="muted" style="margin-top:1rem">Il costo si divide in parti uguali tra te e i passeggeri. Il QR resta valido 4 ore.</p>
      <div class="actions"><button :disabled="busy || !tratta" @click="crea">Crea e mostra il QR</button></div>
      <p v-if="err" class="error">{{ err }}</p>
    </div>`,
  setup() {
    const ctx = inject('ctx');
    const tratte = computed(() => routeList(ctx.settings.routes).filter((t) => t.active !== false));
    const preferite = computed(() => ctx.me.favoriteRoutes ?? []);
    const preferita = (id) => preferite.value.includes(id);
    // Preferite in cima, poi le altre; la ricerca filtra per nome
    const cerca = ref('');
    const visibili = computed(() => {
      const q = cerca.value.trim().toLowerCase();
      return tratte.value.filter((t) => !q || t.name.toLowerCase().includes(q))
        .sort((a, b) => Number(preferita(b.id)) - Number(preferita(a.id)));
    });
    const f = reactive({ date: toInputDateTime(new Date()), routeId: preferite.value.find((id) => tratte.value.some((t) => t.id === id)) ?? '' });
    const tratta = computed(() => tratte.value.find((t) => t.id === f.routeId));
    const busy = ref(false); const err = ref('');
    const crea = async () => {
      busy.value = true; err.value = '';
      try {
        const id = await createRide({ driver: ctx.me, date: new Date(f.date), tratta: tratta.value });
        location.hash = `#/qr/${id}`;
      } catch (e) { err.value = messaggio(e); } finally { busy.value = false; }
    };
    const stella = async (id) => {
      const nuove = preferita(id) ? preferite.value.filter((x) => x !== id) : [...preferite.value, id];
      try { await setFavoriteRoutes(ctx.me.id, nuove); } catch (e) { err.value = messaggio(e); }
    };
    return { f, tratte, tratta, busy, err, crea, euro: formatEuro, cerca, visibili, preferite, preferita, stella };
  },
};

export const QrViaggio = {
  props: ['rideId'],
  template: `
    <div class="grid wide">
      <div class="card" style="text-align:center">
        <h2>Fai scansionare questo QR</h2>
        <p class="muted">I passeggeri lo inquadrano dall'app o con la fotocamera del telefono.</p>
        <div ref="box" class="qr"></div>
        <p v-if="ride">Valido fino alle <strong>{{ scadenza }}</strong></p>
        <p v-if="err" class="error">{{ err }}</p>
      </div>
      <div class="card" v-if="ride">
        <h2>A bordo</h2>
        <p v-if="!ride.passengers.length" class="muted">In attesa dei passeggeri...</p>
        <div class="list-row" v-for="n in Object.values(ride.passengerNames || {})" :key="n"><span class="grow">{{ n }}</span><span class="pill ok">a bordo</span></div>
        <div class="line" style="margin-top:1rem">
          <span class="grow">{{ ride.route }}</span>
          <span class="price">{{ euro(q) }} a testa</span>
        </div>
        <div class="actions"><a class="btn secondary" href="#/">Torna ai viaggi</a></div>
      </div>
    </div>`,
  setup(props) {
    const ctx = inject('ctx'); const box = ref(null); const err = ref('');
    const ride = computed(() => ctx.rides.find((r) => r.id === props.rideId));
    const scadenza = computed(() => ride.value?.expiresAt?.toDate().toLocaleTimeString('it-IT', { timeStyle: 'short' }));
    onMounted(async () => {
      try {
        const token = await getJoinToken(props.rideId);
        if (!token) throw new Error('QR non disponibile.');
        new window.QRCode(box.value, { text: joinUrl(location.origin, props.rideId, token), width: 600, height: 600 });
      } catch (e) { err.value = messaggio(e); }
    });
    return { box, ride, scadenza, err, q: computed(() => (ride.value ? quota(ride.value) : 0)), euro: formatEuro };
  },
};

export const Scansiona = {
  template: `
    <div class="page-head"><h1>Scansiona il QR</h1></div>
    <div class="card narrow">
      <div id="reader"></div>
      <p v-if="err" class="error">{{ err }}</p>
      <p class="muted">Inquadra il QR mostrato dall'autista. Funziona anche con la normale fotocamera del telefono.</p>
    </div>`,
  setup() {
    const err = ref(''); let scanner = null;
    onMounted(async () => {
      try {
        scanner = new window.Html5Qrcode('reader');
        await scanner.start({ facingMode: 'environment' }, { fps: 10, qrbox: 240 }, (text) => {
          const j = parseJoinUrl(text);
          if (!j) { err.value = 'Questo QR non è di un viaggio.'; return; }
          location.hash = `#/join/${j.rideId}/${j.token}`;
        });
      } catch (e) { err.value = 'Fotocamera non disponibile: ' + messaggio(e); }
    });
    onBeforeUnmount(() => { if (scanner?.isScanning) scanner.stop().catch(() => {}); });
    return { err };
  },
};

export const Join = {
  components: { SchedaViaggio },
  props: ['rideId', 'token'],
  template: `
    <div class="page-head"><h1>Check-in</h1></div>
    <div class="card narrow">
      <template v-if="ride">
        <SchedaViaggio :r="ride" />
        <div class="actions" v-if="!fatto"><button :disabled="busy" @click="entra">Salgo a bordo</button></div>
      </template>
      <p v-else class="muted">Caricamento viaggio...</p>
      <p v-if="fatto" class="ok"><strong>Sei a bordo. Buon viaggio.</strong></p>
      <p v-if="err" class="error">{{ err }}</p>
      <div class="actions"><a class="btn secondary" href="#/">Vai ai viaggi</a></div>
    </div>`,
  setup(props) {
    const ctx = inject('ctx');
    const ride = computed(() => ctx.rides.find((r) => r.id === props.rideId));
    const busy = ref(false); const fatto = ref(false); const err = ref('');
    const entra = async () => {
      busy.value = true; err.value = '';
      try { await joinRide(props.rideId, props.token, ctx.me); fatto.value = true; } catch (e) { err.value = messaggio(e); } finally { busy.value = false; }
    };
    return { ride, busy, fatto, err, entra };
  },
};
