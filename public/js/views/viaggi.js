// Viste dei viaggi: elenco, nuovo viaggio, QR dell'autista, scansione e check-in.
import { ref, reactive, computed, inject, onMounted, onBeforeUnmount } from 'https://unpkg.com/vue@3.5.13/dist/vue.esm-browser.prod.js';
import { createRide, getJoinToken, joinRide, closeRide } from '../services/rides.js';
import { rideCostCents, formatEuro } from '../core/saldi.js';
import { joinUrl, parseJoinUrl } from '../core/qr.js';
import { routeList } from '../core/tratte.js';
import { messaggio, toInputDateTime, formatDate } from '../util.js';

const STATI = { open: 'aperto', closed: 'chiuso', annullato: 'annullato' };

export const Viaggi = {
  template: `
    <div class="row" style="margin-bottom:1rem">
      <a class="btn" href="#/nuovo">Nuovo viaggio</a>
      <a class="btn secondary" href="#/scansiona">Scansiona QR</a>
    </div>
    <div class="card" v-if="!mine.length"><p class="muted">Nessun viaggio ancora. Crea il primo o scansiona il QR di un collega.</p></div>
    <div class="card" v-for="r in mine" :key="r.id">
      <div class="row">
        <strong>{{ r.route || (r.km + ' km') }}</strong>
        <span class="muted" style="text-align:right">{{ fmtDate(r.date) }}</span>
      </div>
      <p class="muted" style="margin:.25rem 0">
        Autista: {{ r.driverName }} - {{ r.km }} km - {{ euro(r.totalCostCents) }} euro - {{ stati[r.status] }}
      </p>
      <p style="margin:.25rem 0">Passeggeri: {{ Object.values(r.passengerNames || {}).join(', ') || 'nessuno' }}</p>
      <div class="row" v-if="r.driverId === ctx.me.id && r.status === 'open'">
        <a class="btn" :href="'#/qr/' + r.id">Mostra QR</a>
        <button class="secondary" @click="chiudi(r)">Chiudi viaggio</button>
      </div>
    </div>
    <p v-if="err" class="error">{{ err }}</p>`,
  setup() {
    const ctx = inject('ctx'); const err = ref('');
    const mine = computed(() => ctx.rides.filter((r) => r.driverId === ctx.me.id || (r.passengers ?? []).includes(ctx.me.id)));
    const chiudi = async (r) => {
      if (!confirm('Chiudere il viaggio? Nessuno potrà più aggiungersi.')) return;
      try { await closeRide(r.id); } catch (e) { err.value = messaggio(e); }
    };
    return { ctx, mine, err, chiudi, stati: STATI, euro: formatEuro, fmtDate: formatDate };
  },
};

export const NuovoViaggio = {
  template: `
    <div class="card">
      <h2>Nuovo viaggio</h2>
      <label>Data e ora</label><input type="datetime-local" v-model="f.date">
      <label>Tratta</label>
      <select v-model="f.routeId">
        <option v-for="t in tratte" :value="t.id">{{ t.name }} - {{ t.km }} km - {{ euro(t.costCents) }} euro</option>
        <option value="">Altra destinazione (km manuali)</option>
      </select>
      <p class="muted" v-if="tratta && (tratta.from || tratta.note)">{{ tratta.from }}{{ tratta.to ? ' → ' + tratta.to : '' }} {{ tratta.note }}</p>
      <template v-if="!f.routeId">
        <label>Descrizione (opzionale)</label><input v-model="f.route" placeholder="es. Trento - Rovereto">
        <label>Km</label><input type="number" v-model.number="f.km" min="0.1" step="0.1">
      </template>
      <p>Costo: <strong>{{ euro(costo) }} euro</strong>
        <span class="muted">{{ tratta ? '(tariffa fissa della tratta)' : '(' + euro(ctx.settings.costPerKmCents) + ' euro/km)' }}</span></p>
      <button :disabled="busy || !kmValidi" @click="crea">Crea e mostra QR</button>
      <p v-if="err" class="error">{{ err }}</p>
    </div>`,
  setup() {
    const ctx = inject('ctx');
    const tratte = computed(() => routeList(ctx.settings.routes).filter((t) => t.active !== false));
    const f = reactive({ date: toInputDateTime(new Date()), routeId: tratte.value[0]?.id ?? '', route: '', km: null });
    const tratta = computed(() => tratte.value.find((t) => t.id === f.routeId));
    const km = computed(() => (tratta.value ? tratta.value.km : f.km));
    const kmValidi = computed(() => km.value > 0 && km.value <= 2000);
    const costo = computed(() => {
      if (tratta.value) return tratta.value.costCents;
      return kmValidi.value ? rideCostCents(km.value, ctx.settings.costPerKmCents) : 0;
    });
    const busy = ref(false); const err = ref('');
    const crea = async () => {
      busy.value = true; err.value = '';
      try {
        const id = await createRide({
          driver: ctx.me, date: new Date(f.date), tratta: tratta.value ?? { name: f.route.trim(), km: f.km }, settings: ctx.settings,
        });
        location.hash = `#/qr/${id}`;
      } catch (e) { err.value = messaggio(e); } finally { busy.value = false; }
    };
    return { ctx, f, tratte, tratta, costo, kmValidi, busy, err, crea, euro: formatEuro };
  },
};

