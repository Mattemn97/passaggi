// Area personale: statistiche con filtri, grafico e saldi con pagamenti PayPal.me.
import { ref, computed, inject, watch, onMounted, onBeforeUnmount } from 'https://unpkg.com/vue@3.5.13/dist/vue.esm-browser.prod.js';
import { filterByRange, monthRange, userStats, monthlyKm } from '../core/statistiche.js';
import { computeBalances, minimumCashFlow, formatEuro, paypalLink } from '../core/saldi.js';
import { createSettlement, confirmSettlement, deleteSettlement } from '../services/rides.js';
import { messaggio, toInputDate, formatDate } from '../util.js';

export const Statistiche = {
  template: `
    <div class="card">
      <h2>Le mie statistiche</h2>
      <div class="tabs">
        <button :class="{ secondary: periodo !== 'tot' }" @click="periodo = 'tot'">Totale</button>
        <button :class="{ secondary: periodo !== 'mese' }" @click="periodo = 'mese'">Questo mese</button>
        <button :class="{ secondary: periodo !== 'custom' }" @click="periodo = 'custom'">Intervallo</button>
      </div>
      <div class="row" v-if="periodo === 'custom'">
        <div><label>Dal</label><input type="date" v-model="dal"></div>
        <div><label>Al</label><input type="date" v-model="al"></div>
      </div>
      <div class="stats" style="margin-top:1rem">
        <div><span class="muted">Viaggi</span><strong>{{ s.viaggi }}</strong></div>
        <div><span class="muted">Autista / passeggero</span><strong>{{ s.daAutista }} / {{ s.daPasseggero }}</strong></div>
        <div><span class="muted">Km da autista</span><strong>{{ km(s.kmAutista) }}</strong></div>
        <div><span class="muted">Km da passeggero</span><strong>{{ km(s.kmPasseggero) }}</strong></div>
      </div>
      <canvas ref="canvas" style="margin-top:1rem"></canvas>
    </div>`,
  setup() {
    const ctx = inject('ctx');
    const periodo = ref('tot');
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
      chart?.destroy();
      chart = new window.Chart(canvas.value, {
        type: 'bar',
        data: {
          labels: mesi.map((m) => m.mese),
          datasets: [
            { label: 'Km da autista', data: mesi.map((m) => m.kmAutista), backgroundColor: '#1f6feb' },
            { label: 'Km da passeggero', data: mesi.map((m) => m.kmPasseggero), backgroundColor: '#1a7f37' },
          ],
        },
        options: { responsive: true, scales: { x: { stacked: true }, y: { stacked: true } } },
      });
    };
    onMounted(disegna);
    watch(filtrati, disegna);
    onBeforeUnmount(() => chart?.destroy());
    return { periodo, dal, al, s, canvas, km: (v) => Math.round(v * 10) / 10 };
  },
};

export const Saldi = {
  template: `
    <div class="card">
      <h2>Il mio saldo</h2>
      <p style="font-size:1.6rem;margin:.25rem 0" :class="mio >= 0 ? 'ok' : 'error'">{{ euro(mio) }} euro</p>
      <p class="muted">{{ mio > 0 ? 'Devi ricevere' : mio < 0 ? 'Devi pagare' : 'Sei in pari' }}. Calcolato da tutti i viaggi e dai pagamenti confermati.</p>
    </div>
    <div class="card" v-if="daPagare.length">
      <h2>Da pagare</h2>
      <div v-for="t in daPagare" :key="t.to" class="row" style="margin-bottom:.5rem">
        <span>{{ nome(t.to) }}: <strong>{{ euro(t.amountCents) }} euro</strong></span>
        <a v-if="paypal(t.to)" class="btn" :href="paypalLink(paypal(t.to), t.amountCents)" target="_blank" rel="noopener">Paga con PayPal</a>
        <button class="secondary" :disabled="inAttesa(t.to)" @click="pagato(t)">{{ inAttesa(t.to) ? 'In attesa di conferma' : 'Ho pagato' }}</button>
      </div>
    </div>
    <div class="card" v-if="daRicevere.length">
      <h2>Da ricevere</h2>
      <p v-for="t in daRicevere" :key="t.from">{{ nome(t.from) }}: <strong>{{ euro(t.amountCents) }} euro</strong></p>
    </div>
    <div class="card" v-if="daConfermare.length || mieiPending.length">
      <h2>Pagamenti in attesa</h2>
      <div v-for="p in daConfermare" :key="p.id" class="row" style="margin-bottom:.5rem">
        <span>{{ nome(p.fromUser) }} dice di averti pagato {{ euro(p.amountCents) }} euro</span>
        <button @click="act(() => confirmSettlement(p.id))">Conferma</button>
      </div>
      <div v-for="p in mieiPending" :key="p.id" class="row" style="margin-bottom:.5rem">
        <span>Hai pagato {{ euro(p.amountCents) }} euro a {{ nome(p.toUser) }}, in attesa</span>
        <button class="secondary" @click="act(() => deleteSettlement(p.id))">Annulla</button>
      </div>
    </div>
    <div class="card">
      <h2>Storico pagamenti</h2>
      <p v-if="!storico.length" class="muted">Nessun pagamento confermato.</p>
      <p v-for="p in storico" :key="p.id">{{ fmtDate(p.confirmedAt) }} - {{ nome(p.fromUser) }} ha pagato {{ euro(p.amountCents) }} euro a {{ nome(p.toUser) }}</p>
    </div>
    <p v-if="err" class="error">{{ err }}</p>`,
  setup() {
    const ctx = inject('ctx'); const err = ref('');
    const me = ctx.me.id;
    const saldi = computed(() => computeBalances(ctx.rides, ctx.settlements, ctx.settings.splitMode));
    const trasf = computed(() => minimumCashFlow(saldi.value));
    const pending = computed(() => ctx.settlements.filter((p) => p.status === 'pending'));
    const act = async (fn) => { err.value = ''; try { await fn(); } catch (e) { err.value = messaggio(e); } };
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
      nome: (uid) => ctx.usersById[uid]?.name ?? 'utente',
      paypal: (uid) => ctx.usersById[uid]?.paypalMeUsername,
      euro: formatEuro, fmtDate: formatDate,
    };
  },
};
