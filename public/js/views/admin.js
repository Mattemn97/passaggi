// Pannello admin: utenti, viaggi (con registro modifiche), pagamenti, impostazioni ed export CSV.
import { ref, reactive, computed, inject } from 'https://unpkg.com/vue@3.5.13/dist/vue.esm-browser.prod.js';
import { setUserAdminFields, saveSettings } from '../services/users.js';
import { adminUpdateRide, deleteRide, confirmSettlement, deleteSettlement } from '../services/rides.js';
import { rideCostCents, formatEuro } from '../core/saldi.js';
import { filterByRange, toCsv, toDate } from '../core/statistiche.js';
import { routeList, routeMap, euroToCents } from '../core/tratte.js';
import { messaggio, formatDate, toInputDate, downloadText } from '../util.js';

export const Admin = {
  template: `
    <div class="tabs">
      <button v-for="(l, k) in tabs" :key="k" :class="{ secondary: tab !== k }" @click="tab = k">{{ l }}</button>
    </div>

    <div class="card" v-if="tab === 'utenti'">
      <h2>Utenti</h2>
      <p class="muted">Scegli il ruolo dall'elenco. Un utente bloccato non può più usare il sito.</p>
      <table>
        <tr v-for="u in ctx.users" :key="u.id">
          <td>{{ u.name }}<br><small class="muted">{{ u.email }}</small></td>
          <td>
            <select :value="u.role" :disabled="u.id === ctx.me.id" @change="act(() => setUserAdminFields(u.id, { role: $event.target.value }), true)">
              <option value="user">user</option><option value="admin">admin</option>
            </select>
          </td>
          <td>
            <button v-if="u.id !== ctx.me.id" :class="u.disabled ? 'secondary' : 'danger'" @click="blocca(u)">{{ u.disabled ? 'Sblocca' : 'Blocca' }}</button>
          </td>
        </tr>
      </table>
    </div>

    <template v-if="tab === 'viaggi'">
      <div class="card">
        <div class="row">
          <div><label>Dal</label><input type="date" v-model="f.dal"></div>
          <div><label>Al</label><input type="date" v-model="f.al"></div>
          <div><label>Utente</label>
            <select v-model="f.uid"><option value="">Tutti</option><option v-for="u in ctx.users" :value="u.id">{{ u.name }}</option></select>
          </div>
        </div>
        <p class="muted">{{ viaggi.length }} viaggi</p>
      </div>
      <div class="card" v-for="r in viaggi" :key="r.id">
        <div class="row"><strong>{{ r.route || 'Km manuali' }}</strong><span class="muted" style="text-align:right">{{ fmtDate(r.date) }}</span></div>
        <p class="muted" style="margin:.25rem 0">{{ r.driverName }} - {{ r.km }} km - {{ euro(r.totalCostCents) }} euro - {{ r.status }}</p>
        <p style="margin:.25rem 0">Passeggeri: {{ Object.values(r.passengerNames || {}).join(', ') || 'nessuno' }}</p>
        <button class="secondary" @click="apri(r)">{{ edit.id === r.id ? 'Chiudi modifica' : 'Modifica' }}</button>
        <div v-if="edit.id === r.id" style="margin-top:.75rem">
          <div class="row">
            <div><label>Km</label><input type="number" step="0.1" min="0.1" v-model.number="edit.km"></div>
            <div><label>Costo totale (euro)</label><input v-model="edit.costo" inputmode="decimal"></div>
            <div><label>Stato</label>
              <select v-model="edit.status"><option value="open">aperto</option><option value="closed">chiuso</option><option value="annullato">annullato</option></select>
            </div>
          </div>
          <label>Passeggeri</label>
          <div v-for="uid in edit.passengers" :key="uid" class="row">
            <span>{{ nome(uid) }}</span><button class="secondary" @click="edit.passengers = edit.passengers.filter(p => p !== uid)">Togli</button>
          </div>
          <div class="row">
            <select v-model="edit.aggiungi"><option value="">Aggiungi passeggero...</option>
              <option v-for="u in ctx.users.filter(u => u.id !== r.driverId && !edit.passengers.includes(u.id))" :value="u.id">{{ u.name }}</option>
            </select>
            <button class="secondary" :disabled="!edit.aggiungi" @click="edit.passengers.push(edit.aggiungi); edit.aggiungi = ''">Aggiungi</button>
          </div>
          <div class="row" style="margin-top:.75rem">
            <button @click="salva(r)">Salva modifiche</button>
            <button class="danger" @click="elimina(r)">Elimina viaggio</button>
          </div>
          <details v-if="r.auditLog && r.auditLog.length" style="margin-top:.75rem">
            <summary>Registro modifiche ({{ r.auditLog.length }})</summary>
            <p v-for="(a, i) in r.auditLog" :key="i" class="muted">{{ fmtDate(a.at) }} - {{ a.by }}: {{ a.what }}</p>
          </details>
        </div>
      </div>
    </template>

    <div class="card" v-if="tab === 'pagamenti'">
      <h2>Pagamenti</h2>
      <p v-if="!ctx.settlements.length" class="muted">Nessun pagamento.</p>
      <div v-for="p in ctx.settlements" :key="p.id" class="row" style="margin-bottom:.5rem">
        <span>{{ nome(p.fromUser) }} a {{ nome(p.toUser) }}: {{ euro(p.amountCents) }} euro ({{ p.status === 'confirmed' ? 'confermato' : 'in attesa' }})</span>
        <button v-if="p.status === 'pending'" @click="act(() => confirmSettlement(p.id))">Conferma</button>
        <button class="danger" @click="confirm('Eliminare il pagamento?') && act(() => deleteSettlement(p.id))">Elimina</button>
      </div>
    </div>

    <div class="card" v-if="tab === 'impostazioni'">
      <h2>Impostazioni</h2>
      <label>Tariffa al km (centesimi)</label><input v-model.number="s.costPerKmCents" type="number" min="1" step="1">
      <label>Divisione del costo (vale per i viaggi nuovi)</label>
      <select v-model="s.splitMode">
        <option value="tutti">Tra autista e passeggeri</option>
        <option value="passeggeri">Solo tra i passeggeri</option>
      </select>
      <h3>Tratte fisse</h3>
      <p class="muted">Ogni tratta ha km e costo stabiliti: chi guida la sceglie dall'elenco e nessuno deve fare conti.
        Il costo proposto è km x tariffa, ma puoi arrotondarlo (es. 5,00 euro).</p>
      <table>
        <tr><th>Tratta</th><th>Km</th><th>Costo euro</th><th></th></tr>
        <tr v-for="(t, i) in tratte" :key="i">
          <td><input v-model="t.name" placeholder="es. Trento - Rovereto"></td>
          <td style="width:5rem"><input v-model.number="t.km" type="number" step="0.1" min="0.1" @change="proponi(t)"></td>
          <td style="width:6rem"><input v-model="t.costo" inputmode="decimal" :placeholder="suggerito(t)"></td>
          <td style="width:4rem"><button class="secondary" @click="tratte.splice(i, 1)">Togli</button></td>
        </tr>
      </table>
      <button class="secondary" style="margin-top:.5rem" @click="tratte.push({ id: '', name: '', km: null, costo: '' })">Aggiungi tratta</button>
      <div class="row" style="margin-top:1rem"><button @click="salvaImpostazioni">Salva impostazioni</button></div>
    </div>

    <div class="card" v-if="tab === 'export'">
      <h2>Export CSV</h2>
      <p class="muted">File con separatore ";" apribili con Excel. Usa i filtri della scheda Viaggi.</p>
      <div class="row">
        <button @click="exportViaggi">Viaggi</button>
        <button @click="exportPagamenti">Pagamenti</button>
      </div>
    </div>

    <p v-if="msg" :class="ok ? 'ok' : 'error'">{{ msg }}</p>`,
  setup() {
    const ctx = inject('ctx');
    const tab = ref('utenti');
    const tabs = { utenti: 'Utenti', viaggi: 'Viaggi', pagamenti: 'Pagamenti', impostazioni: 'Impostazioni', export: 'Export' };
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
      if (edit.km !== r.km) {
        const km = Math.round(edit.km * 10) / 10;
        changes.km = km;
        note.push(`km ${r.km} -> ${km}`);
      }
      // Il costo scritto a mano vince; se cambiano solo i km di un viaggio a km manuali si ricalcola
      const costoScritto = euroToCents(edit.costo);
      if (costoScritto === null) { msg.value = 'Costo non valido.'; ok.value = false; return; }
      let costo = costoScritto;
      if (costoScritto === r.totalCostCents && changes.km !== undefined && !r.routeId) costo = rideCostCents(changes.km, r.costPerKmCents);
      if (costo !== r.totalCostCents) {
        changes.totalCostCents = costo;
        note.push(`costo ${formatEuro(r.totalCostCents)} -> ${formatEuro(costo)} euro`);
      }
      if (edit.status !== r.status) { changes.status = edit.status; note.push(`stato ${r.status} -> ${edit.status}`); }
      const prima = (r.passengers ?? []).join(','); const dopo = edit.passengers.join(',');
      if (prima !== dopo) {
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

    const s = reactive({ costPerKmCents: ctx.settings.costPerKmCents ?? 25, splitMode: ctx.settings.splitMode ?? 'tutti' });
    const tratte = reactive(routeList(ctx.settings.routes).map((t) => ({ ...t, costo: formatEuro(t.costCents) })));
    const suggerito = (t) => (t.km > 0 ? formatEuro(rideCostCents(t.km, s.costPerKmCents)) : '');
    const proponi = (t) => { if (!t.costo) t.costo = suggerito(t); };
    const salvaImpostazioni = () => act(async () => {
      const righe = tratte.map((t) => ({ id: t.id, name: t.name, km: t.km, costCents: euroToCents(t.costo || suggerito(t)) }));
      const routes = routeMap(righe);
      const nuove = { costPerKmCents: Math.round(s.costPerKmCents), splitMode: s.splitMode, routes };
      await saveSettings(nuove);
      Object.assign(ctx.settings, nuove);
    });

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
      ctx, tab, tabs, msg, ok, act, nome, f, viaggi, edit, apri, salva, elimina, blocca, s, tratte, suggerito, proponi, salvaImpostazioni,
      exportViaggi, exportPagamenti, setUserAdminFields, confirmSettlement, deleteSettlement,
      euro: formatEuro, fmtDate: formatDate, confirm: (t) => window.confirm(t),
    };
  },
};
