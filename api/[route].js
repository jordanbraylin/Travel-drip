import duffelBooking from '../server/api/duffel-booking.js';
import duffelReturn from '../server/api/duffel-return.js';
import concierge from '../server/api/concierge.js';
import flightAvailability from '../server/api/flight-availability.js';
import travelOptions from '../server/api/travel-options.js';
import eventStudio from '../server/api/event-studio.js';
import eventDesignAi from '../server/api/event-design-ai.js';
import clientEvents from '../server/api/client-events.js';
import dreamTrips from '../server/api/dream-trips.js';
import locationSuggestions from '../server/api/location-suggestions.js';
import destinationGallery from '../server/api/destination-gallery.js';
import searchMaintenance from '../server/api/search-maintenance.js';
import transportComparisons from '../server/api/transport-comparisons.js';
import adminStatus from "../server/api/admin-status.js";
import authLogin from "../server/api/auth-login.js";
import aiInvitation from "../server/api/ai-invitation.js";
import aiPlanner from "../server/api/ai-planner.js";
import audit from "../server/api/audit.js";
import chat from "../server/api/chat.js";
import contacts from "../server/api/contacts.js";
import photoFeed from "../server/api/photo-feed.js";
import friends from "../server/api/friends.js";
import destinationDiscovery from "../server/api/destination-discovery.js";
import config from "../server/api/config.js";
import corporateBookings from "../server/api/corporate-bookings.js";
import events from "../server/api/events.js";
import explore from "../server/api/explore.js";
import flightTracking from "../server/api/flight-tracking.js";
import ghlSync from "../server/api/ghl-sync.js";
import guestAccess from "../server/api/guest-access.js";
import health from "../server/api/health.js";
import hotelAvailability from "../server/api/hotel-availability.js";
import invitations from "../server/api/invitations.js";
import notify from "../server/api/notify.js";
import ownershipTransfer from "../server/api/ownership-transfer.js";
import rsvp from "../server/api/rsvp.js";
import schedule from "../server/api/schedule.js";
import subscribe from "../server/api/subscribe.js";
import travelSearch from "../server/api/travel-search.js";
import tripTravel from "../server/api/trip-travel.js";
import trips from "../server/api/trips.js";
import walletReminders from "../server/api/wallet-reminders.js";
import wallet from "../server/api/wallet.js";
import weather from "../server/api/weather.js";
import { applySecurityHeaders } from "../server/api/_security.js";

const routes = Object.freeze({
  concierge,
  "duffel-booking":duffelBooking,
  "duffel-return":duffelReturn,
  "flight-availability":flightAvailability,
  "travel-options":travelOptions,
  "event-studio":eventStudio,
  "event-design-ai":eventDesignAi,
  "client-events":clientEvents,
  "dream-trips":dreamTrips,
  "location-suggestions":locationSuggestions,
  "destination-gallery":destinationGallery,
  "admin-status": adminStatus,
  "auth-login": authLogin,
  "ai-invitation": aiInvitation,
  "ai-planner": aiPlanner,
  audit,
  chat,
  contacts,
  "photo-feed": photoFeed,
  friends,
  "destination-discovery":destinationDiscovery,
  config,
  "corporate-bookings": corporateBookings,
  events,
  explore,
  "flight-tracking": flightTracking,
  "ghl-sync": ghlSync,
  "guest-access": guestAccess,
  health,
  "hotel-availability": hotelAvailability,
  invitations,
  notify,
  "ownership-transfer": ownershipTransfer,
  rsvp,
  schedule,
  subscribe,
  "travel-search": travelSearch,
  "trip-travel": tripTravel,
  "transport-comparisons": transportComparisons,
  "search-maintenance": searchMaintenance,
  trips,
  "wallet-reminders": walletReminders,
  wallet,
  weather,
});

export default async function handler(request, response) {
  const routeParam = request.query?.route;
  const route = Array.isArray(routeParam) ? routeParam[0] : routeParam;
  const routeHandler = routes[route];

  if (!routeHandler) {
    applySecurityHeaders(response);
    response.status(404).json({ error: "API route not found" });
    return;
  }

  await routeHandler(request, response);
}
