let discoveryGeneration=0,discoveryPlace='',discoveryResult=null,discoveryTheme='all';
function initializeDiscoveryLocationInputs(){for(const id of ['letsPlanDestinationInput','tripDestinationInput','globalSearchInput'])attachLocationSuggestions(document.getElementById(id),id==='globalSearchInput'?place=>{navigateSafely('exploreDrops',{updateHistory:true});document.querySelector('#destinationDiscoveryInput').value=place.label;loadDestinationDiscovery(place.label);}:null);}
function resetDiscoveryStudio(){discoveryTheme='all';discoveryGeneration++;discoveryPlace='';discoveryResult=null;document.querySelector('.destination-discovery')?.remove();document.querySelector('#photoShareDialog')?.close();}
function attachLocationSuggestions(input,onSelect,options={}){
  if(!input||input.dataset.locationSuggestions)return;input.dataset.locationSuggestions='true';
  const list=document.createElement('ul');list.className='location-suggestions';list.id=`location-options-${input.id||Math.random().toString(36).slice(2)}`;list.setAttribute('role','listbox');list.hidden=true;input.after(list);input.parentElement.classList.add('location-suggestion-host');
  input.setAttribute('role','combobox');input.setAttribute('aria-autocomplete','list');input.setAttribute('aria-controls',list.id);input.setAttribute('aria-expanded','false');input.autocomplete='off';
  let timer,version=0,controller,items=[],selected=-1;
  const close=()=>{list.hidden=true;input.setAttribute('aria-expanded','false');input.removeAttribute('aria-activedescendant');selected=-1;};
  const choose=index=>{const place=items[index];if(!place)return;version++;controller?.abort();input.value=place.label;close();if(input.id==='letsPlanDestinationInput')updateQuickPlanningSummary();onSelect?.(place);};
  input.addEventListener('input',()=>{clearTimeout(timer);controller?.abort();close();const query=input.value.trim(),request=++version;if(query.length<2)return;timer=setTimeout(async()=>{controller=new AbortController();try{const response=await fetch(`${options.broad?'/api/location-suggestions':'/api/destination-discovery'}?q=${encodeURIComponent(query)}${options.broad&&input.dataset.approxLat?'&lat='+encodeURIComponent(input.dataset.approxLat)+'&lon='+encodeURIComponent(input.dataset.approxLon):''}`,{signal:controller.signal});if(!response.ok)return;const data=await response.json();if(request!==version||!input.isConnected||input.value.trim()!==query)return;items=data.suggestions||[];list.replaceChildren();items.forEach((place,i)=>{const option=document.createElement('li');option.id=`${list.id}-${i}`;option.setAttribute('role','option');option.setAttribute('aria-selected','false');option.textContent=place.label;option.addEventListener('mousedown',e=>e.preventDefault());option.addEventListener('click',()=>choose(i));list.append(option);});list.hidden=!items.length;input.setAttribute('aria-expanded',String(Boolean(items.length)));}catch(error){if(error.name!=='AbortError')close();}},350);});
  input.addEventListener('keydown',event=>{if(list.hidden)return;if(event.key==='Escape'){event.stopImmediatePropagation();close();return;}if(['ArrowDown','ArrowUp'].includes(event.key)){event.preventDefault();event.stopImmediatePropagation();selected=(selected+(event.key==='ArrowDown'?1:-1)+items.length)%items.length;[...list.children].forEach((el,i)=>el.setAttribute('aria-selected',String(i===selected)));input.setAttribute('aria-activedescendant',`${list.id}-${selected}`);}if(event.key==='Enter'&&selected>=0){event.preventDefault();event.stopImmediatePropagation();choose(selected);}},{capture:true});
  input.addEventListener('blur',()=>{clearTimeout(timer);version++;controller?.abort();close();});
}
function renderDestinationDiscovery(){
  const panel=document.querySelector('#exploreDrops');if(!panel)return;panel.classList.add('has-destination-discovery');panel.classList.remove('is-account-empty');
  let host=panel.querySelector('.destination-discovery');if(!host){host=document.createElement('div');host.className='destination-discovery';panel.prepend(host);
    host.innerHTML='<div class="joy-trip-hero"><img src="icons/planning-coast.jpg" alt="Coastal destination inspiration"><div><p class="eyebrow">A LITTLE CURIOSITY GOES A LONG WAY</p><h2>Where will you wander?</h2><p>Find your next favorite place.</p></div></div><form id="destinationDiscoveryForm" class="destination-search-form"><label>Discover a destination<input id="destinationDiscoveryInput" name="destination" type="search" required maxlength="160" placeholder="City or destination"></label><button type="submit" class="primary-button">Discover</button></form><p id="destinationDiscoveryStatus" role="status"></p><div id="destinationDiscoveryResults"></div>';
    attachLocationSuggestions(host.querySelector('input'),place=>{discoveryPlace=place.label;});
    host.querySelector('form').addEventListener('submit',event=>{event.preventDefault();loadDestinationDiscovery(host.querySelector('input').value);});
  }
  renderCoastalDiscoveryInvitations(host);
  for(const selector of ['.coastal-ai-widget','#coastalAiItineraryBuilder']){const tool=panel.querySelector(selector);if(tool&&!host.contains(tool))host.append(tool);}
  window.lucide?.createIcons({root:host});
  if(discoveryPlace)host.querySelector('input').value=discoveryPlace;
  if(discoveryResult&&!host.querySelector('#destinationDiscoveryResults').children.length)drawDestinationDiscovery(discoveryResult);
}
async function loadDestinationDiscovery(destination,theme='all'){
  discoveryTheme=['food','activities','hidden','outdoor'].includes(theme)?theme:'all';
  const query=destination.trim();if(query.length<2)return;
  discoveryPlace=query;const generation=++discoveryGeneration;const status=document.querySelector('#destinationDiscoveryStatus');status.textContent='Finding your destination...';document.querySelector('#destinationDiscoveryResults').replaceChildren();
  const button=document.querySelector('#destinationDiscoveryForm button');button.disabled=true;
  try{const response=await fetch('/api/destination-discovery',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({destination:query,theme:discoveryTheme})});const data=await response.json();if(!response.ok)throw new Error(data.error||'Discovery is unavailable.');if(generation!==discoveryGeneration||document.body.dataset.activeRoute!=='exploreDrops')return;discoveryResult=data;drawDestinationDiscovery(data);status.textContent='';}
  catch(error){if(generation===discoveryGeneration)status.textContent=error.message;}
  finally{if(generation===discoveryGeneration)button.disabled=false;}
}
function drawDestinationDiscovery(data){
  const host=document.querySelector('#destinationDiscoveryResults');host.replaceChildren();host.append(joyText('h3',data.destination));
  const controls=document.createElement('div');controls.className='discovery-actions';controls.append(workspaceButton('Plan this destination',()=>{openWorkspacePlanning();const input=document.querySelector('#letsPlanDestinationInput');if(input){input.value=data.destination;updateQuickPlanningSummary();}},true),workspaceButton('Find transportation',()=>navigateSafely('transportationPanel',{updateHistory:true})));host.append(controls);
  if(discoveryTheme!=='all'){renderThemedDiscovery(host,data,discoveryTheme);return;}
  renderDiscoveryFacts(host,data);
  renderDiscoveryExcursions(host,data);
  renderDiscoveryRestaurants(host,data);
  const grid=document.createElement('div');grid.className='destination-guide-grid';
  for(const [key,title,icon,tone]of [['about','Meet the destination','compass','aqua'],['activities','Things to do','map-pinned','pink'],['food','A taste of the place','utensils','yellow']]){
    const section=document.createElement('section');section.className=`destination-guide-section joy-tone-${tone}`;const heading=joyText('h3',title);const i=document.createElement('i');i.dataset.lucide=icon;heading.prepend(i);section.append(heading);
    for(const item of data[key]||[]){const details=document.createElement('details');const summary=joyText('summary',item.title);details.append(summary,joyText('p',item.description));const source=joyText('small',`Wikipedia contributors · CC BY-SA · ${item.sourceUrl}`);details.append(source);section.append(details);}
    if(!data[key]?.length)section.append(joyText('p','No matching guide found. Try a city and country.'));grid.append(section);
  }
  const guides=document.createElement('details');guides.className='discovery-reference-guides';guides.append(joyText('summary','Destination, food & activity guides'),grid);host.append(guides);
  const budget=document.createElement('section');budget.className='destination-budget';budget.innerHTML='<h3>Build your trip budget</h3><p>Planning estimate in USD. Use your own daily allowance; flights and bookings are not included.</p><form id="destinationBudgetForm"><label>Days<input name="days" type="number" min="1" max="365" step="1" placeholder="Days" required></label><label>Travelers<input name="travelers" type="number" min="1" max="50" step="1" placeholder="People" required></label><label>Daily allowance per person (USD)<input name="daily" type="number" min="0.01" max="100000" step="0.01" placeholder="Stay, food, activities & rides" required></label><button type="submit">Estimate budget</button></form><p class="discovery-budget-total" role="status"></p>';
  const form=budget.querySelector('form'),output=budget.querySelector('[role=status]');form.addEventListener('submit',event=>{event.preventDefault();const v=new FormData(form);try{const cents=calculateDiscoveryBudget(v.get('days'),v.get('travelers'),v.get('daily'));output.textContent=`${(cents/100).toLocaleString(undefined,{style:'currency',currency:'USD'})} planning allowance for this trip. Not a live price quote.`;}catch(error){output.textContent=error.message;}});form.addEventListener('input',()=>output.textContent='');host.append(budget,joyText('p',`Guide data checked ${new Date(data.fetchedAt).toLocaleString()}. Reference material, not current opening hours or availability. Location suggestions: Photon / OpenStreetMap.`,'discovery-source'));window.lucide?.createIcons();
}
function discoveryThemeItems(data,theme) {
  const places=data.placeListings||[],excursions=data.excursions||[];
  const items=theme==='food' ? [...(data.restaurants||[]),...(data.markets||[]),...places.filter(x=>['food','markets'].includes(x.category)),...excursions.filter(x=>/market/i.test(x.title))] : theme==='outdoor' ? [...excursions.filter(x=>x.category==='Nature & outdoors'),...places.filter(x=>['outdoor','beaches'].includes(x.category))] : theme==='hidden' ? [...excursions.filter(x=>['Culture & history','Neighborhoods','Landmarks'].includes(x.category)),...places.filter(x=>['hidden','activities','attractions'].includes(x.category))] : [...excursions,...places.filter(x=>['activities','attractions'].includes(x.category))];
  const seen=new Set(),names=new Set();return items.filter(x=>{const key=(x.sourceUrl||x.title||'').toLowerCase(),name=String(x.title||'').normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().trim();if(!key||seen.has(key)||names.has(name))return false;seen.add(key);names.add(name);return true;});
}
function renderThemedDiscovery(host,data,theme) {
  const titles={food:'Taste something new',activities:'A little adventure',hidden:'Find the hidden gems',outdoor:'Slow down by the sea'};
  const intro={food:'Restaurants, markets, and local flavors to explore.',activities:'Excursions, attractions, and ideas for a memorable day out.',hidden:'Neighborhoods, cultural places, and local stories.',outdoor:'Beaches, waterfront places, parks, and outdoor escapes.'};
  const section=document.createElement('section');section.className='discovery-themed-results';
  const heading=joyText('h3',`${titles[theme]} · ${data.destination}`);heading.tabIndex=-1;section.append(heading,joyText('p',intro[theme]));
  const items=discoveryThemeItems(data,theme),grid=document.createElement('div');grid.className='discovery-excursion-grid';
  for(const item of items){
    if(item.kind!=='place_listing'){grid.append(createExcursionPhotoCard(item));continue;}
    const card=document.createElement('article');card.className='discovery-place-card';
    const category={food:'Restaurant',markets:'Market',beaches:'Beach',outdoor:'Park & outdoors',activities:'Museum',attractions:'Attraction',hidden:'Local place'}[item.category]||'Place to explore';
    card.append(joyText('small',category),joyText('h4',item.title),joyText('p',item.location||item.description));
    const button=workspaceButton(`View ${item.title}`,()=>openExcursionDetails({...item,category,description:[item.location,item.description].filter(Boolean).join(' · ')}));button.setAttribute('aria-haspopup','dialog');card.append(button);grid.append(card);
  }
  if(items.length)section.append(grid);else section.append(joyText('p','No matching places were found for this theme. Try a nearby city or a more specific destination.'));
  if(theme==='food'&&data.food?.length){const guides=document.createElement('details');guides.append(joyText('summary','Local flavors & food stories'));for(const item of data.food)guides.append(joyText('h4',item.title),joyText('p',item.description));section.append(guides);}
  section.append(joyText('p','Place listings and destination guides may be incomplete or outdated. These are places to research, not live opening hours or bookable tour availability.','discovery-source'),workspaceButton('All destination guides',()=>loadDestinationDiscovery(data.destination)));
  host.append(section);section.scrollIntoView({block:'start',behavior:'smooth'});heading.focus({preventScroll:true});
}

