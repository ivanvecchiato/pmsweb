<template>
  <div class="settings-page">
    <div class="header">
      <h1>Regole prezzi hotel</h1>
      <p>Configura la modalità globale di calcolo prezzi per l'hotel.</p>
    </div>

    <section class="card">
      <h2>Modalità Prezzo</h2>
      <div class="mode-grid">
        <label class="mode-card" :class="{ active: form.mode === 'room' }">
          <input v-model="form.mode" type="radio" value="room" />
          <span>Per camera</span>
          <small>La tariffa di listino è il prezzo camera/notte.</small>
        </label>

        <label class="mode-card" :class="{ active: form.mode === 'person' }">
          <input v-model="form.mode" type="radio" value="person" />
          <span>Per persona</span>
          <small>La tariffa di listino è il prezzo persona/notte.</small>
        </label>
      </div>
    </section>

    <section class="card">
      <h2>Age Bands Bambini</h2>
      <p class="hint">Ogni fascia può usare sconto percentuale oppure prezzo fisso (es. culla infant).</p>

      <div class="bands-table">
        <div class="bands-row bands-head">
          <span>Label</span>
          <span>Età Min</span>
          <span>Età Max</span>
          <span>Tipo</span>
          <span>Valore</span>
          <span></span>
        </div>

        <div v-for="(band, index) in form.ageBands" :key="index" class="bands-row">
          <input v-model="band.label" type="text" placeholder="es. Child" />
          <input v-model.number="band.minAge" type="number" min="0" />
          <input v-model.number="band.maxAge" type="number" min="0" />
          <select v-model="band.pricingType">
            <option value="discount">Sconto %</option>
            <option value="fixed">Prezzo fisso</option>
          </select>
          <input
            v-if="band.pricingType === 'discount'"
            v-model.number="band.discountPct"
            type="number"
            min="0"
            max="100"
            step="0.01"
            placeholder="%"
          />
          <input
            v-else
            v-model.number="band.fixedPrice"
            type="number"
            min="0"
            step="0.01"
            placeholder="€"
          />
          <button type="button" class="btn btn-danger" @click="removeBand(index)">Rimuovi</button>
        </div>
      </div>

      <div class="actions-inline">
        <button type="button" class="btn btn-secondary" @click="addBand">+ Aggiungi Banda</button>
      </div>
    </section>

    <section class="card">
      <h2>Altri Parametri</h2>
      <div class="params-grid">
        <label>
          Letto aggiuntivo (sconto % sul prezzo intero)
          <input v-model.number="form.extraBedDiscountPct" type="number" min="0" max="100" step="0.01" />
        </label>
        <label>
          Dal terzo adulto (sconto %)
          <input v-model.number="form.thirdBedDiscountPct" type="number" min="0" max="100" step="0.01" />
        </label>
      </div>
    </section>

    <section class="card">
      <h2>Tassa di Soggiorno</h2>
      <div class="params-grid">
        <label class="checkbox-stack">
          <span>Abilita tassa</span>
          <input v-model="form.overnightTax.enabled" type="checkbox" />
        </label>

        <label class="checkbox-stack">
          <span>Applicazione tutto l'anno</span>
          <input v-model="form.overnightTax.allYear" type="checkbox" :disabled="!form.overnightTax.enabled" />
        </label>

        <label>
          Importo per persona/notte (€)
          <input
            v-model.number="form.overnightTax.amountPerPerson"
            type="number"
            min="0"
            step="0.01"
            :disabled="!form.overnightTax.enabled"
          />
        </label>

        <label>
          Esenzione bambini sotto età
          <input
            v-model.number="form.overnightTax.childExemptUnderAge"
            type="number"
            min="0"
            step="1"
            :disabled="!form.overnightTax.enabled"
          />
        </label>

        <label>
          Giorni massimi tassabili
          <input
            v-model.number="form.overnightTax.maxDays"
            type="number"
            min="1"
            step="1"
            :disabled="!form.overnightTax.enabled"
          />
        </label>

        <label>
          Inizio applicazione
          <input
            v-model="form.overnightTax.startDate"
            type="date"
            :disabled="!form.overnightTax.enabled || form.overnightTax.allYear"
          />
        </label>

        <label>
          Fine applicazione
          <input
            v-model="form.overnightTax.endDate"
            type="date"
            :disabled="!form.overnightTax.enabled || form.overnightTax.allYear"
          />
        </label>

        <label class="full-width tax-payment-method">
          Modalità di pagamento predefinita
          <select
            v-model="form.overnightTax.defaultPaymentMethodId"
            :disabled="!form.overnightTax.enabled"
          >
            <option v-for="method in hotelPaymentMethods" :key="method.id" :value="method.id">
              {{ method.name }}
            </option>
          </select>
        </label>
      </div>
      <p class="hint tax-hint">
        La tassa viene salvata in policy ma non compare nei preventivi. Sara mostrata solo nel conto dedicato.
      </p>
    </section>

    <section class="card">
      <h2>Minimum stay predefinito</h2>
      <div class="params-grid">
        <label v-for="board in ['BB', 'HB', 'FB']" :key="board">
          {{ board }}
          <input v-model.number="form.minimumStay[board]" type="number" min="1" step="1" required />
        </label>
      </div>
    </section>

    <section class="card">
      <h2>Late checkout</h2>
      <div class="params-grid">
        <label for="late-checkout-fee">
          Supplemento per prenotazione (€)
          <input id="late-checkout-fee" name="lateCheckoutFee" v-model.number="form.lateCheckoutFee" type="number" min="0" step="0.01" />
        </label>
      </div>
      <p class="hint">Lascia vuoto per disattivare il late checkout. Inserisci 0 per offrirlo gratis.</p>
    </section>

    <section class="card beach-note">
      <h2>Nota modalità Beach</h2>
      <p>
        In modalità beach il prezzo è per posto ombrellone, equivalente al modello "per camera"
        lato hotel. Questa policy è fissa e non modificabile.
      </p>
    </section>

    <div class="footer-actions">
      <button type="button" class="btn btn-secondary" @click="loadForm" :disabled="loading">Ricarica</button>

      <button type="button" class="btn btn-primary" @click="save" :disabled="loading">Salva Policy</button>
    </div>
  </div>
