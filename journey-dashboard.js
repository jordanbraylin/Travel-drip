const journeySearches = new Map();
let journeyMode = "flights";
const journeyComparisons = new Map();

function beginInAppSearch(target) {
  const next = (journeySearches.get(target) || 0) + 1;
  journeySearches.set(target, next);
  return next;
}
function isCurrentInAppSearch(target, requestId) { return journeySearches.get(target) === requestId; }
function resetJourneyWorkspace() {
  if(typeof resetTravelBookingSearch==='function')resetTravelBookingSearch();
  journeyComparisons.clear();
  for (const [target, requestId] of journeySearches) journeySearches.set(target, requestId + 1);
  journeyMode = "flights";
  document.querySelectorAll(".journey-dashboard").forEach((workspace) => workspace.replaceChildren());
  document.querySelectorAll("#exploreLiveResultsGrid,#travelLiveResults,#journeyTransportResults").forEach((host) => { host.replaceChildren(); host.hidden = true; });
}
function journeyIcons() { window.lucide?.createIcons(); }
function journeyIcon(name) {
  const icon = document.createElement("i"); icon.dataset.lucide = name; icon.setAttribute("aria-hidden", "true"); return icon;
}
function journeyAction(label, icon, action) {
  const button = workspaceButton(label, action);
  button.prepend(journeyIcon(icon));
  return button;
}

function renderInAppTravelResults(target, result) {
  const routes = { explore: "exploreDrops", travel: "rideShareHub", privateDriver: "rideShareHub", transportation: "transportationPanel" };
  if (document.body.dataset.activeRoute !== routes[target]) return;
  const selector = { explore: "#exploreLiveResultsGrid", travel: "#travelLiveResults", privateDriver: "#privateDriverLiveList", transportation: "#journeyTransportResults" }[target];
  const container = document.querySelector(selector);
  if (!container) return;
  container.replaceChildren(); container.hidden = false;
  const live = result.provider === "google_places" && result.live === true;
  const heading = document.createElement("h3"); heading.textContent = live ? "Live places" : result.provider === "openstreetmap" ? "Places to explore" : "Destination & transport guides";
  heading.tabIndex = -1;
  const note = document.createElement("p"); note.textContent = live ? `Checked ${new Date(result.fetchedAt).toLocaleString()}. Current place details from Google Places. Fares and booking availability are not included.` : `Updated ${new Date(result.fetchedAt).toLocaleString()}. Reference guides, not live prices, timetables, or booking availability.`;
  container.append(heading, note);
  container.append(workspaceButton("Back to search", () => container.closest(".has-journey-dashboard")?.querySelector(".journey-search input")?.focus()));
  for (const item of result.results || []) {
    const article = document.createElement("article"); article.className = "journey-guide";
    const title = document.createElement("h4"); title.textContent = item.title;
    if (live) {
      const details = document.createElement("p"); details.textContent = [item.location, item.status, item.price].filter(Boolean).join(" · ");
      const source = document.createElement("p"); source.textContent = "Source: Google Places";
      article.append(title, details, source); container.append(article); continue;
    }
    const text = document.createElement("p"); text.textContent = item.description.length > 280 ? `${item.description.slice(0, 277)}...` : item.description;
    if (item.description.length > 280) {
      const more = document.createElement("details"); const summary = document.createElement("summary"); summary.textContent = "Read more";
      const full = document.createElement("p"); full.textContent = item.description; more.append(summary, full); article.append(more);
    }
    const source = document.createElement("details");
    const summary = document.createElement("summary"); summary.textContent = "Source & license";
    const credit = document.createElement("p"); credit.textContent = `${item.title} · ${item.sourceLabel || "Wikipedia contributors"}. ${item.sourceUrl} · ${item.license || "CC BY-SA"}: ${item.licenseUrl || "https://creativecommons.org/licenses/by-sa/4.0/"}`;
    source.append(summary, credit); article.prepend(title, text); article.append(source); container.append(article);
  }
  if (!result.results?.length) { const empty = document.createElement("p"); empty.textContent = "No guides found. Try a city and country or a station name."; container.append(empty); }
  container.scrollIntoView({ block: "start", behavior: "auto" });
  heading.focus({ preventScroll: true });
}

