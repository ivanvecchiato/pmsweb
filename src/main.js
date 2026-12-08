import { createApp, watch } from 'vue'
import App from './App.vue'
import router from './router'
import './styles/design-system.css'
import { installApiTransportBridge } from './services/apiTransport'
import { useAuth } from './composables/useAuth'
import { configureInstalledFirebase } from './services/firebaseClient'

let setupRequired = false
if (import.meta.env.VITE_DATA_SOURCE !== 'firebase') {
  const response = await fetch('/api/installation/status', { cache: 'no-store' })
  if (!response.ok) throw new Error('Stato del server non disponibile')
  const status = await response.json()
  if (typeof status.setupRequired !== 'boolean') throw new Error('Stato di configurazione non valido')
  setupRequired = status.setupRequired
  if (status.firebaseClient) configureInstalledFirebase(status.firebaseClient)
}

if (setupRequired) {
  const { default: InstallationWizard } = await import('./views/config/InstallationWizard.vue')
  createApp(InstallationWizard).mount('#app')
} else {
  await installApiTransportBridge()

  const { isAuthenticated, loadPmsType, initializeAuth } = useAuth()

  if (import.meta.env.VITE_DATA_SOURCE === 'firebase') {
    await initializeAuth()
    watch(isAuthenticated, authenticated => {
      if (!authenticated) router.replace('/login')
    })
  }

  if (isAuthenticated.value) {
    await loadPmsType(true)
  }

  const app = createApp(App)

  app.use(router)

  app.mount('#app')
}
