/**
 * Selling tickets on NFlightz itself (booking form + Paystack). Off for now: every flight
 * sends people to the airline's own website. While this is false the search never offers
 * our booking flow, the booking/payment pages redirect to search, and the APIs refuse.
 */
export const ON_SITE_BOOKING: boolean = false;
export const BOOKING_OFF_MESSAGE = "You can't book on NFlightz at the moment. Please book on the airline's website.";