function getJourneyRecords(mode) {
  if (!state.session?.user || !state.accountData.activeTrip) return [];
  const records = state.accountData.records || {};
  if (mode === "flights") return (records.flights || []).map((record) => ({ ...record, journeyType: "flight" }));
  const types = { trains: /train|rail/i, rideshare: /ride|taxi|car|driver/i, shuttle: /shuttle|bus|transfer/i };
  return (records.transportation_records || []).filter((row) => types[mode]?.test(row.transportation_type || row.transport_type || "")).map((row) => ({ ...row, journeyType: "ground" }));
}

function journeyBookingModels(records, tripId, now = Date.now()) {
  if (!tripId) return [];
  const models = [];
  const cancelled = /^(cancelled|canceled|void|voided|deleted|refunded|rejected)$/i;
  for (const [table, kind] of [["flights", "flight"], ["transportation_records", "ground"], ["cruise_bookings", "cruise"]]) {
    for (const row of records[table] || []) {
      if (row.trip_id !== tripId || cancelled.test(row.status || row.reservation_status || "")) continue;
      const details = row.details || row.metadata || {};
      const cruise = kind === "cruise", flight = kind === "flight";
      const type = flight ? "flight" : cruise ? "cruise" : row.transportation_type || row.transport_type || "ride";
      const icon = flight ? "plane-takeoff" : cruise || /ferry/i.test(type) ? "ship" : /train|rail/i.test(type) ? "train-front" : /bus|shuttle|transfer/i.test(type) ? "bus-front" : "car-front";
      const start = flight ? row.departs_at : cruise ? details.sailing_at || (row.sailing_date ? row.sailing_date + "T00:00:00" : null) : row.pickup_at;
      const arrival = flight ? row.arrives_at : cruise ? details.return_at || row.return_date : details.arrival_at;
      const from = flight ? row.departure_airport : cruise ? row.departure_port : row.pickup_location;
      const to = flight ? row.arrival_airport : cruise ? row.arrival_port : row.dropoff_location;
      const provider = row.airline || row.cruise_line || row.provider_name || "Provider not added";
      const startMs = Date.parse(start), endMs = Date.parse(arrival);
      const isPast = Number.isFinite(endMs) ? endMs < now : Number.isFinite(startMs) && startMs < now;
      const duration = Number.isFinite(startMs) && Number.isFinite(endMs) && endMs > startMs ? Math.round((endMs - startMs) / 60000) : null;
      models.push({id: row.id, tripId, type, icon, from, to, route: [from,to].filter(Boolean).join(" to ") || provider, provider, start: Number.isFinite(startMs) ? start : null, arrival: Number.isFinite(endMs) ? arrival : null, isPast, duration, reference: row.provider_ref || row.booking_confirmation || details.confirmation_number || details.booking_reference || "", service: row.flight_number || row.ship_name || details.service_number || "", status: row.status || row.reservation_status || "saved", details, photo: flight ? "icons/coastal-flight.jpg" : cruise ? "icons/coastal-cruise.jpg" : "icons/coastal-transport.jpg"});
    }
  }
  return models.sort((a,b) => Number(a.isPast)-Number(b.isPast) || (a.isPast ? (Date.parse(b.start)||0)-(Date.parse(a.start)||0) : (Date.parse(a.start)||Infinity)-(Date.parse(b.start)||Infinity)));
}
function openJourneyBookingDetails(item) {
  if (!state.session?.user || state.accountData.activeTrip?.id !== item.tripId) return;
  const lines = [item.provider, item.service && `Service: ${item.service}`, item.from && `From: ${item.from}`, item.to && `To: ${item.to}`, item.start && `Departure / pickup: ${new Date(item.start).toLocaleString()}`, item.arrival && `Arrival: ${new Date(item.arrival).toLocaleString()}`, item.reference && `Confirmation: ${item.reference}`, `Record status: ${String(item.status).replaceAll("_"," ")}`, item.details.gate && `Gate: ${item.details.gate}`, item.details.seat && `Seat: ${item.details.seat}`, item.details.boarding_time && `Boarding: ${new Date(item.details.boarding_time).toLocaleString()}`, item.details.notes, "Saved trip details. This card does not confirm a new purchase or provide live tracking."].filter(Boolean);
  joyDialog(item.route, lines);
}
function renderJourneyBookingCard(item) {
  const card = document.createElement("section"); card.className = "journey-next journey-booking-card"; card.setAttribute("aria-label", item ? "Saved transportation booking" : "No saved transportation");
  if (!item) {
    const info = document.createElement("div"); const title = document.createElement("h4"); title.textContent = "Your next journey starts here";
    const note = document.createElement("p"); note.textContent = "Save your flight, train, ride, or shuttle confirmation to see its route and times here."; info.append(title,note); card.append(journeyIcon("tickets-plane"),info); return card;
  }
  const body = document.createElement("div"); body.className = "journey-booking-body";
  const icon = document.createElement("span"); icon.className = "journey-booking-icon"; icon.append(journeyIcon(item.icon));
  const info = document.createElement("div"); info.className = "journey-booking-copy";
  const route = document.createElement("h4"); route.textContent = item.route;
  const date = document.createElement("p"); date.textContent = item.start ? new Date(item.start).toLocaleString(undefined,{weekday:"short",month:"short",day:"numeric",hour:"numeric",minute:"2-digit"}) : "Departure time not added";
  const arrival = document.createElement("p"); arrival.textContent = item.arrival ? `Arrive ${new Date(item.arrival).toLocaleString(undefined,{month:"short",day:"numeric",hour:"numeric",minute:"2-digit"})}` : "Arrival time not added";
  const provider = document.createElement("small"); provider.textContent = [item.provider,item.service].filter(Boolean).join(" · ");
  info.append(route,date,arrival,provider);
  const image = document.createElement("img"); image.src = item.photo; image.alt = ""; image.loading = "lazy";
  body.append(icon,info,image);
  const footer = document.createElement("div"); footer.className = "journey-booking-footer";
  const timing = document.createElement("span"); timing.textContent = item.duration ? `Scheduled ${item.duration >= 60 ? `${Math.floor(item.duration/60)} hr ` : ""}${item.duration%60 ? `${item.duration%60} min` : ""}` : "Saved booking details";
  footer.append(timing,workspaceButton("View booking",()=>openJourneyBookingDetails(item))); card.append(body,footer); return card;
}