</template>

<script setup>
import { ref, onMounted, onUnmounted } from 'vue'
import axios from 'axios'
import { doc, onSnapshot } from 'firebase/firestore'
import { getFirebaseDb, isFirebaseRemoteMode } from '@/services/firebaseClient'
import { usePricing } from '@/composables/usePricing'

const { loadHotelPricingPolicy } = usePricing()

const loading = ref(false)
const form = ref({
  mode: 'room',
  minimumStay: { BB: 3, HB: 3, FB: 3 },
  boardChargeMode: 'per_person',
  extraBedDiscountPct: 0,
  thirdBedDiscountPct: 0,
  lateCheckoutFee: null,
  overnightTax: {
    enabled: false,
    allYear: true,
    startDate: '',
    endDate: '',
    amountPerPerson: 0,
    childExemptUnderAge: 3,
    maxDays: 10,
    defaultPaymentMethodId: null
  },
  ageBands: []
})

const loadedHotelSection = ref({})
const hotelPaymentMethods = ref([])

const normalizeForm = (value) => {
  let extraBedDiscountPct = Number(value?.extraBedDiscountPct)
  if (!Number.isFinite(extraBedDiscountPct)) extraBedDiscountPct = 0

  let thirdBedDiscountPct = Number(value?.thirdBedDiscountPct)
  if (!Number.isFinite(thirdBedDiscountPct)) thirdBedDiscountPct = extraBedDiscountPct

  const ageBands = Array.isArray(value?.ageBands)
    ? value.ageBands
        .map((band) => ({
          label: String(band?.label || ''),
          minAge: Number(band?.minAge),
          maxAge: Number(band?.maxAge),
          pricingType: String(band?.pricingType || '').toLowerCase() === 'fixed' ? 'fixed' : 'discount',
          discountPct: Number.isFinite(Number(band?.discountPct))
            ? Number(band?.discountPct)
            : 0,
          fixedPrice: Number.isFinite(Number(band?.fixedPrice)) ? Number(band.fixedPrice) : 0
        }))
        .filter((band) => Number.isFinite(band.minAge) && Number.isFinite(band.maxAge) && band.maxAge >= band.minAge)
        .map((band) => ({
          ...band,
          discountPct: Math.max(0, Math.min(100, Number(band.discountPct || 0))),
          fixedPrice: Math.max(0, Number(band.fixedPrice || 0))
        }))
        .sort((a, b) => a.minAge - b.minAge)
    : []

  const rawTax = value?.overnightTax || {}
  let amountPerPerson = Number(rawTax?.amountPerPerson)
  if (!Number.isFinite(amountPerPerson)) amountPerPerson = 0

  let childExemptUnderAge = Number(rawTax?.childExemptUnderAge)
  if (!Number.isFinite(childExemptUnderAge)) childExemptUnderAge = 0

  let maxDays = Number(rawTax?.maxDays)
  if (!Number.isFinite(maxDays) || maxDays <= 0) maxDays = 10

  const configuredPaymentMethodId = rawTax?.defaultPaymentMethodId === null || rawTax?.defaultPaymentMethodId === ''
    ? NaN
    : Number(rawTax?.defaultPaymentMethodId)
  const cashPaymentMethod = hotelPaymentMethods.value.find(method => method.name.toLowerCase() === 'contanti')
  const defaultPaymentMethod = hotelPaymentMethods.value.find(method => method.id === configuredPaymentMethodId)
    || cashPaymentMethod
    || hotelPaymentMethods.value[0]

  const overnightTax = {
    enabled: Boolean(rawTax?.enabled),
    allYear: rawTax?.allYear !== false,
    startDate: typeof rawTax?.startDate === 'string' ? rawTax.startDate : '',
    endDate: typeof rawTax?.endDate === 'string' ? rawTax.endDate : '',
    amountPerPerson: Math.max(0, Number(amountPerPerson.toFixed(2))),
    childExemptUnderAge: Math.max(0, Math.floor(childExemptUnderAge)),
    maxDays: Math.max(1, Math.floor(maxDays)),
    defaultPaymentMethodId: defaultPaymentMethod?.id ?? null
  }

  return {
    minimumStay: { ...value.minimumStay },
    mode: String(value?.mode || '').toLowerCase() === 'person' ? 'person' : 'room',
    boardChargeMode: 'per_person',
    extraBedDiscountPct: Math.max(0, Math.min(100, extraBedDiscountPct)),
    thirdBedDiscountPct: Math.max(0, Math.min(100, thirdBedDiscountPct)),
    lateCheckoutFee: value.lateCheckoutFee === '' ? null : value.lateCheckoutFee ?? null,
    overnightTax,
    ageBands
  }
}

