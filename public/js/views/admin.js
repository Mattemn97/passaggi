// Pannello admin: utenti, viaggi (con registro modifiche), tratte, pagamenti ed export CSV.
import { ref, reactive, computed, inject } from 'https://unpkg.com/vue@3.5.13/dist/vue.esm-browser.prod.js';
import { setUserAdminFields } from '../services/users.js';
import { adminUpdateRide, deleteRide, confirmSettlement, deleteSettlement } from '../services/rides.js';
import { formatEuro } from '../core/saldi.js';
import { filterByRange, toCsv, toDate } from '../core/statistiche.js';
import { euroToCents } from '../core/tratte.js';
import { TratteAdmin } from './tratte-admin.js';
import { InvitiAdmin } from './inviti.js';
import { SondaggioAdmin } from './sondaggio-admin.js';
import { SchedaViaggio } from './viaggi.js';
import { messaggio, formatDate, toInputDate, downloadText } from '../util.js';

export const Admin = {
  components: { TratteAdmin, InvitiAdmin, SondaggioAdmin, SchedaViaggio },
  template: `
    <div class="page-head"><h1>Amministrazione</h1></div>
    <div class="tabs">
      <button v-for="(l, k) in tabs" :key="k" :class="{ on: tab === k }" @click="tab = k; msg = ''">{{ l }}</button>
    </div>
    <p v-if="msg" :class="ok ? 'ok' : 'error'">{{ msg }}</p>

    <div class="card" v-if="tab === 'utenti'">
      <h2>Utenti ({{ ctx.users.length }})</h2>
      <p class="muted">Scegli il ruolo dall'elenco. Un utente bloccato non può più usare il sito.</p>
      <div class="list-row" v-for="u in ctx.users" :key="u.id">
        <span class="grow">
          <strong>{{ u.name }}</strong> <span class="pill danger" v-if="u.disabled">bloccato</span><br>
          <small>{{ u.email }}</small>
        </span>
        <select :value="u.role" :disabled="u.id === ctx.me.id" style="width:auto" @change="act(() => setUserAdminFields(u.id, { role: $event.target.value }), true)">
          <option value="user">Utente</option><option value="admin">Admin</option>
        </select>
        <button v-if="u.id !== ctx.me.id" :class="u.disabled ? 'secondary' : 'danger'" @click="blocca(u)">{{ u.disabled ? 'Sblocca' : 'Blocca' }}</button>
      </div>
    </div>

    <template v-if="tab === 'viaggi'">
      <div class="card">
        <div class="fields" style="grid-template-columns:repeat(auto-fit,minmax(180px,1fr))">
          <div><label>Dal</label><input type="date" v-model="f.dal"></div>
          <div><label>Al</label><input type="date" v-model="f.al"></div>
          <div><label>Utente</label>
            <select v-model="f.uid"><option value="">Tutti</option><option v-for="u in ctx.users" :value="u.id">{{ u.name }}</option></select>
          </div>
        </div>
        <p class="muted">{{ viaggi.length }} viaggi</p>
      </div>
      <div class="grid cols">
        <div class="card" v-for="r in viaggi" :key="r.id">
          <SchedaViaggio :r="r" />
          <div class="actions"><button class="secondary" @click="apri(r)">{{ edit.id === r.id ? 'Chiudi modifica' : 'Modifica' }}</button></div>
          <div v-if="edit.id === r.id">
            <div class="fields">
              <div><label>Km</label><input type="number" step="0.1" min="0.1" v-model.number="edit.km"></div>
              <div><label>Costo totale (euro)</label><input v-model="edit.costo" inputmode="decimal"></div>
            </div>
            <label>Stato</label>
            <select v-model="edit.status"><option value="open">aperto</option><option value="closed">chiuso</option><option value="annullato">annullato</option></select>
            <label>Passeggeri</label>
            <div class="list-row" v-for="uid in edit.passengers" :key="uid">
              <span class="grow">{{ nome(uid) }}</span><button class="ghost" @click="edit.passengers = edit.passengers.filter(p => p !== uid)">Togli</button>
            </div>
            <div class="line">
              <select v-model="edit.aggiungi" class="grow" style="flex:1 1 200px"><option value="">Aggiungi passeggero...</option>
                <option v-for="u in ctx.users.filter(u => u.id !== r.driverId && !edit.passengers.includes(u.id))" :value="u.id">{{ u.name }}</option>
              </select>
              <button class="secondary" :disabled="!edit.aggiungi" @click="edit.passengers.push(edit.aggiungi); edit.aggiungi = ''">Aggiungi</button>
            </div>
            <div class="actions">
              <button @click="salva(r)">Salva modifiche</button>
              <button class="danger" @click="elimina(r)">Elimina viaggio</button>
            </div>
            <details v-if="r.auditLog && r.auditLog.length" style="margin-top:.75rem">
              <summary>Registro modifiche ({{ r.auditLog.length }})</summary>
              <p v-for="(a, i) in r.auditLog" :key="i"><small>{{ fmtDate(a.at) }} - {{ a.by }}: {{ a.what }}</small></p>
            </details>
          </div>
        </div>
      </div>
    </template>

    <TratteAdmin v-if="tab === 'tratte'" />
    <InvitiAdmin v-if="tab === 'inviti'" />
    <SondaggioAdmin v-if="tab === 'sondaggio'" />

    <div class="card" v-if="tab === 'pagamenti'">
      <h2>Pagamenti</h2>
      <p v-if="!ctx.settlements.length" class="muted">Nessun pagamento.</p>
      <div class="list-row" v-for="p in ctx.settlements" :key="p.id">
        <span class="grow">{{ nome(p.fromUser) }} &rarr; {{ nome(p.toUser) }}<br><strong>{{ euro(p.amountCents) }} euro</strong>
          <span class="pill" :class="p.status === 'confirmed' ? 'ok' : 'accent'">{{ p.status === 'confirmed' ? 'confermato' : 'in attesa' }}</span></span>
        <button v-if="p.status === 'pending'" @click="act(() => confirmSettlement(p.id))">Conferma</button>
        <button class="danger" @click="confirm('Eliminare il pagamento?') && act(() => deleteSettlement(p.id))">Elimina</button>
      </div>
    </div>

    <div class="grid cols" v-if="tab === 'export'">
    <div class="card">
      <h2>Viaggi</h2>
      <p class="muted">Tutti i viaggi che rispettano i filtri della scheda Viaggi ({{ viaggi.length }}): data, tratta, km, costo, autista, passeggeri e stato.</p>
      <div class="actions"><button @click="exportViaggi">Scarica viaggi (CSV)</button></div>
    </div>
    <div class="card">
      <h2>Pagamenti</h2>
      <p class="muted">Tutti i pagamenti ({{ ctx.settlements.length }}), confermati e in attesa.</p>
      <div class="actions"><button @click="exportPagamenti">Scarica pagamenti (CSV)</button></div>
    </div>
    <p class="muted" style="grid-column:1/-1">I file usano il separatore ";" e si aprono direttamente con Excel.</p>
    </div>`,
  setup() {
    const ctx = inject('ctx');
    const tab = ref('viaggi');
    const tabs = { sondaggio: 'Sondaggio', viaggi: 'Viaggi', tratte: 'Tratte', utenti: 'Utenti', inviti: 'Inviti', pagamenti: 'Pagamenti', export: 'Export' };
    const msg = ref(''); const ok = ref(false);
    const act = async (fn, reload = false) => {
      msg.value = '';
      try { await fn(); ok.value = true; msg.value = 'Salvato.'; if (reload) await ctx.reloadUsers(); } catch (e) { ok.value = false; msg.value = messaggio(e); }
    };
    const nome = (uid) => ctx.usersById[uid]?.name ?? 'utente';

    const f = reactive({ dal: '', al: '', uid: '' });
    const viaggi = computed(() => filterByRange(
      ctx.rides, f.dal ? new Date(`${f.dal}T00:00`) : null, f.al ? new Date(`${f.al}T23:59:59`) : null,
    ).filter((r) => !f.uid || r.driverId === f.uid || (r.passengers ?? []).includes(f.uid)));

    const edit = reactive({ id: null, km: 0, costo: '', status: 'open', passengers: [], aggiungi: '' });
    const apri = (r) => {
      if (edit.id === r.id) { edit.id = null; return; }
      Object.assign(edit, { id: r.id, km: r.km, costo: formatEuro(r.totalCostCents), status: r.status, passengers: [...(r.passengers ?? [])], aggiungi: '' });
    };
    const salva = (r) => {
      const changes = {}; const note = [];
      const km = Math.round(edit.km * 10) / 10;
      if (km !== r.km) { changes.km = km; note.push(`km ${r.km} -> ${km}`); }
      const costo = euroToCents(edit.costo);
      if (costo === null) { msg.value = 'Costo non valido.'; ok.value = false; return; }
      if (costo !== r.totalCostCents) {
        changes.totalCostCents = costo;
        note.push(`costo ${formatEuro(r.totalCostCents)} -> ${formatEuro(costo)} euro`);
      }
      if (edit.status !== r.status) { changes.status = edit.status; note.push(`stato ${r.status} -> ${edit.status}`); }
      if ((r.passengers ?? []).join(',') !== edit.passengers.join(',')) {
        changes.passengers = [...edit.passengers];
        changes.passengerNames = Object.fromEntries(edit.passengers.map((uid) => [uid, nome(uid)]));
        note.push(`passeggeri: ${edit.passengers.map(nome).join(', ') || 'nessuno'}`);
      }
      if (!note.length) { msg.value = 'Nessuna modifica.'; ok.value = false; return; }
      act(() => adminUpdateRide(r.id, changes, ctx.me, note.join('; ')));
    };
    const elimina = (r) => {
      if (!confirm('Eliminare definitivamente il viaggio? I saldi verranno ricalcolati senza di lui.')) return;
      edit.id = null;
      act(() => deleteRide(r.id));
    };
    const blocca = (u) => {
      if (!u.disabled && !confirm(`Bloccare ${u.name}?`)) return;
      act(() => setUserAdminFields(u.id, { disabled: !u.disabled }), true);
    };

    const data = (v) => (v ? toDate(v).toLocaleString('it-IT') : '');
    const exportViaggi = () => downloadText(`viaggi-${toInputDate(new Date())}.csv`, toCsv(viaggi.value, [
      { label: 'Data', value: (r) => data(r.date) },
      { label: 'Tratta', value: (r) => r.route },
      { label: 'Km', value: (r) => String(r.km).replace('.', ',') },
      { label: 'Costo euro', value: (r) => formatEuro(r.totalCostCents) },
      { label: 'Autista', value: (r) => r.driverName },
      { label: 'Passeggeri', value: (r) => Object.values(r.passengerNames ?? {}).join(', ') },
      { label: 'Stato', value: (r) => r.status },
    ]));
    const exportPagamenti = () => downloadText(`pagamenti-${toInputDate(new Date())}.csv`, toCsv(ctx.settlements, [
      { label: 'Creato', value: (p) => data(p.createdAt) },
      { label: 'Da', value: (p) => nome(p.fromUser) },
      { label: 'A', value: (p) => nome(p.toUser) },
      { label: 'Importo euro', value: (p) => formatEuro(p.amountCents) },
      { label: 'Stato', value: (p) => p.status },
      { label: 'Confermato', value: (p) => data(p.confirmedAt) },
    ]));

    return {
      ctx, tab, tabs, msg, ok, act, nome, f, viaggi, edit, apri, salva, elimina, blocca,
      exportViaggi, exportPagamenti, setUserAdminFields, confirmSettlement, deleteSettlement,
      euro: formatEuro, fmtDate: formatDate, confirm: (t) => window.confirm(t),
    };
  },
};
