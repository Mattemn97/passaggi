// Scheda admin delle tratte fisse: crea, modifica, disattiva ed elimina.
import { ref, reactive, computed, inject } from 'https://unpkg.com/vue@3.5.13/dist/vue.esm-browser.prod.js';
import { saveRoute, deleteRoute } from '../services/users.js';
import { routeList, routeId, normalizeRoute } from '../core/tratte.js';
import { rideCostCents, formatEuro } from '../core/saldi.js';
import { messaggio } from '../util.js';

const vuota = () => ({ id: '', name: '', from: '', to: '', km: null, costo: '', note: '', active: true });

export const TratteAdmin = {
  template: `
    <div class="card">
      <h2>{{ form.id ? 'Modifica tratta' : 'Nuova tratta' }}</h2>
      <label>Nome</label><input v-model="form.name" placeholder="es. Trento - Rovereto (sede)">
      <div class="row">
        <div><label>Partenza</label><input v-model="form.from" placeholder="es. Trento, piazza Dante"></div>
        <div><label>Arrivo</label><input v-model="form.to" placeholder="es. Rovereto, sede"></div>
      </div>
      <div class="row">
        <div><label>Km</label><input v-model.number="form.km" type="number" step="0.1" min="0.1"></div>
        <div><label>Costo totale (euro)</label><input v-model="form.costo" inputmode="decimal" :placeholder="suggerito"></div>
      </div>
      <p class="muted" v-if="suggerito">Con la tariffa di {{ euro(ctx.settings.costPerKmCents) }} euro/km sarebbero {{ suggerito }} euro: puoi arrotondare.</p>
      <label>Note (opzionale)</label><input v-model="form.note" placeholder="es. via autostrada, pedaggio compreso">
      <label style="display:flex;gap:.5rem;align-items:center"><input type="checkbox" v-model="form.active" style="width:auto"> Disponibile per i nuovi viaggi</label>
      <div class="row" style="margin-top:1rem">
        <button :disabled="busy" @click="salva">{{ form.id ? 'Salva modifiche' : 'Crea tratta' }}</button>
        <button v-if="form.id" class="secondary" @click="annulla">Annulla</button>
      </div>
      <p v-if="msg" :class="ok ? 'ok' : 'error'">{{ msg }}</p>
    </div>

    <div class="card">
      <h2>Tratte ({{ tratte.length }})</h2>
      <p v-if="!tratte.length" class="muted">Nessuna tratta: creane una qui sopra.</p>
      <div v-for="t in tratte" :key="t.id" style="border-bottom:1px solid var(--line);padding:.5rem 0">
        <div class="row">
          <strong>{{ t.name }}</strong>
          <span style="text-align:right">{{ t.km }} km - <strong>{{ euro(t.costCents) }} euro</strong></span>
        </div>
        <p class="muted" style="margin:.25rem 0" v-if="t.from || t.to">{{ t.from }} &rarr; {{ t.to }}</p>
        <p class="muted" style="margin:.25rem 0" v-if="t.note">{{ t.note }}</p>
        <p class="error" style="margin:.25rem 0" v-if="t.active === false">Non disponibile per i nuovi viaggi</p>
        <div class="row">
          <button class="secondary" @click="modifica(t)">Modifica</button>
          <button class="secondary" @click="attiva(t)">{{ t.active === false ? 'Riattiva' : 'Disattiva' }}</button>
          <button class="danger" @click="elimina(t)">Elimina</button>
        </div>
      </div>
    </div>`,
  setup() {
    const ctx = inject('ctx');
    const form = reactive(vuota());
    const busy = ref(false); const msg = ref(''); const ok = ref(false);
    const tratte = computed(() => routeList(ctx.settings.routes));
    const suggerito = computed(() => (form.km > 0 ? formatEuro(rideCostCents(form.km, ctx.settings.costPerKmCents)) : ''));

    // Aggiorna la copia locale delle impostazioni, così il resto dell'app vede subito il cambio
    const applica = (id, route) => {
      const routes = { ...(ctx.settings.routes ?? {}) };
      if (route) routes[id] = route; else delete routes[id];
      ctx.settings.routes = routes;
    };
    const esegui = async (fn, testo) => {
      busy.value = true; msg.value = '';
      try { await fn(); ok.value = true; msg.value = testo; } catch (e) { ok.value = false; msg.value = messaggio(e); } finally { busy.value = false; }
    };

    const salva = () => {
      const r = normalizeRoute({ ...form, costo: form.costo || suggerito.value });
      if (!r.ok) { ok.value = false; msg.value = r.error; return; }
      let id = form.id;
      if (!id) {
        id = routeId(r.route.name);
        while (ctx.settings.routes?.[id]) id = `${id}-2`;
      }
      esegui(async () => {
        await saveRoute(id, r.route);
        applica(id, r.route);
        Object.assign(form, vuota());
      }, form.id ? 'Tratta aggiornata. Vale per i viaggi nuovi.' : 'Tratta creata.');
    };
    const modifica = (t) => {
      Object.assign(form, { ...t, costo: formatEuro(t.costCents) });
      window.scrollTo({ top: 0, behavior: 'smooth' });
    };
    const attiva = (t) => {
      const route = { ...t, active: t.active === false };
      delete route.id;
      esegui(async () => { await saveRoute(t.id, route); applica(t.id, route); }, route.active ? 'Tratta riattivata.' : 'Tratta disattivata.');
    };
    const elimina = (t) => {
      if (!confirm(`Eliminare la tratta "${t.name}"? I viaggi già fatti restano invariati.`)) return;
      esegui(async () => { await deleteRoute(t.id); applica(t.id, null); if (form.id === t.id) Object.assign(form, vuota()); }, 'Tratta eliminata.');
    };

    return {
      ctx, form, busy, msg, ok, tratte, suggerito, salva, modifica, attiva, elimina,
      annulla: () => Object.assign(form, vuota()), euro: formatEuro,
    };
  },
};