function renderJourneyDashboard(target) {
  if(target==='exploreDrops'){renderDestinationDiscovery();return;}
  if (!["exploreDrops", "transportationPanel", "rideShareHub"].includes(target) || document.body.classList.contains("corporate-employee-mode")) return;
  const panel = document.getElementById(target);
  if (!panel) return;
  panel.classList.remove("is-account-empty"); panel.classList.add("has-journey-dashboard");
  beginInAppSearch(`journey-${target}`);
  beginInAppSearch(target === "exploreDrops" ? "explore" : target === "rideShareHub" ? "travel" : "transportation");
  let workspace = panel.querySelector(".journey-dashboard");
  if (!workspace) { workspace = document.createElement("div"); workspace.className = "journey-dashboard"; panel.prepend(workspace); }
  // Preserve unsent search input while account records refresh.
  const previousQuery = workspace.querySelector('[name="destination"]')?.value || "";
  workspace.replaceChildren();
  const header = workspaceHeading(target === "exploreDrops" ? "Find travel" : "Transportation", "Your next move, all in one place.");
  workspace.append(header);
  const form = document.createElement("form"); form.className = "journey-search";
  const label = document.createElement("label"); label.textContent = "Destination or station";
  const input = document.createElement("input"); input.name = "destination"; input.type = "search"; input.placeholder = "Where are you going?"; input.required = true; input.maxLength = 160; input.value = previousQuery;
  const submit = document.createElement("button"); submit.type = "submit"; submit.className = "primary-button"; submit.textContent = "Search"; submit.prepend(journeyIcon("search"));
  label.append(input); form.append(label, submit); workspace.append(form);
  const tabs = document.createElement("div"); tabs.className = "journey-modes"; tabs.setAttribute("role", "group"); tabs.setAttribute("aria-label", "Transportation type");
  for (const [key, title, icon] of [["flights", "Flights", "plane"], ["hotels", "Hotels", "bed-double"], ["trains", "Trains", "train-front"], ["rideshare", "Ride share", "car-front"], ["shuttle", "Shuttle", "bus-front"], ["discover", "Discover", "compass"]]) {
    const button = journeyAction(title, icon, () => { journeyMode = key; renderJourneyDashboard(target); });
    button.setAttribute("aria-pressed", String(journeyMode === key)); tabs.append(button);
  }
  workspace.append(tabs);
  const trip=state.accountData.activeTrip;
  if(trip&&(trip.owner_user_id===state.session?.user?.id||['owner','admin','organizer'].includes(trip.myRole))){const save=document.createElement('div');save.className='journey-save-booking';save.append(journeyAction('Save existing booking details','ticket-check',()=>openTripTravelForm(trip,({hotels:'stay',trains:'train',rideshare:'ride',shuttle:'shuttle'})[journeyMode]||'flight')));const note=document.createElement('small');note.textContent='Keep your confirmation in this trip. This does not purchase travel.';save.append(note);workspace.append(save);}
  panel.classList.toggle("journey-discover", journeyMode === "discover");
  const status = document.createElement("p"); status.className = "journey-status"; status.setAttribute("role", "status"); workspace.append(status);
  const resultsHost = target === "exploreDrops" ? "#exploreLiveResultsGrid" : target === "rideShareHub" ? "#travelLiveResults" : "#journeyTransportResults";
  if (target === "transportationPanel" && !panel.querySelector(resultsHost)) { const results = document.createElement("div"); results.id = "journeyTransportResults"; results.className = "journey-inline-results"; panel.append(results); }
  const host = panel.querySelector(resultsHost);
  if (host && host.parentElement !== panel) panel.append(host);
  if (host) { host.replaceChildren(); host.hidden = true; }
  const search = async (query = "", destination = input.value.trim(), provider = "auto") => {
    if (!destination && !query) { input.reportValidity(); input.focus(); return; }
    const token = beginInAppSearch(`journey-${target}`);
    status.textContent = provider === "live" ? "Checking Google Places..." : "Searching destinations..."; submit.disabled = true;
    if (host) { host.replaceChildren(); host.hidden = true; }
    try {
      const result = await searchTravelWithGuides({ category: journeyMode === "discover" ? getActiveExploreCategory() : journeyMode, destination, q: query, provider });
      if (!isCurrentInAppSearch(`journey-${target}`, token) || !workspace.isConnected || document.body.dataset.activeRoute !== target) return;
      if (result.skipped || !Array.isArray(result.results)) throw new Error("Guides could not be loaded. Please try again.");
      renderInAppTravelResults(target === "transportationPanel" ? "transportation" : target === "exploreDrops" ? "explore" : "travel", result);
      status.textContent = result.live ? `${result.results.length} current place results. No booking has been confirmed.` : `${result.fallbackReason ? "Live search is not connected. " : ""}${result.results.length ? `${result.results.length} ${result.provider === "openstreetmap" ? "map listings" : "reference guides"} found. Not live fares, timetables, or booking availability.` : "No guides found. Try a city and country or a broader search."}`;
    } catch (error) { if (isCurrentInAppSearch(`journey-${target}`, token)) status.textContent = error.message; }
    finally { submit.disabled = false; }
  };
  form.addEventListener("submit", (event) => { event.preventDefault(); search(); });
  form.append(workspaceButton("Browse guides", () => search("", input.value.trim(), "in_app")));
  if(['flights','hotels'].includes(journeyMode)&&typeof renderTravelBookingSearch==='function'){
    form.remove();renderTravelBookingSearch(workspace,target,journeyMode);const guides=document.createElement('details');guides.className='travel-guide-disclosure';const summary=document.createElement('summary');summary.textContent='Browse destination reference guides';guides.append(summary,form);workspace.append(guides);
  }
  if (journeyMode === "discover") form.append(workspaceButton("Check live places", () => search("", input.value.trim(), "live")));
  const title = document.createElement("h3"); title.textContent = "Your next move"; workspace.append(title);
  const bookingModels = journeyBookingModels(state.session?.user ? state.accountData.records || {} : {}, state.accountData.activeTrip?.id);
  const next = bookingModels.find(item => !item.isPast) || bookingModels[0];
  if (next?.isPast) title.textContent = "Your latest saved journey";
  workspace.append(renderJourneyBookingCard(next));
  if (bookingModels.length > 1) {
    const list = document.createElement("details"); list.className = "journey-saved-bookings";
    const summary = document.createElement("summary"); summary.textContent = `All saved journeys (${bookingModels.length})`; list.append(summary);
    for (const item of bookingModels) list.append(journeyAction(`${item.route} · ${item.start ? new Date(item.start).toLocaleString() : "Time not added"}`, item.icon, () => openJourneyBookingDetails(item)));
    workspace.append(list);
  }
  if (["flights", "transportation_records", "cruise_bookings"].some(table => state.accountData.moduleErrors?.[table])) {
    const warning = document.createElement("p"); warning.className = "journey-booking-warning"; warning.setAttribute("role","status"); warning.textContent = "Some saved travel details could not load.";
    workspace.append(warning, workspaceButton("Refresh trip details", () => loadAccountData()));
  }
  const tools = document.createElement("div"); tools.className = "journey-tools";
  tools.append(journeyAction("Private driver & ride share", "car-taxi-front", () => { journeyMode = "rideshare"; renderJourneyDashboard(target); }), journeyAction("Compare transport guides", "route", () => search("public transport", input.value.trim(), "in_app")));
  workspace.append(tools);
  renderJourneyCostComparison(workspace, target);
  if (journeyMode === "rideshare") {
    const providers = document.createElement("div"); workspace.append(providers); renderFindTravelRideshare("rideshare", providers, (name) => search(`${name} ridesharing`, input.value.trim(), "in_app"));
  }
  const note = document.createElement("p"); note.className = "journey-provider-note"; note.textContent = ["flights","hotels"].includes(journeyMode)?"Searching or saving an option does not book it. Add actual confirmation details to keep purchased travel in your itinerary.":"Guides update here. Live fares, pickup times, and ticket booking are not connected."; workspace.append(note);
  journeyIcons();
}

