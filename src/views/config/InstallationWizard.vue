<script setup>
import { computed, nextTick, ref } from 'vue'
import BeachLayoutConfig from '@/views/beach/BeachLayoutConfig.vue'

const bar = ref(false)
const hotel = ref(false)
const beach = ref(false)
const housekeeping = ref(false)
const guestApp = ref(false)
const guestAppUrl = ref('')
const mode = ref('firebase')
const credentials = ref('')
const firebaseWebAppId = ref('')
const roomTypes = ref([])
const rooms = ref([])
const newId = () => crypto.randomUUID()
const beachPlan = ref(null)
const step = ref('modules')
const heading = ref(null)
const failure = ref('')
const pending = ref(false)

const steps = computed(() => [
  { id: 'modules', label: 'Moduli' },
  ...(hotel.value ? [{ id: 'rooms', label: 'Camere' }] : []),
  ...(beach.value ? [{ id: 'beach', label: 'Spiaggia' }] : []),
  { id: 'connection', label: 'Connessione' }
])

const stepIndex = computed(() => steps.value.findIndex(item => item.id === step.value))

async function goTo(id) {
  step.value = id
  failure.value = ''
  await nextTick()
  heading.value.focus()
}

async function loadCredentials(event) {
  const file = event.target.files[0]
  if (!file) return
  try {
    credentials.value = await file.text()
    failure.value = ''
  } catch {
    failure.value = 'Impossibile leggere il file delle credenziali.'
  }
  event.target.value = ''
}

async function submit() {
  failure.value = ''
  if (step.value === 'modules' && !bar.value && !hotel.value && !beach.value) {
    failure.value = 'Seleziona almeno un modulo.'
    return
  }
  if (step.value === 'rooms' && (!roomTypes.value.length || !rooms.value.length ||
      rooms.value.some(room => !roomTypes.value.some(type => type.id === room.roomTypeId)))) {
    failure.value = 'Aggiungi almeno una tipologia e una camera. Assegna una tipologia a ogni camera.'
    return
  }
  if (step.value === 'beach' && !beachPlan.value.getZones().length) {
    failure.value = 'Aggiungi almeno un settore.'
    return
  }
  if (step.value !== 'connection') {
    await goTo(steps.value[stepIndex.value + 1].id)
    return
  }

  pending.value = true
  try {
    let firebase
    if (mode.value === 'firebase') {
      try {
        firebase = JSON.parse(credentials.value)
      } catch {
        failure.value = 'Il file delle credenziali deve contenere JSON valido.'
        return
      }
    }

    const response = await fetch('/api/installation/setup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mode: mode.value,
        bar: { enabled: bar.value },
        hotel: {
          enabled: hotel.value,
          housekeeping: hotel.value && mode.value === 'firebase' && housekeeping.value,
          guestApp: hotel.value && guestApp.value,
          guestAppUrl: hotel.value && guestApp.value ? guestAppUrl.value.trim() : null,
          roomTypes: hotel.value ? roomTypes.value : [],
          rooms: hotel.value ? rooms.value : []
        },
        beach: { enabled: beach.value, zones: beach.value ? beachPlan.value.getZones() : [] },
        firebase,
        firebaseWebAppId: mode.value === 'firebase' && hotel.value && housekeeping.value ? firebaseWebAppId.value.trim() : undefined
      })
    })
    if (!response.ok) {
      const result = await response.json()
      throw new Error(result.error)
    }
    credentials.value = ''
    for (let attempt = 0; attempt < 30; attempt++) {
      await new Promise(resolve => setTimeout(resolve, 750))
      try {
        const status = await fetch('/api/installation/status', { cache: 'no-store' })
        if (status.ok && (await status.json()).setupRequired === false) {
          window.location.replace('/')
          return
        }
      } catch {
        // Il processo Electron viene riavviato dopo il salvataggio.
      }
    }
    failure.value = 'Configurazione salvata. Il server non ha ancora ripreso a rispondere.'
  } catch (error) {
    failure.value = error.message
  } finally {
    pending.value = false
  }
}
</script>

