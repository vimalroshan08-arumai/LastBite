export function shouldLoadReservationDetails(reservationId, loadedReservationId) {
  return Boolean(reservationId) && reservationId !== loadedReservationId
}