function initializeJourneyWallet() {
  const panel = document.querySelector("#walletPanel");
  if (!panel || panel.querySelector("#journeyWalletCard")) return;
  const menu = document.querySelector(".simple-main-menu");
  if (menu && !menu.querySelector('[data-target="transportationPanel"]')) {
    const nav = document.createElement("button"); nav.type = "button"; nav.dataset.target = "transportationPanel"; nav.dataset.consumerNav = ""; nav.textContent = "Transportation";
    menu.querySelector('[data-target="exploreDrops"]')?.after(nav);
  }
  panel.classList.add("journey-wallet");
  const card = document.createElement("section"); card.id = "journeyWalletCard"; card.setAttribute("aria-label", "Trip wallet overview");
  card.innerHTML = '<div class="journey-card-brand"><img src="icons/traveldrip-logo-icon.svg" alt=""><strong>Travel-Drip</strong><i data-lucide="nfc" aria-hidden="true"></i></div><i class="journey-card-chip" data-lucide="microchip" aria-hidden="true"></i><strong id="journeyCardNumber">Your trip wallet</strong><span id="journeyCardStatus">No payment card issued</span><i class="journey-card-palm" data-lucide="tree-palm" aria-hidden="true"></i>';
  panel.querySelector(".wallet-redesign-shell").before(card);
  const balance = panel.querySelector(".wallet-balance-hero");
  balance.querySelector(":scope > span").textContent = "Balance";
  const add = panel.querySelector('[data-wallet-action="Add Funds"]');
  if (add) balance.append(add);
  const contributions = document.createElement("section"); contributions.id = "journeyWalletContributions"; contributions.className = "journey-contributions";
  contributions.innerHTML = '<div><h3>Trip contributions</h3><strong id="journeyContributionTotal">Not connected</strong></div><p id="journeyContributionNote">Select a trip to view confirmed contributions.</p>';
  panel.querySelector(".wallet-redesign-shell").after(contributions);
  const actions = panel.querySelector(".wallet-smart-actions");
  for (const [selector, icon] of [['[data-workspace-action]', "split"], ['[data-wallet-action="Request Payment"]', "wallet-cards"], ['#walletHeaderVirtualCardButton', "credit-card"]]) {
    const button = actions.querySelector(selector); if (button) button.prepend(journeyIcon(icon));
  }
  actions.append(journeyAction("Recent activity", "history", () => { const details = panel.querySelector(".wallet-operations-panel")?.closest("details"); if (details) details.open = true; panel.querySelector("#sharedWalletLedger")?.scrollIntoView({ block: "center" }); }));
  actions.append(journeyAction("Refunds", "rotate-ccw", () => showWalletRefundDetails()));
  journeyIcons();
}

