// Area personale: statistiche con filtri, grafico e saldi con pagamenti PayPal.me.
import { ref, computed, inject, watch, onMounted, onBeforeUnmount } from 'https://unpkg.com/vue@3.5.13/dist/vue.esm-browser.prod.js';
import { filterByRange, monthRange, userStats, monthlyKm, groupStats } from '../core/statistiche.js';
import { computeBalances, minimumCashFlow, formatEuro, paypalLink } from '../core/saldi.js';
import { createSettlement, confirmSettlement, deleteSettlement } from '../services/rides.js';
import { messaggio, toInputDate, formatDate } from '../util.js';
import { coloreAccento } from '../tema.js';

export const Statistiche = {
  template: `
    <div class="page-head"><h1>Statistiche</h1></div>
    <div class="segmented" role="group" aria-label="Periodo">
      <button :class="{ on: periodo === 'mese' }" @click="periodo = 'mese'">Questo mese</button>
      <button :class="{ on: periodo === 'tot' }" @click="periodo = 'tot'">Totale</button>
      <button :class="{ on: periodo === 'custom' }" @click="periodo = 'custom'">Intervallo</button>
    </div>
    <div class="card" v-if="periodo === 'custom'">
      <div class="fields">
        <div><label>Dal</label><input type="date" v-model="dal"></div>
        <div><label>Al</label><input type="date" v-model="al"></div>
      </div>
    </div>
    <div class="stats" style="margin-bottom:1rem">
      <div class="stat"><span>Viaggi</span><strong>{{ s.viaggi }}</strong></div>
      <div class="stat"><span>Da autista / passeggero</span><strong>{{ s.daAutista }} / {{ s.daPasseggero }}</strong></div>
      <div class="stat"><span>Km da autista</span><strong>{{ km(s.kmAutista) }}</strong></div>
      <div class="stat"><span>Km da passeggero</span><strong>{{ km(s.kmPasseggero) }}</strong></div>
    </div>
    <div class="card">
      <h2>Km per mese</h2>
      <p v-if="!s.viaggi" class="muted">Nessun viaggio nel periodo scelto.</p>
      <div style="position:relative;height:320px" v-show="s.viaggi"><canvas ref="canvas"></canvas></div>
    </div>
    <div class="grid cols">
      <div class="card">
        <h2>Il gruppo{{ periodo === 'mese' ? ' questo mese' : '' }}</h2>
        <div class="stats" style="grid-template-columns:repeat(2,1fr)">
          <div class="stat"><span>Viaggi condivisi</span><strong>{{ g.viaggi }}</strong></div>
          <div class="stat"><span>Km percorsi</span><strong>{{ km(g.km) }}</strong></div>
          <div class="stat"><span>Km di passaggi</span><strong>{{ km(g.kmPasseggeri) }}</strong></div>
          <div class="stat"><span>CO2 risparmiata</span><strong>{{ g.co2Kg }} kg</strong></div>
        </div>
        <small>Stima: 120 g di CO2 al km per ogni passeggero che ha lasciato ferma la propria auto.</small>
      </div>
      <div class="card">
        <h2>Classifica autisti</h2>
        <p v-if="!g.classifica.length" class="muted">Nessun viaggio nel periodo scelto.</p>
        <div class="list-row" v-for="(a, i) in g.classifica.slice(0, 10)" :key="a.uid">
          <span class="pill" :class="i === 0 ? 'accent' : ''" style="min-width:2.2rem;text-align:center">{{ i + 1 }}</span>
          <span class="grow"><strong>{{ a.nome }}</strong><span v-if="a.uid === ctx.me.id" class="muted"> (tu)</span><br>
            <small>{{ km(a.km) }} km - {{ a.passeggeri }} passeggeri portati</small></span>
          <strong>{{ a.viaggi }} viaggi</strong>
        </div>
      </div>
    </div>`,
  setup() {
    const ctx = inject('ctx');
    const periodo = ref('mese');
    const oggi = new Date();
    const dal = ref(toInputDate(new Date(oggi.getFullYear(), oggi.getMonth() - 2, 1)));
    const al = ref(toInputDate(oggi));
    const filtrati = computed(() => {
      if (periodo.value === 'mese') { const m = monthRange(); return filterByRange(ctx.rides, m.from, m.to); }
      if (periodo.value === 'custom') return filterByRange(ctx.rides, new Date(`${dal.value}T00:00`), new Date(`${al.value}T23:59:59`));
      return ctx.rides;
    });
    const s = computed(() => userStats(filtrati.value, ctx.me.id));
    const canvas = ref(null); let chart = null;
    const disegna = () => {
      if (!window.Chart || !canvas.value) return;
      const mesi = monthlyKm(filtrati.value, ctx.me.id);
      const accento = coloreAccento();
      const testo = getComputedStyle(document.documentElement).getPropertyValue('--muted').trim();
      chart?.destroy();
      chart = new window.Chart(canvas.value, {
        type: 'bar',
        data: {
          labels: mesi.map((m) => m.mese),
          datasets: [
            { label: 'Da autista', data: mesi.map((m) => m.kmAutista), backgroundColor: accento, borderRadius: 6 },
            { label: 'Da passeggero', data: mesi.map((m) => m.kmPasseggero), backgroundColor: `${accento}66`, borderRadius: 6 },
          ],
        },
        options: {
          responsive: true, maintainAspectRatio: false,
          plugins: { legend: { labels: { color: testo } } },
          scales: { x: { stacked: true, ticks: { color: testo } }, y: { stacked: true, ticks: { color: testo } } },
        },
      });
    };
    onMounted(disegna);
    watch(filtrati, disegna);
    onBeforeUnmount(() => chart?.destroy());
    const g = computed(() => groupStats(filtrati.value));
    return { ctx, periodo, dal, al, s, g, canvas, km: (v) => Math.round(v * 10) / 10 };
  },
};

