import {duffelConfig,searchDuffelHotels,duffelSearchUser} from './_duffel.js';
import {amadeusEnvironment,amadeusToken as getAmadeusToken,amadeusGet} from './_amadeus.js';
import {takeSearchSlot} from './_search-store.js';
import {
  applySecurityHeaders,
  getRequestBody,
  methodNotAllowed,
  sanitizeText
} from "./_security.js";


function isoDate(value, fallback = "") {
  const text = sanitizeText(value, fallback, 20);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return fallback;
  const date = new Date(`${text}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === text ? text : fallback;
}

function cleanCityCode(value) {
  return sanitizeText(value, "", 3).toUpperCase().replace(/[^A-Z]/g, "").slice(0, 3);
}

function cleanHotelId(value) {
  return sanitizeText(value, "", 24).toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 24);
}

function cleanAdults(value) {
  const adults = Math.round(Number(value || 1));
  return String(Math.min(Math.max(adults, 1), 9));
}

export function mapOffer(item, cityCode, checkInDate, checkOutDate, mode) {
  const hotel = item.hotel || {};
  const offer = Array.isArray(item.offers) ? item.offers[0] : null;
  if (!offer || !/^\d+(\.\d+)?$/.test(offer.price?.total||"") || !/^[A-Z]{3}$/.test(offer.price?.currency||"")) return null;
  const cancellation = offer.policies?.cancellations?.[0];
  const address = hotel.address?.lines?.join(", ") || hotel.cityCode || cityCode;
  return {
    id: offer.id,
    hotelId: hotel.hotelId,
    kind: "hotel",
    mode,
    bookingAvailable: false,
    title: hotel.name || "Hotel stay",
    location: address,
    cityCode,
    checkInDate,
    checkOutDate,
    room: offer.room?.description?.text || offer.room?.typeEstimated?.category || "Room details available",
    board: offer.boardType || "Room only",
    price: offer.price?.total || "Price unavailable",
    currency: offer.price?.currency || "USD",
    cancellation: cancellation?.description?.text || (cancellation ? "Cancellation policy available" : "Policy available from provider"),
    lastUpdated: new Date().toISOString(),
    live: mode === "production",
    estimated: false,
    source: "amadeus_hotel_search",
    sourceLabel: mode === "test" ? "Amadeus test rooms — not bookable live inventory" : "Amadeus hotel availability",
    providerUrl: "https://developers.amadeus.com/"
  };
}

export default async function handler(request, response) {
  applySecurityHeaders(response);
  if (request.method !== "POST") {
    methodNotAllowed(response, "POST");
    return;
  }

  if (!await takeSearchSlot(request,response,'hotel-availability',12)) return;

  const body = getRequestBody(request);
  const cityCode = cleanCityCode(body.cityCode || body.destination);
  const checkInDate = isoDate(body.checkInDate);
  const checkOutDate = isoDate(body.checkOutDate);
  const adults = cleanAdults(body.adults);
  const hotelId = cleanHotelId(body.hotelId);
  const currency=body.currency||"USD";if(!["USD","EUR","GBP","CAD","AUD","JPY"].includes(currency))return response.status(400).json({error:"Choose a supported currency.",code:"invalid_currency"});
  if(body.adults!==undefined&&(!Number.isInteger(Number(body.adults))||Number(body.adults)<1||Number(body.adults)>9))return response.status(400).json({error:"Choose 1–9 adult travelers.",code:"invalid_adults"});
  const clientId = String(process.env.AMADEUS_CLIENT_ID || "").trim();
  const clientSecret = String(process.env.AMADEUS_CLIENT_SECRET || "").trim();
  const baseUrl = String(process.env.AMADEUS_API_BASE_URL || "https://test.api.amadeus.com").trim().replace(/\/$/, "");

  const latitude=Number(body.latitude),longitude=Number(body.longitude),hasCoordinates=typeof body.latitude==='number'&&typeof body.longitude==='number'&&Number.isFinite(latitude)&&Number.isFinite(longitude)&&Math.abs(latitude)<=90&&Math.abs(longitude)<=180;
  if (!/^[A-Z]{3}$/.test(cityCode) && !hasCoordinates) {
    response.status(400).json({ error: "Enter a three-letter IATA city code such as TYO or MIA.", code: "invalid_city_code" });
    return;
  }
  if (!checkInDate || !checkOutDate) {
    response.status(400).json({ error: "Enter valid check-in and check-out dates.", code: "invalid_dates" });
    return;
  }
  if (checkInDate < new Date().toISOString().slice(0, 10)) {
    response.status(400).json({ error: "Check-in cannot be in the past.", code: "past_check_in" });
    return;
  }
  if (checkInDate >= checkOutDate) {
    response.status(400).json({ error: "Check-out must be after check-in.", code: "invalid_date_range" });
    return;
  }
  if(duffelConfig().staysEnabled){const user=await duffelSearchUser(request,response);if(!user)return;try{return response.status(200).json(await searchDuffelHotels({latitude:hasCoordinates?latitude:null,longitude:hasCoordinates?longitude:null,checkInDate,checkOutDate,adults:Number(adults)},user.id));}catch(error){return response.status(error.status||502).json({error:error.message,code:error.code||'provider_unavailable',provider:'duffel'});}}
  if (!clientId || !clientSecret) {
    response.status(503).json({
      error: duffelConfig().configured ? "Hotel search is awaiting provider account access." : "Live hotel availability is not configured.",
      code: "provider_not_configured",
      provider: duffelConfig().configured ? "duffel" : "amadeus"
    });
    return;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10_000);
  try {
    const mode = amadeusEnvironment(baseUrl);
    const token = await getAmadeusToken(baseUrl, clientId, clientSecret, controller.signal);
    let hotelIds = hotelId ? [hotelId] : [];
    if (!hotelIds.length) {
      const hotelList = await amadeusGet(
        baseUrl,
        token,
        hasCoordinates ? `/v1/reference-data/locations/hotels/by-geocode?latitude=${latitude}&longitude=${longitude}&radius=20&radiusUnit=KM&hotelSource=ALL` : `/v1/reference-data/locations/hotels/by-city?cityCode=${encodeURIComponent(cityCode)}&radius=20&radiusUnit=KM&hotelSource=ALL`,
        controller.signal
      );
      hotelIds = (hotelList.data || []).map((hotel) => hotel.hotelId).filter(Boolean).slice(0, 5);
    }
    if (!hotelIds.length) {
      response.status(404).json({ error: "No hotels were found for that destination.", code: "hotel_not_found", provider: "amadeus" });
      return;
    }

    const offerPayloads = await Promise.allSettled(hotelIds.map((id) => amadeusGet(
      baseUrl,
      token,
      `/v3/shopping/hotel-offers?hotelIds=${encodeURIComponent(id)}&adults=${adults}&checkInDate=${checkInDate}&checkOutDate=${checkOutDate}&roomQuantity=1&currency=${currency}`,
      controller.signal
    )));
    const failedOffers = offerPayloads.filter((result) => result.status === "rejected");
    if (failedOffers.length === offerPayloads.length) throw failedOffers[0].reason;
    const results = offerPayloads
      .filter((result) => result.status === "fulfilled")
      .flatMap((result) => result.value.data || [])
      .map((item) => mapOffer(item, cityCode, checkInDate, checkOutDate, mode))
      .filter(Boolean)
      .slice(0, 8);

    response.status(200).json({
      provider: "amadeus",
      mode,
      bookingAvailable: false,
      live: mode === "production",
      partial: failedOffers.length > 0,
      sourceLabel: mode === "test" ? "Amadeus test rooms — not bookable live inventory" : "Amadeus hotel availability",
      query: { cityCode, checkInDate, checkOutDate, adults, hotelId: hotelId || null },
      results
    });
  } catch (error) {
    response.status(error.name === "AbortError" ? 504 : error.providerStatus === 429 ? 429 : 502).json({
      error: error.name === "AbortError" ? "Live hotel availability timed out. Try again." : error.message || "Hotel provider unavailable.",
      code: error.name === "AbortError" ? "provider_timeout" : "provider_error",
      provider: "amadeus"
    });
  } finally {
    clearTimeout(timeout);
  }
}