function renderJourneyWallet() {
  const total = document.querySelector("#journeyContributionTotal"); if (!total) return;
  const access = state.walletAccess;
  document.querySelector("#walletHeading").textContent = "Wallet";
  const valid = Boolean(state.accountData.activeTrip && access.tripId === state.accountData.activeTrip.id && access.wallet);
  total.textContent = valid ? formatWalletMoney(access.wallet.totalContributionsCents || 0, access.wallet.currency) : "Not connected";
  document.querySelector("#journeyContributionNote").textContent = access.contributionVisibility === "restricted" ? "Financial details are restricted by your trip's permissions." : valid ? "Provider-confirmed contributions only. Pending payments are not counted." : "Select a trip to view confirmed contributions.";
  const lastFour = valid ? String(access.card?.maskedLastFour || "") : "";
  document.querySelector("#journeyCardNumber").textContent = /^\d{4}$/.test(lastFour) ? `Card ending ${lastFour}` : valid ? access.wallet.displayName || "Trip funds" : "Your trip wallet";
  document.querySelector("#journeyCardStatus").textContent = valid && access.card ? String(access.card.status || "Card status unavailable").replaceAll("_", " ") : "No payment card issued";
  if (typeof renderWalletStudio === "function") renderWalletStudio();
}

function transportQuoteTotal(amount, basis, travelers, currency) {
  if (!Number.isInteger(travelers) || travelers < 1 || travelers > 50) throw new Error('Choose between 1 and 50 travelers.');
  if (!['person','group'].includes(basis)) throw new Error('Choose a price per person or for the group.');
  if (!Intl.supportedValuesOf('currency').includes(currency)) throw new Error('Enter a supported three-letter currency code.');
  const digits=new Intl.NumberFormat('en',{style:'currency',currency}).resolvedOptions().maximumFractionDigits;
  const text=String(amount).trim();
  if (!/^\d+(?:\.\d+)?$/.test(text) || (text.split('.')[1]?.length || 0)>digits) throw new Error(`Enter a valid amount with at most ${digits} decimal places.`);
  const units=Math.round(Number(text)*10**digits);
  if(!Number.isSafeInteger(units)||units<0||units>1000000000)throw new Error('Enter a valid quoted price.');
  return {totalUnits:units*(basis==='person'?travelers:1),scale:10**digits};
}

