// Scheda admin "Sondaggio": prepara il messaggio WhatsApp per i passaggi del giorno dopo.
// Tutto avviene nel browser: gli orari fissi stanno in settings/global.pollTimes,
// le scelte della sera prima restano su questo dispositivo.
import { ref, reactive, computed, inject, watch } from 'https://unpkg.com/vue@3.5.13/dist/vue.esm-browser.prod.js';
import { saveSettingsField } from '../services/users.js';
import { routeList } from '../core/tratte.js';
import { nextWorkingDay, dayLabel, normalizeTimes, pollOptions, pollMessage } from '../core/sondaggio.js';
import { messaggio, toInputDate } from '../util.js';

const MAX_VOCI_WHATSAPP = 12;
const ricorda = (k, v) => localStorage.setItem(`sondaggio.${k}`, JSON.stringify(v));
const ricordato = (k, d) => { try { return JSON.parse(localStorage.getItem(`sondaggio.${k}`)) ?? d; } catch { return d; } };

export const SondaggioAdmin = {
  template: `
    <div class="grid wide">
      <div>
        <div class="card">
          <h2>Sondaggio di {{ etichetta }}</h2>
          <label>Giorno</label><input type="date" v-model="giorno">
          <label>Tratte</label>
          <label class="check" v-for="t in tratte" :key="t.id" style="margin-top:.4rem">
            <input type="checkbox" :value="t.name" v-model="scelta.tratte"> {{ t.name }}
          </label>
          <label>Orari</label>
          <p v-if="!orari.length" class="muted">Nessun orario fisso: aggiungili qui sotto.</p>
          <div class="swatches">
            <label class="check pill" v-for="o in orari" :key="o" style="margin:0;padding:.4rem .7rem">
              <input type="checkbox" :value="o" v-model="scelta.orari"> {{ o }}
            </label>
          </div>
          <label class="check"><input type="checkbox" v-model="scelta.altro"> Aggiungi "Altro orario" per ogni tratta</label>
        </div>
        <div class="card">
          <h2>Orari fissi</h2>
          <p class="muted">Si scrivono una volta e vengono riproposti ogni sera. Separali con una virgola.</p>
          <input v-model="testoOrari" placeholder="es. 7:30, 8:00, 16:30, 17:00">
          <div class="actions"><button class="secondary" :disabled="busy" @click="salvaOrari">Salva orari</button></div>
        </div>
      </div>
      <div class="card">
        <h2>Messaggio</h2>
        <p v-if="!voci.length" class="muted">Scegli almeno una tratta e un orario.</p>
        <template v-else>
          <textarea readonly rows="12" :value="testo" style="font-family:inherit"></textarea>
          <div class="actions">
            <button @click="copia(testo)">Copia messaggio</button>
            <a class="btn secondary" :href="'https://wa.me/?text=' + encodeURIComponent(testo)" target="_blank" rel="noopener">Apri in WhatsApp</a>
          </div>
          <h3 style="margin-top:1.5rem">Voci per il sondaggio WhatsApp</h3>
          <p class="muted">In WhatsApp: allega, Sondaggio, poi copia qui ogni voce nel suo campo.
            <span v-if="voci.length > max" class="error"> WhatsApp accetta al massimo {{ max }} voci: ne hai {{ voci.length }}, togli qualche tratta o orario.</span></p>
          <div class="list-row" v-for="(v, i) in voci" :key="v">
            <span class="grow">{{ i + 1 }}. {{ v }}</span>
            <button class="ghost" @click="copia(v)">Copia</button>
          </div>
        </template>
        <p v-if="msg" :class="ok ? 'ok' : 'error'">{{ msg }}</p>
      </div>
    </div>`,
  setup() {
    const ctx = inject('ctx');
    const tratte = computed(() => routeList(ctx.settings.routes).filter((t) => t.active !== false));
    const orari = computed(() => ctx.settings.pollTimes ?? []);
    const giorno = ref(toInputDate(nextWorkingDay()));
    const etichetta = computed(() => dayLabel(new Date(`${giorno.value}T12:00`)));
    const scelta = reactive({ tratte: ricordato('tratte', []), orari: ricordato('orari', []), altro: ricordato('altro', true) });
    watch(scelta, () => { ricorda('tratte', scelta.tratte); ricorda('orari', scelta.orari); ricorda('altro', scelta.altro); }, { deep: true });

    // Ordine stabile: tratte come nell'elenco, orari crescenti
    const voci = computed(() => pollOptions(
      tratte.value.map((t) => t.name).filter((n) => scelta.tratte.includes(n)),
      orari.value.filter((o) => scelta.orari.includes(o)),
      scelta.altro,
    ).filter(() => scelta.orari.length || scelta.altro));
    const testo = computed(() => pollMessage(new Date(`${giorno.value}T12:00`), voci.value));

    const busy = ref(false); const msg = ref(''); const ok = ref(false);
    const testoOrari = ref(orari.value.join(', '));
    const salvaOrari = async () => {
      busy.value = true; msg.value = '';
      try {
        const lista = normalizeTimes(testoOrari.value.split(','));
        await saveSettingsField('pollTimes', lista);
        ctx.settings.pollTimes = lista;
        testoOrari.value = lista.join(', ');
        ok.value = true; msg.value = 'Orari salvati.';
      } catch (e) { ok.value = false; msg.value = messaggio(e); } finally { busy.value = false; }
    };
    const copia = async (t) => {
      try { await navigator.clipboard.writeText(t); ok.value = true; msg.value = 'Copiato.'; } catch (e) { ok.value = false; msg.value = messaggio(e); }
    };
    return { tratte, orari, giorno, etichetta, scelta, voci, testo, testoOrari, salvaOrari, copia, busy, msg, ok, max: MAX_VOCI_WHATSAPP };
  },
};
