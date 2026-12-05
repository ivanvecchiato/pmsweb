import { createRequire } from 'node:module';
import assert from 'node:assert/strict';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE_PATH || 'playwright');
const require = createRequire(new URL('../package.json', import.meta.url));
process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8180';
const { initializeApp, deleteApp } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');

const authUrl = 'http://127.0.0.1:9199/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-key';
const email = `stay-${Date.now()}@example.test`;
const password = 'TestCloud123!';
const signup = await fetch(authUrl, {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ email, password, returnSecureToken: true })
});
assert.equal(signup.status, 200);
const { localId } = await signup.json();
const app = initializeApp({ projectId: 'demo-pmsweb' }, 'stay-browser');
const db = getFirestore(app);

const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Rome' });
const tomorrow = new Date(Date.parse(today) + 86400000).toISOString().slice(0, 10);
const id = `stay-${Date.now()}`;
const roomId = id;
const guestSurname = `Cloud-${id}`;
const reservation = db.collection('pms_hotel_reservations').doc(id);
const versions = db.collection('pms_hotel_reservation_versions').doc(id).collection('revisions');
const fixture = {
  id, roomId, room: '901', roomType: 'Doppia', channel: 'direct', status: 0, revision: 1,
  checkin: today, checkout: tomorrow, checkin_timestamp: Date.parse(today), checkout_timestamp: Date.parse(tomorrow),
  duration: 1, price_total: 100, price_per_room: 100, pricing_mode: 'fixed', fixedPrice: 100, board: 'BB', adults: 1, kids: 0,
  accountholder: { firstname: 'Ospite', lastname: guestSurname },
  guests: [{ firstname: 'Ospite', lastname: guestSurname, checkin: today, checkout: tomorrow }],
  payment_status: 'unpaid'
};
const batch = db.batch();
batch.set(db.collection('pms_web_users').doc(localId), { operatorId: 31, name: 'Operatore test', role: 'admin', enabled: true, permissions: { home: true, customers: true } });
batch.set(db.collection('pms_configs').doc('current'), { hotel: { enabled: true, providerType: 'local', pricing: { mode: 'room', minimumStay: { BB: 1, HB: 1, FB: 1 } } }, beach: { enabled: false }, payments: { hotel: [] } });
batch.set(db.collection('rooms').doc(roomId), { id: roomId, room_code: '901', description: 'Camera 901', room_type: { id: 'std', label: 'Doppia' } });
batch.set(reservation, fixture);
batch.set(versions.doc('1'), { revision: 1, snapshot: { ...fixture, deposits: [] }, source: 'local', committed_at: FieldValue.serverTimestamp() });
await batch.commit();

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  page.setDefaultTimeout(15000);
  const apiRequests = [];
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.pathname.startsWith('/api/')) { apiRequests.push(url.pathname); return route.abort(); }
    return ['127.0.0.1', 'localhost'].includes(url.hostname) || ['data:', 'blob:'].includes(url.protocol) ? route.continue() : route.abort();
  });
  await page.goto('http://127.0.0.1:5178/');
  await page.locator('#login-email').fill(email);
  await page.locator('#login-password').fill(password);
  await page.getByRole('button', { name: 'Accedi', exact: true }).click();

  const booking = page.locator('.booking').filter({ hasText: `Ospite ${guestSurname}` });
  await booking.waitFor();
  await page.goto('http://127.0.0.1:5178/settings/hotel-pricing');
  await page.getByLabel('Supplemento per prenotazione (€)').fill('25');
  const savedPolicy = page.waitForEvent('dialog');
  const savePolicy = page.getByRole('button', { name: 'Salva Policy' }).click();
  const policyMessage = await savedPolicy;
  const message = policyMessage.message();
  await policyMessage.accept();
  await savePolicy;
  assert.equal(message, 'Policy prezzi salvata correttamente');
  assert.equal((await db.collection('pms_configs').doc('current').get()).data().hotel.pricing.lateCheckoutFee, 25);

  await page.goto('http://127.0.0.1:5178/');
  await booking.click();
  await page.getByRole('button', { name: 'Modifica', exact: true }).click();
  page.on('dialog', async dialog => {
    console.error('Messaggio durante il flusso prenotazione:', dialog.message());
    await dialog.accept();
  });
  await page.getByLabel('Late checkout', { exact: true }).fill('14:30');
  await page.getByRole('button', { name: 'Salva', exact: true }).click();
  await page.locator('.booking-form').waitFor({ state: 'hidden' });
  assert.deepEqual((await reservation.get()).data().lateCheckout, { time: '14:30', amount: 25 });
  await booking.click();
  const unavailable = await page.evaluate(async id => (await fetch(`/api/pms/checkout?reservation=${id}&baseRevision=2`)).status, id);
  assert.equal(unavailable, 409);
  const wrongMethod = await page.evaluate(async () => (await fetch('/api/pms/checkin', { method: 'POST' })).status);
  assert.equal(wrongMethod, 405);
  await page.getByRole('button', { name: 'Check-in', exact: true }).click();
  await page.getByRole('button', { name: 'Check-in', exact: true }).waitFor({ state: 'hidden' });
  assert.equal((await reservation.get()).data().status, 1);

  await booking.click();
  await page.getByRole('button', { name: 'Check-out', exact: true }).click();
  await page.getByRole('button', { name: 'Check-out', exact: true }).waitFor({ state: 'hidden' });
  await booking.getByLabel('Pagamento in attesa').waitFor();
  const closed = (await reservation.get()).data();
  assert.equal(closed.status, 2);
  assert.equal(closed.revision, 4);
  assert.equal(closed.checkout, tomorrow);
  assert.equal(closed.guests[0].checkout, today);
  assert.equal(closed.payment_status, 'unpaid');
  assert.equal((await versions.doc('3').get()).data().snapshot.status, 1);
  assert.equal((await versions.doc('4').get()).data().snapshot.status, 2);
  assert.equal((await db.collection('pms_hotel_reservation_history').doc(`sync_${id}_4`).get()).data().operator.id, 31);
  assert((await db.collection('pms_fiscal_jobs').where('reservation_id', '==', id).get()).empty);
  const deletion = await page.evaluate(async ({ id, revision }) => {
    const response = await fetch('/api/pms/hotel/delete_reservation', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, baseRevision: revision, cancellation_reason: 'Test soft delete' })
    });
    return { status: response.status, data: await response.json() };
  }, closed);
  assert.equal(deletion.status, 200, JSON.stringify(deletion.data));
  await booking.waitFor({ state: 'hidden' });
  const cancelled = (await reservation.get()).data();
  assert.equal(cancelled.status, -100);
  assert.equal(cancelled.cancellation_reason, 'Test soft delete');
  assert.equal(cancelled.guests[0].checkout, today);
  assert.equal(cancelled.revision, 5);
  assert((await versions.doc('3').get()).exists);
  assert(!(await db.collection('pms_hotel_reservation_tombstones').doc(id).get()).exists);
  assert.deepEqual(apiRequests, []);
  console.log('PASS tableau cloud: policy e orario late checkout, 409 senza check-in, check-in e checkout confermati da Firestore, partenza effettiva, pagamento in attesa, cancellazione con storico, nessuna richiesta al server locale');
} finally {
  await browser.close();
  await deleteApp(app);
}