<template>
  <main class="installation">
    <h1>Configurazione iniziale</h1>
    <nav aria-label="Passaggi della configurazione">
      <ol>
        <li v-for="item in steps" :key="item.id" :aria-current="item.id === step ? 'step' : undefined">
          {{ item.label }}
        </li>
      </ol>
    </nav>

    <form method="post" action="/api/installation/setup" @submit.prevent="submit">
      <h2 ref="heading" tabindex="-1">{{ steps[stepIndex].label }}</h2>

      <fieldset v-show="step === 'modules'" :disabled="step !== 'modules'">
        <legend class="sr-only">Moduli da attivare</legend>
        <label><input v-model="bar" name="bar" type="checkbox" /> Bar</label>
        <label><input v-model="hotel" name="hotel" type="checkbox" /> Hotel</label>
        <div v-if="hotel" class="hotel-options">
          <label><input v-model="housekeeping" name="housekeeping" type="checkbox" /> Housekeeping</label>
          <label><input v-model="guestApp" name="guestApp" type="checkbox" /> App cliente</label>
          <label v-if="guestApp" class="guest-url">Indirizzo HTTPS dell’app cliente
            <input v-model.trim="guestAppUrl" name="guestAppUrl" type="url" pattern="https://.+" required />
          </label>
        </div>
        <label><input v-model="beach" name="beach" type="checkbox" /> Spiaggia</label>
      </fieldset>

      <fieldset v-if="hotel" v-show="step === 'rooms'" :disabled="step !== 'rooms'">
        <legend>Tipologie</legend>
        <div v-for="(type, index) in roomTypes" :key="type.id" class="fields">
          <label>Nome <input v-model.trim="type.label" :name="'type-' + type.id" required /></label>
          <button type="button" class="secondary" :aria-label="'Rimuovi tipologia ' + (index + 1)" @click="roomTypes.splice(index, 1)">Rimuovi</button>
        </div>
        <button type="button" class="secondary" @click="roomTypes.push({ id: newId(), label: '' })">Aggiungi tipologia</button>

        <h3>Inventario camere</h3>
        <div v-for="(room, index) in rooms" :key="room.id" class="fields">
          <label>Numero o codice <input v-model.trim="room.room_code" :name="'room-' + room.id" required /></label>
          <label>Tipologia
            <select v-model="room.roomTypeId" :name="'room-type-' + room.id" required>
              <option value="" disabled>Seleziona</option>
              <option v-for="type in roomTypes" :key="type.id" :value="type.id">{{ type.label }}</option>
            </select>
          </label>
          <label>Posti letto <input v-model.number="room.pax" :name="'room-pax-' + room.id" type="number" min="1" required /></label>
          <button type="button" class="secondary" :aria-label="'Rimuovi camera ' + (index + 1)" @click="rooms.splice(index, 1)">Rimuovi</button>
        </div>
        <button type="button" class="secondary" @click="rooms.push({ id: newId(), room_code: '', roomTypeId: '', pax: 2 })">Aggiungi camera</button>
      </fieldset>

      <fieldset v-if="beach" v-show="step === 'beach'" :disabled="step !== 'beach'">
        <legend class="sr-only">Piano spiaggia</legend>
        <BeachLayoutConfig ref="beachPlan" installation />
      </fieldset>

      <fieldset v-show="step === 'connection'" :disabled="step !== 'connection'">
        <legend>Modalità</legend>
        <label><input v-model="mode" name="mode" type="radio" value="firebase" /> Con Firebase</label>
        <label><input v-model="mode" name="mode" type="radio" value="standalone" /> Solo locale</label>
        <p v-if="mode === 'standalone' && hotel && housekeeping">Housekeeping condiviso richiede Firebase.</p>
        <div v-if="mode === 'firebase'" class="credentials">
          <label for="firebase-file">Carica file JSON</label>
          <input id="firebase-file" name="firebase-file" type="file" accept=".json,application/json" @change="loadCredentials" />
          <label for="firebase-json">Oppure incolla il JSON</label>
          <textarea id="firebase-json" v-model="credentials" name="firebase-json" spellcheck="false" autocomplete="off" rows="6" required />
          <template v-if="hotel && housekeeping">
            <label for="firebase-web-app">ID app web Firebase (se il progetto ne contiene più di una)</label>
            <input id="firebase-web-app" type="text" v-model.trim="firebaseWebAppId" name="firebase-web-app" spellcheck="false" autocomplete="off" />
          </template>
        </div>
      </fieldset>

      <p v-if="failure" class="error" role="alert">{{ failure }}</p>
      <footer>
        <button v-if="stepIndex > 0" type="button" class="secondary" :disabled="pending" @click="goTo(steps[stepIndex - 1].id)">Indietro</button>
        <button type="submit" class="primary" :disabled="pending">
          {{ pending ? 'Configurazione in corso…' : step === 'connection' ? 'Completa configurazione' : 'Continua' }}
        </button>
      </footer>
    </form>
  </main>
</template>

<style scoped>
.installation { max-width: 62rem; margin-inline: auto; padding: 2rem clamp(1rem, 4vw, 2rem); }
h1 { margin-block: 0 1rem; }
h2 { margin-block: 0 1rem; }
h3 { margin-block: 1.5rem .5rem; }
ol { display: flex; flex-wrap: wrap; gap: .5rem; padding: 0; list-style: none; }
li { padding: .5rem .75rem; border-radius: var(--ds-radius-sm); }
li[aria-current="step"] { font-weight: 700; background: var(--ds-primary-soft); }
form { background: var(--ds-surface-strong); border-radius: var(--ds-radius-md); padding: clamp(1rem, 4vw, 2rem); }
fieldset { min-width: 0; margin: 0; padding: 0; border: 0; }
fieldset > label { display: flex; align-items: center; gap: .5rem; min-height: 2.75rem; }
legend { font-weight: 650; margin-bottom: .5rem; }
.hotel-options { display: grid; gap: .75rem; margin: .25rem 0 .5rem 1.5rem; }
.fields { display: flex; flex-wrap: wrap; gap: .75rem; align-items: end; margin-bottom: .75rem; }
.fields label, .credentials, .guest-url { display: grid; gap: .35rem; }
.credentials { margin-top: .75rem; }
.fields input, .guest-url input, .credentials input[type="text"], select, textarea { min-height: 2.75rem; padding: .5rem .75rem; border: 1px solid #8797aa; border-radius: .5rem; color: var(--ds-text); background: white; }
.fields input[type="number"] { max-width: 7rem; }
input[type="checkbox"], input[type="radio"] { accent-color: var(--ds-primary-strong); }
textarea { width: 100%; resize: vertical; }
footer { margin-top: 1.5rem; display: flex; justify-content: flex-end; gap: .75rem; }
.primary, .secondary { min-height: 2.75rem; padding: .5rem 1rem; border-radius: .5rem; font-weight: 650; cursor: pointer; }
.primary { border: 1px solid #075bb3; background: #075bb3; color: white; }
.secondary { border: 1px solid #8797aa; background: white; color: var(--ds-text); }
button:disabled { opacity: .65; cursor: wait; }
.error { color: #a62222; }
.sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
</style>