const loadHotelPaymentMethods = async () => {
  try {
    const response = await axios.get('/api/pms/getconfigs?section=payments', { mbarDirect: true })
    const configured = Array.isArray(response.data?.hotel)
      ? response.data.hotel
      : (Array.isArray(response.data?.payments?.hotel) ? response.data.payments.hotel : [])
    hotelPaymentMethods.value = configured
      .map(method => ({
        id: Number(method?.id),
        name: String(method?.name || '').trim()
      }))
      .filter(method => Number.isInteger(method.id) && method.id >= 0 && method.name)
  } catch (err) {
    console.error('Errore caricamento metodi di pagamento hotel:', err)
    hotelPaymentMethods.value = []
  }
}

const loadForm = async () => {
  loading.value = true
  try {
    await loadHotelPricingPolicy()
    const res = await axios.get('/api/pms/getconfigs?section=hotel')
    const hotelSection = res?.data && typeof res.data === 'object' ? res.data : {}
    loadedHotelSection.value = hotelSection
    form.value = normalizeForm(hotelSection?.pricing || hotelSection)

  } catch (err) {
    console.error('Errore caricamento policy hotel:', err)
    alert('Errore caricamento policy prezzi')
  } finally {
    loading.value = false
  }
}

const addBand = () => {
  form.value.ageBands.push({
    label: '',
    minAge: 0,
    maxAge: 0,
    pricingType: 'discount',
    discountPct: 0,
    fixedPrice: 0
  })
}

const removeBand = (index) => {
  form.value.ageBands.splice(index, 1)
}

const save = async () => {
  if (Object.values(form.value.minimumStay).length !== 3 || Object.values(form.value.minimumStay).some(value => !Number.isInteger(value) || value < 1)) {
    alert('Minimum stay: inserisci un numero intero di notti maggiore di zero per ogni trattamento')
    return
  }
  loading.value = true
  try {
    const normalizedPricing = normalizeForm(form.value)
    const mergedSection = {
      ...(loadedHotelSection.value || {}),
      pricing: normalizedPricing
    }

    await axios.post('/api/pms/setconfigs', {
      section: 'hotel',
      data: mergedSection
    })

    await loadHotelPricingPolicy()
    loadedHotelSection.value = mergedSection
    alert('Policy prezzi salvata correttamente')
  } catch (err) {
    console.error('Errore salvataggio policy hotel:', err)
    alert(err.response?.data?.error || err.message || 'Errore salvataggio configurazione hotel')
  } finally {
    loading.value = false
  }
}

const handlePmsEvent = event => {
  if (isFirebaseRemoteMode() || event.detail?.type !== 'hotel_pricing_policy_updated') return
  loadForm()
}
let unsubscribeCloudPolicy = null

onMounted(async () => {
  if (isFirebaseRemoteMode()) {
    unsubscribeCloudPolicy = onSnapshot(doc(getFirebaseDb(), 'pms_configs', 'current'), { includeMetadataChanges: true }, snapshot => {
      if (!snapshot.metadata.fromCache) loadForm()
    })
  } else {
    window.addEventListener('pms-event', handlePmsEvent)
  }
  await loadHotelPaymentMethods()
  await loadForm()
})

