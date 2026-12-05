import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { initializeApp, deleteApp } from 'firebase/app'
import { getFirestore, connectFirestoreEmulator, doc, getDocFromServer, writeBatch, serverTimestamp, terminate } from 'firebase/firestore'
import { executeHotelOperation } from '../src/services/cloudHotelReservations.js'

const require = createRequire(new URL('../package.json', import.meta.url))
const adminApp = require('firebase-admin/app')
const adminFirestore = require('firebase-admin/firestore')
process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8097'
const projectId = 'demo-room-identity'
const app = adminApp.initializeApp({ projectId }, 'room-identity')
const admin = adminFirestore.getFirestore(app)
const webApp = initializeApp({ projectId, apiKey: 'test' }, 'room-identity')
const db = getFirestore(webApp)
connectFirestoreEmulator(db, '127.0.0.1', 8097, { mockUserToken: { sub: 'sandra', user_id: 'sandra' } })
const user = { uid: 'sandra' }
try {
  for (const name of ['rooms', 'pms_web_users', 'pms_configs', 'pms_hotel_rates', 'pms_hotel_timetable', 'pms_hotel_reservations', 'pms_hotel_reservation_versions', 'pms_hotel_reservation_history', 'pms_hotel_reservation_tombstones', 'pms_hotel_reservation_conflicts', 'pms_room_inventory']) await admin.recursiveDelete(admin.collection(name))
  await admin.doc('pms_web_users/sandra').set({ operatorId: 19, name: 'Sandra', role: 'admin', enabled: true, permissions: {} })
  await admin.doc('pms_configs/current').set({ hotel: { enabled: true, pricing: { mode: 'room', minimumStay: { BB: 3, HB: 3, FB: 3 }, ageBands: [] } }, payments: { hotel: [] } })
  for (const [id, code] of [['1', '121'], ['2', '122'], ['121', '501']]) await admin.doc(`rooms/${id}`).set({ id, room_code: code, room_type: { id: 'std', label: 'Doppia' } })
  await admin.doc('pms_hotel_rates/1').set({ id: 1, prices: [{ roomType: 'Doppia', tariffa: 80 }], surcharges: { hb: 0, fb: 0 } })
  const calendar = admin.batch()
  for (let offset = 0; offset < 30; offset++) {
    const date = new Date(Date.UTC(2026, 10, 1 + offset)).toISOString().slice(0, 10)
    calendar.set(admin.doc(`pms_hotel_timetable/${date}`), { date, day: 305 + offset, pricelist: 1 })
  }
  await calendar.commit()
  const payload = { id: 'identity-normal', baseRevision: 0, roomId: '1', checkin: '2026-11-14', duration: 3, board: 'BB', adults: 2, kids: 0, lastname: 'Test', deposits: [] }
  const created = await executeHotelOperation(db, user, '/new_reservation', payload)
  assert.equal(created.reservation.roomId, '1')
  assert.equal(created.reservation.room, '121')
  assert.equal((await getDocFromServer(doc(db, 'pms_hotel_reservation_versions', payload.id, 'revisions', '1'))).data().snapshot.roomId, '1')
  const guard = (await getDocFromServer(doc(db, 'pms_room_inventory', '1'))).data().revision
  for (const [id, roomId, room] of [['identity-forged-code', '1', '501'], ['identity-forged-id', '121', '121']]) {
    const snapshot = { ...created.reservation, id, roomId, room }
    const { deposits, ...booking } = snapshot
    const batch = writeBatch(db)
    batch.set(doc(db, 'pms_room_inventory', roomId), { revision: roomId === '1' ? guard + 1 : 1 })
    batch.set(doc(db, 'pms_hotel_reservations', id), booking)
    batch.set(doc(db, 'pms_hotel_reservation_versions', id, 'revisions', '1'), { revision: 1, snapshot, operation_id: id, source: 'cloud', operator: 19, uid: user.uid, committed_at: serverTimestamp() })
    await assert.rejects(batch.commit(), error => error.code === 'permission-denied')
    assert.equal((await admin.doc(`pms_hotel_reservations/${id}`).get()).exists, false)
  }
  const forgedUpdate = writeBatch(db)
  const changed = { ...created.reservation, room: '501', revision: 2 }
  const { deposits: changedDeposits, ...changedBooking } = changed
  forgedUpdate.set(doc(db, 'pms_room_inventory', '1'), { revision: guard + 1 })
  forgedUpdate.set(doc(db, 'pms_hotel_reservations', payload.id), changedBooking)
  forgedUpdate.set(doc(db, 'pms_hotel_reservation_versions', payload.id, 'revisions', '2'), { revision: 2, snapshot: changed, operation_id: 'forged-update', source: 'cloud', operator: 19, uid: user.uid, committed_at: serverTimestamp() })
  forgedUpdate.set(doc(db, 'pms_hotel_reservation_history', `sync_${payload.id}_2`), { reservation_id: payload.id, revision: 2, snapshot: created.reservation, operator: { id: 19 } })
  await assert.rejects(forgedUpdate.commit(), error => error.code === 'permission-denied')
  const collision = await executeHotelOperation(db, user, '/new_reservation', { ...payload, id: 'identity-collision', roomId: '121' })
  assert.equal(collision.reservation.room, '501')
  await assert.rejects(executeHotelOperation(db, user, '/new_reservation', { ...payload, id: 'identity-code-as-id', roomId: '122' }), /Camera non valida/)
  await assert.rejects(executeHotelOperation(db, user, '/new_reservation', { ...payload, id: 'identity-short', checkin: '2026-11-20', duration: 1 }), /confermare esplicitamente/)
  const overridden = await executeHotelOperation(db, user, '/new_reservation', { ...payload, id: 'identity-short', checkin: '2026-11-20', duration: 1, overrideMinimumStay: true })
  assert.equal(overridden.reservation.minimumStayOverride.operator, 19)
  const moved = await executeHotelOperation(db, user, '/update_reservation', { id: payload.id, baseRevision: 1, roomId: '2' })
  assert.equal(moved.reservation.roomId, '2')
  assert.equal(moved.reservation.room, '122')
  assert.equal((await admin.doc(`pms_hotel_reservation_history/sync_${payload.id}_2`).get()).data().snapshot.room, '121')
  await executeHotelOperation(db, user, '/delete_reservation', { id: payload.id, baseRevision: 2 })
  assert.equal((await admin.doc(`pms_hotel_reservations/${payload.id}`).get()).exists, false)
  await admin.doc('pms_web_users/sandra').update({ role: 'staff', permissions: { home: true } })
  await assert.rejects(executeHotelOperation(db, user, '/new_reservation', { ...payload, id: 'identity-denied' }), error => error.status === 403)
  console.log('PASS: ID/codici distinti e incrociati; creazione admin, storico, inventario, deroga, spostamento, cancellazione; scambio ID/codice e operatore senza permesso respinti')
} finally {
  await terminate(db)
  await deleteApp(webApp)
  await admin.terminate()
  await adminApp.deleteApp(app)
}