export const QrViaggio = {
  props: ['rideId'],
  template: `
    <div class="card" style="text-align:center">
      <h2>Fai scansionare questo QR</h2>
      <div ref="box" class="qr"></div>
      <p v-if="ride" class="muted">Scade alle {{ scadenza }}</p>
      <p v-if="ride">Passeggeri: <strong>{{ Object.values(ride.passengerNames || {}).join(', ') || 'in attesa...' }}</strong></p>
      <p v-if="ride">Quota a testa: {{ quota }} euro</p>
      <p v-if="err" class="error">{{ err }}</p>
      <a class="btn secondary" href="#/">Torna ai viaggi</a>
    </div>`,
  setup(props) {
    const ctx = inject('ctx'); const box = ref(null); const err = ref('');
    const ride = computed(() => ctx.rides.find((r) => r.id === props.rideId));
    const scadenza = computed(() => ride.value?.expiresAt?.toDate().toLocaleTimeString('it-IT', { timeStyle: 'short' }));
    const quota = computed(() => {
      const r = ride.value; const n = (r?.passengers?.length ?? 0) + ((r?.splitMode ?? 'tutti') === 'tutti' ? 1 : 0);
      return n ? formatEuro(Math.ceil(r.totalCostCents / n)) : '-';
    });
    onMounted(async () => {
      try {
        const token = await getJoinToken(props.rideId);
        if (!token) throw new Error('QR non disponibile.');
        new window.QRCode(box.value, { text: joinUrl(location.origin, props.rideId, token), width: 260, height: 260 });
      } catch (e) { err.value = messaggio(e); }
    });
    return { box, ride, scadenza, quota, err };
  },
};

export const Scansiona = {
  template: `
    <div class="card">
      <h2>Scansiona il QR dell'autista</h2>
      <div id="reader"></div>
      <p v-if="err" class="error">{{ err }}</p>
      <p class="muted">Puoi anche inquadrare il QR con la fotocamera del telefono: si apre direttamente il sito.</p>
    </div>`,
  setup() {
    const err = ref(''); let scanner = null;
    onMounted(async () => {
      try {
        scanner = new window.Html5Qrcode('reader');
        await scanner.start({ facingMode: 'environment' }, { fps: 10, qrbox: 230 }, (text) => {
          const j = parseJoinUrl(text);
          if (!j) { err.value = 'Questo QR non è di un viaggio.'; return; }
          location.hash = `#/join/${j.rideId}/${j.token}`;
        });
      } catch (e) { err.value = 'Fotocamera non disponibile: ' + messaggio(e); }
    });
    onBeforeUnmount(() => { scanner?.isScanning && scanner.stop().catch(() => {}); });
    return { err };
  },
};

export const Join = {
  props: ['rideId', 'token'],
  template: `
    <div class="card">
      <h2>Check-in</h2>
      <template v-if="ride">
        <p><strong>{{ ride.route || (ride.km + ' km') }}</strong> con {{ ride.driverName }} - {{ fmtDate(ride.date) }}</p>
        <button v-if="!fatto" :disabled="busy" @click="entra">Salgo a bordo</button>
      </template>
      <p v-else class="muted">Caricamento viaggio...</p>
      <p v-if="fatto" class="ok">Registrato. Buon viaggio.</p>
      <p v-if="err" class="error">{{ err }}</p>
      <a class="btn secondary" href="#/">Vai ai viaggi</a>
    </div>`,
  setup(props) {
    const ctx = inject('ctx');
    const ride = computed(() => ctx.rides.find((r) => r.id === props.rideId));
    const busy = ref(false); const fatto = ref(false); const err = ref('');
    const entra = async () => {
      busy.value = true; err.value = '';
      try { await joinRide(props.rideId, props.token, ctx.me); fatto.value = true; } catch (e) { err.value = messaggio(e); } finally { busy.value = false; }
    };
    return { ride, busy, fatto, err, entra, fmtDate: formatDate };
  },
};