function renderJourneyCostComparison(host,target) {
  const userId=state.session?.user?.id,tripId=state.activeTripId;
  const comparisonKey=`${userId||'anonymous'}:${tripId||'no-trip'}`;
  const saved=journeyComparisons.get(comparisonKey)||{route:null,quotes:[],draft:{},revision:0,loaded:false};
  journeyComparisons.set(comparisonKey,saved);
  const sameAccount=()=>userId===state.session?.user?.id&&tripId===state.activeTripId;
  const changed=()=>{saved.revision++;status.textContent='Comparison changed. Choose Save comparison to keep it with this trip.';};
  const section=document.createElement('section');section.className='journey-cost-comparison';section.setAttribute('aria-label','Route price comparison');
  const heading=document.createElement('h3');heading.textContent='Compare the cost of your journey';
  const note=document.createElement('p');note.textContent='Choose your route and date. Live pricing is not connected. Add prices you have received to compare them here; no sample prices are shown.';
  const form=document.createElement('form');form.className='journey-cost-route';
  const fields={};
  for(const [name,label,type,placeholder] of [['from','From','text','City, airport, or station'],['to','To','text','Destination city or station'],['date','Travel date','date',''],['travelers','Travelers','number','Number of people'],['currency','Currency','text','USD, EUR, GBP…']]){
    const wrap=document.createElement('label');wrap.textContent=label;
    const input=document.createElement('input');input.name=name;input.type=type;input.required=true;input.placeholder=placeholder;
    if(type==='text')input.maxLength=name==='currency'?3:160;
    if(name==='travelers'){input.min='1';input.max='50';input.step='1';}
    if(name==='currency'){input.pattern='[A-Za-z]{3}';input.autocapitalize='characters';}
    input.value=saved.draft[name]||'';fields[name]=input;wrap.append(input);form.append(wrap);
  }
  const submit=document.createElement('button');submit.type='submit';submit.className='primary-button';submit.textContent='Compare costs';form.append(submit);
  const status=document.createElement('p');status.setAttribute('role','status');
  const results=document.createElement('div');results.className='journey-cost-results';
  const money=(value,currency)=>new Intl.NumberFormat(undefined,{style:'currency',currency}).format(value);
  function draw(){
    results.replaceChildren();if(!saved.route)return;
    const {from,to,date,travelers,currency}=saved.route;
    const title=document.createElement('h4');title.textContent=`${from} → ${to} · ${date} · ${travelers} traveler${travelers===1?'':'s'}`;results.append(title);
    const disclaimer=document.createElement('p');disclaimer.textContent='User-entered prices for this route and date. Check taxes, luggage, transfers, and cancellation terms with each provider. These are not live quotes or confirmed bookings.';results.append(disclaimer);
    const list=document.createElement('div');list.className='journey-cost-options';
    const ranked=[...saved.quotes].sort((a,b)=>a.totalUnits-b.totalUnits);
    const best=ranked.length>1?ranked[0].totalUnits:null;
    for(const mode of ['Flight','Train','Bus / coach','Ride share / taxi','Private transfer','Cruise / ferry']){
      const row=document.createElement('article');row.className='journey-guide';const name=document.createElement('h4');name.textContent=mode;row.append(name);
      const quotes=saved.quotes.filter(x=>x.mode===mode).sort((a,b)=>a.totalUnits-b.totalUnits);
      if(!quotes.length){const empty=document.createElement('p');empty.textContent='Price unavailable — no live pricing connection or entered quote.';row.append(empty);}
      for(const quote of quotes){const text=document.createElement('p');text.textContent=`${quote.provider}: ${money(quote.totalUnits/quote.scale,currency)} total · ${money(quote.totalUnits/quote.scale/travelers,currency)} per person${best!==null&&quote.totalUnits===best?' · Lowest entered total':''}`;const remove=workspaceButton('Remove quote',()=>{saved.quotes=saved.quotes.filter(x=>x!==quote);changed();draw();});row.append(text,remove);}
      const detail=document.createElement('details');const summary=document.createElement('summary');summary.textContent='Add a price';detail.append(summary);
      const quoteForm=document.createElement('form');quoteForm.className='journey-quote-entry';
      const providerLabel=document.createElement('label');providerLabel.textContent='Provider';const provider=document.createElement('input');provider.required=true;provider.maxLength=100;provider.placeholder='Airline or transport company';providerLabel.append(provider);
      const priceLabel=document.createElement('label');priceLabel.textContent=`Quoted amount (${currency})`;const amount=document.createElement('input');amount.type='number';amount.required=true;amount.min='0';amount.step='any';priceLabel.append(amount);
      const basisLabel=document.createElement('label');basisLabel.textContent='Price applies to';const basis=document.createElement('select');for(const [value,label]of [['person','One person'],['group','Entire group']]){const option=document.createElement('option');option.value=value;option.textContent=label;basis.append(option);}basisLabel.append(basis);
      const add=document.createElement('button');add.type='submit';add.textContent='Add to comparison';const error=document.createElement('p');error.setAttribute('role','status');quoteForm.append(providerLabel,priceLabel,basisLabel,add,error);
      quoteForm.addEventListener('submit',event=>{event.preventDefault();try{const totals=transportQuoteTotal(amount.value,basis.value,travelers,currency);if(!provider.value.trim())throw new Error('Enter a provider name.');saved.quotes.push({mode,provider:provider.value.trim(),...totals});changed();draw();}catch(e){error.textContent=e.message;}});
      detail.append(quoteForm);row.append(detail);list.append(row);
    }
    results.append(list);
  }
  form.addEventListener('input',()=>{for(const [key,input]of Object.entries(fields))saved.draft[key]=input.value;saved.revision++;saved.route=null;saved.quotes=[];results.replaceChildren();status.textContent='Compare again to use the updated route, date, travelers, or currency.';});
  form.addEventListener('submit',event=>{event.preventDefault();try{
    const from=fields.from.value.trim(),to=fields.to.value.trim(),date=fields.date.value,travelers=Number(fields.travelers.value),currency=fields.currency.value.toUpperCase();
    if(!from||!to||from.toLowerCase()===to.toLowerCase())throw new Error('Enter different starting and destination points.');
    transportQuoteTotal('0','group',travelers,currency);saved.revision++;saved.route={from,to,date,travelers,currency};status.textContent='Route ready. Add provider prices below to compare costs.';draw();
  }catch(e){status.textContent=e.message;}});
  const save=workspaceButton('Save comparison',async()=>{
    if(!userId||!tripId||!saved.route||!sameAccount()){status.textContent='Select a saved trip and compare a route first.';return;}
    const revision=saved.revision;
    save.disabled=true;status.textContent='Saving your private comparison…';
    try{
      const result=await apiRequest('/api/transport-comparisons',{method:'PUT',body:JSON.stringify({tripId,comparison:{route:saved.route,quotes:saved.quotes}})});
      if(!result.saved)throw new Error('Comparison was not saved. Sign in and try again.');
      if(section.isConnected&&sameAccount())status.textContent=saved.revision===revision?'Comparison saved privately to this trip.':'Earlier comparison saved. Save again to include your latest changes.';
    }catch(error){if(section.isConnected&&sameAccount())status.textContent=error.message;}
    finally{save.disabled=false;}
  });
  save.disabled=!userId||!tripId;
  section.append(heading,note,form,save,status,results);host.append(section);draw();
  if(!userId||!tripId)status.textContent='Select a saved trip to save and restore your comparison.';
  else if(!saved.loaded){
    const revision=saved.revision;
    // Each rendered view observes the same request; replacing a panel must not lose hydration.
    const loading=saved.loading ||= apiRequest(`/api/transport-comparisons?tripId=${encodeURIComponent(tripId)}`);
    loading.then(result=>{
      if(!sameAccount()||result.skipped)return;
      saved.loaded=true;
      if(revision!==saved.revision)return;
      if(result.comparison){
        saved.route=result.comparison.route;saved.quotes=result.comparison.quotes;saved.draft={...saved.route};
        if(section.isConnected){for(const [name,input]of Object.entries(fields))input.value=saved.draft[name]||'';draw();status.textContent='Your saved comparison is ready. Prices were entered by you, not confirmed by a provider.';}
      }
    }).catch(()=>{if(section.isConnected&&sameAccount())status.textContent='Saved comparison could not be loaded. Retry before replacing any saved prices.';}).finally(()=>{if(saved.loading===loading)saved.loading=null;});
  }
}
