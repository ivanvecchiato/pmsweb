<template>
  <div class="planner-container" :class="{ 'planner-standalone-dialog': standaloneDialog }">
    <div v-if="!standaloneDialog" class="header">
      <h1 class="title">Planning</h1>
      <div class="header-controls">
        <button
          @click="refreshPlanner"
          class="btn-nav btn-sync"
          :disabled="isRefreshingPlanner"
          :title="isRefreshingPlanner ? 'Aggiornamento planning in corso' : 'Aggiorna planning'"
          aria-label="Aggiorna planning"
        >
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            :class="{ 'is-spinning': isRefreshingPlanner }"
          >
            <path d="M23 4v6h-6"></path>
            <path d="M1 20v-6h6"></path>
            <path d="M3.51 9a9 9 0 0 1 14.13-3.36L23 10"></path>
            <path d="M20.49 15a9 9 0 0 1-14.13 3.36L1 14"></path>
          </svg>
        </button>
        <div class="date-navigation">
          <button @click="previousPeriod" class="btn-nav" title="Periodo precedente">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <polyline points="15 18 9 12 15 6"></polyline>
            </svg>
          </button>
          <span class="date-range">{{ getDateRange() }}</span>
          <button @click="nextPeriod" class="btn-nav" title="Periodo successivo">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <polyline points="9 18 15 12 9 6"></polyline>
            </svg>
          </button>
        </div>
      <button @click="addBooking()" class="btn btn-primary">
        + Nuova Prenotazione
      </button>
      <button v-if="isFirebaseRemoteMode()" @click="loadReservationConflicts" class="btn btn-secondary">Conflitti</button>
      <button v-if="!isFirebaseRemoteMode()" @click="createQuote" class="btn btn-secondary">
        📋 Preventivo
      </button>
    </div>
    </div>

    <div v-if="!standaloneDialog" class="content">
      <div v-if="isLoadingCloudPlanner" class="planner-loading">Attendere...</div>
      <div v-else class="grid-wrapper">
        <div class="grid-header">
          <div class="header-row">
            <div class="room-label"><span class="room-description">Camera</span><span class="hk-column">HK</span></div>
            <div
              v-for="(date, idx) in dates"
              :key="idx"
              class="date-cell"
              :style="{ width: cellWidth + 'px' }"
            >
              <div class="date-day">{{ getDayName(date) }}</div>
              <div class="date-num">{{ formatDate(date) }}</div>
              <div class="date-availability">{{ freeRoomsByDay[idx] }}</div>
            </div>
          </div>
        </div>

        <div class="grid-body">
          <div v-if="hoveredRoomId !== null" :style="verticalColumnStyle" class="vertical-column-highlight"></div>
  
          <div v-if="isTodayVisible" :style="todayLineStyle" class="today-line"></div>

          <div v-for="room in rooms" :key="room.id" class="room-row">
            <div class="room-cell">
              <span class="room-description">{{ room.name }}</span>
              <span class="hk-column">
                <span
                  v-if="housekeepingStatuses.has(String(room.id))"
                  class="hk-tag"
                  :class="'hk-' + housekeepingStatuses.get(String(room.id))"
                  :title="housekeepingTags[housekeepingStatuses.get(String(room.id))].title"
                  :aria-label="housekeepingTags[housekeepingStatuses.get(String(room.id))].title"
                ><span>{{ housekeepingTags[housekeepingStatuses.get(String(room.id))].label }}</span></span>
              </span>
            </div>

            <div 
              class="days-container" 
              :style="{ height: cellHeight + 'px' }"
              @mousemove="handleMouseMoveGrid($event, room)"
              @mouseenter="hoveredRoomId = room.id" 
              @mouseleave="hoveredRoomId = null"
              @mousedown="startPeriodSelection($event, room)"
              @click="addBooking(room, $event)"
            >
              <div v-if="periodSelection?.room.id === room.id" class="period-selection" :style="{
                left: Math.min(periodSelection.startDay, periodSelection.endDay) * cellWidth + 'px',
                width: (Math.abs(periodSelection.endDay - periodSelection.startDay) + 1) * cellWidth + 'px'
              }"></div>
              <div v-if="hoveredRoomId === room.id" :style="mouseLineStyle">
                <div class="mouse-tooltip">
                  <span class="tooltip-date">{{ hoverDate }}</span>
                  <span class="tooltip-room">{{ hoverRoom }}</span>
                </div>
              </div>

                <div
                v-for="(date, idx) in dates"
                :key="idx"
                class="day-slot"
                :style="{ width: cellWidth + 'px' }"
              >
                <span
                  v-if="loadedBookingRange && toISODate(date) >= loadedBookingRange.from && toISODate(date) <= loadedBookingRange.to && !occupiedDaysByRoom.get(String(room.id))?.has(toISODate(date))"
                  class="cell-rate"
                >{{ dailyRateLabels.get(toISODate(date))?.get(room.type) }}</span>
              </div>
              
              <div
                v-for="booking in getRoomBookings(room.id)"
                :key="booking.id + '-' + booking.startDate"
                class="booking"
                :class="{ 
                  'booking-conflict': hasConflict(booking)
                }"
                :style="getBookingStyle(booking)"
                :title="getReservationNotes(booking)"
                @mousedown="!booking.wholeStay && handleMouseDown($event, booking, 'move')"
                @click.prevent.stop="openBookingActions($event, booking)"
              >
                <div
                  class="resize-handle resize-left"
                  @mousedown.stop="!booking.wholeStay && handleMouseDown($event, booking, 'resize-left')"
                />
                
                <div class="booking-content">
                  <div class="booking-guest">{{ booking.guest }}</div>
                  <div
                    v-if="getBookingStatus(booking) === STATUS_CHECKOUT_PENDING_PAYMENT"
                    class="booking-status-badge booking-status-badge-pending"
                    title="Pagamento in attesa"
                    aria-label="Pagamento in attesa"
                  >
                    ⚠
                  </div>
                </div>

                <div
                  class="resize-handle resize-right"
                  @mousedown.stop="!booking.wholeStay && handleMouseDown($event, booking, 'resize-right')"
                />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>

<transition name="fade">
  <Teleport to="body">
    <div v-if="showReservationConflicts" class="modal-overlay" @click.self="showReservationConflicts = false">
      <div class="modal-content">
        <div class="modal-header"><h2>Conflitti prenotazioni</h2><button class="close-btn" @click="showReservationConflicts = false" aria-label="Chiudi">×</button></div>
        <p>La versione confermata rimane operativa. Una proposta diventa definitiva solo dopo la conferma della risoluzione.</p>
        <p v-if="loadingConflicts">Caricamento…</p>
        <p v-else-if="!reservationConflicts.length">Nessun conflitto da risolvere.</p>
        <section v-for="conflict in reservationConflicts" :key="`${conflict.id}-${conflict.proposalId}`" class="reservation-conflict">
          <h3>Prenotazione {{ conflict.id }}</h3>
          <div class="reservation-conflict-versions">
            <div v-for="version in [{ title: 'Versione confermata', booking: conflict.current, revision: conflict.currentRevision }, { title: 'Proposta da valutare', booking: conflict.snapshot, revision: conflict.base_revision }]" :key="version.title">
              <strong>{{ version.title }}</strong><p>Revisione {{ version.revision }}</p>
              <template v-if="version.booking">
                <p>{{ version.booking.accountholder?.firstname }} {{ version.booking.accountholder?.lastname }}</p>
                <p>Camera {{ version.booking.room }} · {{ version.booking.checkin }} → {{ version.booking.checkout }}</p>
                <p>{{ version.booking.adults }} adulti · {{ version.booking.kids }} bambini · {{ version.booking.board }}</p>
                <p>Soggiorno €{{ Number(version.booking.price_total || 0).toFixed(2) }}</p>
                <p>Acconti €{{ (version.booking.deposits || []).filter(item => !item.annulled).reduce((sum, item) => sum + Number(item.amount || 0), 0).toFixed(2) }}</p>
                <p v-for="(note, index) in version.booking.notes" :key="index">{{ note }}</p>
                <p v-if="Number(version.booking.status) === -100">Prenotazione annullata</p>
              </template>
              <p v-else>{{ version.title === 'Versione confermata' && version.revision === 0 ? 'Inserimento non confermato' : 'Prenotazione eliminata' }}</p>
            </div>
          </div>
          <p v-if="conflict.reason === 'room_occupied'">La camera della proposta risulta occupata nel periodo richiesto.</p>
          <div class="modal-actions">
            <button class="btn btn-secondary" :disabled="loadingConflicts" @click="resolveReservationConflict(conflict, 'current')">Conserva la versione confermata</button>
            <button class="btn btn-primary" :disabled="loadingConflicts" @click="resolveReservationConflict(conflict, 'proposal')">Adotta la proposta</button>
          </div>
        </section>
      </div>
    </div>

    <div v-if="showModal" class="modal-overlay" @click.self="showModal = false">
      <div class="modal-content">
      <div class="modal-header">
        <h3>{{ modalDialogTitle }}</h3>
        <button type="button" class="close-btn" aria-label="Chiudi" @click="showModal = false">
          <svg aria-hidden="true" viewBox="0 0 24 24">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
      </div>
      
      <form @submit.prevent="submitNewBooking" class="booking-form">
        <div v-if="editingBooking" class="reservation-history">
          <router-link v-if="!isFirebaseRemoteMode()" :to="{ path: '/hotel-events', query: { reservation_id: editingBooking.id } }">Registro eventi della prenotazione</router-link>
          <button type="button" class="reservation-history-toggle" @click="toggleReservationHistory">
            <span>{{ showReservationHistory ? 'Nascondi modifiche' : 'Visualizza modifiche' }}</span>
            <span>{{ showReservationHistory ? '−' : '+' }}</span>
          </button>
          <div v-if="showReservationHistory" class="reservation-history-list">
            <div v-if="reservationHistoryLoading" class="reservation-history-empty">Caricamento...</div>
            <div v-else-if="!reservationHistory.length" class="reservation-history-empty">Nessuna modifica registrata</div>
            <template v-else>
              <button
                v-for="item in reservationHistory"
                :key="item.id"
                type="button"
                class="reservation-history-row"
                :class="{ 'is-selected': selectedReservationHistory?.id === item.id }"
                @click="showHistoricalReservation(item)"
              >
                <span>{{ formatServiceDate(item.modified_at) }}</span>
                <strong>{{ item.operator?.name || bookingOperatorName(item.operator?.id) }}</strong>
              </button>
            </template>
          </div>
        </div>
        <fieldset class="booking-form-fieldset" :disabled="isModalReadOnly">
        <div class="dialog-layout">
          <section class="dialog-section">
            <h4 class="section-title">Prenotazione</h4>
            <div class="form-section">
              <label>Camera</label>
              <select v-model="newBookingData.roomId" :disabled="splitStay || !!editingBooking?.roomPeriods?.length" required>
                <option v-for="room in rooms" :key="room.id" :value="room.id">
                  {{ room.name }}
                </option>
              </select>
            </div>

            <div class="form-row">
              <div class="form-section">
                <label>Check-in</label>
                <input type="date" v-model="newBookingData.checkin" :disabled="!!editingBooking?.roomPeriods?.length" required />
              </div>
              <div class="form-section">
                <label>Check-out</label>
                <input type="date" v-model="newBookingData.checkout" :disabled="!!editingBooking?.roomPeriods?.length" required />
              </div>
            </div>

            <div v-if="!editingBooking && !isFirebaseRemoteMode() && newBookingData.roomId" class="form-section">
              <button type="button" class="btn btn-secondary" @click="openExtensionFromRoom">Prolunga una prenotazione</button>
            </div>
            <div v-if="!editingBooking && !isFirebaseRemoteMode()" class="form-section">
              <button type="button" class="btn btn-secondary" @click="toggleRoomPeriods">
                {{ splitStay ? 'Usa una sola camera' : 'Dividi il soggiorno tra più camere' }}
              </button>
              <template v-if="splitStay">
                <label for="hotel-change-date">Data del cambio camera</label>
                <input id="hotel-change-date" v-model="changeDate" type="date" />
                <button type="button" class="btn btn-secondary" @click="addRoomChange">Aggiungi cambio</button>
                <div v-for="(period, index) in requestedRoomPeriods" :key="period.checkin" class="form-section">
                  <label :for="'period-room-' + index">{{ period.checkin }} – {{ period.checkout }}</label>
                  <button type="button" class="btn btn-secondary" @click="loadPeriodRooms(period)">Cerca camere disponibili</button>
                  <select :id="'period-room-' + index" :value="period.roomId" @change="periodRooms[period.checkin] = $event.target.value">
                    <option value="">Scegli camera</option>
                    <option v-for="room in periodOptions[period.checkin] || []" :key="room.id" :value="String(room.id)">{{ room.room_code }}</option>
                    <option v-if="period.roomId && !periodOptions[period.checkin]?.some(room => String(room.id) === period.roomId)" :value="period.roomId">
                      {{ rooms.find(room => String(room.id) === period.roomId)?.name }}
                    </option>
                  </select>
                  <span v-if="serverPricing?.roomPeriods?.[index]">€{{ serverPricing.roomPeriods[index].amount.toFixed(2) }}</span>
                  <button v-if="index" type="button" class="btn btn-secondary" @click="roomChanges = roomChanges.filter(date => date !== period.checkin)">Rimuovi cambio</button>
                </div>
                <p v-if="roomPeriodError" role="alert">{{ roomPeriodError }}</p>
              </template>
            </div>
            <div v-if="editingBooking?.roomPeriods?.length" class="form-section">
              <span v-for="period in editingBooking.roomPeriods" :key="period.checkin">
                Camera {{ period.room }} · {{ period.checkin }} – {{ period.checkout }}
              </span>
            </div>

            <div class="form-section">
              <label>Trattamento</label>
              <div class="board-radio-group">
                <label v-for="mode in ['bb', 'hb', 'fb']" :key="mode"
                      class="board-radio-card" :class="{ 'is-selected': newBookingData.board === mode }">
                  <input type="radio" v-model="newBookingData.board" :value="mode" class="hidden-radio">
                  <span class="board-name">{{ mode.toUpperCase() }}</span>
                </label>
              </div>
            </div>

            <div v-if="editingBooking" class="reservation-audit">
              <span>Inserita: {{ bookingOperatorName(editingBooking.createdBy) }} {{ formatServiceDate(editingBooking.createdAt) || '-' }}</span>
              <span>Ultima modifica: {{ bookingOperatorName(editingBooking.updatedBy) }} {{ formatServiceDate(editingBooking.updatedAt) || '-' }}</span>
            </div>
          </section>

          <section class="dialog-section">
            <h4 class="section-title">Ospite</h4>
            <div class="form-row">
              <div class="form-section">
                <label>Nome</label>
                <input type="text" v-model="newBookingData.guestName" required placeholder="es. Mario" />
              </div>
              <div class="form-section">
                <label>Cognome</label>
                <input type="text" v-model="newBookingData.guestSurname" required placeholder="es. Rossi" />
              </div>
            </div>

            <div class="form-section">
              <label>Note prenotazione</label>
              <textarea
                v-model="newBookingData.notes"
                rows="3"
                maxlength="1000"
                placeholder="Aggiungi note interne per il PMS"
              />
            </div>

            <div class="form-row">
              <div class="form-section">
                <label>Adulti</label>
                <input type="number" v-model="newBookingData.adults" min="1" />
              </div>
              <div class="form-section">
                <label>Bambini</label>
                <input type="number" v-model="newBookingData.kids" min="0" />
              </div>
            </div>

            <div v-if="Number(newBookingData.kids) > 0" class="form-section">
              <label>Età bambini</label>
              <div class="kids-ages-grid">
                <div
                  v-for="(_, idx) in normalizedChildrenCount"
                  :key="`kid-age-${idx}`"
                  class="kid-age-item"
                >
                  <span>Bambino {{ idx + 1 }}</span>
                  <input
                    type="number"
                    :min="minimumKidAge"
                    :max="maximumKidAge"
                    :disabled="minimumKidAge === null || maximumKidAge === null"
                    v-model.number="newBookingData.kidsAges[idx]"
                    placeholder="Età"
                  />
                </div>
              </div>
            </div>
          </section>

          <section class="dialog-section dialog-section-full">
            <h4 class="section-title">Prezzi</h4>
            <div v-if="hotelPricingPolicy.lateCheckoutFee != null || editingBooking?.lateCheckout" class="form-section">
              <label for="late-checkout-time">Late checkout</label>
              <input id="late-checkout-time" name="lateCheckoutTime" type="time" v-model="newBookingData.lateCheckoutTime"
                :disabled="isCheckoutPaid(editingBooking)" />
              <span v-if="newBookingData.lateCheckoutTime">Supplemento {{ (editingBooking?.lateCheckout?.amount ?? hotelPricingPolicy.lateCheckoutFee).toLocaleString('it-IT', { style: 'currency', currency: 'EUR' }) }}</span>
            </div>
            <div class="form-row price-management-row">
              <div class="form-section">
                <label class="checkbox-label">
                  <input type="checkbox" v-model="newBookingData.isManualPrice" :disabled="splitStay || !!editingBooking?.roomPeriods?.length">
                  <span>Applica Prezzo Manuale</span>
                </label>
              </div>

              <div class="form-section" v-if="newBookingData.isManualPrice">
                <label>Totale Concordato (€)</label>
                <input type="number" v-model.number="newBookingData.manualPrice">
              </div>
            </div>

            <div
              v-if="selectedReservationHistory?.snapshot?.person_pricing?.rows?.length"
              class="person-pricing"
            >
              <div class="person-pricing-heading">
                <strong>Dettaglio per persona</strong>
                <span>Versione storica</span>
              </div>
              <div class="person-pricing-scroll">
                <table class="person-pricing-table">
                  <thead>
                    <tr>
                      <th>Occupante</th>
                      <th v-for="cell in selectedReservationHistory.snapshot.person_pricing.rows[0].cells" :key="cell.date">{{ cell.date }}</th>
                      <th>Totale</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-for="row in selectedReservationHistory.snapshot.person_pricing.rows" :key="row.occupant_id">
                      <th>{{ personPricingRowLabel(row) }}</th>
                      <td v-for="cell in row.cells" :key="cell.date" :class="{ 'has-override': cell.override_price != null }">
                        <strong>€{{ Number(cell.final_price || 0).toFixed(2) }}</strong>
                        <small>{{ cell.rule?.label }}</small>
                      </td>
                      <td><strong>€{{ personPricingRowTotal(row).toFixed(2) }}</strong></td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>

            <template v-else-if="!selectedReservationHistory && !newBookingData.isManualPrice && newBookingData.person_pricing?.rows?.length">
              <button v-if="!showPersonPricing" type="button" class="person-pricing-open" @click="showPersonPricing = true">
                <span>{{ personPricingOverrideCount ? 'Modifica override per persona' : 'Personalizza prezzi per persona' }}</span>
                <small v-if="personPricingOverrideCount">{{ personPricingOverrideCount }} override attivi</small>
              </button>

              <div v-else class="person-pricing">
                <div class="person-pricing-heading">
                  <strong>Dettaglio per persona</strong>
                  <div class="person-pricing-heading-actions">
                    <button type="button" class="btn btn-secondary" @click="refreshHotelPricing()">Ricalcola da listino</button>
                    <button type="button" class="btn btn-secondary" @click="resetPersonPricingOverrides">Ripristina override</button>
                    <button type="button" class="btn btn-secondary" @click="showPersonPricing = false">Nascondi</button>
                  </div>
                </div>
                <div class="person-pricing-scroll">
                  <table class="person-pricing-table">
                    <thead>
                      <tr>
                        <th>Occupante</th>
                        <th v-for="cell in newBookingData.person_pricing.rows[0].cells" :key="cell.date">{{ cell.date }}</th>
                        <th>Totale</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr v-for="row in newBookingData.person_pricing.rows" :key="row.occupant_id">
                        <th>
                          <span>{{ personPricingRowLabel(row) }}</span>
                          <button type="button" class="person-pricing-row-action" @click="applyPriceToPerson(row)">Applica alla riga</button>
                        </th>
                        <td v-for="cell in row.cells" :key="cell.date" :class="{ 'has-override': cell.override_price != null }">
                          <input v-model.number="cell.override_price" type="number" min="0" step="0.01" :placeholder="Number(cell.calculated_price || 0).toFixed(2)" @change="refreshHotelPricing()" />
                          <small>{{ cell.override_price == null || cell.override_price === '' ? cell.rule?.label : `Automatico €${Number(cell.calculated_price || 0).toFixed(2)}` }}</small>
                          <div class="person-pricing-cell-actions">
                            <button type="button" title="Imposta il prezzo a zero" aria-label="Imposta il prezzo a zero" @click="setPersonPrice(cell, 0)">Azzera</button>
                            <button type="button" title="Ripristina il prezzo automatico" aria-label="Ripristina il prezzo automatico" @click="setPersonPrice(cell, null)">↺ Auto</button>
                          </div>
                        </td>
                        <td><strong>€{{ personPricingRowTotal(row).toFixed(2) }}</strong></td>
                      </tr>
                    </tbody>
                    <tfoot>
                      <tr>
                        <th>Totale</th>
                        <td v-for="day in newBookingData.person_pricing.day_totals" :key="day.date"><strong>€{{ Number(day.amount || 0).toFixed(2) }}</strong></td>
                        <td><strong>€{{ Number(newBookingData.person_pricing.total || 0).toFixed(2) }}</strong></td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>
            </template>

            <div v-if="selectedReservationHistory" class="quote-box">
              <div v-if="selectedReservationHistory.snapshot?.price_per_day?.length" class="quote-details">
                <div v-for="day in selectedReservationHistory.snapshot.price_per_day" :key="day.date" class="quote-line">
                  <span>{{ day.date }}</span>
                  <span>€{{ Number(day.dayTotal ?? day.price ?? 0).toFixed(2) }}</span>
                </div>
              </div>
              <div class="quote-summary-footer">
                <div class="final-price-display">
                  TOTALE: €{{ Number(selectedReservationHistory.snapshot?.price_total ?? selectedReservationHistory.snapshot?.amount ?? 0).toFixed(2) }}
                </div>
              </div>
            </div>
            <p v-if="!editingBooking && serverPricing?.minimumStay?.violated" role="alert">
              Soggiorno minimo: {{ serverPricing.minimumStay.required }} notti. Prenotazione di {{ serverPricing.minimumStay.nights }} notti.
              {{ serverPricing.minimumStay.canOverride ? 'Puoi confermare una deroga al salvataggio.' : 'Non sei autorizzato alla deroga.' }}
            </p>
            <div v-if="bookingQuote" class="quote-box">
              <div v-if="!newBookingData.isManualPrice" class="quote-details">
                <div v-for="day in bookingQuote.days" :key="day.date" class="quote-line">
                  <span>{{ day.date }}</span>
                  <span>€{{ day.dayTotal }}</span>
                </div>
              </div>
              <div class="quote-summary-footer">
                <div class="final-price-display">
                  TOTALE: €{{ bookingQuote.finalTotal }}
                </div>
              </div>
            </div>
          </section>

          <section class="dialog-section dialog-section-full">
            <h4 class="section-title">Deposit</h4>
            <div v-if="!editingBooking && !isFirebaseRemoteMode()" class="deposit-entry-grid">
              <label>
                Collega prenotazione
                <select v-model="accountGroupReservationId" @focus="loadAccountGroupCandidates">
                  <option value="">Nessun collegamento</option>
                  <option v-for="candidate in accountGroupCandidates" :key="candidate.reservationId" :value="candidate.reservationId">
                    Camera {{ candidate.room }} · {{ candidate.guest }} · {{ candidate.checkin }}
                  </option>
                </select>
              </label>
              <template v-if="accountGroupReservationId">
                <label>
                  Caparra cumulativa (€)
                  <input v-model.number="accountGroupDeposit" type="number" min="0" step="0.01">
                </label>
                <label v-if="accountGroupDeposit">
                  Metodo di pagamento
                  <select v-model="accountGroupPaymentMethod">
                    <option value="" disabled>Seleziona</option>
                    <option v-for="method in hotelPaymentMethods" :key="method.id" :value="method.id">{{ method.name }}</option>
                  </select>
                </label>
              </template>
            </div>

            <div class="deposit-entry-grid">
              <div class="form-section">
                <label>Importo (€)</label>
                <input type="number" min="0" step="0.01" v-model.number="depositDraft.amount" placeholder="es. 100" />
              </div>
              <div class="form-section">
                <label>Data pagamento</label>
                <input type="date" v-model="depositDraft.paymentDate" />
              </div>
              <div class="form-section">
                <label>Metodo</label>
                <select v-model="depositDraft.paymentMethodId">
                  <option value="" disabled>Metodo di pagamento</option>
                  <option v-for="method in hotelPaymentMethods" :key="method.id" :value="String(method.id)">
                    {{ method.name }}
                  </option>
                </select>
              </div>
              <div class="form-section deposit-add-wrap">
                <button type="button" class="btn btn-secondary" @click="addDeposit">+ Aggiungi Deposit</button>
              </div>
            </div>

            <div class="deposit-summary">
              Totale deposit inseriti: <strong>€{{ totalDeposits.toFixed(2) }}</strong>
            </div>

            <div v-if="!newBookingData.deposits.length" class="deposit-empty">
              Nessun deposit inserito
            </div>
            <div v-else class="deposit-list">
              <div v-for="(dep, index) in newBookingData.deposits" :key="`${dep.paymentDate}-${index}`" class="deposit-item">
                <div class="deposit-meta">
                  <strong>€{{ Number(dep.amount).toFixed(2) }}</strong>
                  <span>{{ dep.paymentDate }}</span>
                  <span>{{ dep.paymentMode || 'N/D' }}</span>
                  <span v-if="dep.annulled">Stornata · {{ formatServiceDate(dep.annulledAt) }}</span>
                  <span v-if="dep.refund_document_id && isFirebaseRemoteMode()">Restituita</span>
                  <button v-else-if="dep.refund_document_id" type="button" class="deposit-document-link"
                    @click="openDepositDocument(dep.refund_document_id)">Restituita · Documento di reso</button>
                </div>
                <div class="deposit-actions">
                  <button
                    v-if="dep.documentId && !isFirebaseRemoteMode()"
                    type="button"
                    class="deposit-document-link"
                    @click="openDepositDocument(dep.documentId)"
                  >Documento {{ dep.progressivo || '' }}</button>
                  <span v-if="isFirebaseRemoteMode() && dep.documentId">Documento {{ dep.progressivo }}/{{ dep.chiusura }}</span>
                  <span v-if="isFirebaseRemoteMode() && !dep.documentId && !dep.annulled && !dep.refund_document_id && !(Number(dep.invoiceProgressive) > 0)" class="deposit-fiscal-status">{{ ['uncertain', 'historical'].includes(dep.fiscal_status) ? 'Fiscalizzazione da verificare' : dep.fiscal_requested ? 'Emissione richiesta · in attesa della stampante locale' : 'Documento fiscale non richiesto' }}</span>
                  <button
                    v-if="isFirebaseRemoteMode() && editingBooking && isModalReadOnly && !selectedReservationHistory && dep.fiscal_status === 'pending' && !dep.annulled && !dep.refund_document_id && !dep.fiscal_requested"
                    type="button"
                    class="deposit-document-link"
                    :disabled="depositFiscalPrinting !== null"
                    @click="requestDepositFiscal(dep, index)"
                  >Richiedi documento fiscale</button>
                  <button
                    v-if="!isFirebaseRemoteMode()"
                    type="button"
                    class="deposit-print deposit-print-fiscal"
                    :disabled="depositFiscalPrinting !== null || Boolean(dep.documentId) || Number(dep.invoiceProgressive) > 0 || dep.annulled"
                    title="Stampa documento fiscale"
                    aria-label="Stampa documento fiscale"
                    @click="printDepositFiscal(dep, index)"
                  >
                    <svg aria-hidden="true" viewBox="0 0 24 24">
                      <path d="M7 8V3h10v5M7 17H5a2 2 0 0 1-2-2v-4a3 3 0 0 1 3-3h12a3 3 0 0 1 3 3v4a2 2 0 0 1-2 2h-2M7 14h10v7H7z" />
                    </svg>
                  </button>
                  <button
                    type="button"
                    class="deposit-print deposit-print-proforma"
                    :disabled="depositProformaPrinting === index || dep.annulled"
                    title="Stampa proforma A4"
                    aria-label="Stampa proforma A4"
                    @click="printDepositProforma(dep, index)"
                  >
                    <svg aria-hidden="true" viewBox="0 0 24 24">
                      <path d="M7 8V3h10v5M7 17H5a2 2 0 0 1-2-2v-4a3 3 0 0 1 3-3h12a3 3 0 0 1 3 3v4a2 2 0 0 1-2 2h-2M7 14h10v7H7z" />
                    </svg>
                  </button>
                  <button
                    v-if="!isModalReadOnly && !dep.annulled && !dep.refund_document_id"
                    type="button"
                    class="deposit-remove"
                    :disabled="depositAnnulPrinting !== null || (isFirebaseRemoteMode() && Boolean(dep.documentId))"
                    :title="isFirebaseRemoteMode() && dep.documentId ? 'L’annullo fiscale richiede la stampante locale' : 'Storna acconto'"
                    @click="removeDeposit(dep, index)"
                  >Rimuovi</button>
                </div>
              </div>
            </div>
          </section>

        </div>
        </fieldset>

        <section v-if="editingBooking" class="dialog-section dialog-section-full reservation-services-section">
          <div class="reservation-services-header">
            <h4 class="section-title">Servizi extra</h4>
            <button v-if="!isModalReadOnly && !isFirebaseRemoteMode()" type="button" class="text-action" @click="openAddServiceFromDetails">Aggiungi</button>
          </div>
          <div v-if="editingBooking.extra?.services?.length" class="existing-services reservation-services-list">
            <div v-for="(svc, i) in editingBooking.extra.services" :key="i" class="existing-service-row">
              <div class="existing-service-info">
                <span class="existing-service-name">{{ svc.name }} × {{ svc.quantity || 1 }}</span>
                <span v-if="svc.addedAt" class="existing-service-date">{{ formatServiceDate(svc.addedAt) }}</span>
                <span v-if="svc.awaitingReturn" class="service-return-status">In attesa di restituzione</span>
                <span v-else-if="svc.returnedAt" class="service-return-status service-return-status--done">Restituito il {{ formatServiceDate(svc.returnedAt) }}</span>
                <span v-if="svc.deposit" class="existing-service-date">Cauzione €{{ Number(svc.deposit).toFixed(2) }}{{ svc.depositReturned ? ' resa' : '' }}</span>
              </div>
              <div class="existing-service-actions">
                <span class="existing-service-price">{{ svc.price != null ? '€' + (svc.price * (svc.quantity || 1)).toFixed(2) : '—' }}</span>
                <button
                  v-if="svc.awaitingReturn && !isModalReadOnly && !isFirebaseRemoteMode()"
                  type="button"
                  class="service-return"
                  :disabled="returningServiceIndex !== null"
                  @click="returnService(editingBooking, i)"
                >Restituisci</button>
                <button
                  v-if="!isModalReadOnly && !svc.awaitingReturn && !isFirebaseRemoteMode()"
                  type="button"
                  class="service-remove"
                  title="Elimina servizio"
                  aria-label="Elimina servizio"
                  @click="removeServiceFromDetails(i)"
                >
                  <img :src="trashIcon" alt="" aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>
          <div v-else class="deposit-empty">Nessun servizio assegnato</div>
        </section>

        <div v-if="editingBooking && !isModalReadOnly" class="reservation-cancel-action">
          <button type="button" class="text-action text-action-danger" @click.prevent="openCancelDialog">
            Cancella prenotazione
          </button>
        </div>

        <div class="modal-footer">
          <button type="button" @click="showModal = false" class="btn btn-cancel">{{ isModalReadOnly ? 'Chiudi' : 'Annulla' }}</button>
          <button v-if="!isModalReadOnly" type="submit" class="btn btn-save">{{ editingBooking ? 'Salva' : 'Conferma Prenotazione' }}</button>
        </div>
      </form>
      </div>
    </div>
  </Teleport>