export const Saldi = {
  template: `
    <div class="page-head"><h1>Saldi</h1></div>
    <div class="grid wide">
      <div>
        <div class="card">
          <span class="muted">Il mio saldo</span>
          <div class="big" :class="mio > 0 ? 'ok' : mio < 0 ? 'error' : ''">{{ euro(mio) }} euro</div>
          <p class="muted">{{ mio > 0 ? 'Devi ricevere' : mio < 0 ? 'Devi pagare' : 'Sei in pari' }}. Calcolato da tutti i viaggi e dai pagamenti confermati.</p>
        </div>
        <div class="card" v-if="daPagare.length">
          <h2>Da pagare</h2>
          <div class="list-row" v-for="t in daPagare" :key="t.to">
            <span class="grow">{{ nome(t.to) }}<br><span class="price">{{ euro(t.amountCents) }} euro</span></span>
            <a v-if="paypal(t.to)" class="btn" :href="paypalLink(paypal(t.to), t.amountCents)" target="_blank" rel="noopener">Paga con PayPal</a>
            <button class="secondary" :disabled="inAttesa(t.to)" @click="pagato(t)">{{ inAttesa(t.to) ? 'In attesa di conferma' : 'Ho pagato' }}</button>
          </div>
        </div>
        <div class="card" v-if="daRicevere.length">
          <h2>Da ricevere</h2>
          <div class="list-row" v-for="t in daRicevere" :key="t.from">
            <span class="grow">{{ nome(t.from) }}</span><span class="price">{{ euro(t.amountCents) }} euro</span>
            <a class="btn secondary" :href="sollecito(t)" target="_blank" rel="noopener">Sollecita su WhatsApp</a>
          </div>
        </div>
      </div>
      <div>
        <div class="card" v-if="daConfermare.length || mieiPending.length">
          <h2>In attesa</h2>
          <div class="list-row" v-for="p in daConfermare" :key="p.id">
            <span class="grow">{{ nome(p.fromUser) }} dice di averti pagato <strong>{{ euro(p.amountCents) }} euro</strong></span>
            <button @click="act(() => confirmSettlement(p.id))">Conferma</button>
          </div>
          <div class="list-row" v-for="p in mieiPending" :key="p.id">
            <span class="grow">Hai pagato {{ euro(p.amountCents) }} euro a {{ nome(p.toUser) }}</span>
            <button class="secondary" @click="act(() => deleteSettlement(p.id))">Annulla</button>
          </div>
        </div>
        <div class="card">
          <h2>Storico pagamenti</h2>
          <p v-if="!storico.length" class="muted">Nessun pagamento confermato.</p>
          <div class="list-row" v-for="p in storico" :key="p.id">
            <span class="grow">{{ nome(p.fromUser) }} &rarr; {{ nome(p.toUser) }}<br><small>{{ fmtDate(p.confirmedAt) }}</small></span>
            <strong>{{ euro(p.amountCents) }} euro</strong>
          </div>
        </div>
      </div>
    </div>
    <p v-if="err" class="error">{{ err }}</p>`,
  setup() {
    const ctx = inject('ctx'); const err = ref('');
    const me = ctx.me.id;
    const saldi = computed(() => computeBalances(ctx.rides, ctx.settlements));
    const trasf = computed(() => minimumCashFlow(saldi.value));
    const pending = computed(() => ctx.settlements.filter((p) => p.status === 'pending'));
    const act = async (fn) => { err.value = ''; try { await fn(); } catch (e) { err.value = messaggio(e); } };
    const nome = (uid) => ctx.usersById[uid]?.name ?? 'utente';
    return {
      err, act, confirmSettlement, deleteSettlement, paypalLink,
      mio: computed(() => saldi.value[me] ?? 0),
      daPagare: computed(() => trasf.value.filter((t) => t.from === me)),
      daRicevere: computed(() => trasf.value.filter((t) => t.to === me)),
      daConfermare: computed(() => pending.value.filter((p) => p.toUser === me)),
      mieiPending: computed(() => pending.value.filter((p) => p.fromUser === me)),
      storico: computed(() => ctx.settlements.filter((p) => p.status === 'confirmed' && (p.fromUser === me || p.toUser === me))),
      inAttesa: (to) => pending.value.some((p) => p.fromUser === me && p.toUser === to),
      pagato: (t) => act(() => createSettlement(me, t.to, t.amountCents)),
      // Messaggio WhatsApp già scritto; se il collega ha il telefono nel profilo si apre la sua chat
      sollecito: (t) => {
        const io = ctx.usersById[me];
        const testo = `Ciao ${nome(t.from).split(' ')[0]}, per i passaggi mi devi ${formatEuro(t.amountCents)} euro.`
          + (io?.paypalMeUsername ? ` Puoi pagare qui: ${paypalLink(io.paypalMeUsername, t.amountCents)}` : '')
          + ` Quando hai pagato segnalo su ${location.origin}`;
        const tel = (ctx.usersById[t.from]?.phone ?? '').replace(/[^0-9]/g, '');
        const numero = tel ? (tel.length === 10 ? `39${tel}` : tel) : '';
        return `https://wa.me/${numero}?text=${encodeURIComponent(testo)}`;
      },
      nome: (uid) => ctx.usersById[uid]?.name ?? 'utente',
      paypal: (uid) => ctx.usersById[uid]?.paypalMeUsername,
      euro: formatEuro, fmtDate: formatDate,
    };
  },
};
