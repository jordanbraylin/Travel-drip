import { applySecurityHeaders, methodNotAllowed, sanitizeText } from "./_security.js";
import travelSearch from "./travel-search.js";

const labels = {trending:"Trending",food:"Food and Restaurants",nightlife:"Nightclubs and Nightlife",under900:"Trips Under $900",activities:"Activities",hidden_gems:"Hidden Gems",beaches:"Beaches",shopping:"Shopping",outdoor:"Outdoor Adventures",family:"Family-Friendly",luxury:"Luxury Experiences",events:"Local Events",weekend:"Weekend Getaways",rideshare:"Rideshare"};
const aliases = {under_900:"under900",trips_under_900:"under900",nightclubs:"nightlife",food_and_restaurants:"food",outdoor_adventures:"outdoor",family_friendly:"family",luxury_experiences:"luxury",local_events:"events",weekend_getaways:"weekend",hidden:"hidden_gems"};

// Compatibility endpoint: use the same protected search as the current UI.
// Never manufacture listings, ratings, fares, or booking confirmations.
export default async function handler(request, response) {
  applySecurityHeaders(response);
  if (request.method !== "GET") return methodNotAllowed(response, "GET");
  const url = new URL(request.url || "/api/explore", "https://traveldrip.local");
  const query = {...Object.fromEntries(url.searchParams), ...request.query};
  const raw = sanitizeText(query.category, "trending", 80).toLowerCase().replace(/[^a-z0-9]+/g, "_");
  const category = aliases[raw] || (labels[raw] ? raw : "trending");
  const destination = sanitizeText(query.destination, "", 160);
  const q = sanitizeText(query.q, "", 120);
  const budget = Number(query.maxBudgetCents);
  const filters = {destination:destination || null,tripType:sanitizeText(query.tripType,"group_trip",80),maxBudgetCents:Number.isSafeInteger(budget)&&budget>0?budget:null,q:q||null};
  const emptyState = {message:"Enter a destination or search term to discover real places and reference guides.",actions:["Adjust Filters","Clear Filters"]};
  if (!destination && !q) return response.status(200).json({category,label:labels[category],filters,liveAvailability:false,results:[],emptyState});
  const adapter = {
    setHeader:(...args)=>response.setHeader(...args),
    status(code){this.statusCode=code;return this;},
    json(payload){
      if (this.statusCode !== 200) return response.status(this.statusCode || 502).json(payload);
      return response.status(200).json({...payload,category,label:labels[category],filters,
        budgetFilterApplied:false,
        budgetNote:filters.maxBudgetCents?"Prices are not verified; budget cannot filter these reference results.":null,
        emptyState:payload.results?.length?null:{...emptyState,message:"No results found. Try a different destination or search term."}});
    }
  };
  return travelSearch({...request,query:{destination,q,category,provider:"auto"}}, adapter);
}