</transition>

<dialog ref="guestQrDialog" class="modal-content cancellation-dialog" aria-labelledby="guest-qr-title" @close="releaseGuestQr">
  <h2 id="guest-qr-title">QR app cliente</h2>
  <img v-if="guestQrImage" :src="guestQrImage" width="240" height="240" alt="QR di accesso all’app cliente per questa prenotazione" />
  <form method="dialog" class="modal-actions">
    <button class="btn btn-cancel">Chiudi</button>
  </form>
</dialog>

<dialog ref="extendDialog" class="modal-content cancellation-dialog" aria-labelledby="extend-title"
  @cancel="extending && $event.preventDefault()">
  <div class="modal-header"><h3 id="extend-title">Prolunga in un’altra camera</h3></div>
  <div class="cancel-dialog-body">
    <div v-if="extensionRoomId" class="form-section">
      <label for="extension-reservation">Prenotazione da prolungare</label>
      <select id="extension-reservation" @change="chooseExtensionBooking($event.target.value)">
        <option value="">Scegli prenotazione</option>
        <option v-for="booking in extensionCandidates" :key="booking.id" :value="String(booking.id)">{{ booking.guest }}</option>
      </select>
    </div>
    <p>{{ extensionBooking?.guest }}</p>
    <div class="form-section">
      <label for="extension-departure">Nuova partenza</label>
      <input id="extension-departure" v-model="extensionEnd" type="date" autofocus @change="extensionRooms = []; extensionQuote = null" />
      <button type="button" class="btn btn-secondary" @click="loadExtensionRooms">Cerca camere disponibili</button>
    </div>
    <div v-if="extensionRooms.length" class="form-section">
      <label for="extension-room">Camera</label>
      <select id="extension-room" @change="quoteExtension($event.target.value)">
        <option value="">Scegli camera</option>
        <option v-for="room in extensionRooms" :key="room.id" :value="String(room.id)">{{ room.room_code }}</option>
      </select>
    </div>
    <p v-if="extensionQuote">Cambio il {{ extensionQuote.checkin }} · Camera {{ extensionQuote.room }} ·
      Nuova partenza {{ extensionQuote.checkout }} · €{{ extensionQuote.amount.toFixed(2) }}</p>
    <p v-if="extensionError" role="alert">{{ extensionError }}</p>
  </div>
  <div class="modal-footer">
    <button type="button" class="btn btn-cancel" :disabled="extending" @click="extendDialog.close()">Indietro</button>
    <button type="button" class="btn btn-primary" :disabled="!extensionQuote || extending" @click="saveExtension">Conferma prolungamento</button>
  </div>
</dialog>

<dialog ref="cancelDialog" class="modal-content cancellation-dialog" aria-labelledby="cancellation-title"
  @cancel="isCancelling && $event.preventDefault()">
  <div>
      <div class="modal-header">
        <h3 id="cancellation-title">Cancella prenotazione</h3>
        <button type="button" class="close-btn" aria-label="Chiudi" :disabled="isCancelling" @click="cancelDialog.close()">
          <svg aria-hidden="true" viewBox="0 0 24 24">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
      </div>
      <div class="cancel-dialog-body">
        <p class="cancel-dialog-guest" v-if="editingBooking">
          <strong>{{ editingBooking.guest || (editingBooking.guestName + ' ' + editingBooking.guestSurname) }}</strong>
        </p>
        <p v-if="isFirebaseRemoteMode() && editingBooking?.roomPeriods?.length">
          Per cancellare un singolo periodo, apri la prenotazione nel PMS locale.
        </p>
        <div v-if="!isFirebaseRemoteMode() && editingBooking?.roomPeriods?.length" class="form-section">
          <label for="cancellation-scope">Cosa vuoi cancellare?</label>
          <select id="cancellation-scope" v-model.number="cancellationPeriod">
            <option :value="-1">Intera prenotazione</option>
            <option v-for="(period, index) in editingBooking.roomPeriods" :key="period.checkin" :value="index">
              Camera {{ period.room }} · {{ period.checkin }} – {{ period.checkout }}
            </option>
          </select>
          <p v-if="cancellationPeriod >= 0 && !periodToCancel" role="alert">
            Cancellare un periodo intermedio comporta la cancellazione dell’intera prenotazione.
          </p>
        </div>
        <div v-if="!periodToCancel" class="form-section">
          <label for="cancellation-reason">Motivazione cancellazione <span class="required-star">*</span></label>
          <textarea
            id="cancellation-reason"
            v-model="cancelReason"
            rows="3"
            maxlength="500"
            placeholder="Indica il motivo della cancellazione (obbligatorio)"
            class="cancel-reason-textarea"
            autofocus
          />
        </div>
        <fieldset v-if="!periodToCancel && cancellationDeposits.length" :disabled="isCancelling">
          <legend>Versamenti ricevuti</legend>
          <div v-for="deposit in cancellationDeposits" :key="deposit.id">
            <label v-if="!isFirebaseRemoteMode() && deposit.id && (deposit.documentId || deposit.fiscal_status === 'pending') && !deposit.fiscal_requested">
              <input v-model="refundDepositIds" type="checkbox" :value="deposit.id" />
              Registra restituzione {{ deposit.type }} · €{{ deposit.amount.toFixed(2) }}
            </label>
            <span v-else>{{ deposit.type }} · €{{ deposit.amount.toFixed(2) }}</span>
          </div>
          <p v-if="isFirebaseRemoteMode()">Per annullare con restituzione usa il PMS locale.</p>
          <p v-else-if="cancellationDeposits.some(deposit => !deposit.id || (!deposit.documentId && deposit.fiscal_status !== 'pending') || deposit.fiscal_requested)">
            I versamenti con fiscalizzazione in corso o senza un documento fiscale locale verificabile non sono selezionabili.
          </p>
        </fieldset>
        <p v-if="cancelError" role="alert">{{ cancelError }}</p>
      </div>
      <div class="modal-footer">
        <button type="button" class="btn btn-cancel" :disabled="isCancelling" @click="cancelDialog.close()">Torna</button>
        <button
          type="button"
          class="btn btn-danger"
          :disabled="(!periodToCancel && !cancelReason.trim()) || isCancelling"
          @click="confirmCancel"
        >
          {{ isCancelling ? 'Attendere…' : periodToCancel ? 'Cancella periodo' : refundDepositIds.length ? 'Cancella e registra il reso' : 'Cancella prenotazione' }}
        </button>
      </div>
  </div>
</dialog>

<Teleport to="body">
  <div
    v-if="showBookingActionMenu"
    class="booking-action-menu"
    :style="bookingActionMenuStyle"
    role="dialog"
    aria-labelledby="booking-popup-title"
    tabindex="-1"
    @keydown.esc="closeBookingActions"
    @click.stop
  >
    <div class="booking-popup-header">
      <span class="booking-popup-status-dot" :style="{ background: getBookingStatusMeta(actionMenuBooking).color }"></span>
      <div>
        <h3 id="booking-popup-title">{{ actionMenuBooking.guest || 'Prenotazione' }}</h3>
        <span class="booking-popup-status">{{ getBookingStatusLabel(actionMenuBooking) }}</span>
      </div>
      <button type="button" class="close-btn" aria-label="Chiudi" @click="closeBookingActions">
        <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18" /></svg>
      </button>
    </div>
    <div class="booking-popup-body">
      <dl class="booking-popup-details">
        <div class="booking-popup-info">
          <svg class="booking-popup-icon" aria-hidden="true" viewBox="0 0 24 24">
            <path d="M3 18v-7h18v7M3 15h18M5 11V6h14v5M8 8h3v3M13 8h3v3M3 18v2M21 18v2" />
          </svg>
          <dt>Camera</dt>
          <dd>{{ actionMenuRoom ? `${actionMenuRoom.code} · ${actionMenuRoom.type}` : 'Camera non assegnata' }}</dd>
        </div>
        <div class="booking-popup-dates booking-popup-info">
          <svg class="booking-popup-icon" aria-hidden="true" viewBox="0 0 24 24">
            <circle cx="12" cy="12" r="9" />
            <path d="M12 7v5l3 2" />
          </svg>
          <div><dt>Check-in</dt><dd>{{ actionMenuBooking.startDate.toLocaleDateString('it-IT') }}</dd></div>
          <div><dt>Check-out</dt><dd>{{ actionMenuCheckout.toLocaleDateString('it-IT') }}</dd></div>
        </div>
        <div class="booking-popup-info">
          <svg class="booking-popup-icon" aria-hidden="true" viewBox="0 0 24 24">
            <circle cx="9" cy="7" r="3" />
            <path d="M3 20v-2a6 6 0 0 1 12 0v2H3ZM16 4a3 3 0 0 1 0 6M17 13a5 5 0 0 1 4 5v2h-3" />
          </svg>
          <dd>{{ actionMenuBooking.guests.length || (Number(actionMenuBooking.adults) + Number(actionMenuBooking.kids)) }} persone</dd>
        </div>
        <div class="booking-popup-info">
          <svg class="booking-popup-icon" aria-hidden="true" viewBox="0 0 24 24">
            <path d="M4 3v5a3 3 0 0 0 6 0V3M7 3v18M20 21V3c-3 2-4 5-4 9h4" />
          </svg>
          <dt>Trattamento</dt>
          <dd>{{ actionMenuBooking.board.toUpperCase() }}</dd>
        </div>
        <p v-if="actionMenuBooking.minimumStayOverride" role="note">Prenotazione inserita nonostante minimum stay ({{ actionMenuBooking.minimumStayOverride.nights }}/{{ actionMenuBooking.minimumStayOverride.required }} notti).</p>
        <div v-if="getReservationNotes(actionMenuBooking)" class="booking-popup-info booking-popup-notes">
          <svg class="booking-popup-icon" aria-hidden="true" viewBox="0 0 24 24">
            <path d="M14 3H5v18h14V8l-5-5ZM14 3v5h5M8 12h8M8 16h6" />
          </svg>
          <dt>Note</dt>
          <dd>{{ getReservationNotes(actionMenuBooking) }}</dd>
        </div>
        <div class="booking-popup-total booking-popup-info">
          <svg class="booking-popup-icon" aria-hidden="true" viewBox="0 0 24 24">
            <rect x="3" y="5" width="18" height="14" rx="3" />
            <path d="M3 10h18M7 15h3M13 15h2" />
          </svg>
          <dt>Prezzo totale</dt>
          <dd>{{ actionMenuBooking.priceTotal == null ? 'Non disponibile' : Number(actionMenuBooking.priceTotal).toLocaleString('it-IT', { style: 'currency', currency: 'EUR' }) }}</dd>
        </div>
      </dl>
      <div class="booking-popup-actions">
        <button v-if="!isFirebaseRemoteMode() && !isCheckoutPaid(actionMenuBooking) && getBookingStatus(actionMenuBooking) !== STATUS_CANCELLED" type="button" class="booking-action-item" @click="openPendingPaymentFromMenu(true)">
          Unisci conti
        </button>
        <template v-if="isCheckoutContextMenu && !isFirebaseRemoteMode()">
          <button type="button" class="booking-action-item" @click="openViewFromMenu">
            Visualizza
          </button>
          <button v-if="isPendingPaymentContextMenu" type="button" class="booking-action-item" @click="openPendingPaymentFromMenu()">
            Paga
          </button>
          <button type="button" class="booking-action-item booking-action-item--danger" @click="undoCheckoutFromMenu">
            Annulla checkout
          </button>
        </template>
        <template v-else>
          <button v-if="!isFirebaseRemoteMode() && !isCheckoutContextMenu" type="button" class="booking-action-item" @click="openExtension">
            Prolunga in un’altra camera
          </button>
          <button type="button" class="booking-action-item" @click="openEditFromMenu">
            Modifica
          </button>
          <button v-if="!isFirebaseRemoteMode()" type="button" class="booking-action-item" @click="openGuestRegistrationFromMenu">
            Registra ospiti
          </button>
          <button v-if="bookingStatusActionLabel" type="button" class="booking-action-item" :disabled="savingBookingStatus" @click="runBookingStatusAction">
            {{ bookingStatusActionLabel }}
          </button>
          <button v-if="!isFirebaseRemoteMode()" type="button" class="booking-action-item" @click="openAddServiceFromMenu">
            Aggiungi Servizio
          </button>
          <button v-if="isCheckedInContextMenu && !isFirebaseRemoteMode() && modules.hotel.guestApp" type="button" class="booking-action-item" @click="openGuestQr(actionMenuBooking.id)">
            QR app cliente
          </button>
          <button v-if="isCheckedInContextMenu && !isFirebaseRemoteMode()" type="button" class="booking-action-item" @click="openPendingPaymentFromMenu()">
            Paga conto
          </button>
        </template>
      </div>
    </div>
  </div>
</Teleport>

<transition name="fade">
  <Teleport to="body">
    <div v-if="showGuestRegistration" class="modal-overlay" @click.self="closeGuestRegistration">
      <div class="guest-registration-dialog">
        <aside class="guest-registration-sidebar">
          <div class="guest-registration-heading">
            <h3>Ospiti</h3>
            <button type="button" class="guest-add-button" @click="addRegisteredGuest">+</button>
          </div>
          <button
            v-for="(guest, index) in registeredGuests"
            :key="guest.customer_id || index"
            type="button"
            class="guest-registration-item"
            :class="{ active: selectedGuestIndex === index }"
            @click="selectRegisteredGuest(index)"
          >
            <strong>{{ guest.firstname }} {{ guest.lastname }}</strong>
            <span>{{ guest.document?.id || 'Documento non inserito' }}</span>
          </button>
          <p v-if="!registeredGuests.length" class="guest-registration-empty">Nessun ospite registrato</p>
        </aside>
        <section class="guest-registration-form">
          <CustomerDialog
            :open="showGuestRegistration"
            :customer="selectedRegisteredGuest"
            :title="selectedGuestIndex === null ? 'Nuovo ospite' : 'Anagrafica ospite'"
            submit-label="Salva ospite"
            embedded
            :require-contacts="false"
            @close="closeGuestRegistration"
            @save="saveRegisteredGuest"
          />
        </section>
      </div>
    </div>
  </Teleport>
</transition>

<!-- Modale Aggiungi Servizio (hotel) -->
<transition name="fade">
  <Teleport to="body">
    <div v-if="showAddServiceModal" class="modal-overlay" @click.self="closeAddServiceModal">
      <div class="modal-card">
      <div class="modal-header-row">
        <h3 class="modal-title">Servizi Prenotazione</h3>
        <button type="button" class="close-btn" aria-label="Chiudi" @click="closeAddServiceModal">
          <svg aria-hidden="true" viewBox="0 0 24 24">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
      </div>
      <p class="modal-sub" v-if="addServiceTarget">
        <strong>{{ addServiceTarget.guest || addServiceTarget.accountholder?.firstname || addServiceTarget.id }}</strong>
      </p>

      <!-- Lista servizi già aggiunti -->
      <div v-if="addServiceTarget?.extra?.services?.length" class="existing-services">
        <div class="existing-services-title">Servizi aggiunti</div>
        <div v-for="(svc, i) in addServiceTarget.extra.services" :key="i" class="existing-service-row">
          <div class="existing-service-info">
            <span class="existing-service-name">{{ svc.name }} × {{ svc.quantity || 1 }}</span>
            <span v-if="svc.note" class="existing-service-note"> &mdash; {{ svc.note }}</span>
            <span v-if="svc.addedAt" class="existing-service-date">{{ formatServiceDate(svc.addedAt) }}</span>
            <span v-if="svc.awaitingReturn" class="service-return-status">In attesa di restituzione</span>
            <span v-else-if="svc.returnedAt" class="service-return-status service-return-status--done">Restituito il {{ formatServiceDate(svc.returnedAt) }}</span>
            <span v-if="svc.deposit" class="existing-service-date">Cauzione €{{ Number(svc.deposit).toFixed(2) }}{{ svc.depositReturned ? ' resa' : '' }}</span>
          </div>
          <div class="existing-service-actions">
            <span class="existing-service-price">{{ svc.price != null ? '€' + (svc.price * (svc.quantity || 1)).toFixed(2) : '—' }}</span>
            <button
              v-if="svc.awaitingReturn"
              type="button"
              class="service-return"
              :disabled="returningServiceIndex !== null"
              @click="returnService(addServiceTarget, i)"
            >Restituisci</button>
          </div>
        </div>
      </div>

      <div class="add-service-form">
        <div class="add-service-form-title">Aggiungi servizio</div>
        <div class="form-section" style="margin-bottom:0.75rem">
          <label>Servizio *</label>
          <select v-model="addServiceForm.serviceId">
            <option value="">-- Seleziona --</option>
            <option
              v-for="s in availableServicesForType('hotel')"
              :key="s.id"
              :value="s.id"
            >{{ s.name }}{{ s.price != null ? ' — €' + Number(s.price).toFixed(2) : '' }}</option>
          </select>
        </div>
        <div class="form-row-inline">
          <div class="form-section">
            <label>Prezzo (€)</label>
            <input v-model.number="addServiceForm.price" type="number" min="0" step="0.01" />
          </div>
          <div class="form-section">
            <label>Quantità</label>
            <input v-model.number="addServiceForm.quantity" type="number" min="1" />
          </div>
        </div>
        <div class="form-section add-service-note">
          <label>Note</label>
          <textarea v-model="addServiceForm.note" rows="2" placeholder="Opzionale"></textarea>
        </div>
      </div>

      <div class="modal-footer-row">
        <button class="btn btn-cancel" @click="closeAddServiceModal">Chiudi</button>
        <button class="btn btn-save" :disabled="!addServiceForm.serviceId || addingService" @click="confirmAddService">
          {{ addingService ? 'Aggiunta...' : 'Aggiungi' }}
        </button>
      </div>
      </div>
    </div>
  </Teleport>