function renderOpenPlaceListings(host,data){
  if(!data.placeListings?.length)return;
  const section=document.createElement('section');section.className='discovery-excursions';
  section.append(joyText('h3','More places to explore'),joyText('p','Restaurants and museums near the destination center. OpenStreetMap listings may be incomplete or outdated; verify details before visiting.'));
  const grid=document.createElement('div');grid.className='discovery-excursion-grid';
  for(const item of data.placeListings){const article=document.createElement('article');article.className='journey-guide';article.append(joyText('h4',item.title),joyText('p',item.description));const details=document.createElement('details');details.append(joyText('summary','Source & license'),joyText('p',`${item.sourceLabel} · ${item.license} · ${item.sourceUrl} · ${item.licenseUrl}`));article.append(details);grid.append(article);}
  section.append(grid);host.append(section);
}
function renderDiscoveryFacts(host,data){
  renderOpenPlaceListings(host,data);
  const section=document.createElement('section');section.className='discovery-facts';section.setAttribute('aria-label','Destination fun facts');section.append(joyText('p','A LITTLE LOCAL WONDER','eyebrow'),joyText('h3',`Did you know?`));
  const list=document.createElement('div');list.className='discovery-fact-list';for(const fact of data.facts||[]){const item=document.createElement('article');item.append(joyText('h4',fact.sourceTitle),joyText('p',fact.text));const details=document.createElement('details');details.append(joyText('summary','Source & credit'),joyText('small',`Wikipedia contributors · CC BY-SA · ${fact.sourceUrl}`));item.append(details);list.append(item);}
  if(!list.children.length)list.append(joyText('p','No sourced facts found yet. Try a city and country for a closer match.'));section.append(list);host.append(section);
}
function renderDiscoveryExcursions(host,data){
  const section=document.createElement('section');section.className='discovery-excursions';section.setAttribute('aria-label','Destination excursion ideas');section.append(joyText('h3','Excursions to explore'),joyText('p','Places for a day out, a cultural stop, or a little adventure. Ideas to research, not bookable tours.'));
  const items=data.excursions||[],filters=document.createElement('div');filters.className='discovery-excursion-filters';filters.setAttribute('role','group');filters.setAttribute('aria-label','Excursion categories');const grid=document.createElement('div');grid.className='discovery-excursion-grid';
  for(const category of ['All',...new Set(items.map(item=>item.category))]){const button=workspaceButton(category,()=>{for(const child of grid.children)child.hidden=category!=='All'&&child.dataset.category!==category;for(const control of filters.children)control.setAttribute('aria-pressed',String(control===button));});button.setAttribute('aria-pressed',String(category==='All'));filters.append(button);}
  for(const item of items)grid.append(createExcursionPhotoCard(item));
  if(!items.length)section.append(joyText('p',data.excursionsUnavailable?'Excursion guides are temporarily unavailable. Search again to retry.':'No matching excursions found. Try a more specific city and country.'));else section.append(filters,grid);host.append(section);
}
function excursionVisitNotes(category){
  if(category==='Restaurants')return ['Confirm current opening hours and whether reservations are needed.','Check the latest menu, prices, dietary options, and accessibility with the restaurant.','This is a reference guide, not live restaurant availability.'];
  return ({'Culture & history':['Check ticket or timed-entry requirements.','Confirm current exhibitions, photography rules, and step-free access.'],'Nature & outdoors':['Check opening hours, local weather, and path conditions.','Confirm accessible routes, water availability, and any entry fees.'],Neighborhoods:['Choose your walking route and check transit options.','Confirm opening hours for any shops, markets, or stops you want to visit.'],Landmarks:['Check official access rules and timed-entry requirements.','Confirm accessibility, security restrictions, and any closures.']})[category]||['Confirm access, opening hours, tickets, and accessibility before visiting.'];
}
function renderDiscoveryRestaurants(host,data){
  const section=document.createElement('section');section.className='discovery-excursions';section.setAttribute('aria-label','Destination restaurant ideas');section.append(joyText('h3','A table worth discovering'),joyText('p','Notable restaurants to research. Check current hours, menus, and reservations before visiting.'));
  const grid=document.createElement('div');grid.className='discovery-excursion-grid';
  for(const item of data.restaurants||[])grid.append(createExcursionPhotoCard(item));
  if(grid.children.length)section.append(grid);else section.append(joyText('p',data.restaurantsUnavailable?'Restaurant guides are temporarily unavailable. Search again to retry.':'No matching restaurant guides found. Try a more specific city and country.'));
  host.append(section);
}
function excursionPhoto(photo,title,className=''){
  const frame=document.createElement('span');frame.className=`excursion-photo ${className}`;
  const fallback=joyText('span','Photo unavailable','excursion-photo-fallback');frame.append(fallback);
  if(photo?.url){const img=document.createElement('img');img.src=photo.url;img.alt=title;img.loading='lazy';img.decoding='async';img.referrerPolicy='no-referrer';img.width=800;img.height=500;const credit=joyText('small',`${photo.artist} · ${photo.license}`,'excursion-photo-credit');fallback.hidden=true;img.addEventListener('error',()=>{img.hidden=true;credit.hidden=true;fallback.hidden=false;},{once:true});frame.append(img,credit);}return frame;
}
function createExcursionPhotoCard(item){
  const card=document.createElement('article');card.className='discovery-excursion is-visual';card.dataset.category=item.category;
  const button=workspaceButton('',()=>openExcursionDetails(item));button.className='discovery-excursion-button';button.setAttribute('aria-label',`${item.title} · ${item.category}. Open details`);button.setAttribute('aria-haspopup','dialog');
  const inner=document.createElement('span');inner.className='excursion-flip-inner';
  const front=document.createElement('span');front.className='excursion-face excursion-front';front.setAttribute('aria-hidden','true');front.append(excursionPhoto(item.photo,item.title));const body=document.createElement('span');body.className='excursion-face-body';body.append(joyText('span',item.category,'discovery-excursion-category'),joyText('strong',item.title,'excursion-card-title'),joyText('span','Explore this place','excursion-card-action'));front.append(body);
  const back=document.createElement('span');back.className='excursion-face excursion-back';back.setAttribute('aria-hidden','true');back.append(joyText('span',item.category,'discovery-excursion-category'),joyText('strong',item.title,'excursion-card-title'),joyText('span',item.fact||item.description,'excursion-card-preview'),joyText('small',item.photo?`${item.photo.artist} · ${item.photo.license}`:'Wikipedia destination guide','excursion-card-credit'),joyText('span','Explore this place','excursion-card-action'));inner.append(front,back);button.append(inner);card.append(button);return card;
}
function openExcursionDetails(item){
  joyDialog(item.title,[]);const dialog=document.getElementById('journeyDetailDialog'),content=dialog.querySelector('.joy-detail-lines');content.classList.add('excursion-detail-content');content.append(excursionPhoto(item.photo,item.title,'excursion-detail-photo'));
  const tabs=document.createElement('div');tabs.className='excursion-detail-tabs';tabs.setAttribute('role','tablist');tabs.setAttribute('aria-label','Place information');const panel=document.createElement('div');panel.id='excursionInformationPanel';panel.className='excursion-information-panel';panel.setAttribute('role','tabpanel');panel.tabIndex=0;
  const sections=[['Overview',[item.category,item.description,item.kind==='place_listing'?'Map listing, not a confirmed reservation.':item.kind==='restaurant_idea'?'Restaurant guide, not a confirmed reservation.':'Excursion idea, not a confirmed reservation.']],['Fun fact',[item.fact||'No sourced fact is available for this place yet.']],['Before you go',excursionVisitNotes(item.category)],['Photo & source',item.photo?[`Photo: ${item.photo.title}`,`By: ${item.photo.artist}`,`License: ${item.photo.license}`,item.photo.sourceUrl,item.photo.licenseUrl||'', 'Card preview cropped to fit.']:['No licensed photo is available for this place.']]];
  const choose=index=>{for(const [i,button]of [...tabs.children].entries()){button.setAttribute('aria-selected',String(i===index));button.tabIndex=i===index?0:-1;}panel.setAttribute('aria-labelledby',`excursionInfoTab${index}`);panel.replaceChildren(...sections[index][1].filter(Boolean).map(line=>joyText('p',line)));if(index===0||index===1||index===3)panel.append(joyText('small',`Reference: ${item.sourceLabel||'Wikipedia contributors'} · ${item.license||'CC BY-SA'} · ${item.sourceUrl}`));};
  sections.forEach(([label],index)=>{const button=workspaceButton(label,()=>choose(index));button.id=`excursionInfoTab${index}`;button.setAttribute('role','tab');button.setAttribute('aria-controls',panel.id);button.addEventListener('keydown',event=>{let next;if(event.key==='ArrowRight')next=(index+1)%sections.length;if(event.key==='ArrowLeft')next=(index+sections.length-1)%sections.length;if(event.key==='Home')next=0;if(event.key==='End')next=sections.length-1;if(next!==undefined){event.preventDefault();choose(next);tabs.children[next].focus();}});tabs.append(button);});content.append(tabs,panel);choose(0);
}
function calculateDiscoveryBudget(days,travelers,daily){const d=Number(days),t=Number(travelers);if(!Number.isInteger(d)||d<1||d>365||!Number.isInteger(t)||t<1||t>50||!/^\d{1,6}(\.\d{1,2})?$/.test(String(daily)))throw new Error('Enter valid days, travelers, and a daily amount with up to two decimals.');const [whole,fraction='']=String(daily).split('.');const cents=Number(whole)*100+Number(fraction.padEnd(2,'0'));if(cents<=0||cents>10000000)throw new Error('Enter a daily allowance greater than zero and up to $100,000.');return d*t*cents;}
function renderPlanningPlay(target){
  if(!['letsPlan','itineraryAlerts'].includes(target))return;const panel=document.getElementById(target);const parent=target==='letsPlan'?panel.querySelector('.planning-studio-content'):panel.querySelector('.trip-itinerary-workspace');if(!parent)return;
  parent.querySelector('.planning-play-widgets')?.remove();const grid=document.createElement('div');grid.className='planning-play-widgets joy-widget-grid';
  const destination=state.accountData.activeTrip?.destination||'';
  const models=[['Dream it','sparkles','pink','A destination, a mood, a possibility.',()=>{navigateSafely('exploreDrops',{updateHistory:true});if(destination){document.querySelector('#destinationDiscoveryInput').value=destination;loadDestinationDiscovery(destination);}}],['Make it yours','notebook-pen','aqua','Dates, travel style, budget, and the people coming along.',openWorkspacePlanning],['Find your kind of fun','map-pinned','yellow','Food discoveries, local guides, and memorable little detours.',()=>navigateSafely('exploreDrops',{updateHistory:true})],['Bring your people','users-round','green',state.accountData.activeTrip?'Invite your travel companions into the plan.':'Save a trip, then invite your travel companions.',()=>state.accountData.activeTrip?openTripInviteDialog():openWorkspacePlanning()]];
  const activeModels=target==='itineraryAlerts'?tripItineraryWidgetModels(state.accountData.activeTrip,state.accountData.activeTrip?.id===state.activeTripId?state.accountData.records||{}:{}):models;
  for(const [title,icon,tone,copy,action,lines]of activeModels){const button=document.createElement('button');button.type='button';button.className=`joy-flip-widget joy-tone-${tone}`;button.setAttribute('aria-label',`${title}: ${copy}`);const inner=document.createElement('span');inner.className='joy-flip-inner';const front=document.createElement('span');front.className='joy-widget-front';front.setAttribute('aria-hidden','true');front.innerHTML=`<i data-lucide="${icon}"></i>`;front.prepend(coastalWidgetPhoto(title));front.append(joyText('strong',title),joyText('span',copy),joyText('small',lines?'View trip details':'Explore this idea'));const back=document.createElement('span');back.className='joy-widget-back';back.setAttribute('aria-hidden','true');back.append(joyText('strong',title),joyText('span',lines?lines.slice(0,3).join(' · '):copy),joyText('small','Open'));inner.append(front,back);button.append(inner);button.addEventListener('click',()=>joyDialog(title,lines||[copy],{label:lines?'View itinerary':'Let\'s go',run:action}));grid.append(button);}
  const banner=parent.querySelector('.trip-plan-banner,.planning-studio-header');if(banner)banner.after(grid);else parent.prepend(grid);
  for(const id of ['letsPlanDestinationInput','tripDestinationInput','globalSearchInput'])attachLocationSuggestions(document.getElementById(id),id==='globalSearchInput'?place=>{navigateSafely('exploreDrops',{updateHistory:true});document.querySelector('#destinationDiscoveryInput').value=place.label;loadDestinationDiscovery(place.label);}:null);
  window.lucide?.createIcons();
}