onUnmounted(() => {
  window.removeEventListener('pms-event', handlePmsEvent)
  if (unsubscribeCloudPolicy) unsubscribeCloudPolicy()
})
</script>

<style scoped>
.settings-page {
  max-width: 1200px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 20px;
  padding: 8px;
}

.header {
  padding: 24px 28px;
  border-radius: 28px;
  background: rgba(255, 255, 255, 0.8);
  border: 1px solid rgba(148, 163, 184, 0.18);
  box-shadow: var(--ds-shadow-card);
  backdrop-filter: blur(18px);
}

.header h1 {
  margin: 0;
  color: var(--ds-text);
  font-size: clamp(1.8rem, 2vw, 2.2rem);
  font-weight: 800;
  letter-spacing: -0.04em;
}

.header p {
  margin: 4px 0 0;
  color: var(--ds-text-soft);
}

.card {
  background: rgba(255, 255, 255, 0.82);
  border: 1px solid rgba(148, 163, 184, 0.18);
  border-radius: 28px;
  padding: 20px;
  box-shadow: var(--ds-shadow-card);
  backdrop-filter: blur(18px);
}

.card h2 {
  margin: 0 0 8px;
  color: var(--ds-text);
  font-size: 1.12rem;
  font-weight: 800;
}

.hint {
  margin: 0 0 12px;
  color: var(--ds-text-soft);
}

.mode-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 12px;
}

.mode-card {
  border: 1px solid rgba(148, 163, 184, 0.18);
  border-radius: 20px;
  padding: 16px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  background: rgba(248, 250, 252, 0.86);
  transition: transform 0.16s ease, box-shadow 0.16s ease, border-color 0.16s ease;
}

.mode-card span {
  color: var(--ds-text);
  font-weight: 800;
}

.mode-card small {
  color: var(--ds-text-soft);
}

.mode-card:hover {
  transform: translateY(-1px);
  box-shadow: 0 14px 24px rgba(15, 23, 42, 0.08);
}

.mode-card.active {
  border-color: rgba(29, 140, 242, 0.22);
  background: rgba(231, 242, 255, 0.92);
}

.mode-card input {
  align-self: flex-start;
}

.bands-table {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.bands-row {
  display: grid;
  grid-template-columns: minmax(0, 2fr) minmax(0, 1fr) minmax(0, 1fr) minmax(0, 1.2fr) minmax(0, 1.4fr) 104px;
  gap: 8px;
  align-items: center;
}

.bands-row input,
.bands-row select,
.params-grid input,
.params-grid select {
  border: 1px solid rgba(148, 163, 184, 0.22);
  border-radius: 16px;
  padding: 0 14px;
  min-height: 44px;
  background: rgba(255, 255, 255, 0.92);
  color: var(--ds-text);
}

.bands-row input,
.bands-row select,
.bands-row .btn {
  box-sizing: border-box;
  width: 100%;
  min-width: 0;
}

.bands-head {
  font-weight: 800;
  color: var(--ds-text-soft);
  font-size: 0.74rem;
  text-transform: uppercase;
  letter-spacing: 0.08em;
}

.params-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
  gap: 12px;
}

.params-grid label {
  display: flex;
  flex-direction: column;
  gap: 6px;
  color: var(--ds-text-soft);
  font-size: 0.78rem;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.08em;
}

.checkbox-stack input {
  align-self: flex-start;
  min-height: auto;
}

.full-width {
  grid-column: 1 / -1;
}

.tax-payment-method select {
  width: 100%;
  max-width: 260px;
}

.actions-inline {
  margin-top: 12px;
}

.footer-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}

.btn {
  border: 1px solid transparent;
  border-radius: 16px;
  padding: 11px 16px;
  font-weight: 700;
  cursor: pointer;
}

.btn-primary {
  background: linear-gradient(180deg, var(--ds-primary), var(--ds-primary-strong));
  color: #fff;
  box-shadow: 0 18px 28px rgba(29, 140, 242, 0.18);
}

.btn-secondary {
  background: rgba(255, 255, 255, 0.92);
  color: var(--ds-text);
  border-color: rgba(148, 163, 184, 0.18);
}

.btn-danger {
  background: rgba(220, 77, 77, 0.08);
  color: #991b1b;
  border-color: rgba(220, 77, 77, 0.16);
}

.beach-note p {
  margin: 0;
  color: var(--ds-text-soft);
}

.tax-hint {
  margin-top: 12px;
}

@media (max-width: 800px) {
  .bands-row {
    grid-template-columns: 1fr;
  }

  .footer-actions {
    justify-content: stretch;
  }

  .footer-actions .btn {
    flex: 1;
  }
}
</style>