</transition>

<!-- Quote Builder Modal -->
<QuoteBuilder 
  v-if="showQuoteBuilder"
  type="hotel"
  @close="showQuoteBuilder = false"
  @created="() => { showQuoteBuilder = false; router.push('/quotes'); }"
/>
    <Transition name="planner-toast">
      <div v-if="plannerToast.show" class="planner-toast" :class="`planner-toast-${plannerToast.type}`">
        {{ plannerToast.message }}
      </div>
    </Transition>
  </div>
</template>

<script setup>
import { ref, computed, nextTick, onMounted, onUnmounted } from 'vue';
import axios from 'axios';
import { collection, doc, onSnapshot } from 'firebase/firestore';
import { getFirebaseDb, isFirebaseRemoteMode } from '@/services/firebaseClient';
import trashIcon from '@/assets/trash.svg';
import { watch } from 'vue';
import { useRouter } from 'vue-router'
import QuoteBuilder from '../quotes/QuoteBuilder.vue'
import CustomerDialog from '@/components/CustomerDialog.vue'
import { usePricing } from '@/composables/usePricing'
import { useAuth } from '@/composables/useAuth'

const props = defineProps({
  requestedReservationId: { type: String, default: '' },
  standaloneDialog: Boolean
});
const emit = defineEmits(['dialog-closed']);

const {
  hotelPricingPolicy,
  pricelists,
  timetables,
  calculateQuotePrice,
  calculateOvernightTax,
  loadHotelPricingPolicy,
  loadPricelists,
  loadTimetable
} = usePricing();
const { currentUser, getLoginUsers, hasPermission, pmsIntegrationType: providerType, modules } = useAuth();
const savingBookingStatus = ref(false);
const operators = ref([]);
const isCloudPlanner = isFirebaseRemoteMode();
const isLoadingCloudPlanner = ref(isCloudPlanner);

const rooms = ref(isCloudPlanner ? [] : [
  { id: 1, name: 'Camera 101 - Singola' },
  { id: 2, name: 'Camera 102 - Doppia' },
  { id: 3, name: 'Camera 103 - Suite' },
  { id: 4, name: 'Camera 201 - Doppia' },
  { id: 5, name: 'Camera 202 - Singola' }
]);

const initialPlannerStartDate = new Date();
initialPlannerStartDate.setHours(0, 0, 0, 0);
initialPlannerStartDate.setDate(initialPlannerStartDate.getDate() - 10);
const startDate = ref(initialPlannerStartDate);
const days = ref(20);
const loadedBookingRange = ref(null);
const daysToShift = 7;

// Converti le prenotazioni con date assolute
const bookings = ref(isCloudPlanner ? [] : [
  { id: 1, roomId: 1, startDate: new Date(2026, 0, 3), duration: 4, guest: 'Mario Rossi', color: '#3b82f6' },
  { id: 2, roomId: 1, startDate: new Date(2026, 0, 9), duration: 3, guest: 'Laura Bianchi', color: '#ef4444' },
  { id: 3, roomId: 2, startDate: new Date(2026, 0, 2), duration: 7, guest: 'Giovanni Verdi', color: '#10b981' },
  { id: 4, roomId: 3, startDate: new Date(2026, 0, 6), duration: 5, guest: 'Anna Neri', color: '#f59e0b' },
  { id: 5, roomId: 4, startDate: new Date(2026, 0, 11), duration: 6, guest: 'Paolo Gialli', color: '#8b5cf6' }
]);

const dragging = ref(null);
const resizing = ref(null);
const periodSelection = ref(null);
let suppressNextGridClick = false;
const selectedBooking = ref(null);
const tempBooking = ref(null);
var movingReservation = ref(null);
const showQuoteBuilder = ref(false);
const router = useRouter();

const cellWidth = 60;
const cellHeight = 40;
const isRefreshingPlanner = ref(false);
const plannerToast = ref({ show: false, message: '', type: 'success' });
let plannerToastTimeout = null;
let pmsEventsUrl = '';
let pmsEventAbortController = null;
let pmsReconnectTimeout = null;
let pmsStreamStopped = false;
let pmsRefreshTimeout = null;
const housekeepingTags = {
  dirty: { label: 'DP', title: 'Da pulire' },
  cleaning: { label: 'IP', title: 'In pulizia' },
  ready: { label: 'PR', title: 'Pronta' },
  blocked: { label: 'BL', title: 'Bloccata' },
  maintenance: { label: 'MA', title: 'Manutenzione' },
  maintenance_req: { label: 'MA', title: 'Manutenzione' }
};
const housekeepingStatuses = ref(new Map());
let unsubscribeHousekeeping = null;
let unsubscribeCloudRooms = null;
let unsubscribeCloudReservations = null;
let unsubscribeCloudRates = null;
let unsubscribeCloudTimetable = null;
let unsubscribeCloudConfigs = null;
let suppressNextBookingClick = false;
let standaloneDialogOpened = false;

const showPlannerToast = (message, type = 'success') => {
  if (plannerToastTimeout) clearTimeout(plannerToastTimeout);
  plannerToast.value = { show: true, message, type };
  plannerToastTimeout = setTimeout(() => {
    plannerToast.value.show = false;
  }, 3000);
};

const mouseLineX = ref(0);
const hoverDate = ref('');
const hoverRoom = ref('');

// 1. Sostituisci isMouseOverGrid con hoveredRoomId
const hoveredRoomId = ref(null); 

const handleMouseMoveGrid = (event, room) => {
  // 2. Aggiorna l'ID della camera corrente
  hoveredRoomId.value = room.id;
  
  const rect = event.currentTarget.getBoundingClientRect();
  const x = event.clientX - rect.left;
  mouseLineX.value = x;
  
  const dayIndex = Math.floor(x / cellWidth);
  const targetDate = new Date(startDate.value);
  targetDate.setDate(targetDate.getDate() + dayIndex);
  
  hoverDate.value = targetDate.toLocaleDateString('it-IT', { 
    weekday: 'short', 
    day: 'numeric', 
    month: 'short' 
  });
  
  hoverRoom.value = room.name;
};

const verticalColumnStyle = computed(() => {
  if (hoveredRoomId.value === null) return { display: 'none' };
  
  // Calcoliamo l'indice del giorno basandoci sulla posizione X del mouse
  const dayIndex = Math.floor(mouseLineX.value / cellWidth);
  
  // Calcoliamo la posizione 'left'. 
  // Poiché è dentro grid-body (che parte dall'inizio del wrapper), 
  // dobbiamo sommare i 200px della colonna "Camera" per allinearla alle celle.
  const left = (dayIndex * cellWidth) + 200; 

  return {
    left: `${left}px`,
    width: `${cellWidth}px`,
    height: '100%',
    position: 'absolute',
    top: 0,
    backgroundColor: 'rgba(59, 130, 246, 0.04)', // Blu chiarissimo per la colonna
    borderLeft: '1px solid rgba(59, 130, 246, 0.2)',
    borderRight: '1px solid rgba(59, 130, 246, 0.2)',
    zIndex: 1, // Sotto la casella blu intensa e le prenotazioni
    pointerEvents: 'none'
  };
});

// La casella singola (già presente nel tuo file) rimane invariata 
// perché è relativa al container della singola riga (che non ha i 200px di offset)
const mouseLineStyle = computed(() => {
  if (hoveredRoomId.value === null) return { display: 'none' };
  const dayIndex = Math.floor(mouseLineX.value / cellWidth);
  const snappedLeft = dayIndex * cellWidth;

  return {
    left: `${snappedLeft}px`,
    width: `${cellWidth}px`,
    height: '100%',
    position: 'absolute',
    backgroundColor: 'rgba(59, 130, 246, 0.15)',
    border: '2px solid #3b82f6',
    zIndex: 2,
    pointerEvents: 'none'
  };
});

const showModal = ref(false);
const accountGroupCandidates = ref([]);
const accountGroupReservationId = ref('');
const accountGroupDeposit = ref('');
const accountGroupPaymentMethod = ref('');

const loadAccountGroupCandidates = async () => {
  try {
    const response = await axios.get('/api/pms/hotel/account/group');
    accountGroupCandidates.value = response.data;
  } catch (error) {
    alert('Impossibile caricare le prenotazioni collegabili');
  }
};
const showReservationConflicts = ref(false);
const reservationConflicts = ref([]);
const loadingConflicts = ref(false);

const loadReservationConflicts = async () => {
  showReservationConflicts.value = true;
  loadingConflicts.value = true;
  try {
    reservationConflicts.value = (await axios.get('/api/pms/hotel/conflicts')).data;
  } catch (error) {
    alert(error.response?.data?.error || 'Impossibile caricare i conflitti');
  } finally {
    loadingConflicts.value = false;
  }
};

const resolveReservationConflict = async (conflict, choice) => {
  if (loadingConflicts.value || !window.confirm('Confermi questa scelta come nuova versione definitiva della prenotazione?')) return;
  loadingConflicts.value = true;
  try {
    const response = await axios.post('/api/pms/hotel/resolve_conflict', {
      id: conflict.id, proposalId: conflict.proposalId, baseRevision: conflict.currentRevision, choice
    });
    showPlannerToast(`Risoluzione confermata: revisione ${response.data.revision}`);
    getReservations();
  } catch (error) {
    alert(error.response?.data?.error || 'Risoluzione non riuscita');
  } finally {
    await loadReservationConflicts();
  }
};

const editingBooking = ref(null);
const isModalReadOnly = ref(false);
const showReservationHistory = ref(false);
const reservationHistory = ref([]);
const reservationHistoryLoading = ref(false);
const selectedReservationHistory = ref(null);
const showPersonPricing = ref(false);
const currentDialogBooking = ref(null);
const currentDialogReadOnly = ref(false);
const showBookingActionMenu = ref(false);
const actionMenuBooking = ref(null);
const actionMenuPosition = ref({ x: 0, y: 0 });
const showGuestRegistration = ref(false);
const guestRegistrationBooking = ref(null);
const registeredGuests = ref([]);
const selectedGuestIndex = ref(null);

const selectedRegisteredGuest = computed(() => {
  if (selectedGuestIndex.value === null) return null;
  return registeredGuests.value[selectedGuestIndex.value] || null;
});

const cancelDialog = ref(null);
const cancellationPeriod = ref(-1);
const periodToCancel = computed(() => {
  const periods = editingBooking.value?.roomPeriods;
  const index = cancellationPeriod.value;
  return periods && (index === 0 || index === periods.length - 1) ? periods[index] : null;
});
const splitStay = ref(false);
const changeDate = ref('');
const roomChanges = ref([]);
const periodRooms = ref({});
const periodOptions = ref({});
const roomPeriodError = ref('');
const requestedRoomPeriods = computed(() => {
  if (!splitStay.value) return [];
  const { checkin, checkout } = newBookingData.value;
  const starts = [checkin, ...roomChanges.value.filter(date => date > checkin && date < checkout).sort()];
  return starts.map((from, index) => ({
    roomId: periodRooms.value[from] || '', checkin: from, checkout: starts[index + 1] || checkout
  }));
});
const extendDialog = ref(null);
const extensionBooking = ref(null);
const extensionRoomId = ref('');
const extensionCandidates = ref([]);
const extensionEnd = ref('');
const extensionRooms = ref([]);
const extensionQuote = ref(null);
const extensionPeriods = ref([]);
const extensionError = ref('');
const extending = ref(false);
const cancelReason = ref('');
const cancelError = ref('');
const refundDepositIds = ref([]);
const isCancelling = ref(false);
const cancellationDeposits = computed(() => (editingBooking.value?.deposits || [])
  .filter(deposit => !deposit.annulled && !deposit.refund_document_id));

const STATUS_BOOKED_NO_DEPOSIT = 100;
const STATUS_BOOKED_CONFIRMED = 200;
const STATUS_BOOKED_BOOKING_DOT_COM = 300;
const STATUS_CHECKED_IN = 1;
const STATUS_CHECKED_OUT = 2;
const STATUS_CHECKOUT_PENDING_PAYMENT = 10;
const STATUS_CANCELLED = -100;
const STATUS_CHECKING_IN = 3;
const STATUS_CHECKING_OUT = 4;

const SUB_STATUS_CONFIRMED = 1;
const SUB_STATUS_CONFIRMED_WITHOUT_DEPOSIT = 2;
const SUB_STATUS_AWAITING_DEPOSIT = 3;
const SUB_STATUS_PROVISIONAL = 4;
const SUB_STATUS_CANCELLED_DEPOSIT_REFUNDED = 5;
const SUB_STATUS_OPTIONED = 6;
const SUB_STATUS_OVERBOOKING = 7;
const SUB_STATUS_NO_SHOW = 8;
const SUB_STATUS_PAID = 9;

const BOOKING_STATUS_META = {
  [STATUS_BOOKED_NO_DEPOSIT]: {
    label: 'Prenotata senza caparra',
    color: '#EF5350',
    borderColor: '#E53935',
    textColor: '#FFFFFF'
  },
  [STATUS_BOOKED_CONFIRMED]: {
    label: 'Confermata',
    color: '#66BB6A',
    borderColor: '#43A047',
    textColor: '#0F172A'
  },
  [STATUS_BOOKED_BOOKING_DOT_COM]: {
    label: 'Prenotata da Booking.com',
    color: '#FFEB3B',
    borderColor: '#FBC02D',
    textColor: '#0F172A'
  },
  [STATUS_CHECKED_IN]: {
    label: 'In check-in',
    color: '#29B6F6',
    borderColor: '#039BE5',
    textColor: '#FFFFFF'
  },
  [STATUS_CHECKED_OUT]: {
    label: 'In check-out',
    color: '#424242',
    borderColor: '#212121',
    textColor: '#FFFFFF'
  },
  [STATUS_CHECKOUT_PENDING_PAYMENT]: {
    label: 'Checkout attesa pagamento',
    color: '#E0E0E0',
    borderColor: '#BDBDBD',
    textColor: '#111827'
  },
  [STATUS_CANCELLED]: {
    label: 'Cancellata',
    color: '#FFFFFF',
    borderColor: '#E5E7EB',
    textColor: '#111827'
  }
};

const BOOKING_STATUS_FALLBACK_META = {
  label: 'Prenotata senza caparra',
  color: '#EF5350',
  borderColor: '#E53935',
  textColor: '#FFFFFF'
};

// --- Servizi ---
const availableServices = ref([]);
const showAddServiceModal = ref(false);
const addServiceTarget = ref(null);
const addingService = ref(false);
const returningServiceIndex = ref(null);
const addServiceForm = ref({ serviceId: '', price: null, quantity: 1, note: '' });

async function loadAvailableServices() {
  try {
    const { data } = await axios.get('/api/pms/services');
    availableServices.value = Array.isArray(data) ? data : [];
  } catch (e) {
    console.error('Errore caricamento servizi:', e);
  }
}

function availableServicesForType(type) {
  return availableServices.value;
}

function openAddServiceFromMenu() {
  if (!actionMenuBooking.value) return;
  if (isCheckoutLockedStatus(actionMenuBooking.value)) {
    closeBookingActions();
    return;
  }
  addServiceTarget.value = actionMenuBooking.value;
  addServiceForm.value = { serviceId: '', price: null, quantity: 1, note: '' };
  closeBookingActions();
  showAddServiceModal.value = true;
}

function openAddServiceFromDetails() {
  if (!editingBooking.value) return;
  addServiceTarget.value = editingBooking.value;
  addServiceForm.value = { serviceId: '', price: null, quantity: 1, note: '' };
  showAddServiceModal.value = true;
}

function removeServiceFromDetails(index) {
  if (!editingBooking.value || isModalReadOnly.value) return;
  editingBooking.value = {
    ...editingBooking.value,
    extra: {
      ...editingBooking.value.extra,
      services: editingBooking.value.extra.services.filter((_, serviceIndex) => serviceIndex !== index)
    }
  };
}

function closeAddServiceModal() {
  showAddServiceModal.value = false;
  addServiceTarget.value = null;
}

async function confirmAddService() {
  if (!addServiceForm.value.serviceId || !addServiceTarget.value) return;
  const svc = availableServices.value.find(s => s.id === addServiceForm.value.serviceId);
  if (!svc) return;
  addingService.value = true;
  try {
    const serviceEntry = {
      serviceId: svc.id,
      name: svc.name,
      price: addServiceForm.value.price == null ? svc.price : Number(addServiceForm.value.price),
      quantity: addServiceForm.value.quantity || 1,
      note: addServiceForm.value.note || '',
      addedAt: new Date().toISOString(),
      operator: currentUser.value.id
    };
    const result = await axios.post('/api/pms/hotel/add_service', {
      reservationId: addServiceTarget.value.id,
      service: serviceEntry,
      updatedBy: currentUser.value.id,
      updatedAt: new Date().toISOString()
    });
    if (!result.data?.success) {
      alert(result.data?.error || 'Errore durante l\'aggiunta del servizio.');
      return;
    }
    // aggiorna i servizi visibili nella modale senza chiuderla
    if (result.data?.services) {
      addServiceTarget.value = { ...addServiceTarget.value, extra: { ...addServiceTarget.value.extra, services: result.data.services } };
      if (editingBooking.value?.id === addServiceTarget.value.id) {
        editingBooking.value = { ...editingBooking.value, extra: { ...editingBooking.value.extra, services: result.data.services } };
      }
    }
    addServiceForm.value = { serviceId: '', price: null, quantity: 1, note: '' };
    getReservations();
  } catch (e) {
    console.error('Errore aggiunta servizio:', e);
    alert('Errore durante l\'aggiunta del servizio.');
  } finally {
    addingService.value = false;
  }
}

async function returnService(reservation, serviceIndex) {
  if (!reservation || returningServiceIndex.value !== null) return;
  if (!window.confirm('Confermi la restituzione del servizio e della relativa cauzione?')) return;
  returningServiceIndex.value = serviceIndex;
  try {
    const result = await axios.post('/api/pms/hotel/return_service', {
      reservationId: reservation.id,
      serviceIndex
    });
    if (!result.data?.success) {
      alert(result.data?.error || 'Errore durante la restituzione del servizio.');
      return;
    }
    if (String(editingBooking.value?.id) === String(reservation.id)) {
      editingBooking.value = { ...editingBooking.value, extra: { ...editingBooking.value.extra, services: result.data.services } };
    }
    if (String(addServiceTarget.value?.id) === String(reservation.id)) {
      addServiceTarget.value = { ...addServiceTarget.value, extra: { ...addServiceTarget.value.extra, services: result.data.services } };
    }
    getReservations();
  } catch (e) {
    console.error('Errore restituzione servizio:', e);
    alert(e.response?.data?.error || 'Errore durante la restituzione del servizio.');
  } finally {
    returningServiceIndex.value = null;
  }
}

function formatServiceDate(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d)) return String(iso);
  return d.toLocaleString('it-IT', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

const bookingOperatorName = (operatorId) => {
  if (operatorId == null) return 'Admin';
  const operator = operators.value.find(item => String(item.id) === String(operatorId));
  return operator?.name || `Operatore #${operatorId}`;
};

watch(() => addServiceForm.value.serviceId, (serviceId) => {
  const service = availableServices.value.find(item => item.id === serviceId);
  addServiceForm.value.price = service?.price ?? null;
});
const depositDraft = ref({
  amount: null,
  paymentDate: '',
  paymentMethodId: ''
});
const hotelPaymentMethods = ref([]);
const depositFiscalPrinting = ref(null);
const depositProformaPrinting = ref(null);
const depositAnnulPrinting = ref(null);
const newBookingData = ref({
  id: isFirebaseRemoteMode() ? crypto.randomUUID() : '',
  roomId: '',
  guestName: '',
  guestSurname: '',
  notes: '',
  adults: 1,
  kids: 0,
  kidsAges: [],
  checkin: '',
  checkout: '',
  lateCheckoutTime: '',
  board: 'bb',
  isManualPrice: false,
  manualPrice: 0,
  person_pricing: null,
  deposits: []
});

const normalizeDeposits = (deposits) => {
  if (!Array.isArray(deposits)) return [];
  return deposits
    .map(dep => ({
      id: dep.id,
      fiscal_status: dep.fiscal_status,
      refund_document_id: dep.refund_document_id,
      fiscal_requested: dep.fiscal_requested === true,
      amount: Number(dep?.amount ?? 0),
      paymentMode: dep?.payment_mode || dep?.paymentMode || '',
      paymentMethodId: dep?.payment_method_id ?? dep?.paymentMethodId ?? '',
      electronic: Boolean(dep?.electronic),
      type: dep?.type || 'acconto',
      progressivo: Number(dep?.progressivo ?? 0),
      chiusura: Number(dep?.chiusura ?? 0),
      fiscalTimestamp: Number(dep?.fiscal_timestamp ?? dep?.fiscalTimestamp ?? dep?.timestamp ?? 0),
      documentId: String(dep?.document_id ?? dep?.documentId ?? ''),
      annulled: Boolean(dep?.annulled),
      annulledAt: String(dep?.annulled_at ?? dep?.annulledAt ?? ''),
      invoiceProgressive: dep?.invoice_progressive == null ? undefined : Number(dep.invoice_progressive),
      operator: dep.operator,
      paymentDate: dep?.payment_date || dep?.paymentDate || ''
    }))
    .filter(dep => Number.isFinite(dep.amount) && dep.amount > 0);
};

const getReservationDeposits = (reservation) => {
  if (Array.isArray(reservation?.deposits)) return reservation.deposits;
  if (Array.isArray(reservation?.deposit)) return reservation.deposit;
  if (Array.isArray(reservation?.caparra)) return reservation.caparra;

  const rawJson = reservation?.deposits_json || reservation?.deposit_json || reservation?.caparra_json;
  if (typeof rawJson === 'string' && rawJson.trim()) {
    try {
      const parsed = JSON.parse(rawJson);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  return [];
};

const getReservationNotes = (reservation) => {
  if (!reservation) return '';
  if (!Array.isArray(reservation.notes)) return '';
  return reservation.notes.map(note => String(note).trim()).filter(Boolean).join('\n');
};

const resetDepositDraft = (defaultDate = '') => {
  depositDraft.value = {
    amount: null,
    paymentDate: defaultDate || '',
    paymentMethodId: hotelPaymentMethods.value.length
      ? String(hotelPaymentMethods.value[0].id)
      : ''
  };
};

const loadHotelPaymentMethods = async () => {
  try {
    const response = await axios.get('/api/pms/getconfigs?section=payments', { mbarDirect: true });
    const configured = Array.isArray(response.data?.hotel)
      ? response.data.hotel
      : (Array.isArray(response.data?.payments?.hotel) ? response.data.payments.hotel : []);
    hotelPaymentMethods.value = configured
      .map(method => ({
        id: Number(method?.id),
        name: String(method?.name || '').trim(),
        electronic: Boolean(method?.electronic)
      }))
      .filter(method => Number.isInteger(method.id) && method.id >= 0 && method.name);
    depositDraft.value.paymentMethodId = hotelPaymentMethods.value.length
      ? String(hotelPaymentMethods.value[0].id)
      : '';
  } catch (error) {
    console.error('Errore caricamento metodi di pagamento:', error);
    hotelPaymentMethods.value = [];
  }
};

const totalDeposits = computed(() => {
  return (newBookingData.value.deposits || []).reduce((sum, dep) => dep.annulled || dep.refund_document_id ? sum : sum + Number(dep.amount || 0), 0);
});

const normalizedChildrenCount = computed(() => {
  const count = Number(newBookingData.value.kids);
  if (!Number.isFinite(count) || count <= 0) return 0;
  return Math.floor(count);
});

const minimumKidAge = computed(() => {
  if (!hotelPricingPolicy.value.ageBands.length) return null;
  return Math.min(...hotelPricingPolicy.value.ageBands.map(band => band.minAge));
});

const maximumKidAge = computed(() => {
  if (!hotelPricingPolicy.value.ageBands.length) return null;
  return Math.max(...hotelPricingPolicy.value.ageBands.map(band => band.maxAge));
});

const normalizeKidsAges = (ages, expectedCount) => {
  const source = Array.isArray(ages) ? ages : [];
  const count = Math.max(0, Number(expectedCount) || 0);
  const normalized = [];
  for (let i = 0; i < count; i++) {
    const value = source[i] == null || String(source[i]).trim() === '' ? NaN : Number(source[i]);
    normalized.push(Number.isFinite(value) && value >= 0 ? Math.floor(value) : null);
  }
  return normalized;
};

const getRawBookingStatus = (reservation) => {
  const numeric = Number(reservation?.status);
  return Number.isFinite(numeric) ? numeric : 0;
};

const getBookingSourceText = (reservation) => {
  const sourceValue = reservation?.source
    ?? reservation?.channel
    ?? reservation?.origin
    ?? reservation?.provider
    ?? reservation?.booking_source
    ?? reservation?.bookingSource
    ?? reservation?.reservation_source
    ?? reservation?.reservationSource
    ?? reservation?.accountholder?.source
    ?? reservation?.accountholder?.origin
    ?? '';
  return String(sourceValue || '').trim().toLowerCase();
};

const isBookingDotComReservation = (reservation) => {
  if (reservation?.isBookingCom === true || reservation?.bookingCom === true || reservation?.fromBookingCom === true) {
    return true;
  }

  const sourceText = getBookingSourceText(reservation);
  if (sourceText.includes('booking.com') || sourceText === 'booking') {
    return true;
  }

  return sourceText.includes('bookingcom');
};

const resolveBookedDisplayStatus = (reservation, hasDeposit) => {
  if (isBookingDotComReservation(reservation) && !hasDeposit) {
    return STATUS_BOOKED_BOOKING_DOT_COM;
  }
  return hasDeposit ? STATUS_BOOKED_CONFIRMED : STATUS_BOOKED_NO_DEPOSIT;
};

const isCheckoutPaid = (reservation) => {
  if (!reservation || typeof reservation !== 'object') return false;
  return Number(reservation.sub_status) === SUB_STATUS_PAID
    || reservation.payment_status === 'paid';
};

const resolveDisplayBookingStatus = (reservation, hasDeposit) => {
  const rawStatus = getRawBookingStatus(reservation);

  if (rawStatus === STATUS_CHECKING_OUT) {
    return STATUS_CHECKED_IN;
  }

  if (rawStatus === STATUS_CHECKING_IN) {
    return resolveBookedDisplayStatus(reservation, hasDeposit);
  }

  if (rawStatus === STATUS_CHECKED_OUT) {
    return isCheckoutPaid(reservation) ? STATUS_CHECKED_OUT : STATUS_CHECKOUT_PENDING_PAYMENT;
  }

  if (rawStatus === STATUS_CHECKED_IN
    || rawStatus === STATUS_CHECKED_OUT
    || rawStatus === STATUS_CHECKOUT_PENDING_PAYMENT
    || rawStatus === STATUS_BOOKED_NO_DEPOSIT
    || rawStatus === STATUS_BOOKED_CONFIRMED
    || rawStatus === STATUS_BOOKED_BOOKING_DOT_COM
    || rawStatus === STATUS_CANCELLED) {
    return rawStatus;
  }

  return resolveBookedDisplayStatus(reservation, hasDeposit);
};

const addDeposit = () => {
  const amount = Number(depositDraft.value.amount);
  if (!Number.isFinite(amount) || amount <= 0) {
    alert('Inserisci un importo deposito valido');
    return;
  }
  if (!depositDraft.value.paymentDate) {
    alert('Inserisci la data del deposito');
    return;
  }
  const paymentMethod = hotelPaymentMethods.value.find(method => String(method.id) === String(depositDraft.value.paymentMethodId));
  if (!paymentMethod) {
    alert('Seleziona un metodo di pagamento');
    return;
  }

  newBookingData.value.deposits.push({
    id: isFirebaseRemoteMode() ? crypto.randomUUID() : '',
    fiscal_status: 'pending',
    amount,
    paymentMode: paymentMethod.name,
    paymentMethodId: paymentMethod.id,
    electronic: paymentMethod.electronic,
    type: 'acconto',
    progressivo: 0,
    chiusura: 0,
    fiscalTimestamp: 0,
    documentId: '',
    operator: currentUser.value.id,
    paymentDate: depositDraft.value.paymentDate
  });

  resetDepositDraft(newBookingData.value.checkin || '');
};

const removeDeposit = async (deposit, index) => {
  const hasFiscalDocument = Boolean(deposit.documentId);
  if (!hasFiscalDocument) {
    if (!window.confirm('Confermi lo storno del deposito?')) return;
    deposit.annulled = true;
    deposit.annulledAt = new Date().toISOString();
    return;
  }

  if (!window.confirm(`Il deposito è associato al documento fiscale ${deposit.progressivo}/${deposit.chiusura}. Confermi l’annullo fiscale?`)) return;
  depositAnnulPrinting.value = index;
  try {
    const response = await axios.post('/api/pms/hotel/deposit/annul', {
      documentId: deposit.documentId,
      progressivo: deposit.progressivo,
      chiusura: deposit.chiusura,
      timestamp: deposit.fiscalTimestamp,
      operator: currentUser.value.id
    }, { mbarDirect: true });
    if (!response.data?.success) {
      alert(response.data?.error || 'Annullamento fiscale non riuscito');
      return;
    }
    deposit.annulled = true;
    deposit.annulledAt = response.data.annulledAt || new Date().toISOString();
    alert('Documento fiscale annullato e deposito stornato.');
  } catch (error) {
    console.error('Errore annullamento fiscale deposito:', error);
    alert(error.response?.data?.error || 'Annullamento fiscale non riuscito');
  } finally {
    depositAnnulPrinting.value = null;
  }
};

const openDepositDocument = (documentId) => {
  router.push({
    name: 'GuestAccount',
    query: {
      documentId
    }
  });
};

const printDepositFiscal = async (deposit, index) => {
  if (depositFiscalPrinting.value !== null) return;
  const room = rooms.value.find(item => String(item.id) === String(newBookingData.value.roomId));
  depositFiscalPrinting.value = index;
  try {
    const response = await axios.post('/api/pms/hotel/deposit/fiscal', {
      reservationId: editingBooking.value?.id || null,
      customerName: `${newBookingData.value.guestName || ''} ${newBookingData.value.guestSurname || ''}`.trim(),
      room: room?.code || room?.name || newBookingData.value.roomId,
      checkin: newBookingData.value.checkin,
      checkout: newBookingData.value.checkout,
      deposit: {
        amount: deposit.amount,
        payment_date: deposit.paymentDate,
        payment_mode: deposit.paymentMode,
        type: deposit.type || 'acconto',
        payment_method_id: deposit.paymentMethodId,
        electronic: deposit.electronic,
        operator: deposit.operator
      },
      operator: currentUser.value.id
    }, { mbarDirect: true });
    if (!response.data?.success) {
      alert(response.data?.error || 'Stampa fiscale del deposito non riuscita');
      return;
    }
    deposit.progressivo = Number(response.data.progressivo || 0);
    deposit.chiusura = Number(response.data.chiusura || 0);
    deposit.fiscalTimestamp = Number(response.data.timestamp || 0);
    deposit.documentId = String(response.data.documentId || '');
    alert('Documento fiscale del deposito stampato.');
  } catch (error) {
    console.error('Errore stampa fiscale deposito:', error);
    alert(error.response?.data?.error || 'Stampa fiscale del deposito non riuscita');
  } finally {
    depositFiscalPrinting.value = null;
  }
};

const requestDepositFiscal = async (deposit, index) => {
  if (!isFirebaseRemoteMode() || !editingBooking.value || !isModalReadOnly.value || selectedReservationHistory.value) return;
  depositFiscalPrinting.value = index;
  try {
    const response = await axios.post('/api/pms/hotel/deposit/request_fiscal', {
      id: editingBooking.value.id, baseRevision: editingBooking.value.revision, depositId: deposit.id
    });
    editingBooking.value.revision = response.data.revision;
    deposit.fiscal_requested = true;
    getReservations();
    showPlannerToast('Emissione fiscale richiesta');
  } catch (error) {
    alert(error.response?.data?.error || 'Richiesta di emissione fiscale non riuscita');
  } finally {
    depositFiscalPrinting.value = null;
  }
};

const printDepositProforma = async (deposit, index) => {
  if (depositProformaPrinting.value !== null) return;
  const printWindow = window.open('', '_blank');
  if (!printWindow) {
    alert('Impossibile aprire la finestra di stampa');
    return;
  }

  const room = rooms.value.find(item => String(item.id) === String(newBookingData.value.roomId));
  depositProformaPrinting.value = index;
  try {
    const response = await axios.post('/api/pms/hotel/deposit/proforma', {
      reservationId: editingBooking.value?.id || null,
      customerName: `${newBookingData.value.guestName || ''} ${newBookingData.value.guestSurname || ''}`.trim(),
      room: room?.code || room?.name || newBookingData.value.roomId,
      checkin: newBookingData.value.checkin,
      checkout: newBookingData.value.checkout,
      deposit: {
        amount: deposit.amount,
        payment_date: deposit.paymentDate,
        payment_mode: deposit.paymentMode,
        type: deposit.type || 'acconto',
        payment_method_id: deposit.paymentMethodId,
        electronic: deposit.electronic
      }
    }, {
      responseType: 'blob',
      mbarDirect: true
    });
    const pdfUrl = URL.createObjectURL(new Blob([response.data], { type: 'application/pdf' }));
    printWindow.addEventListener('load', () => {
      window.setTimeout(() => {
        printWindow.focus();
        printWindow.print();
      }, 500);
    }, { once: true });
    printWindow.location.replace(pdfUrl);
    window.setTimeout(() => URL.revokeObjectURL(pdfUrl), 60000);
  } catch (error) {
    printWindow.close();
    console.error('Errore stampa proforma deposito:', error);
    alert('Impossibile generare il proforma del deposito');
  } finally {
    depositProformaPrinting.value = null;
  }
};

// 1. AUTOMAZIONE DATE: Il checkout segue il checkin
watch(() => newBookingData.value.checkin, (newIn) => {
  if (!newIn) return;
  const dateIn = new Date(newIn);
  const dateOut = new Date(newBookingData.value.checkout);

  if (!newBookingData.value.checkout || dateOut <= dateIn) {
    const nextDay = new Date(dateIn);
    nextDay.setDate(nextDay.getDate() + 1);
    newBookingData.value.checkout = toISODate(nextDay);
  }

  if (!depositDraft.value.paymentDate) {
    depositDraft.value.paymentDate = newIn;
  }
});

watch(() => newBookingData.value.kids, (newValue) => {
  const count = Math.max(0, Math.floor(Number(newValue) || 0));
  const ages = Array.isArray(newBookingData.value.kidsAges)
    ? newBookingData.value.kidsAges.slice(0, count)
    : [];
  while (ages.length < count) ages.push(minimumKidAge.value);
  newBookingData.value.kidsAges = ages;
});

const getBookingStatus = (booking) => {
  const numeric = Number(booking?.displayStatus ?? booking?.status);
  return Number.isFinite(numeric) ? numeric : 0;
};

const getBookingStatusMeta = (booking) => {
  const status = getBookingStatus(booking);
  if (status === STATUS_CHECKED_IN && isCheckoutPaid(booking)) {
    return {
      label: 'In check-in · pagato',
      color: '#1565C0',
      borderColor: '#0D47A1',
      textColor: '#FFFFFF'
    };
  }
  return BOOKING_STATUS_META[status] || BOOKING_STATUS_FALLBACK_META;
};

const getBookingStatusLabel = (booking) => getBookingStatusMeta(booking).label;

const getBookingStatusAction = (booking) => {
  if (isFirebaseRemoteMode() && (!hasPermission('customers')
    || ![0, STATUS_CHECKED_IN, STATUS_CHECKING_IN, STATUS_CHECKING_OUT].includes(booking?.rawStatus))) return null;
  const status = getBookingStatus(booking);
  if (status === STATUS_CHECKED_IN) {
    return {
      label: 'Check-out',
      endpoint: 'checkout'
    };
  }
  if (status === STATUS_BOOKED_NO_DEPOSIT
    || status === STATUS_BOOKED_CONFIRMED
    || status === STATUS_BOOKED_BOOKING_DOT_COM) {
    return {
      label: 'Check-in',
      endpoint: 'checkin'
    };
  }
  return null;
};

const isCheckoutLockedStatus = (booking) => {
  const status = getBookingStatus(booking);
  return status === STATUS_CHECKED_OUT || status === STATUS_CHECKOUT_PENDING_PAYMENT;
};

const isCheckoutContextMenu = computed(() => isCheckoutLockedStatus(actionMenuBooking.value));

const isPendingPaymentContextMenu = computed(() => getBookingStatus(actionMenuBooking.value) === STATUS_CHECKOUT_PENDING_PAYMENT);

const isCheckedInContextMenu = computed(() => getBookingStatus(actionMenuBooking.value) === STATUS_CHECKED_IN);

const modalDialogTitle = computed(() => {
  if (isModalReadOnly.value && editingBooking.value) {
    return 'Dettaglio Prenotazione';
  }
  return editingBooking.value ? 'Modifica Prenotazione' : 'Nuova Prenotazione';
});

const bookingStatusActionLabel = computed(() => {
  const statusAction = getBookingStatusAction(actionMenuBooking.value);
  return statusAction?.label || '';
});

const actionMenuRoom = computed(() => rooms.value.find(room => room.id === actionMenuBooking.value?.roomId));

const actionMenuCheckout = computed(() => {
  const checkout = new Date(actionMenuBooking.value.startDate);
  checkout.setDate(checkout.getDate() + actionMenuBooking.value.duration);
  return checkout;
});

const bookingActionMenuStyle = computed(() => ({
  left: `${actionMenuPosition.value.x}px`,
  top: `${actionMenuPosition.value.y}px`
}));

const closeBookingActions = () => {
  showBookingActionMenu.value = false;
  actionMenuBooking.value = null;
};

const openBookingActions = (event, booking) => {
  if (suppressNextBookingClick) {
    suppressNextBookingClick = false;
    return;
  }
  selectedBooking.value = booking.id;
  actionMenuBooking.value = booking;

  const menuWidth = Math.min(580, window.innerWidth - 16);
  const menuHeight = window.innerWidth <= 560 ? 610 : 450;
  const viewportPadding = 8;
  const x = Math.min(event.clientX, window.innerWidth - menuWidth - viewportPadding);
  const y = Math.min(event.clientY + 8, window.innerHeight - menuHeight - viewportPadding);

  actionMenuPosition.value = {
    x: Math.max(viewportPadding, x),
    y: Math.max(viewportPadding, y)
  };

  showBookingActionMenu.value = true;
  nextTick(() => document.querySelector('.booking-action-menu')?.focus());
};

const openEditFromMenu = () => {
  if (!actionMenuBooking.value) return;
  const booking = actionMenuBooking.value;
  closeBookingActions();
  openEditBooking(booking);
};

const guestForDialog = (guest) => ({
  ...guest,
  email: Array.isArray(guest.email) ? (guest.email[0] || '') : (guest.email || ''),
  phone: Array.isArray(guest.phone) ? (guest.phone[0] || '') : (guest.phone || '')
});

const openGuestRegistrationFromMenu = () => {
  if (!actionMenuBooking.value) return;
  guestRegistrationBooking.value = actionMenuBooking.value;
  registeredGuests.value = (actionMenuBooking.value.guests || []).map(guestForDialog);
  selectedGuestIndex.value = registeredGuests.value.length ? 0 : null;
  closeBookingActions();
  showGuestRegistration.value = true;
};

const closeGuestRegistration = () => {
  showGuestRegistration.value = false;
  guestRegistrationBooking.value = null;
  registeredGuests.value = [];
  selectedGuestIndex.value = null;
};

const selectRegisteredGuest = (index) => {
  selectedGuestIndex.value = index;
};

const addRegisteredGuest = () => {
  selectedGuestIndex.value = null;
};

const saveRegisteredGuest = async (guest) => {
  if (!guestRegistrationBooking.value) return;
  const savedGuest = {
    ...guest,
    email: guest.email ? [guest.email] : [],
    phone: guest.phone ? [guest.phone] : [],
    operator: currentUser.value.id
  };
  const guests = registeredGuests.value.map(item => ({
    ...item,
    email: item.email ? [item.email] : [],
    phone: item.phone ? [item.phone] : []
  }));
  const savedIndex = selectedGuestIndex.value === null ? guests.length : selectedGuestIndex.value;
  if (selectedGuestIndex.value === null) {
    guests.push(savedGuest);
  } else {
    guests[selectedGuestIndex.value] = savedGuest;
  }

  try {
    const response = await axios.post('/api/pms/hotel/update_reservation', {
      id: guestRegistrationBooking.value.id,
      ...(isFirebaseRemoteMode() ? { baseRevision: guestRegistrationBooking.value.revision } : {}),
      operator: currentUser.value.id,
      updatedBy: currentUser.value.id,
      updatedAt: new Date().toISOString(),
      guests
    }, { mbarDirect: true });
    if (response.data?.error || response.data?.success === false) {
      throw new Error(response.data?.error || 'Registrazione ospite non riuscita');
    }
    guestRegistrationBooking.value.guests = guests;
    registeredGuests.value = guests.map(guestForDialog);
    selectedGuestIndex.value = savedIndex;
    showPlannerToast('Ospite registrato');
  } catch (error) {
    console.error('Errore registrazione ospite:', error);
    showPlannerToast('Errore durante la registrazione ospite', 'error');
  }
};

const guestQrDialog = ref(null);
const guestQrImage = ref('');

const releaseGuestQr = () => {
  if (guestQrImage.value) URL.revokeObjectURL(guestQrImage.value);
  guestQrImage.value = '';
};
onUnmounted(releaseGuestQr);

const openGuestQr = async (id) => {
  closeBookingActions();
  try {
    const { data } = await axios.get('/api/pms/guest-access/qr', {
      params: { reservation: id },
      headers: { Authorization: `Bearer ${currentUser.value.token}` },
      responseType: 'blob'
    });
    releaseGuestQr();
    guestQrImage.value = URL.createObjectURL(data);
    guestQrDialog.value.showModal();
  } catch {
    showPlannerToast('QR di accesso non disponibile', 'error');
  }
};

const runBookingStatusAction = async () => {
  if (!actionMenuBooking.value || savingBookingStatus.value) return;

  const booking = actionMenuBooking.value;
  const statusAction = getBookingStatusAction(booking);
  if (!statusAction) {
    closeBookingActions();
    return;
  }

  const { endpoint } = statusAction;

  try {
    savingBookingStatus.value = true;
    const response = await axios.get(`/api/pms/${endpoint}`, {
      params: {
        reservation: booking.id,
        ...(isFirebaseRemoteMode() ? { baseRevision: booking.revision } : {}),
        operator: currentUser.value.id,
        updatedBy: currentUser.value.id,
        updatedAt: new Date().toISOString()
      }
    });
    if (response.data?.error) throw new Error(response.data.error);
    closeBookingActions();
    getReservations();
    if (endpoint === 'checkin' && !isFirebaseRemoteMode() && modules.value.hotel.guestApp) await openGuestQr(booking.id);
  } catch (error) {
    if (error.response?.status === 409) {
      closeBookingActions();
      getReservations();
    }
    showPlannerToast(error.response?.data?.error || error.message, 'error');
  } finally {
    savingBookingStatus.value = false;
  }
};

const handleGlobalClick = () => {
  if (showBookingActionMenu.value) {
    closeBookingActions();
  }
};

const addBooking = (room = null, event = null, duration = 1) => {
  if (suppressNextGridClick && event) return;
  closeBookingActions();
  selectedBooking.value = null;
  editingBooking.value = null;
  isModalReadOnly.value = false;
  showReservationHistory.value = false;
  reservationHistory.value = [];
  selectedReservationHistory.value = null;
  showPersonPricing.value = false;
  currentDialogBooking.value = null;

  let checkin = '';
  if (room && event?.currentTarget) {
    const rect = event.currentTarget.getBoundingClientRect();
    const relativeX = Math.max(0, event.clientX - rect.left);
    const dayIndex = Math.min(days.value - 1, Math.floor(relativeX / cellWidth));
    const clickedDate = new Date(startDate.value);
    clickedDate.setDate(clickedDate.getDate() + dayIndex);
    checkin = toISODate(clickedDate);
  }

  if (!checkin) {
    checkin = toISODate(startDate.value);
  }

  const checkout = addDaysISO(checkin, duration);

  newBookingData.value = {
    id: isFirebaseRemoteMode() ? crypto.randomUUID() : '',
    roomId: room?.id ?? rooms.value[0]?.id ?? '',
    guestName: '',
    guestSurname: '',
    notes: '',
    adults: 1,
    kids: 0,
    kidsAges: [],
    checkin,
    checkout,
    lateCheckoutTime: '',
    board: 'bb',
    isManualPrice: false,
    manualPrice: '',
    person_pricing: null,
    deposits: []
  };
  resetDepositDraft(checkin);
  showModal.value = true;
};

const createQuote = () => {
  showQuoteBuilder.value = true;
};

const loadBookingIntoDialog = (booking) => {
  showPersonPricing.value = false;
  selectedBooking.value = booking.id;
  editingBooking.value = booking;
  const start = new Date(booking.startDate);
  const end = new Date(start);
  end.setDate(end.getDate() + booking.duration);

  newBookingData.value = {
    id: booking.id,
    ...(isFirebaseRemoteMode() ? { baseRevision: booking.revision } : {}),
    roomId: booking.roomId,
    guestName: booking.guestName || booking.guest || '',
    guestSurname: booking.guestSurname || '',
    notes: getReservationNotes(booking),
    adults: booking.adults || 1,
    kids: booking.kids || 0,
    kidsAges: normalizeKidsAges(booking.kidsAges, booking.kids || 0),
    checkin: toISODate(start),
    checkout: toISODate(end),
    lateCheckoutTime: booking.lateCheckout?.time || '',
    board: booking.board || 'bb',
    isManualPrice: booking.fixedPrice != null,
    manualPrice: booking.fixedPrice || 0,
    person_pricing: booking.person_pricing || null,
    deposits: normalizeDeposits(booking.deposits)
  };
  resetDepositDraft(toISODate(start));
  showModal.value = true;
};

const historicalBookingForDialog = (snapshot) => {
  const checkin = String(snapshot?.checkin || '').slice(0, 10);
  const checkout = String(snapshot?.checkout || '').slice(0, 10);
  const startDate = new Date(`${checkin}T00:00:00`);
  const endDate = new Date(`${checkout}T00:00:00`);
  const accountHolder = snapshot?.accountholder || {};
  const firstGuest = Array.isArray(snapshot?.guests) ? snapshot.guests[0] : null;

  return {
    ...snapshot,
    roomId: snapshot?.roomId == null ? '' : String(snapshot.roomId),
    startDate,
    duration: Number(snapshot?.duration) || Math.round((endDate - startDate) / 86400000),
    guestName: firstGuest?.firstname || accountHolder.firstname || '',
    guestSurname: firstGuest?.lastname || accountHolder.lastname || '',
    guest: `${firstGuest?.firstname || accountHolder.firstname || ''} ${firstGuest?.lastname || accountHolder.lastname || ''}`.trim(),
    board: String(snapshot?.board || 'BB').toLowerCase(),
    fixedPrice: snapshot?.fixedPrice ?? null,
    deposits: normalizeDeposits(getReservationDeposits(snapshot)),
    extra: {
      services: Array.isArray(snapshot?.extra?.services) ? snapshot.extra.services : [],
      bar: Array.isArray(snapshot?.extra?.bar) ? snapshot.extra.bar : [],
      restaurant: Array.isArray(snapshot?.extra?.restaurant) ? snapshot.extra.restaurant : [],
      hotel: Array.isArray(snapshot?.extra?.hotel) ? snapshot.extra.hotel : []
    }
  };
};

const restoreCurrentReservation = () => {
  if (!currentDialogBooking.value) return;
  selectedReservationHistory.value = null;
  isModalReadOnly.value = currentDialogReadOnly.value;
  loadBookingIntoDialog(currentDialogBooking.value);
};

const toggleReservationHistory = async () => {
  if (showReservationHistory.value) {
    showReservationHistory.value = false;
    restoreCurrentReservation();
    return;
  }

  const reservationId = currentDialogBooking.value?.id || editingBooking.value?.id;
  if (reservationId == null) return;
  showReservationHistory.value = true;
  reservationHistoryLoading.value = true;
  try {
    const response = await axios.get('/api/pms/hotel/reservation/history', { params: { reservationId } });
    reservationHistory.value = Array.isArray(response.data?.history) ? response.data.history : [];
  } catch (error) {
    console.error('Errore caricamento storico prenotazione:', error);
    reservationHistory.value = [];
  } finally {
    reservationHistoryLoading.value = false;
  }
};

const showHistoricalReservation = (item) => {
  if (!item?.snapshot) return;
  selectedReservationHistory.value = item;
  isModalReadOnly.value = true;
  loadBookingIntoDialog(historicalBookingForDialog(item.snapshot));
};

const openViewBooking = (booking) => {
  booking = booking.wholeStay || booking;
  closeBookingActions();
  isModalReadOnly.value = true;
  currentDialogBooking.value = booking;
  currentDialogReadOnly.value = true;
  showReservationHistory.value = false;
  reservationHistory.value = [];
  selectedReservationHistory.value = null;
  loadBookingIntoDialog(booking);
};

const openEditBooking = (booking) => {
  booking = booking.wholeStay || booking;
  console.log('editing hotel booking', booking);
  if (isCheckoutLockedStatus(booking)) {
    openViewBooking(booking);
    return;
  }

  closeBookingActions();
  isModalReadOnly.value = false;
  currentDialogBooking.value = booking;
  currentDialogReadOnly.value = false;
  showReservationHistory.value = false;
  reservationHistory.value = [];
  selectedReservationHistory.value = null;
  loadBookingIntoDialog(booking);
};

const openViewFromMenu = () => {
  if (!actionMenuBooking.value) return;
  const booking = actionMenuBooking.value;
  openViewBooking(booking);
};

const openPendingPaymentFromMenu = (unisci = false) => {
  const reservationId = actionMenuBooking.value?.id;
  closeBookingActions();
  if (reservationId == null) return;
  router.push({
    name: 'CheckoutPayment',
    query: unisci ? { unisci: '1' } : {},
    params: {
      reservationId: String(reservationId)
    }
  });
};

const undoCheckoutFromMenu = async () => {
  if (!actionMenuBooking.value) return;
  const booking = actionMenuBooking.value;
  if (!confirm(`Annullare il checkout della prenotazione #${booking.id}?`)) return;
  closeBookingActions();
  try {
    await axios.get('/api/pms/checkin', {
      params: {
        reservation: booking.id,
        operator: currentUser.value.id,
        updatedBy: currentUser.value.id,
        updatedAt: new Date().toISOString()
      }
    });
    getReservations();
  } catch (error) {
    console.error('Errore annullamento checkout:', error);
    alert('Errore durante l\'annullamento del checkout');
  }
};

const shouldTryNextEndpoint = (error) => {
  const status = error?.response?.status;
  if (!status) return true;
  return status === 404 || status === 405;
};

const postToFirstAvailableEndpoint = async (endpoints, payload) => {
  let lastError = null;

  for (const endpoint of endpoints) {
    try {
      return await axios.post(endpoint, payload);
    } catch (error) {
      lastError = error;
      if (!shouldTryNextEndpoint(error)) {
        throw error;
      }
    }
  }

  throw lastError;
};

const refreshPlanner = async () => {
  if (isRefreshingPlanner.value) return;

  isRefreshingPlanner.value = true;
  try {
    if (!isFirebaseRemoteMode() && providerType.value === 'h5s') {
      await axios.get('/api/pms/hotel/sync_h5s', { timeout: 60000 });
    }

    getReservations();
  } catch (error) {
    console.error('Errore aggiornamento planning:', error);
    alert('Errore durante l\'aggiornamento del planning');
  } finally {
    isRefreshingPlanner.value = false;
  }
};

const normalizeBoardForBackend = (boardValue) => {
  if (boardValue == null) return boardValue;
  return String(boardValue).toUpperCase();
};

const buildOvernightTaxSnapshot = () => {
  const tax = calculateOvernightTax({
    checkin: newBookingData.value.checkin,
    checkout: newBookingData.value.checkout,
    adults: Number(newBookingData.value.adults || 0),
    kids: Number(newBookingData.value.kids || 0),
    kidsAges: normalizeKidsAges(newBookingData.value.kidsAges, newBookingData.value.kids)
  });

  return {
    type: 'overnight_tax',
    vatMode: 'exempt',
    ...tax
  };
};

const submitNewBooking = async () => {
  if (isModalReadOnly.value) return;

  if (normalizedChildrenCount.value > 0 && (
    newBookingData.value.kidsAges.length !== normalizedChildrenCount.value ||
    newBookingData.value.kidsAges.some(age => {
      if (age == null || String(age).trim() === '') return true;
      const normalized = Number(age);
      return !Number.isInteger(normalized) || normalized < 0 ||
        !hotelPricingPolicy.value.ageBands.some(band => normalized >= band.minAge && normalized <= band.maxAge);
    })
  )) {
    alert('Età bambini non valida per le fasce configurate sul server');
    return;
  }

  const start = new Date(newBookingData.value.checkin);
  const end = new Date(newBookingData.value.checkout);
  
  // Calcolo durata (notti)
  const diffTime = end - start;
  const duration = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

  if (duration <= 0) {
    alert("La data di check-out deve essere successiva al check-in");
    return;
  }

  const normalizedDeposits = normalizeDeposits(newBookingData.value.deposits || []);
  const backendDeposits = normalizedDeposits.map(dep => ({
    id: dep.id,
    fiscal_status: dep.fiscal_status,
    amount: dep.amount,
    payment_mode: dep.paymentMode || '',
    payment_method_id: dep.paymentMethodId,
    payment_date: dep.paymentDate,
    paymentMode: dep.paymentMode || '',
    paymentMethodId: dep.paymentMethodId,
    electronic: dep.electronic,
    type: dep.type || 'acconto',
    progressivo: Number(dep.progressivo || 0),
    chiusura: Number(dep.chiusura || 0),
    fiscal_timestamp: Number(dep.fiscalTimestamp || 0),
    document_id: dep.documentId || '',
    annulled: dep.annulled,
    annulled_at: dep.annulledAt || '',
    operator: dep.operator,
    ...(dep.invoiceProgressive == null ? {} : { invoice_progressive: Number(dep.invoiceProgressive) }),
    paymentDate: dep.paymentDate
  }));
  const overnightTax = buildOvernightTaxSnapshot();
  const taxesSnapshot = { overnight: overnightTax };
  const bookingNotes = String(newBookingData.value.notes || '').trim();

  const payload = {
    ...(isFirebaseRemoteMode() ? { id: newBookingData.value.id, baseRevision: editingBooking.value?.revision ?? 0 } : {}),
    roomId: newBookingData.value.roomId,
    firstname: newBookingData.value.guestName,
    lastname: newBookingData.value.guestSurname,
    accountholder: {
      firstname: newBookingData.value.guestName,
      lastname: newBookingData.value.guestSurname
    },
    adults: parseInt(newBookingData.value.adults),
    kids: parseInt(newBookingData.value.kids),
    kidsAges: normalizeKidsAges(newBookingData.value.kidsAges, newBookingData.value.kids),
    checkin: newBookingData.value.checkin,
    duration: duration,
    ...(newBookingData.value.lateCheckoutTime
      ? { lateCheckout: { time: newBookingData.value.lateCheckoutTime } }
      : editingBooking.value?.lateCheckout ? { lateCheckout: null } : {}),
    board: normalizeBoardForBackend(newBookingData.value.board),
    person_pricing: newBookingData.value.person_pricing,
    fixedPrice: newBookingData.value.isManualPrice ? parseFloat(newBookingData.value.manualPrice) : null,
    pricingModeSnapshot: bookingQuote.value?.pricingMode || null,
    notes: bookingNotes ? [bookingNotes] : [],
    overnight_tax: overnightTax,
    overnightTax,
    taxes: taxesSnapshot,
    taxes_json: JSON.stringify(taxesSnapshot),
    deposits: backendDeposits,
    deposit: backendDeposits,
    deposits_json: JSON.stringify(backendDeposits.map(dep => ({
      amount: dep.amount,
      payment_mode: dep.payment_mode,
      payment_method_id: dep.payment_method_id,
      electronic: dep.electronic,
      type: dep.type,
      progressivo: dep.progressivo,
      chiusura: dep.chiusura,
      fiscal_timestamp: dep.fiscal_timestamp,
      document_id: dep.document_id,
      annulled: dep.annulled,
      annulled_at: dep.annulled_at,
      operator: dep.operator,
      ...(dep.invoice_progressive == null ? {} : { invoice_progressive: dep.invoice_progressive }),
      payment_date: dep.payment_date
    }))),
    extra: editingBooking.value?.extra || { services: [], bar: [], restaurant: [], hotel: [] },
    operator: currentUser.value.id
  };

  try {
    if (editingBooking.value) {
      payload.id = editingBooking.value.id;
      payload.updatedBy = currentUser.value.id;
      payload.updatedAt = new Date().toISOString();
      await postToFirstAvailableEndpoint([
        '/api/pms/hotel/update_reservation',
        '/api/pms/hotel/updatereservation',
        '/api/pms/updatereservation'
      ], payload);

      showModal.value = false;
      editingBooking.value = null;
      getReservations();
      return;
    }

    if (splitStay.value) {
      if (requestedRoomPeriods.value.length < 2 || requestedRoomPeriods.value.some(period => !period.roomId)) {
        roomPeriodError.value = 'Assegna una camera a tutti i periodi.';
        return;
      }
      payload.roomPeriods = requestedRoomPeriods.value;
      payload.roomId = requestedRoomPeriods.value[0].roomId;
      payload.isManualPrice = false;
    }
    await refreshHotelPricing();
    const minimumStay = serverPricing.value?.minimumStay;
    if (!minimumStay) throw new Error('Verifica minimum stay non disponibile');
    if (minimumStay.violated) {
      if (!minimumStay.canOverride) {
        alert(`Soggiorno minimo di ${minimumStay.required} notti. Non sei autorizzato alla deroga.`);
        return;
      }
      if (!window.confirm(`Il soggiorno di ${minimumStay.nights} notti è inferiore al minimo di ${minimumStay.required}. Inserire comunque la prenotazione? La deroga sarà registrata.`)) return;
      payload.overrideMinimumStay = true;
    }
    if (!isFirebaseRemoteMode() && accountGroupReservationId.value) {
      payload.accountGroup = { reservationId: accountGroupReservationId.value };
      if (accountGroupDeposit.value !== '') {
        const amount = Number(accountGroupDeposit.value);
        if (!Number.isFinite(amount) || amount <= 0 || accountGroupPaymentMethod.value === '') {
          alert('Inserisci importo e metodo di pagamento per la caparra cumulativa.');
          return;
        }
        payload.accountGroup.deposit = { amount, paymentMethodId: accountGroupPaymentMethod.value };
      }
    }
    payload.createdBy = currentUser.value.id;
    payload.createdAt = new Date().toISOString();
    await postToFirstAvailableEndpoint([
      '/api/pms/hotel/new_reservation',
      '/api/pms/hotel/newreservation',
      '/api/pms/newreservation'
    ], payload);

    showModal.value = false;
    getReservations();
  } catch (err) {
    const status = err?.response?.status;
    const data = err?.response?.data;
    console.error('Errore salvataggio prenotazione:', status, data || err);
    alert(data?.error || err.message || "Errore durante il salvataggio della prenotazione");
    if (status === 409) getReservations();
  }
};

const dates = computed(() => {
  const arr = [];
  for (let i = 0; i < days.value; i++) {
    const date = new Date(startDate.value);
    date.setDate(date.getDate() + i);
    arr.push(date);
  }
  return arr;
});

const isTodayVisible = computed(() => {
  const now = new Date();
  // Creiamo un timestamp "puro" per oggi (mezzanotte locale)
  const todayVal = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  
  const vStart = new Date(startDate.value);
  const startVal = new Date(vStart.getFullYear(), vStart.getMonth(), vStart.getDate()).getTime();
  
  const endVal = startVal + ((days.value - 1) * 24 * 60 * 60 * 1000);
  
  return todayVal >= startVal && todayVal <= endVal;
});

const todayLineStyle = computed(() => {
  // 1. Data di oggi in formato YYYY-MM-DD
  const now = new Date();
  const todayStr = toISODate(now);

  // 2. Data di inizio planning in formato YYYY-MM-DD
  // Ci assicuriamo che startDate sia un oggetto Date valido
  const start = new Date(startDate.value);

  // 3. Troviamo l'indice del giorno cercando la data di oggi nell'array 'dates'
  // L'array 'dates' è quello che usi per generare l'header della griglia
  const diffDays = dates.value.findIndex(d => toISODate(d) === todayStr);

  // 4. Se trovata (indice >= 0), calcoliamo la posizione
  if (diffDays !== -1) {
    return {
      position: 'absolute',
      left: `${(diffDays * cellWidth) + 200}px`,
      top: 0,
      bottom: 0,
      width: '2px',
      backgroundColor: '#ef4444',
      zIndex: 50, // Deve essere sopra tutto
      display: 'block'
    };
  }

  // Se oggi non è nel periodo visualizzato, nascondi
  return { display: 'none' };
});

const serverPricing = ref(null);
let pricingRequest = 0;
let pricingRefreshTimeout = null;

const toggleRoomPeriods = () => {
  splitStay.value = !splitStay.value;
  if (splitStay.value) {
    periodRooms.value = { [newBookingData.value.checkin]: String(newBookingData.value.roomId || '') };
    newBookingData.value.isManualPrice = false;
  }
};
const addRoomChange = () => {
  const { checkin, checkout } = newBookingData.value;
  if (changeDate.value <= checkin || changeDate.value >= checkout || roomChanges.value.includes(changeDate.value)) {
    roomPeriodError.value = 'Scegli una nuova data compresa tra arrivo e partenza.';
    return;
  }
  roomChanges.value = [...roomChanges.value, changeDate.value];
  periodOptions.value = {};
  roomPeriodError.value = '';
};
const loadPeriodRooms = async (period) => {
  try {
    const { adults, kids } = newBookingData.value;
    const { data } = await axios.get('/api/pms/hotel/availability', {
      params: { checkin: period.checkin, checkout: period.checkout, pax: Number(adults) + Number(kids) }
    });
    periodOptions.value[period.checkin] = data;
    roomPeriodError.value = data.length ? '' : 'Nessuna camera disponibile per questo periodo.';
  } catch (error) { roomPeriodError.value = error.response?.data?.error || 'Disponibilità non verificata.'; }
};

const openExtensionFromRoom = () => {
  extensionRoomId.value = String(newBookingData.value.roomId);
  extensionCandidates.value = bookings.value.filter(booking => booking.checkout === newBookingData.value.checkin
    && !isCheckoutLockedStatus(booking) && getBookingStatus(booking) !== STATUS_CANCELLED
    && String(booking.roomPeriods?.at(-1)?.roomId ?? booking.roomId) !== extensionRoomId.value);
  extensionBooking.value = null;
  extensionEnd.value = '';
  extensionRooms.value = [];
  extensionQuote.value = null;
  extensionError.value = extensionCandidates.value.length ? '' : 'Nessuna prenotazione da prolungare da questa data.';
  extendDialog.value.showModal();
};
const chooseExtensionBooking = (id) => {
  extensionBooking.value = extensionCandidates.value.find(booking => String(booking.id) === id);
  extensionEnd.value = '';
  extensionRooms.value = [];
  extensionQuote.value = null;
  extensionError.value = '';
};
const openExtension = () => {
  extensionRoomId.value = '';
  extensionBooking.value = actionMenuBooking.value?.wholeStay || actionMenuBooking.value;
  closeBookingActions();
  extensionEnd.value = '';
  extensionRooms.value = [];
  extensionQuote.value = null;
  extensionError.value = '';
  extendDialog.value.showModal();
};
const loadExtensionRooms = async () => {
  const booking = extensionBooking.value;
  if (!booking || extensionEnd.value <= booking.checkout) {
    extensionError.value = 'Scegli una data successiva alla partenza prevista.';
    return;
  }
  extensionQuote.value = null;
  const end = extensionEnd.value;
  try {
    const { data } = await axios.get('/api/pms/hotel/availability', {
      params: { checkin: booking.checkout, checkout: end, pax: booking.adults + booking.kids }
    });
    if (extensionEnd.value !== end) return;
    const lastRoom = booking.roomPeriods?.at(-1)?.roomId ?? booking.roomId;
    extensionRooms.value = data.filter(room => String(room.id) !== String(lastRoom)
      && (!extensionRoomId.value || String(room.id) === extensionRoomId.value));
    extensionError.value = extensionRooms.value.length ? '' : 'Nessuna altra camera disponibile.';
    if (extensionRoomId.value && extensionRooms.value.length) await quoteExtension(extensionRoomId.value);
  } catch (error) { extensionError.value = error.response?.data?.error || 'Disponibilità non verificata.'; }
};
let extensionRequest = 0;
const quoteExtension = async (roomId) => {
  const request = ++extensionRequest;
  extensionQuote.value = null;
  if (!roomId) return;
  const booking = extensionBooking.value;
  const checkout = extensionEnd.value;
  const periods = [...(booking.roomPeriods ?? [{ roomId: booking.roomId, checkin: toISODate(booking.startDate), checkout: booking.checkout }]),
    { roomId, checkin: booking.checkout, checkout }];
  try {
    const { data } = await axios.post('/api/pms/hotel/calculateprice', {
      reservationId: booking.id, roomPeriods: periods, board: booking.board.toUpperCase(),
      adults: booking.adults, kids: booking.kids, kidsAges: booking.kidsAges, operator: currentUser.value.id
    });
    if (request !== extensionRequest || checkout !== extensionEnd.value) return;
    if (!data.roomPeriods?.length) throw new Error(data.error || 'Prezzo non disponibile');
    extensionQuote.value = data.roomPeriods.at(-1);
    extensionPeriods.value = periods;
    extensionError.value = '';
  } catch (error) { extensionError.value = error.response?.data?.error || error.message; }
};
const saveExtension = async () => {
  if (extending.value || !extensionQuote.value) return;
  extending.value = true;
  try {
    const { data } = await axios.post('/api/pms/hotel/update_reservation', {
      id: extensionBooking.value.id, roomPeriods: extensionPeriods.value,
      expectedCheckout: extensionBooking.value.checkout, operator: currentUser.value.id
    });
    if (!data.success) throw new Error(data.error || 'Prolungamento non riuscito');
    extendDialog.value.close();
    if (extensionRoomId.value) showModal.value = false;
    getReservations();
  } catch (error) { extensionError.value = error.response?.data?.error || error.message; }
  finally { extending.value = false; }
};

const refreshHotelPricing = async () => {
  const data = newBookingData.value;
  const room = rooms.value.find(item => String(item.id) === String(data.roomId));
  if ((!room && !splitStay.value) || !data.checkin || !data.checkout) return;
  if (splitStay.value && (requestedRoomPeriods.value.length < 2 || requestedRoomPeriods.value.some(period => !period.roomId))) return;
  if (new Date(data.checkin) >= new Date(data.checkout)) return;

  const request = ++pricingRequest;
  try {
    const response = await axios.post('/api/pms/hotel/calculateprice', {
      roomId: data.roomId,
      roomType: room?.type,
      ...(splitStay.value ? { roomPeriods: requestedRoomPeriods.value } : {}),
      checkin: data.checkin,
      checkout: data.checkout,
      board: normalizeBoardForBackend(data.board),
      adults: Number(data.adults || 0),
      kids: Number(data.kids || 0),
      kidsAges: normalizeKidsAges(data.kidsAges, data.kids),
      operator: currentUser.value?.id,
      fixedPrice: data.isManualPrice ? Number(data.manualPrice) : null,
      pricing_mode: data.isManualPrice ? 'fixed' : 'person',
      person_pricing: data.person_pricing
    });
    if (request !== pricingRequest || response.data?.error) return;
    serverPricing.value = response.data;
    if (splitStay.value) roomPeriodError.value = '';
    data.person_pricing = response.data.person_pricing || null;
  } catch (error) {
    if (request === pricingRequest) {
      if (splitStay.value) roomPeriodError.value = error.response?.data?.error || 'Prezzo non disponibile.';
      else console.error('Errore calcolo matrice prezzi:', error);
    }
  }
};

const scheduleHotelPricingRefresh = () => {
  pricingRequest++;
  if (pricingRefreshTimeout) clearTimeout(pricingRefreshTimeout);
  serverPricing.value = null;
  pricingRefreshTimeout = setTimeout(() => refreshHotelPricing(), 150);
};

watch(
  () => [
    newBookingData.value.roomId,
    newBookingData.value.checkin,
    newBookingData.value.checkout,
    newBookingData.value.board,
    Number(newBookingData.value.adults || 0),
    Number(newBookingData.value.kids || 0),
    JSON.stringify(newBookingData.value.kidsAges || []),
    newBookingData.value.isManualPrice,
    JSON.stringify(requestedRoomPeriods.value)
  ],
  () => scheduleHotelPricingRefresh()
);

const setPersonPrice = (cell, value) => {
  cell.override_price = value;
  refreshHotelPricing();
};

const resetPersonPricingOverrides = () => {
  newBookingData.value.person_pricing?.rows?.forEach(row => row.cells?.forEach(cell => { cell.override_price = null; }));
  refreshHotelPricing();
};

const applyPriceToPerson = (row) => {
  const current = row.cells?.find(cell => cell.override_price != null)?.override_price;
  const value = window.prompt('Prezzo finale per tutte le notti. Lascia vuoto per ripristinare il prezzo automatico.', current ?? '');
  if (value === null) return;
  const normalized = String(value).trim().replace(',', '.');
  if (normalized && (!Number.isFinite(Number(normalized)) || Number(normalized) < 0)) {
    alert('Inserisci un prezzo valido');
    return;
  }
  row.cells.forEach(cell => { cell.override_price = normalized === '' ? null : Number(normalized); });
  refreshHotelPricing();
};

const personPricingRowLabel = (row) => {
  if (row.type === 'child') return `Bambino${row.age == null ? '' : ` · ${row.age} anni`}`;
  return row.position > 2 ? `${row.position}° adulto` : `Adulto ${row.position}`;
};

const personPricingRowTotal = (row) => Number((row.cells || []).reduce((sum, cell) => sum + Number(cell.final_price || 0), 0).toFixed(2));

const personPricingOverrideCount = computed(() => (newBookingData.value.person_pricing?.rows || []).reduce(
  (total, row) => total + (row.cells || []).filter(cell => cell.override_price != null).length,
  0
));

const bookingQuote = computed(() => {
  const { checkin, checkout, roomId, board, adults, kids } = newBookingData.value;
  if (!checkin || !checkout || !roomId) return null;
  if (serverPricing.value?.price_per_day?.length) {
    const total = Number(serverPricing.value.total_price || 0);
    return {
      totalCalculated: total,
      finalTotal: newBookingData.value.isManualPrice ? newBookingData.value.manualPrice : total,
      days: serverPricing.value.price_per_day.map(day => ({ date: day.date, dayTotal: Number(day.day_total || 0) })),
      pricingMode: serverPricing.value.pricing_mode
    };
  }

  const start = new Date(checkin);
  const end = new Date(checkout);
  const room = rooms.value.find(r => r.id === roomId);
  const numAdults = parseInt(adults) || 0;
  const numKids = parseInt(kids) || 0;

  if (!room || start >= end || numAdults + numKids === 0) return null;

  const quote = calculateQuotePrice(
    checkin,
    checkout,
    room.type,
    'hotel',
    numAdults + numKids,
    {
      board,
      adults: numAdults,
      kids: numKids,
      kidAges: newBookingData.value.kidsAges || []
    }
  );
  if (!quote) return null;

  const finalTotal = newBookingData.value.isManualPrice 
    ? newBookingData.value.manualPrice 
    : quote.totalCalculated;

  return {
    totalCalculated: quote.totalCalculated,
    finalTotal,
    days: quote.days,
    pricingMode: quote.pricingMode
  };
});

const formatDate = (date) => {
  return date.toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit' });
};

const getDayName = (date) => {
  return date.toLocaleDateString('it-IT', { weekday: 'short' });
};

const visibleStays = computed(() => bookings.value.flatMap(booking =>
  booking.roomPeriods?.length
    ? booking.roomPeriods.map(period => ({
      ...booking, wholeStay: booking, roomId: period.roomId, startDate: new Date(period.checkin + 'T00:00:00'),
      duration: (Date.parse(period.checkout) - Date.parse(period.checkin)) / 86400000
    }))
    : [booking]
));

const occupiedDaysByRoom = computed(() => {
  const occupied = new Map();
  const viewEnd = new Date(dates.value[dates.value.length - 1]);
  viewEnd.setDate(viewEnd.getDate() + 1);
  for (const booking of visibleStays.value) {
    if (getBookingStatus(booking) === STATUS_CANCELLED) continue;
    const checkout = new Date(booking.startDate);
    checkout.setDate(checkout.getDate() + booking.duration);
    const days = occupied.get(String(booking.roomId)) || new Set();
    for (const day = new Date(Math.max(booking.startDate, startDate.value)); day < checkout && day < viewEnd; day.setDate(day.getDate() + 1)) {
      days.add(toISODate(day));
    }
    occupied.set(String(booking.roomId), days);
  }
  return occupied;
});

const dailyRateLabels = computed(() => {
  const lists = new Map(pricelists.value.map(list => [String(list.id), new Map(list.prices.map(price => {
    const amount = Number(price.tariffa);
    return [price.roomType, Number.isFinite(amount) && price.tariffa != null ? `${amount.toFixed(2).replace('.', ',')}€` : ''];
  }))]));
  return new Map(timetables.value.hotel.map(day => [day.date, lists.get(String(day.pricelist))]));
});

const freeRoomsByDay = computed(() => dates.value.map(date => rooms.value.filter(room => {
  if (['over', 'overbooking'].includes(room.type?.trim().toLowerCase())) return false;
  return !occupiedDaysByRoom.value.get(String(room.id))?.has(toISODate(date));
}).length));

// Funzione di filtraggio: verifica l'intersezione tra due intervalli di date
const getRoomBookings = (roomId) => {
  const viewStart = new Date(startDate.value);
  viewStart.setHours(0, 0, 0, 0);
  
  const viewEnd = new Date(viewStart);
  viewEnd.setDate(viewEnd.getDate() + days.value - 1);
  viewEnd.setHours(23, 59, 59, 999);
  
  return visibleStays.value.filter(b => {
    // Confronto sicuro tra stringhe
    if (String(b.roomId) !== String(roomId)) return false;
    
    const bStart = new Date(b.startDate);
    bStart.setHours(0, 0, 0, 0);
    
    const bEnd = new Date(bStart);
    bEnd.setDate(bEnd.getDate() + b.duration - 1);
    
    // Logica di intersezione: la prenotazione è visibile se inizia prima della fine vista
    // E finisce dopo l'inizio della vista
    return bStart <= viewEnd && bEnd >= viewStart;
  });
};

// Calcola il giorno di inizio relativo alla finestra corrente
const getRelativeStartDay = (booking) => {
  const bStart = new Date(booking.startDate);
  bStart.setHours(0, 0, 0, 0);
  const vStart = new Date(startDate.value);
  vStart.setHours(0, 0, 0, 0);
  
  const diffTime = bStart - vStart;
  // Usiamo Math.floor per evitare errori decimali dovuti all'ora legale
  return Math.floor(diffTime / (1000 * 60 * 60 * 24)) + 1;
};

// Calcola la durata effettivamente visibile a schermo
const getVisibleDuration = (booking) => {
  const vStart = new Date(startDate.value);
  vStart.setHours(0, 0, 0, 0);
  const vEnd = new Date(vStart);
  vEnd.setDate(vEnd.getDate() + days.value - 1);

  const bStart = new Date(booking.startDate);
  const bEnd = new Date(bStart);
  bEnd.setDate(bEnd.getDate() + booking.duration - 1);

  // Clipping delle date nell'intervallo visibile
  const start = bStart < vStart ? vStart : bStart;
  const end = bEnd > vEnd ? vEnd : bEnd;

  const diffTime = end - start;
  return Math.floor(diffTime / (1000 * 60 * 60 * 24)) + 1;
};

// Calcola l'offset se la prenotazione inizia prima della finestra
const getVisibleOffset = (booking) => {
  const bookingStart = new Date(booking.startDate);
  bookingStart.setHours(0, 0, 0, 0);
  
  const viewStart = new Date(startDate.value);
  viewStart.setHours(0, 0, 0, 0);
  
  if (bookingStart >= viewStart) return 0;
  
  const diffTime = startDate.value - booking.startDate;
  const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
  
  return diffDays;
};

const hasConflict = (booking) => {
  return bookings.value.some(b => {
    if (b.id === booking.id) return false;
    if (b.roomId !== booking.roomId) return false;
    
    const bookingEnd = new Date(booking.startDate);
    bookingEnd.setDate(bookingEnd.getDate() + booking.duration - 1);
    
    const bEnd = new Date(b.startDate);
    bEnd.setDate(bEnd.getDate() + b.duration - 1);
    
    return !(bookingEnd < b.startDate || booking.startDate > bEnd);
  });
};

const wouldConflict = (bookingId, roomId, startDateVal, duration) => {
  const endDate = new Date(startDateVal);
  endDate.setDate(endDate.getDate() + duration - 1);
  
  return bookings.value.some(b => {
    if (b.id === bookingId) return false;
    if (b.roomId !== roomId) return false;
    
    const bEnd = new Date(b.startDate);
    bEnd.setDate(bEnd.getDate() + b.duration - 1);
    
    return !(endDate < b.startDate || startDateVal > bEnd);
  });
};

const getMaxStartDay = (bookingId, roomId, currentEndDate) => {
  let maxStartDate = null;
  
  bookings.value.forEach(b => {
    if (b.id === bookingId || b.roomId !== roomId) return;
    
    const bEnd = new Date(b.startDate);
    bEnd.setDate(bEnd.getDate() + b.duration - 1);
    
    if (bEnd < currentEndDate) {
      const potentialStart = new Date(bEnd);
      potentialStart.setDate(potentialStart.getDate() + 1);
      if (!maxStartDate || potentialStart > maxStartDate) {
        maxStartDate = potentialStart;
      }
    }
  });
  
  return maxStartDate;
};

const getMaxDuration = (bookingId, roomId, startDateVal) => {
  let maxDuration = 365; // Un anno come massimo default
  
  bookings.value.forEach(b => {
    if (b.id === bookingId || b.roomId !== roomId) return;
    
    if (b.startDate > startDateVal) {
      const diffTime = b.startDate - startDateVal;
      const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
      maxDuration = Math.min(maxDuration, diffDays);
    }
  });
  
  return maxDuration;
};

const getBookingStyle = (booking) => {
  const bStart = new Date(booking.startDate);
  const vStart = new Date(startDate.value);
  
  // Calcolo matematico dei giorni di differenza (robusto contro ora legale)
  const diffMs = bStart.getTime() - vStart.getTime();
  const relativeStart = Math.round(diffMs / (1000 * 60 * 60 * 24)) + 1;
  
  // Se la prenotazione inizia prima, la attacchiamo al bordo sinistro (slot 1)
  const displayStart = relativeStart < 1 ? 1 : relativeStart;
  const visibleDur = getVisibleDuration(booking);
  const statusMeta = getBookingStatusMeta(booking);
  const backgroundColor = statusMeta.color;
  const borderColor = statusMeta.borderColor;
  const textColor = statusMeta.textColor;
  
  const left = (displayStart - 1) * cellWidth + 4;
  const width = (visibleDur * cellWidth) - 8;

  return {
    left: `${left}px`,
    width: `${width}px`,
    top: '4px',
    bottom: '4px',
    backgroundColor,
    borderColor,
    color: textColor,
    position: 'absolute',
    // Arrotonda gli angoli solo se la prenotazione è interamente visibile
    borderRadius: `${relativeStart < 1 ? '0' : '0.5rem'} 0.5rem 0.5rem ${relativeStart < 1 ? '0' : '0.5rem'}`
  };
};

const handleMouseDown = (e, booking, type) => {
  closeBookingActions();
  if (e.detail > 1 && type === 'move') {
    e.stopPropagation();
    openEditBooking(booking);
    return;
  }
  e.stopPropagation();
  if (type === 'move') {
    dragging.value = {
      bookingId: booking.id,
      startX: e.clientX,
      startY: e.clientY,
      originalStartDate: new Date(booking.startDate),
      originalRoomId: booking.roomId
    };
    tempBooking.value = { ...booking, startDate: new Date(booking.startDate) };
  } else if (type === 'resize-left' || type === 'resize-right') {
    resizing.value = {
      bookingId: booking.id,
      type,
      startX: e.clientX,
      originalStartDate: new Date(booking.startDate),
      originalDuration: booking.duration
    };
    tempBooking.value = { ...booking, startDate: new Date(booking.startDate) };
  }
};

const startPeriodSelection = (event, room) => {
  if (event.button !== 0) return;
  const rect = event.currentTarget.getBoundingClientRect();
  const day = Math.max(0, Math.min(days.value - 1, Math.floor((event.clientX - rect.left) / cellWidth)));
  periodSelection.value = { room, element: event.currentTarget, startDay: day, endDay: day };
};

const handleMouseMove = (e) => {
  if (periodSelection.value) {
    if (!(e.buttons & 1)) {
      periodSelection.value = null;
      return;
    }
    e.preventDefault();
    const rect = periodSelection.value.element.getBoundingClientRect();
    periodSelection.value.endDay = Math.max(0, Math.min(days.value - 1, Math.floor((e.clientX - rect.left) / cellWidth)));
    return;
  }
  if (dragging.value) {
    const deltaX = e.clientX - dragging.value.startX;
    const deltaY = e.clientY - dragging.value.startY;
    const daysDelta = Math.round(deltaX / cellWidth);
    const roomsDelta = Math.round(deltaY / cellHeight);

    const booking = bookings.value.find(b => b.id === dragging.value.bookingId);
    if (booking) {
      const newStartDate = new Date(dragging.value.originalStartDate);
      newStartDate.setDate(newStartDate.getDate() + daysDelta);
      
      const roomIndex = rooms.value.findIndex(r => r.id === dragging.value.originalRoomId) + roomsDelta;
      let newRoomId = booking.roomId;
      
      if (roomIndex >= 0 && roomIndex < rooms.value.length) {
        newRoomId = rooms.value[roomIndex].id;
      }
      
      if (!wouldConflict(booking.id, newRoomId, newStartDate, booking.duration)) {
        booking.startDate = newStartDate;
        booking.roomId = newRoomId;
        movingReservation.value = booking;
      }
    }
  } else if (resizing.value) {
    const deltaX = e.clientX - resizing.value.startX;
    const daysDelta = Math.round(deltaX / cellWidth);

    const booking = bookings.value.find(b => b.id === resizing.value.bookingId);
    if (booking) {
      if (resizing.value.type === 'resize-right') {
        const maxDur = getMaxDuration(booking.id, booking.roomId, booking.startDate);
        const newDuration = Math.max(1, resizing.value.originalDuration + daysDelta);
        const constrainedDuration = Math.min(newDuration, maxDur);
        
        if (!wouldConflict(booking.id, booking.roomId, booking.startDate, constrainedDuration)) {
          booking.duration = constrainedDuration;
        }
      } else {
        const originalEndDate = new Date(resizing.value.originalStartDate);
        originalEndDate.setDate(originalEndDate.getDate() + resizing.value.originalDuration - 1);
        
        const newStartDate = new Date(resizing.value.originalStartDate);
        newStartDate.setDate(newStartDate.getDate() + daysDelta);
        
        const maxStart = getMaxStartDay(booking.id, booking.roomId, originalEndDate);
        const constrainedStartDate = maxStart && newStartDate < maxStart ? maxStart : newStartDate;
        
        const diffTime = originalEndDate - constrainedStartDate;
        const newDuration = Math.ceil(diffTime / (1000 * 60 * 60 * 24)) + 1;
        
        if (newDuration >= 1 && !wouldConflict(booking.id, booking.roomId, constrainedStartDate, newDuration)) {
          booking.startDate = constrainedStartDate;
          booking.duration = newDuration;
        }
      }
      movingReservation.value = booking;
    }
  }
};

const updateReservation = async (booking) => {
  if (!booking) return false;

  console.log('Aggiornamento prenotazione:', booking.id);
  const obj = {
    id: booking.id,
    ...(isFirebaseRemoteMode() ? { baseRevision: booking.revision } : {}),
    roomId: booking.roomId,
    checkin: toISODate(booking.startDate), // Usa l'helper invece di toISOString
    duration: booking.duration,
    operator: currentUser.value.id,
    updatedBy: currentUser.value.id,
    updatedAt: new Date().toISOString()
  };

  try {
    await axios.post('/api/pms/updatereservation', obj);
    movingReservation.value = null;
    console.log('Prenotazione aggiornata con successo');
    return true;
  } catch (error) {
    movingReservation.value = null;
    console.error('Errore nell\'aggiornamento:', error);
    alert(error.response?.data?.error || 'Aggiornamento non riuscito');
    if (error.response?.status === 409) getReservations();
    return false;
  }
};

const handleMouseUp = async (event) => {
  if (periodSelection.value) {
    const selection = periodSelection.value;
    periodSelection.value = null;
    const rect = selection.element.getBoundingClientRect();
    if (selection.startDay !== selection.endDay && event.clientX >= rect.left && event.clientX < rect.right
      && event.clientY >= rect.top && event.clientY < rect.bottom) {
      const firstDay = Math.min(selection.startDay, selection.endDay);
      addBooking(selection.room, {
        currentTarget: selection.element,
        clientX: rect.left + firstDay * cellWidth
      }, Math.abs(selection.endDay - selection.startDay) + 1);
      suppressNextGridClick = true;
      suppressNextBookingClick = true;
      setTimeout(() => {
        suppressNextGridClick = false;
        suppressNextBookingClick = false;
      }, 0);
    }
    return;
  }
  if (dragging.value || resizing.value) {
    const activeDrag = dragging.value;
    const isDragMove = Boolean(dragging.value);
    const bookingId = dragging.value?.bookingId || resizing.value?.bookingId;
    const booking = bookings.value.find(b => b.id === bookingId);
    const originalBooking = tempBooking.value;

    if (activeDrag && event) {
      const movedPixels = Math.hypot(event.clientX - activeDrag.startX, event.clientY - activeDrag.startY);
      if (movedPixels > 4) {
        suppressNextBookingClick = true;
        setTimeout(() => {
          suppressNextBookingClick = false;
        }, 0);
      }
    }

    dragging.value = null;
    resizing.value = null;
    
    // Ripristina se c'è conflitto
    if (booking && hasConflict(booking) && originalBooking) {
      booking.startDate = new Date(originalBooking.startDate);
      booking.roomId = originalBooking.roomId;
      booking.duration = originalBooking.duration;
      movingReservation.value = null;
    }
    
    // Salva solo se abbiamo effettivamente mosso qualcosa
    if (booking && movingReservation.value && originalBooking) {
      const dateChanged = toISODate(booking.startDate) !== toISODate(originalBooking.startDate);
      const roomChanged = String(booking.roomId) !== String(originalBooking.roomId);

      if (!dateChanged && !roomChanged && booking.duration === originalBooking.duration) {
        movingReservation.value = null;
      } else {
        let confirmed = true;
        if (isDragMove) {
          const oldRoom = rooms.value.find(room => String(room.id) === String(originalBooking.roomId));
          const newRoom = rooms.value.find(room => String(room.id) === String(booking.roomId));
          const changes = [];
          if (dateChanged) changes.push(`dal ${formatDate(originalBooking.startDate)} al ${formatDate(booking.startDate)}`);
          if (roomChanged) changes.push(`da ${oldRoom?.name || originalBooking.roomId} a ${newRoom?.name || booking.roomId}`);
          confirmed = window.confirm(`Confermare lo spostamento ${changes.join(' e ')}?`);
        }

        if (!confirmed) {
          booking.startDate = new Date(originalBooking.startDate);
          booking.roomId = originalBooking.roomId;
          booking.duration = originalBooking.duration;
          movingReservation.value = null;
        } else {
          const updated = await updateReservation(booking);
          if (updated) {
            showPlannerToast(isDragMove ? 'Spostamento confermato' : 'Durata aggiornata');
          } else {
            booking.startDate = new Date(originalBooking.startDate);
            booking.roomId = originalBooking.roomId;
            booking.duration = originalBooking.duration;
            showPlannerToast('Spostamento non salvato', 'error');
          }
        }
      }
    }
  }

  tempBooking.value = null;
};

const openCancelDialog = () => {
  cancellationPeriod.value = -1;
  cancelReason.value = '';
  cancelError.value = '';
  refundDepositIds.value = [];
  cancelDialog.value.showModal();
};

const confirmCancel = async () => {
  if ((!periodToCancel.value && !cancelReason.value.trim()) || isCancelling.value) return;
  isCancelling.value = true;
  cancelError.value = '';
  try {
    if (periodToCancel.value) {
      const { data } = await axios.post('/api/pms/hotel/update_reservation', {
        id: editingBooking.value.id, cancelRoomPeriod: periodToCancel.value, operator: currentUser.value.id
      });
      if (!data.success) throw new Error(data.error || 'Cancellazione non riuscita');
      cancelDialog.value.close();
      showModal.value = false;
      getReservations();
      return;
    }
    const response = await axios.post('/api/pms/hotel/cancel_reservation', {
      id: editingBooking.value.id,
      ...(isFirebaseRemoteMode() ? { baseRevision: editingBooking.value.revision } : {}),
      cancellation_reason: cancelReason.value.trim(),
      ...(refundDepositIds.value.length ? { refundDepositIds: refundDepositIds.value } : {})
    }, refundDepositIds.value.length ? {
      headers: { Authorization: `Bearer ${currentUser.value.token}` }
    } : undefined);
    editingBooking.value.rawStatus = response.data.status;
    editingBooking.value.displayStatus = STATUS_CANCELLED;
    editingBooking.value.status = STATUS_CANCELLED;
    editingBooking.value.cancellation_reason = response.data.cancellation_reason;
    editingBooking.value.cancelled_timestamp = response.data.cancelled_timestamp;
    selectedBooking.value = null;
    editingBooking.value = null;
    cancelDialog.value.close();
    showModal.value = false;
    getReservations();
  } catch (err) {
    cancelError.value = err.response?.data?.error || err.message || 'Cancellazione non riuscita';
  } finally {
    isCancelling.value = false;
  }
};

const getReservations = (direct = false) => {
  // Chiediamo al server dati a partire da 30 giorni prima della data visibile
  // per includere le prenotazioni che finiscono dentro la finestra attuale
  const safetyMargin = 15;
  const fetchStart = new Date(startDate.value);
  fetchStart.setDate(fetchStart.getDate() - safetyMargin);
  
  const fromDate = toISODate(fetchStart);
  const toDateObj = new Date(startDate.value);
  toDateObj.setDate(toDateObj.getDate() + days.value - 1);
  const toDate = toISODate(toDateObj);

  var url = `/api/pms/getbookingsbyrange?from=${fromDate}&to=${toDate}`;
  
  axios.get(url, direct ? { mbarDirect: true } : {})
    .then(response => {
      convertReservations(response.data);
      loadedBookingRange.value = { from: fromDate, to: toDate };
      if (isCloudPlanner) isLoadingCloudPlanner.value = false;
      if (isFirebaseRemoteMode() && showModal.value && isModalReadOnly.value && !selectedReservationHistory.value && editingBooking.value) {
        const fresh = bookings.value.find(booking => booking.id === editingBooking.value.id);
        if (fresh && fresh.revision !== editingBooking.value.revision) loadBookingIntoDialog(fresh);
      }
    })
    .catch(error => {
      console.error('Errore nel caricamento:', error);
    });
};

const convertRooms = (apiRooms) => {
  rooms.value = apiRooms.map(r => ({
    id: String(r.id), // Forza ID a stringa
    code: String(r.room_code),
    name: r.description,
    type: r.room_type.label
  }));
};

const convertReservations = (apiReservations) => {
  // Nota: l'oggetto che hai postato è una singola prenotazione. 
  // Se l'API restituisce direttamente l'array, togli '.bookings'
  const data = apiReservations.bookings || apiReservations; 
  
  bookings.value = data.map(res => {
    // Trasformiamo la stringa "YYYY-MM-DD" in oggetto Date locale a mezzanotte
    const [year, month, day] = res.checkin.split('-').map(Number);
    const startDateObj = new Date(year, month - 1, day, 0, 0, 0);
    const roomId = res.roomId == null ? '' : String(res.roomId);
    let duration = Number(res.duration);

    if (!Number.isFinite(duration) && res.checkout) {
      const [checkoutYear, checkoutMonth, checkoutDay] = res.checkout.split('-').map(Number);
      const checkoutDateObj = new Date(checkoutYear, checkoutMonth - 1, checkoutDay, 0, 0, 0);
      duration = Math.round((checkoutDateObj - startDateObj) / (1000 * 60 * 60 * 24));
    }

    const deposits = normalizeDeposits(getReservationDeposits(res));
    const hasDeposit = res.groupDepositConfirmed === true || deposits.some(dep => !dep.annulled && !dep.refund_document_id && Number(dep?.amount || 0) > 0);
    const rawStatus = getRawBookingStatus(res);
    const displayStatus = resolveDisplayBookingStatus(res, hasDeposit);
    const accountHolder = res.accountholder || {};
    const firstGuest = Array.isArray(res.guests) ? res.guests[0] : null;
    const guestName = firstGuest?.firstname || accountHolder.firstname || '';
    const guestSurname = firstGuest?.lastname || accountHolder.lastname || '';

    return {
      id: res.id,
      revision: res.revision,
      checkout: res.checkout,
      roomPeriods: res.roomPeriods,
      roomId,
      startDate: startDateObj,
      duration,
      rawStatus,
      displayStatus,
      status: displayStatus,
      sub_status: res.sub_status,
      payment_status: res.payment_status,
      lateCheckout: res.lateCheckout,
      hasDeposit,
      deposits,
      extra: {
        services: Array.isArray(res.extra?.services) ? res.extra.services : [],
        bar: Array.isArray(res.extra?.bar) ? res.extra.bar : [],
        restaurant: Array.isArray(res.extra?.restaurant) ? res.extra.restaurant : [],
        hotel: Array.isArray(res.extra?.hotel) ? res.extra.hotel : []
      },
      guestName,
      guestSurname,
      guests: Array.isArray(res.guests) ? res.guests : [],
      accountholder: accountHolder,
      adults: res.adults ?? res.pax ?? 1,
      kids: res.kids ?? 0,
      kidsAges: normalizeKidsAges(res.kidsAges, res.kids ?? 0),
      board: (res.board || 'BB').toLowerCase(),
      fixedPrice: res.fixedPrice ?? null,
      priceTotal: res.fixedPrice ?? res.price_total ?? res.price_per_room ?? res.total_price ?? res.amount ?? null,
      pricing_mode: res.pricing_mode,
      person_pricing: res.person_pricing || null,
      minimumStayOverride: res.minimumStayOverride,
      notes: Array.isArray(res.notes) ? res.notes : [],
      createdBy: res.createdBy,
      createdAt: res.createdAt || res.datetime,
      updatedBy: res.updatedBy,
      updatedAt: res.updatedAt,
      guest: `${guestName} ${guestSurname}`.trim(),
      color: `#${Math.floor(Math.random() * 16777215).toString(16).padStart(6, '0')}`
    };
  }).filter(booking => getBookingStatus(booking) !== STATUS_CANCELLED);

};

const getRooms = () =>{
  const url = '/api/pms/getrooms'; // Sostituisci con il tuo endpoint API reale
  axios.get(url)
    .then(response => {
      console.log('Camere caricate:', response.data);
      convertRooms(response.data);
      if (props.standaloneDialog && props.requestedReservationId) loadRequestedReservation();
      else getReservations();
    })
    .catch(error => {
      console.error('Errore nel caricamento delle camere:', error);
    });
}

const loadRequestedReservation = async () => {
  try {
    const response = await axios.get('/api/pms/hotel/reservation', { params: { id: props.requestedReservationId } });
    const reservation = response.data?.reservation || response.data;
    convertReservations([reservation]);
    const booking = bookings.value.find(item => String(item.id) === String(props.requestedReservationId));
    if (!booking) return;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const checkout = new Date(`${reservation.checkout}T00:00:00`);
    if (!Number.isNaN(checkout.getTime()) && checkout < today) openViewBooking(booking);
    else openEditBooking(booking);
    standaloneDialogOpened = true;
  } catch (error) {
    console.error('Errore apertura prenotazione cliente:', error);
    emit('dialog-closed');
  }
};

watch(showModal, value => {
  if (!value) {
    splitStay.value = false;
    roomChanges.value = [];
    periodRooms.value = {};
    periodOptions.value = {};
    roomPeriodError.value = '';
    accountGroupReservationId.value = '';
    accountGroupDeposit.value = '';
    accountGroupPaymentMethod.value = '';
  }
  if (props.standaloneDialog && standaloneDialogOpened && !value) emit('dialog-closed');
});

// Funzione Helper per formattare la data senza shift UTC
const toISODate = (date) => {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

const addDaysISO = (dateStr, daysToAdd) => {
  const date = new Date(dateStr);
  date.setDate(date.getDate() + daysToAdd);
  return toISODate(date);
};

// Correzione Navigazione (Reset ore a mezzanotte)
const previousPeriod = () => {
  const newDate = new Date(startDate.value);
  newDate.setDate(newDate.getDate() - daysToShift);
  newDate.setHours(0, 0, 0, 0); // Reset fondamentale
  startDate.value = newDate;
  getReservations();
};

const nextPeriod = () => {
  const newDate = new Date(startDate.value);
  newDate.setDate(newDate.getDate() + daysToShift);
  newDate.setHours(0, 0, 0, 0); // Reset fondamentale
  startDate.value = newDate;
  getReservations();
};

const getDateRange = () => {
  const start = startDate.value;
  const end = new Date(start);
  end.setDate(end.getDate() + days.value - 1);
  
  return `${formatDate(start)} - ${formatDate(end)}`;
};

const loadHousekeepingStatuses = async () => {
  try {
    const response = await axios.get('/api/pms/housekeeping/rooms');
    housekeepingStatuses.value = new Map(response.data
      .filter(room => ['dirty', 'cleaning', 'ready', 'blocked', 'maintenance', 'maintenance_req'].includes(room.status))
      .map(room => [String(room.roomId), room.status]));
  } catch (error) {
    housekeepingStatuses.value = new Map();
    console.error('Stati HK non disponibili:', error);
  }
};

const handlePmsEvent = (event) => {
  if (event.type === 'housekeeping_updated' || event.event === 'connect') {
    loadHousekeepingStatuses();
    return;
  }
  if (event.type === 'housekeeping_error') {
    housekeepingStatuses.value = new Map();
    console.error('Stati HK non disponibili:', event.data);
    return;
  }
  if (event.type === 'hotel_log_warning') {
    showPlannerToast('Operazione eseguita, ma non registrata nel log hotel. Non ripetere l’operazione.', 'error');
    return;
  }
  if (['hotel_rates_updated', 'hotel_timetable_updated', 'hotel_pricing_policy_updated'].includes(event.type)) {
    Promise.all([loadPricelists('hotel'), loadTimetable('hotel'), loadHotelPricingPolicy()])
      .then(() => {
        if (showModal.value && !isModalReadOnly.value) scheduleHotelPricingRefresh();
      })
      .catch(error => console.error('Errore aggiornamento tariffe hotel:', error));
    return;
  }
  if (!String(event.type || '').startsWith('reservation_')) return;
  const data = event.data || {};
  if (event.type === 'reservation_services_updated' && Array.isArray(data.services)) {
    bookings.value = bookings.value.map(booking => String(booking.id) === String(data.id)
      ? { ...booking, extra: { ...booking.extra, services: data.services } }
      : booking);
    if (editingBooking.value && String(editingBooking.value.id) === String(data.id)) {
      editingBooking.value = { ...editingBooking.value, extra: { ...editingBooking.value.extra, services: data.services } };
    }
    if (addServiceTarget.value && String(addServiceTarget.value.id) === String(data.id)) {
      addServiceTarget.value = { ...addServiceTarget.value, extra: { ...addServiceTarget.value.extra, services: data.services } };
    }
  }
  if (pmsRefreshTimeout) clearTimeout(pmsRefreshTimeout);
  pmsRefreshTimeout = setTimeout(() => getReservations(true), 150);
};

const connectPmsEvents = async () => {
  if (pmsStreamStopped || !pmsEventsUrl) return;
  const controller = new AbortController();
  pmsEventAbortController = controller;
  try {
    const response = await fetch(pmsEventsUrl, {
      signal: controller.signal,
      cache: 'no-store'
    });
    if (!response.ok || !response.body) throw new Error(`HTTP ${response.status}`);

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    while (!pmsStreamStopped) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const messages = buffer.split(/\r?\n\r?\n/);
      buffer = messages.pop() || '';
      messages.forEach(message => {
        const payload = message.trim();
        if (!payload) return;
        try {
          handlePmsEvent(JSON.parse(payload));
        } catch (error) {
          console.error('Evento PMS non valido:', error);
        }
      });
    }
  } catch (error) {
    if (!controller.signal.aborted) console.error('Connessione eventi PMS interrotta:', error);
  } finally {
    if (pmsEventAbortController === controller) pmsEventAbortController = null;
    if (!pmsStreamStopped) pmsReconnectTimeout = setTimeout(connectPmsEvents, 3000);
  }
};

onMounted(() => {
  window.addEventListener('mousemove', handleMouseMove);
  window.addEventListener('mouseup', handleMouseUp);
  window.addEventListener('click', handleGlobalClick);
  getRooms();
  if (!props.standaloneDialog) {
    if (isFirebaseRemoteMode()) {
      try {
        unsubscribeHousekeeping = onSnapshot(collection(getFirebaseDb(), 'housekeeping_rooms'), snapshot => {
          housekeepingStatuses.value = new Map(snapshot.docs.map(item => {
            const room = item.data();
            return [String(room.roomId), room.status];
          }).filter(([, status]) => ['dirty', 'cleaning', 'ready', 'blocked', 'maintenance', 'maintenance_req'].includes(status)));
        }, error => {
          housekeepingStatuses.value = new Map();
          console.error('Stati HK non disponibili:', error);
        });
      } catch (error) {
        console.error('Stati HK non disponibili:', error);
      }
    } else {
      loadHousekeepingStatuses();
    }
  }
  loadHotelPricingPolicy().catch(error => console.error('Errore caricamento fasce età:', error));
  loadPricelists('hotel');
  loadTimetable('hotel');
  loadAvailableServices();
  loadHotelPaymentMethods();
  getLoginUsers()
    .then(data => { operators.value = data; })
    .catch(error => console.error('Errore caricamento operatori:', error));
  if (isFirebaseRemoteMode()) {
    unsubscribeCloudRooms = onSnapshot(collection(getFirebaseDb(), 'rooms'), { includeMetadataChanges: true }, snapshot => {
      if (!snapshot.metadata.fromCache) getRooms();
    }, error => {
      console.error('Errore aggiornamento camere Firebase:', error);
      showPlannerToast('Errore aggiornamento camere dal cloud', 'error');
    });
    unsubscribeCloudReservations = onSnapshot(collection(getFirebaseDb(), 'pms_hotel_reservations'), { includeMetadataChanges: true }, snapshot => {
      if (snapshot.metadata.fromCache) return;
      if (pmsRefreshTimeout) clearTimeout(pmsRefreshTimeout);
      pmsRefreshTimeout = setTimeout(() => getReservations(true), 150);
    }, error => {
      console.error('Errore aggiornamento prenotazioni Firebase:', error);
      showPlannerToast('Errore aggiornamento prenotazioni dal cloud', 'error');
    });
    unsubscribeCloudRates = onSnapshot(collection(getFirebaseDb(), 'pms_hotel_rates'), { includeMetadataChanges: true }, async snapshot => {
      if (snapshot.metadata.fromCache) return;
      await loadPricelists('hotel');
      if (unsubscribeCloudRates && showModal.value && !isModalReadOnly.value) scheduleHotelPricingRefresh();
    }, error => {
      console.error('Errore aggiornamento listini Firebase:', error);
      showPlannerToast('Errore aggiornamento listini dal cloud', 'error');
    });
    unsubscribeCloudTimetable = onSnapshot(collection(getFirebaseDb(), 'pms_hotel_timetable'), { includeMetadataChanges: true }, async snapshot => {
      if (snapshot.metadata.fromCache) return;
      await loadTimetable('hotel');
      if (unsubscribeCloudTimetable && showModal.value && !isModalReadOnly.value) scheduleHotelPricingRefresh();
    }, error => {
      console.error('Errore aggiornamento calendario tariffe Firebase:', error);
      showPlannerToast('Errore aggiornamento calendario tariffe dal cloud', 'error');
    });
    unsubscribeCloudConfigs = onSnapshot(doc(getFirebaseDb(), 'pms_configs', 'current'), { includeMetadataChanges: true }, async snapshot => {
      if (snapshot.metadata.fromCache) return;
      try {
        await loadHotelPricingPolicy();
        if (unsubscribeCloudConfigs && showModal.value && !isModalReadOnly.value) scheduleHotelPricingRefresh();
      } catch (error) {
        showPlannerToast('Errore aggiornamento policy prezzi dal cloud', 'error');
      }
    }, error => {
      console.error('Errore aggiornamento policy prezzi Firebase:', error);
      showPlannerToast('Errore aggiornamento policy prezzi dal cloud', 'error');
    });
    return;
  }
  const pmsApiBaseUrl = String(import.meta.env.VITE_PMS_API_BASE_URL || '').trim().replace(/\/+$/, '');
  const eventNode = `pmsweb-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  pmsEventsUrl = `${pmsApiBaseUrl}/api/pms/events?node=${encodeURIComponent(eventNode)}&agent=web`;
  pmsStreamStopped = false;
  connectPmsEvents();
});

onUnmounted(() => {
  if (unsubscribeHousekeeping) unsubscribeHousekeeping();
  if (unsubscribeCloudRooms) unsubscribeCloudRooms();
  if (unsubscribeCloudReservations) unsubscribeCloudReservations();
  if (unsubscribeCloudRates) unsubscribeCloudRates();
  if (unsubscribeCloudTimetable) unsubscribeCloudTimetable();
  if (unsubscribeCloudConfigs) unsubscribeCloudConfigs();
  unsubscribeCloudRates = null;
  unsubscribeCloudTimetable = null;
  unsubscribeCloudConfigs = null;
  window.removeEventListener('mousemove', handleMouseMove);
  window.removeEventListener('mouseup', handleMouseUp);
  window.removeEventListener('click', handleGlobalClick);
  if (plannerToastTimeout) clearTimeout(plannerToastTimeout);
  if (pmsRefreshTimeout) clearTimeout(pmsRefreshTimeout);
  if (pricingRefreshTimeout) clearTimeout(pricingRefreshTimeout);
  pmsStreamStopped = true;
  if (pmsReconnectTimeout) clearTimeout(pmsReconnectTimeout);
  if (pmsEventAbortController) pmsEventAbortController.abort();
});
</script>

<style scoped>
.reservation-conflict { border-top: 1px solid #dbe2ea; padding: 1rem 0; }
.reservation-conflict-versions { display: grid; grid-template-columns: 1fr 1fr; gap: 1rem; }
.reservation-conflict-versions > div { background: #f8fafc; padding: 1rem; border-radius: 8px; }
@media (max-width: 700px) { .reservation-conflict-versions { grid-template-columns: 1fr; } }

* {
  box-sizing: border-box;
}

:global(:root) {
  --planner-surface: rgba(255, 255, 255, 0.8);
  --planner-surface-strong: rgba(255, 255, 255, 0.9);
  --planner-muted-surface: #f2f7fc;
  --planner-border: rgba(148, 163, 184, 0.18);
  --planner-border-strong: rgba(148, 163, 184, 0.28);
  --planner-text: #243142;
  --planner-text-soft: #6b7b8f;
  --planner-primary: #1d8cf2;
  --planner-primary-strong: #0d6fd1;
  --planner-danger: #dc4d4d;
  --planner-shadow: 0 18px 34px rgba(148, 163, 184, 0.16);
  --planner-shadow-lg: 0 28px 56px rgba(148, 163, 184, 0.24);
}

.planner-toast {
  position: fixed;
  right: 24px;
  bottom: 24px;
  z-index: 2400;
  display: flex;
  align-items: center;
  gap: 16px;
  max-width: 480px;
  padding: 14px 16px;
  border: 1px solid rgba(34, 197, 94, 0.2);
  border-radius: 16px;
  background: rgba(236, 253, 245, 0.96);
  color: #166534;
  box-shadow: var(--planner-shadow-lg);
  font-size: 0.9rem;
  font-weight: 700;
  backdrop-filter: blur(18px);
}

.planner-toast-error {
  border-color: rgba(239, 68, 68, 0.2);
  background: rgba(254, 242, 242, 0.96);
  color: #b91c1c;
}

.planner-toast-enter-active,
.planner-toast-leave-active {
  transition: opacity 0.2s ease, transform 0.2s ease;
}

.planner-toast-enter-from,
.planner-toast-leave-to {
  opacity: 0;
  transform: translateY(10px);
}

.planner-container {
  display: flex;
  flex-direction: column;
  height: 100%;
  background: transparent;
  font-family: 'Plus Jakarta Sans', 'Segoe UI', sans-serif;
}

.planner-container.planner-standalone-dialog {
  min-height: 0;
  gap: 0;
}

.header {
  background: var(--planner-surface);
  border: 1px solid var(--planner-border);
  border-radius: 28px;
  padding: 1.25rem 1.35rem;
  display: flex;
  justify-content: space-between;
  align-items: center;
  box-shadow: var(--planner-shadow);
  backdrop-filter: blur(22px);
  gap: 1rem;
  margin-bottom: 18px;
}

.header-controls {
  display: flex;
  align-items: center;
  gap: 1rem;
}

.date-navigation {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  background: var(--planner-muted-surface);
  padding: 0.5rem;
  border-radius: 1rem;
  border: 1px solid var(--planner-border);
}

.date-range {
  font-size: 0.875rem;
  font-weight: 700;
  color: var(--planner-text);
  min-width: 150px;
  text-align: center;
}

.btn-nav {
  padding: 0.5rem 0.75rem;
  border: 1px solid var(--planner-border);
  background: var(--planner-surface-strong);
  cursor: pointer;
  border-radius: 0.9rem;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: all 0.2s;
  color: var(--planner-text-soft);
  font-weight: bold;
  font-size: 1rem;
}

.btn-nav:hover {
  background: var(--planner-primary);
  border-color: var(--planner-primary);
  color: white;
}

.btn-sync {
  background: var(--planner-muted-surface);
}

.btn-sync:disabled {
  cursor: not-allowed;
  opacity: 0.7;
}

.is-spinning {
  animation: spin 0.9s linear infinite;
}

@keyframes spin {
  from {
    transform: rotate(0deg);
  }
  to {
    transform: rotate(360deg);
  }
}

.title {
  font-size: 1.9rem;
  font-weight: 800;
  color: var(--planner-text);
  margin: 0;
  letter-spacing: -0.05em;
}

.btn {
  padding: 0.75rem 1.15rem;
  border: none;
  border-radius: 1rem;
  font-weight: 700;
  cursor: pointer;
  transition: background-color 0.2s, transform 0.2s, box-shadow 0.2s;
}

.btn-primary {
  background: linear-gradient(180deg, var(--planner-primary), var(--planner-primary-strong));
  color: white;
  box-shadow: 0 18px 30px rgba(29, 140, 242, 0.22);
}

.btn-primary:hover {
  background: linear-gradient(180deg, var(--planner-primary-strong), #0b63bb);
}

.kids-ages-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
  gap: 0.6rem;
}

.kid-age-item {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
}

.kid-age-item span {
  font-size: 0.8rem;
  color: var(--planner-text-soft);
}

.btn-danger {
  background: var(--planner-danger);
  color: white;
  margin-top: 1.5rem;
}

.btn-danger:hover {
  background: #bf3c3c;
}

.content {
  flex: 1;
  overflow: auto;
  background: var(--planner-surface);
  border: 1px solid var(--planner-border);
  border-radius: 30px;
  box-shadow: var(--planner-shadow);
  backdrop-filter: blur(18px);
}

.grid-wrapper {
  display: inline-block;
  min-width: 100%;
}

.planner-loading {
  display: flex;
  min-height: 24rem;
  align-items: center;
  justify-content: center;
  font-size: 1.1rem;
  font-weight: 600;
}

.grid-header {
  position: sticky;
  top: 0;
  background: rgba(255, 255, 255, 0.94);
  z-index: 20;
  box-shadow: 0 12px 20px rgba(148, 163, 184, 0.12);
}

.header-row {
  display: flex;
  border-bottom: 1px solid var(--planner-border);
}

.room-description {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.hk-column {
  width: 40px;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 0.625rem;
}

.hk-tag {
  width: 28px;
  height: 20px;
  border: 1px solid;
  border-radius: 5px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 10px;
  font-weight: 700;
  line-height: 1;
  white-space: nowrap;
}

.hk-tag span { color: #fff; }
.hk-dirty { background: #b45309; border-color: #b45309; }
.hk-cleaning { background: #6d28d9; border-color: #6d28d9; }
.hk-ready { background: #047857; border-color: #047857; }
.hk-blocked { background: #b91c1c; border-color: #b91c1c; }
.hk-maintenance, .hk-maintenance_req { background: #1d4ed8; border-color: #1d4ed8; }

.room-label {
  width: 200px;
  flex-shrink: 0;
  border-right: 1px solid var(--planner-border);
  background: var(--planner-muted-surface);
  font-weight: 700;
  padding: 0.75rem;
  display: flex;
  align-items: center;
}

.date-cell {
  flex-shrink: 0;
  border-right: 1px solid var(--planner-border);
  text-align: center;
  padding: 0.5rem;
}

.date-day {
  font-size: 0.75rem;
  font-weight: 700;
  color: var(--planner-text-soft);
}

.date-availability {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 26px;
  height: 18px;
  padding: 0 6px;
  border: 1px solid #a4d6b6;
  border-radius: 999px;
  background: #e9f7ef;
  color: #237a43;
  font-size: 0.625rem;
  font-weight: 600;
  line-height: 1;
  margin-top: 2px;
}

.date-num {
  font-size: 0.875rem;
  font-weight: 700;
  color: var(--planner-text);
}

.grid-body {
  position: relative;
}

.room-row {
  display: flex;
  border-bottom: 1px solid var(--planner-border);
}

/* Altezza ridotta per la cella con il nome della camera */
.room-cell {
  width: 200px;
  flex-shrink: 0;
  border-right: 1px solid var(--planner-border);
  background: rgba(255, 255, 255, 0.82);
  font-weight: 700;
  padding: 0 0.75rem; /* Ridotto il padding verticale a 0 */
  display: flex;
  align-items: center;
  height: 40px; /* Deve corrispondere a cellHeight */
  position: sticky;
  left: 0;
  z-index: 10;
  font-size: 0.85rem; /* Testo leggermente più piccolo per equilibrio */
}

.days-container {
  display: flex;
  flex: 1;
  position: relative;
}

.day-slot {
  flex-shrink: 0;
  border-right: 1px solid var(--planner-border);
  display: flex;
  align-items: center;
  justify-content: center;
}

.cell-rate {
  font-size: 0.6875rem;
  font-weight: 400;
  color: var(--planner-text-soft);
  opacity: 0.6;
  pointer-events: none;
}

.period-selection {
  position: absolute;
  top: 0;
  bottom: 0;
  background: rgba(29, 140, 242, 0.18);
  border: 1px solid var(--planner-primary);
  pointer-events: none;
}

/* Riduciamo anche i margini verticali della barra prenotazione */
.booking {
  position: absolute;
  cursor: move;
  border-radius: 0.7rem;
  box-shadow: 0 12px 20px rgba(36, 49, 66, 0.16);
  border: 1px solid; /* Bordo più sottile */
  transition: all 0.1s;
  top: 3px !important;    /* Margine superiore minimo */
  bottom: 3px !important; /* Margine inferiore minimo */
}

.booking-conflict {
  border-color: var(--planner-danger) !important;
  box-shadow: 0 0 0 4px rgba(220, 77, 77, 0.22);
}


/* Padding ridotto per la prenotazione */
.booking-content {
  padding: 2px 8px; /* Padding minimo per far stare il nome al centro */
  color: inherit;
  font-weight: 500;
  font-size: 0.8rem; /* Font leggermente ridotto */
  height: 100%;
  display: flex;
  align-items: center;
  gap: 0.45rem;
  overflow: hidden;
}

.booking-guest {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.booking-status-badge {
  margin-left: auto;
  font-size: 0.62rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.02em;
  padding: 0.15rem 0.38rem;
  border-radius: 999px;
  white-space: nowrap;
}

.booking-status-badge-pending {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 1.25rem;
  height: 1.25rem;
  padding: 0;
  background: #eef0f2;
  color: #c96b6b;
  border: 1px solid #d9dde2;
}

.booking-form-fieldset {
  border: 0;
  margin: 0;
  padding: 0;
  min-inline-size: 0;
}

.booking-duration {
  font-size: 0.75rem;
  opacity: 0.9;
}

.resize-handle {
  position: absolute;
  top: 0;
  bottom: 0;
  width: 8px;
  cursor: ew-resize;
}

.resize-handle:hover {
  background: rgba(0, 0, 0, 0.2);
}

.resize-left {
  left: 0;
  border-radius: 0.5rem 0 0 0.5rem;
}

.resize-right {
  right: 0;
  border-radius: 0 0.5rem 0.5rem 0;
}

@media (max-width: 768px) {
  .header {
    flex-direction: column;
    align-items: stretch;
  }

  .header-controls {
    flex-direction: column;
  }

  .date-navigation {
    justify-content: center;
  }
}

.today-line {
  position: absolute;
  width: 2px;
  background-color: var(--planner-danger);
  pointer-events: none; /* Importante: non deve bloccare il mouse */
}

.today-indicator {
  position: absolute;
  top: -22px;
  left: -15px;
  background: #ef4444;
  color: white;
  font-size: 10px;
  padding: 2px 6px;
  border-radius: 4px;
  font-weight: bold;
}

.mouse-tooltip {
  top: -40px; /* Avvicinato alla riga */
  padding: 3px 10px;
  font-size: 10px;
  position: absolute;
  left: 50%;
  transform: translateX(-50%);
  background: #243142;
  color: white;
  border-radius: 6px;
  white-space: nowrap;
  box-shadow: 0 10px 15px -3px rgba(0, 0, 0, 0.3);
  display: flex;
  flex-direction: column;
  align-items: center;
  z-index: 100;
  pointer-events: none;
}

.mouse-tooltip::after {
  content: "";
  position: absolute;
  top: 100%;
  left: 50%;
  margin-left: -5px;
  border-width: 5px;
  border-style: solid;
  border-color: #1e293b transparent transparent transparent;
}

.tooltip-date {
  font-weight: bold;
  text-transform: capitalize;
}

.tooltip-room {
  opacity: 0.8;
  font-size: 9px;
}

/* Stile per la riga evidenziata al passaggio del mouse */
.room-row:hover {
  background-color: rgba(29, 140, 242, 0.04);
}
.vertical-column-highlight {
  pointer-events: none;
  background-color: rgba(29, 140, 242, 0.05);
}

/* Opzionale: illumina leggermente l'header del giorno corrispondente */
.date-cell.highlighted {
  background-color: rgba(29, 140, 242, 0.08);
  color: var(--planner-primary);
}
.modal-overlay {
  position: fixed;
  top: 0; left: 0; width: 100%; height: 100%;
  background: rgba(36, 49, 66, 0.24);
  backdrop-filter: blur(4px);
  display: flex;
  justify-content: center;
  align-items: center;
  z-index: 2000;
}


.modal-content.cancellation-dialog {
  width: min(460px, calc(100vw - 32px));
  margin: auto;
  overscroll-behavior: contain;
}

.cancellation-dialog:not([open]) {
  display: none;
}

.cancellation-dialog::backdrop {
  background: rgba(36, 49, 66, 0.24);
  backdrop-filter: blur(4px);
  overflow: hidden;
  overscroll-behavior: contain;
}

.cancellation-dialog .cancel-dialog-body {
  padding: 18px 24px;
}

.cancellation-dialog textarea {
  width: 100%;
}

.booking-action-menu {
  position: fixed;
  z-index: 2200;
  width: min(580px, calc(100vw - 16px));
  max-height: calc(100dvh - 16px);
  overflow-y: auto;
  background: white;
  border: 1px solid var(--planner-border);
  border-radius: 22px;
  box-shadow: var(--planner-shadow-lg);
  padding: 24px;
  outline: none;
}

.booking-popup-header {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  margin-bottom: 24px;
}

.booking-popup-header h3 {
  margin: 0 0 6px;
  color: var(--planner-text);
  font-size: 1.2rem;
  overflow-wrap: anywhere;
}

.booking-popup-header .close-btn {
  margin-left: auto;
  flex-shrink: 0;
}

.booking-popup-status-dot {
  width: 12px;
  height: 12px;
  margin-top: 6px;
  border-radius: 4px;
  flex-shrink: 0;
}

.booking-popup-status,
.booking-popup-details dt {
  color: var(--planner-text-soft);
  font-size: 0.85rem;
}

.booking-popup-body {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 180px;
  gap: 24px;
}

.booking-popup-details {
  display: flex;
  flex-direction: column;
  gap: 20px;
  margin: 0;
}

.booking-popup-info {
  position: relative;
  padding-left: 36px;
}

.booking-popup-icon {
  position: absolute;
  top: 3px;
  left: 0;
  width: 22px;
  height: 22px;
  fill: none;
  stroke: #a8b5c7;
  stroke-width: 1.5;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.booking-popup-details dd {
  margin: 5px 0;
  color: var(--planner-text);
  font-weight: 600;
  overflow-wrap: anywhere;
}

.booking-popup-notes dd {
  white-space: pre-wrap;
  font-weight: 400;
  font-size: 0.9rem;
  line-height: 1.5;
}

.booking-popup-dates {
  display: flex;
  flex-wrap: wrap;
  gap: 24px;
}

.booking-popup-total {
  border-top: 1px solid var(--planner-border);
  padding-top: 16px;
}

.booking-popup-total .booking-popup-icon {
  top: 19px;
}

.booking-popup-total dd {
  font-size: 1.2rem;
}

.booking-popup-actions {
  display: flex;
  flex-direction: column;
  gap: 4px;
  border-left: 1px solid var(--planner-border);
  padding-left: 16px;
}

@media (max-width: 560px) {
  .booking-action-menu {
    padding: 18px;
  }

  .booking-popup-body {
    grid-template-columns: minmax(0, 1fr);
    gap: 18px;
  }

  .booking-popup-actions {
    border-left: none;
    border-top: 1px solid var(--planner-border);
    padding: 16px 0 0;
  }
}

.booking-action-item {
  background: transparent;
  border: none;
  border-radius: 8px;
  padding: 10px 12px;
  text-align: left;
  color: var(--planner-text);
  cursor: pointer;
  font-size: 0.95rem;
  font-weight: 500;
}

.booking-action-item:hover {
  background: var(--planner-muted-surface);
}

.booking-action-item--danger {
  color: var(--planner-danger);
}

.booking-action-item--danger:hover {
  background: #fef2f2;
}

.guest-registration-dialog {
  width: min(1080px, 94vw);
  height: min(760px, 92vh);
  display: grid;
  grid-template-columns: 260px minmax(0, 1fr);
  overflow: hidden;
  background: white;
  border: 1px solid var(--planner-border);
  border-radius: 28px;
  box-shadow: var(--planner-shadow-lg);
}

.guest-registration-sidebar {
  padding: 20px 14px;
  overflow-y: auto;
  background: var(--planner-muted-surface);
  border-right: 1px solid var(--planner-border);
}

.guest-registration-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 0 6px 14px;
}

.guest-registration-heading h3 {
  margin: 0;
}

.guest-add-button {
  width: 36px;
  height: 36px;
  border: 0;
  border-radius: 12px;
  background: var(--planner-primary);
  color: white;
  cursor: pointer;
  font-size: 1.4rem;
}

.guest-registration-item {
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-bottom: 6px;
  padding: 12px;
  border: 1px solid transparent;
  border-radius: 14px;
  background: transparent;
  color: var(--planner-text);
  cursor: pointer;
  text-align: left;
}

.guest-registration-item span,
.guest-registration-empty {
  color: var(--planner-text-soft);
  font-size: 0.8rem;
}

.guest-registration-item:hover,
.guest-registration-item.active {
  border-color: var(--planner-border);
  background: white;
}

.guest-registration-form {
  min-width: 0;
  min-height: 0;
}

@media (max-width: 720px) {
  .guest-registration-dialog {
    grid-template-columns: 1fr;
    grid-template-rows: auto minmax(0, 1fr);
  }

  .guest-registration-sidebar {
    max-height: 180px;
    border-right: 0;
    border-bottom: 1px solid var(--planner-border);
  }
}

/* Modale servizi */
.modal-card {
  background: rgba(255, 255, 255, 0.86);
  width: 90%;
  max-width: 480px;
  border-radius: 24px;
  padding: 24px;
  box-shadow: var(--planner-shadow-lg);
  border: 1px solid var(--planner-border);
}
.modal-header-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 0.75rem;
  padding-bottom: 0.65rem;
  border-bottom: 1px solid var(--planner-border);
}
.modal-title { margin: 0; font-size: 1.1rem; font-weight: 800; color: var(--planner-text); }
.modal-sub { font-size: 0.85rem; color: var(--planner-text-soft); margin: 0 0 0.75rem; }
.form-row-inline { display: flex; gap: 1rem; margin-bottom: 1rem; }
.form-row-inline .form-section { min-width: 0; }
.form-row-inline input { width: 100%; }
.add-service-note textarea { width: 100%; min-height: 0; }
.modal-footer-row { display: flex; justify-content: flex-end; gap: 0.75rem; margin-top: 1.25rem; }
.btn-save { background: linear-gradient(180deg, var(--planner-primary), var(--planner-primary-strong)); color: white; border: none; padding: 0.5rem 1.1rem; border-radius: 12px; cursor: pointer; font-weight: 700; font-size: 0.875rem; box-shadow: 0 18px 28px rgba(29, 140, 242, 0.18); }
.btn-save:disabled { opacity: 0.6; cursor: not-allowed; }
.btn-cancel { background: rgba(255, 255, 255, 0.88); color: var(--planner-text); border: 1px solid var(--planner-border); padding: 0.5rem 1.1rem; border-radius: 12px; cursor: pointer; font-size: 0.875rem; }

.existing-services {
  background: var(--planner-muted-surface);
  border: 1px solid var(--planner-border);
  border-radius: 16px;
  padding: 10px 12px;
  margin-bottom: 1rem;
  max-height: 180px;
  overflow-y: auto;
}
.existing-services-title {
  font-size: 0.72rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.4px;
  color: var(--planner-text-soft);
  margin-bottom: 6px;
}
.existing-service-row {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  padding: 5px 0;
  border-bottom: 1px solid #e2e8f0;
  font-size: 0.85rem;
  gap: 8px;
}
.existing-service-row:last-child { border-bottom: none; }
.existing-service-info { display: flex; flex-direction: column; gap: 1px; }
.existing-service-name { font-weight: 700; color: var(--planner-text); }
.existing-service-note { color: var(--planner-text-soft); font-size: 0.78rem; font-style: italic; }
.existing-service-date { color: #94a3b8; font-size: 0.72rem; }
.service-return-status { color: #b45309; font-size: 0.72rem; font-weight: 700; }
.service-return-status--done { color: #15803d; }
.reservation-audit { display: flex; flex-direction: column; gap: 6px; color: var(--planner-text-soft); font-size: 0.82rem; }
.reservation-history { border-bottom: 1px solid var(--planner-border); margin-bottom: 18px; padding-bottom: 12px; }
.reservation-history-toggle {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  border: 0;
  background: transparent;
  color: var(--planner-primary);
  font-weight: 700;
  cursor: pointer;
  padding: 8px 0;
  text-align: left;
}
.reservation-history-list { display: flex; flex-direction: column; gap: 6px; padding-top: 4px; }
.reservation-history-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  border: 1px solid var(--planner-border);
  border-radius: 8px;
  background: var(--planner-surface);
  color: var(--planner-text);
  cursor: pointer;
  padding: 9px 12px;
  text-align: left;
}
.reservation-history-row:hover,
.reservation-history-row.is-selected { border-color: var(--planner-primary); background: rgba(59, 130, 246, 0.08); }
.reservation-history-empty { color: var(--planner-text-soft); font-size: 0.82rem; padding: 8px 0; }
.existing-service-price { font-weight: 700; color: var(--planner-text); white-space: nowrap; flex-shrink: 0; }
.existing-service-actions { display: flex; align-items: center; gap: 10px; }
.service-return {
  border: 1px solid rgba(22, 163, 74, 0.22);
  border-radius: 8px;
  background: rgba(22, 163, 74, 0.08);
  color: #15803d;
  cursor: pointer;
  font: inherit;
  font-size: 0.75rem;
  font-weight: 700;
  padding: 6px 9px;
}
.service-return:disabled { cursor: wait; opacity: 0.5; }
.service-remove {
  width: 30px;
  height: 30px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: var(--planner-danger);
  cursor: pointer;
  padding: 5px;
}
.service-remove:hover { background: rgba(220, 77, 77, 0.1); }
.service-remove img { width: 20px; height: 20px; display: block; }
.add-service-form { margin-top: 0.25rem; }
.add-service-form-title {
  font-size: 0.72rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.4px;
  color: var(--planner-text-soft);
  margin-bottom: 8px;
}
.reservation-services-section { margin-top: 1rem; }
.reservation-services-header { display: flex; align-items: center; justify-content: space-between; }
.reservation-services-header .section-title { margin-bottom: 0; }
.reservation-services-list { margin: 0.75rem 0 0; }
.text-action {
  border: 0;
  background: transparent;
  color: var(--planner-primary);
  cursor: pointer;
  font: inherit;
  font-weight: 700;
  padding: 0;
}
.text-action:hover { text-decoration: underline; }
.reservation-cancel-action {
  display: flex;
  justify-content: flex-start;
  padding: 18px 4px 0;
}
.text-action-danger { color: var(--planner-danger); }

.modal-content {
  background: rgba(255, 255, 255, 0.9);
  width: 90%;
  max-width: 980px;
  border-radius: 28px;
  padding: 24px;
  box-shadow: var(--planner-shadow-lg);
  border: 1px solid var(--planner-border);
  max-height: 90vh;
  overflow-y: auto;
}

.dialog-layout {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px;
}

.dialog-section {
  border: 1px solid var(--planner-border);
  border-radius: 18px;
  padding: 14px;
  background: var(--planner-muted-surface);
}

.dialog-section-full {
  grid-column: 1 / -1;
}

.section-title {
  margin: 0 0 10px 0;
  font-size: 0.95rem;
  font-weight: 800;
  color: var(--planner-text);
}

.modal-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 20px;
  border-bottom: 1px solid var(--planner-border);
  padding-bottom: 10px;
}

.close-btn {
  width: 36px;
  height: 36px;
  padding: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  flex: 0 0 auto;
  border: 1px solid var(--planner-border);
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.72);
  color: var(--planner-text-soft);
  cursor: pointer;
  transition: background-color 0.16s ease, border-color 0.16s ease, color 0.16s ease, transform 0.16s ease;
}

.close-btn svg {
  width: 18px;
  height: 18px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.8;
  stroke-linecap: round;
}

.close-btn:hover {
  border-color: var(--planner-border-strong);
  background: var(--planner-muted-surface);
  color: var(--planner-text);
  transform: translateY(-1px);
}

.close-btn:focus-visible {
  outline: 3px solid rgba(29, 140, 242, 0.18);
  outline-offset: 2px;
}

.form-row {
  display: flex;
  gap: 15px;
  margin-bottom: 15px;
}

.form-section {
  flex: 1;
  display: flex;
  flex-direction: column;
  margin-bottom: 12px;
}

.form-section label {
  font-size: 12px;
  font-weight: 700;
  color: var(--planner-text-soft);
  margin-bottom: 5px;
  text-transform: uppercase;
}

.form-section input, .form-section select, .form-section textarea {
  padding: 12px 14px;
  border: 1px solid var(--planner-border-strong);
  border-radius: 14px;
  font-size: 14px;
  background: rgba(255, 255, 255, 0.9);
}

.form-section textarea {
  resize: vertical;
  min-height: 84px;
}

.deposit-entry-grid {
  display: grid;
  grid-template-columns: 1.1fr 1fr 1fr auto;
  gap: 10px;
  align-items: end;
}

.deposit-add-wrap {
  display: flex;
  justify-content: flex-end;
}

.deposit-summary {
  margin-top: 8px;
  margin-bottom: 8px;
  color: var(--planner-text);
  font-size: 0.92rem;
}

.deposit-empty {
  padding: 10px;
  border: 1px dashed var(--planner-border-strong);
  border-radius: 14px;
  color: var(--planner-text-soft);
  font-size: 0.9rem;
}

.deposit-list {
  max-height: 150px;
  overflow-y: auto;
  border: 1px solid var(--planner-border);
  border-radius: 16px;
  background: rgba(255, 255, 255, 0.88);
}

.deposit-item {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  border-bottom: 1px solid #f1f5f9;
}

.deposit-item:last-child {
  border-bottom: none;
}

.deposit-meta {
  display: flex;
  gap: 10px;
  align-items: center;
  color: var(--planner-text);
  font-size: 0.88rem;
}

.deposit-actions {
  display: flex;
  align-items: center;
  gap: 6px;
}

.deposit-document-link {
  border: 0;
  background: transparent;
  color: #2563eb;
  cursor: pointer;
  font-size: 0.82rem;
  text-decoration: underline;
}

.deposit-print {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  border: 1px solid currentColor;
  border-radius: 10px;
  background: #ffffff;
  cursor: pointer;
  font-size: 16px;
  line-height: 1;
}

.deposit-print svg {
  width: 17px;
  height: 17px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.8;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.deposit-print-fiscal {
  color: #dc2626;
  background: #fef2f2;
}

.deposit-print-proforma {
  color: #0284c7;
  background: #f0f9ff;
}

.deposit-print:disabled {
  cursor: wait;
  opacity: 0.5;
}

.deposit-remove {
  border: 1px solid rgba(220, 77, 77, 0.2);
  color: #b91c1c;
  background: rgba(220, 77, 77, 0.08);
  border-radius: 10px;
  padding: 6px 10px;
  cursor: pointer;
  font-size: 0.82rem;
}

.deposit-remove:hover {
  background: #fee2e2;
}

@media (max-width: 980px) {
  .dialog-layout {
    grid-template-columns: 1fr;
  }

  .deposit-entry-grid {
    grid-template-columns: 1fr;
  }

  .deposit-add-wrap {
    justify-content: flex-start;
  }
}

.modal-footer {
  display: flex;
  justify-content: flex-end;
  align-items: center;
  flex-wrap: wrap;
  gap: 12px;
  margin-top: 20px;
  padding-top: 12px;
  border-top: 1px solid var(--planner-border);
}

.modal-footer .btn {
  margin-top: 0;
}

.btn-save { background: linear-gradient(180deg, var(--planner-primary), var(--planner-primary-strong)); color: white; border: none; padding: 10px 20px; border-radius: 14px; cursor: pointer; font-weight: 700; box-shadow: 0 18px 28px rgba(29, 140, 242, 0.18); }
.btn-cancel { background: rgba(255, 255, 255, 0.88); color: var(--planner-text); border: 1px solid var(--planner-border); padding: 10px 20px; border-radius: 14px; cursor: pointer; }

/* Animazione */
.fade-enter-active, .fade-leave-active { transition: opacity 0.3s; }
.fade-enter-from, .fade-leave-to { opacity: 0; }

.quote-summary {
  margin-top: 20px;
  padding: 16px;
  background: rgba(248, 250, 252, 0.86);
  border-radius: 18px;
  border: 1px solid rgba(148, 163, 184, 0.18);
}

.quote-scroll {
  max-height: 120px;
  overflow-y: auto;
  margin: 10px 0;
  border-bottom: 1px solid rgba(148, 163, 184, 0.18);
}

.quote-row {
  display: flex;
  justify-content: space-between;
  font-size: 0.85rem;
  padding: 4px 0;
  color: var(--planner-text-soft);
}

.quote-total {
  display: flex;
  justify-content: space-between;
  font-weight: 800;
  font-size: 1.1rem;
  color: var(--planner-text);
  padding-top: 10px;
}

.quote-summary h4 {
  margin: 0;
  font-size: 0.9rem;
  color: var(--planner-text-soft);
  text-transform: uppercase;
  letter-spacing: 0.08em;
}

/* Radio Buttons come Card */
.board-radio-group {
  display: flex;
  gap: 10px;
  margin-top: 5px;
}

.board-radio-card {
  flex: 1;
  padding: 12px;
  border: 1px solid rgba(148, 163, 184, 0.18);
  border-radius: 16px;
  text-align: center;
  cursor: pointer;
  transition: all 0.2s;
  background: rgba(255, 255, 255, 0.9);
  color: var(--planner-text-soft);
  font-weight: 700;
}

.board-radio-card.is-selected {
  background: linear-gradient(180deg, var(--planner-primary), var(--planner-primary-strong));
  color: white;
  border-color: rgba(29, 140, 242, 0.28);
  font-weight: 800;
  box-shadow: 0 18px 28px rgba(29, 140, 242, 0.2);
}

.hidden-radio {
  display: none;
}

.final-price-display {
  font-size: 1.3rem;
  font-weight: 800;
  color: var(--planner-text);
}

.checkbox-label {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 0.9rem;
  cursor: pointer;
  margin-top: 10px;
  color: var(--planner-text-soft);
}

.quote-preview {
  margin-top: 15px;
  background: rgba(248, 250, 252, 0.88);
  border-radius: 16px;
  padding: 12px;
  border: 1px solid rgba(148, 163, 184, 0.18);
}
.quote-list { max-height: 100px; overflow-y: auto; margin: 8px 0; }
.quote-item {
  display: flex;
  justify-content: space-between;
  font-size: 0.8rem;
  padding: 4px 0;
  border-bottom: 1px solid rgba(148, 163, 184, 0.12);
}
.quote-footer {
  display: flex;
  justify-content: space-between;
  font-weight: 800;
  font-size: 1rem;
  padding-top: 8px;
  border-top: 2px solid rgba(148, 163, 184, 0.2);
  color: var(--planner-text);
}
.manual-toggle {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 12px;
  background: rgba(248, 250, 252, 0.88);
  border-radius: 14px;
  font-size: 0.85rem;
  cursor: pointer;
  color: var(--planner-text-soft);
  border: 1px solid rgba(148, 163, 184, 0.16);
}

.manual-input {
  border: 2px solid rgba(29, 140, 242, 0.48) !important;
  background: rgba(231, 242, 255, 0.92);
  font-weight: 800;
  font-size: 1.1rem;
}

.quote-container {
  margin-top: 15px;
  background: rgba(241, 245, 249, 0.9);
  border-radius: 16px;
  padding: 12px;
  border: 1px solid rgba(148, 163, 184, 0.16);
}

.quote-item {
  display: flex;
  justify-content: space-between;
  font-size: 0.75rem;
  color: var(--planner-text-soft);
  border-bottom: 1px solid rgba(148, 163, 184, 0.16);
  padding: 4px 0;
}

.original-price {
  text-decoration: line-through;
  color: #94a3b8;
  font-size: 0.8rem;
}

.final-price {
  font-weight: 800;
  font-size: 1.2rem;
  color: var(--planner-text);
}

.animate-fade {
  animation: fadeIn 0.3s ease;
}

@keyframes fadeIn {
  from { opacity: 0; transform: translateY(-5px); }
  to { opacity: 1; transform: translateY(0); }
}

.person-pricing {
  margin-top: 14px;
  border: 1px solid var(--planner-border);
  border-radius: 16px;
  overflow: hidden;
  background: white;
}

.person-pricing-open {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  margin-top: 14px;
  padding: 8px 12px;
  border: 1px solid rgba(29, 140, 242, 0.28);
  border-radius: 10px;
  background: rgba(29, 140, 242, 0.07);
  color: var(--planner-primary-strong);
  cursor: pointer;
  font-weight: 650;
}

.person-pricing-open:hover {
  border-color: var(--planner-primary);
  background: rgba(29, 140, 242, 0.13);
}

.person-pricing-open small {
  padding-left: 8px;
  border-left: 1px solid rgba(29, 140, 242, 0.24);
  color: var(--planner-text-soft);
  font-size: 0.72rem;
  font-weight: 500;
}

.person-pricing-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 14px;
  background: var(--planner-muted-surface);
  color: var(--planner-text-soft);
  font-size: 0.82rem;
}

.person-pricing-scroll {
  overflow-x: auto;
}

.person-pricing-heading-actions {
  display: flex;
  gap: 8px;
}

.person-pricing-table {
  width: 100%;
  min-width: 760px;
  border-collapse: separate;
  border-spacing: 0;
}

.person-pricing-table th,
.person-pricing-table td {
  min-width: 126px;
  padding: 10px;
  border-right: 1px solid var(--planner-border);
  border-bottom: 1px solid var(--planner-border);
  text-align: center;
  vertical-align: top;
}

.person-pricing-table th:first-child {
  position: sticky;
  left: 0;
  z-index: 2;
  min-width: 150px;
  background: white;
  text-align: left;
}

.person-pricing-table thead th {
  position: sticky;
  top: 0;
  z-index: 1;
  background: var(--planner-muted-surface);
  font-size: 0.78rem;
}

.person-pricing-table thead th:first-child {
  z-index: 3;
  background: var(--planner-muted-surface);
}

.person-pricing-table td.has-override {
  background: #fffbeb;
}

.person-pricing-table input {
  width: 100%;
  min-width: 90px;
  text-align: right;
}

.person-pricing-table small {
  display: block;
  margin-top: 4px;
  color: var(--planner-text-soft);
  font-size: 0.68rem;
}

.person-pricing-row-action {
  display: block;
  margin-top: 6px;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--planner-primary);
  cursor: pointer;
  font-size: 0.7rem;
}

.person-pricing-cell-actions {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 5px;
  margin-top: 6px;
}

.person-pricing-cell-actions button {
  width: 100%;
  min-width: 0;
  padding: 4px 3px;
  border: 1px solid rgba(29, 140, 242, 0.28);
  border-radius: 7px;
  background: rgba(29, 140, 242, 0.07);
  color: var(--planner-primary-strong);
  box-shadow: 0 1px 2px rgba(15, 23, 42, 0.06);
  cursor: pointer;
  font-weight: 650;
  font-size: 0.68rem;
  line-height: 1;
  white-space: nowrap;
  transition: background 0.15s ease, border-color 0.15s ease, transform 0.15s ease;
}

.person-pricing-cell-actions button:hover {
  border-color: var(--planner-primary);
  background: rgba(29, 140, 242, 0.14);
}

.person-pricing-cell-actions button:active {
  transform: translateY(1px);
}

.person-pricing-cell-actions button:focus-visible {
  outline: 2px solid rgba(29, 140, 242, 0.35);
  outline-offset: 2px;
}

/* Contenitore principale del preventivo */
.quote-box {
  margin-top: 20px;
  background: rgba(248, 250, 252, 0.88);
  border-radius: 20px;
  border: 1px solid rgba(148, 163, 184, 0.18);
  overflow: hidden;
  transition: all 0.3s ease;
}

/* Area scrollabile con l'elenco delle notti */
.quote-details {
  max-height: 150px;
  overflow-y: auto;
  padding: 12px;
  background: rgba(255, 255, 255, 0.94);
  margin: 10px;
  border-radius: 14px;
  border: 1px solid rgba(148, 163, 184, 0.14);
}

/* Singola riga del giorno */
.quote-line {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 6px 0;
  border-bottom: 1px solid rgba(148, 163, 184, 0.12);
  font-size: 0.85rem;
  color: var(--planner-text-soft);
}

.quote-line:last-child {
  border-bottom: none;
}

.quote-line span:first-child {
  font-family: monospace; /* Rende le date più allineate */
}

/* Footer con il calcolo finale */
.quote-summary-footer {
  padding: 15px;
  background: rgba(241, 245, 249, 0.92);
  border-top: 1px solid rgba(148, 163, 184, 0.16);
  display: flex;
  flex-direction: column;
  align-items: flex-end;
}

/* Prezzo finale grande */
.final-price-display {
  font-size: 1.4rem;
  font-weight: 800;
  color: var(--planner-text);
}

</style>
