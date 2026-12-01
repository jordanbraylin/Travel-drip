/* Proposals are suggestions; saving adds planned activities, never bookings. */
let aiProposalRequest=0;
function proposalAnswerKey(answers=state.aiPlanner.answers){return JSON.stringify(Object.fromEntries(Object.entries(answers).sort(([a],[b])=>a.localeCompare(b))));}
function currentAiProposal(){const p=state.aiPlanner.proposal;let key='';try{key=proposalAnswerKey(JSON.parse(p?.answerKey||'{}'));}catch{}return p&&p.ownerId===state.session?.user?.id&&key===proposalAnswerKey()?p:null;}
function resetAiTripProposal(){aiProposalRequest++;delete state.aiPlanner.proposal;delete state.aiPlanner.generating;document.getElementById('aiProposalSaveDialog')?.close();}
function proposalNode(tag,text,className=''){const n=document.createElement(tag);n.textContent=text||'';n.className=className;return n;}
function renderAiTripProposal(){
 const thread=document.getElementById('conciergeThread')||document.querySelector('.ai-planner-chat');if(!thread)return;
 let host=document.getElementById('aiProposalResult');if(!host){host=proposalNode('section','','ai-proposal-result');host.id='aiProposalResult';host.setAttribute('aria-label','Your trip idea');thread.append(host);}host.replaceChildren();
 const packet=currentAiProposal(),busy=Boolean(state.aiPlanner.generating);const button=workspaceButton(busy?'Building your trip idea…':packet?'Refresh my trip idea':'Build my trip idea',()=>generateAiTripProposal(),true);button.disabled=busy;host.append(button);
 if(busy){host.append(proposalNode('p','Matching your selections with destination guides. This may take a few moments.'));return;}
 if(!packet)return;
 const restoredStatus=document.getElementById('aiPlannerStatus');if(restoredStatus?.textContent.startsWith('No planning session saved'))restoredStatus.textContent='Your saved trip idea is ready. Review it or refresh it below.';
 const p=packet.proposal;host.append(proposalNode('small',packet.sourceLabel),proposalNode('h3',p.title),proposalNode('p',p.summary));
 host.append(workspaceButton('See the day-by-day plan',()=>host.querySelector('.ai-proposal-day')?.scrollIntoView({block:'start',behavior:'smooth'})));
 if(!packet.generated)host.append(proposalNode('p','Generative AI is temporarily unavailable. This guided proposal still uses your selections; you can retry AI.','small'));
 for(const [i,day]of p.days.entries()){const card=proposalNode('article','','ai-proposal-day');card.append(proposalNode('h4',`Day ${i+1} · ${day.title.replace(/^Day\s+\d+\s*[:·-]?\s*/i,'')}`));for(const a of day.activities){const block=proposalNode('div');block.append(proposalNode('strong',`${a.period} · ${a.title}`),proposalNode('p',a.note));if(a.sourceUrl){const link=proposalNode('a','Reference guide');link.href=a.sourceUrl;link.target='_blank';link.rel='noopener noreferrer';block.append(link);}card.append(block);}host.append(card);}
 const notes=proposalNode('details');notes.append(proposalNode('summary','Your preferences & things to confirm'));for(const text of p.planningNotes||[])notes.append(proposalNode('p',text));host.append(notes,workspaceButton('Save this itinerary to a trip',openAiProposalSave,true));
 if(packet.savedTripId)host.append(workspaceButton('Open saved itinerary',async()=>{await selectAccountTrip(packet.savedTripId);navigateSafely('itineraryAlerts',{updateHistory:true});}));
}
async function generateAiTripProposal(){
 if(state.aiPlanner.generating)return;
 const owner=state.session?.user?.id,key=proposalAnswerKey(),request=++aiProposalRequest;
 state.aiPlanner.generating=true;renderAiTripProposal();const status=document.getElementById('aiPlannerStatus');if(status)status.textContent='Building a trip idea from your selections…';
 try{const result=await liveSearchApiRequest('/api/ai-planner',{method:'POST',body:JSON.stringify({intent:'itinerary',answers:state.aiPlanner.answers})});
 if(request!==aiProposalRequest||owner!==state.session?.user?.id||key!==proposalAnswerKey())return;
 if(!result.proposal?.days?.length)throw new Error('No itinerary was returned. Please retry.');
 state.aiPlanner.proposal={...result,id:crypto.randomUUID(),answerKey:key,ownerId:owner};delete state.aiPlanner.generating;saveAiPlannerState();renderAiPlanner();
 if(status)status.textContent=result.generated?'Your AI trip idea is ready. Review it and choose where to save.':'Your guided trip idea is ready. AI is temporarily unavailable; retry when convenient.';
 const host=document.getElementById('aiProposalResult'),thread=document.getElementById('conciergeThread');if(thread&&host)thread.scrollTop=host.offsetTop-thread.offsetTop;
 }catch(error){if(request!==aiProposalRequest||owner!==state.session?.user?.id)return;if(status)status.textContent=error.message;}
 finally{if(request===aiProposalRequest){delete state.aiPlanner.generating;renderAiTripProposal();}}
}
function openAiProposalSave(){
 const packet=currentAiProposal();if(!packet)return generateAiTripProposal();
 if(!state.session?.user){joyDialog('Sign in to save',['Sign in before saving this itinerary to your private account.']);return;}
 if(packet.savedTripId){joyDialog('This itinerary is already saved',['Open its saved activities to edit dates and details. Regenerate a new idea to save another version.'],{label:'Open saved itinerary',run:async()=>{await selectAccountTrip(packet.savedTripId);navigateSafely('itineraryAlerts',{updateHistory:true});}});return;}
 const owner=state.session.user.id;const p=packet.proposal;
 document.getElementById('aiProposalSaveDialog')?.remove();const dialog=document.createElement('dialog');dialog.id='aiProposalSaveDialog';dialog.className='joy-dialog';dialog.setAttribute('aria-label','Save your trip idea');
 dialog.append(proposalNode('h2','Save your trip idea'),workspaceButton('Close',()=>dialog.close()));
 const form=document.createElement('form');form.className='trip-travel-form';form.innerHTML='<label>Save to<select name="trip"></select></label><label>Trip name<input name="title" maxlength="140" required></label><label>First itinerary date<input name="startsOn" type="date" required></label><p>Times are proposed morning (9 AM), afternoon (2 PM), and evening (6 PM) in your device time zone. Review them after saving. No reservations are made.</p><p role="status" aria-live="polite"></p><button type="submit" class="primary-button">Save planned activities</button>';
 const select=form.elements.trip;const fresh=proposalNode('option','Create a new trip from this idea');fresh.value='new';select.append(fresh);
 for(const trip of state.accountData.trips||[]){if(trip.owner_user_id!==owner&&!['owner','admin','organizer','team_lead'].includes(trip.myRole))continue;const o=proposalNode('option',`${trip.title} · ${trip.destination||'No destination'}`);o.value=trip.id;select.append(o);}
 if(packet.createdTripId)select.value=packet.createdTripId;
 form.elements.title.value=p.title;const date=String(state.aiPlanner.answers.dates||'').match(/\d{4}-\d{2}-\d{2}/)?.[0];if(date)form.elements.startsOn.value=date;
 const status=form.querySelector('[role=status]');
 select.addEventListener('change',()=>{const trip=state.accountData.trips.find(t=>t.id===select.value);status.textContent=trip?`This adds ${p.days.length*3} planned activities for ${p.destination} to ${trip.title}. Existing bookings remain in place.`:'';});
 form.addEventListener('submit',async event=>{event.preventDefault();if(!form.reportValidity()||owner!==state.session?.user?.id)return;const button=form.querySelector('[type=submit]');button.disabled=true;status.textContent='Saving planned activities…';
 try{let tripId=select.value;const start=form.elements.startsOn.value;
 if(tripId==='new'){
 if(packet.createdTripId)tripId=packet.createdTripId;else{const end=new Date(`${start}T12:00:00`);end.setDate(end.getDate()+p.days.length-1);const type=state.aiPlanner.answers.tripType||'';
 const result=await apiRequest('/api/trips',{method:'POST',body:JSON.stringify({title:form.elements.title.value,destination:p.destination,tripType:/solo/i.test(type)?'solo_trip':/cruise/i.test(type)?'cruise_vacation':/corporate/i.test(type)?'corporate_retreat':'group_trip',startsOn:start,endsOn:[end.getFullYear(),String(end.getMonth()+1).padStart(2,'0'),String(end.getDate()).padStart(2,'0')].join('-'),privacy:'invite_only'})});if(owner!==state.session?.user?.id)return;if(!result.trip?.id)throw new Error('The trip was not saved.');packet.createdTripId=result.trip.id;tripId=result.trip.id;saveAiPlannerState();}}
 const items=p.days.flatMap((day,i)=>day.activities.map((a,j)=>{const date=new Date(`${start}T${['09','14','18'][j]}:00:00`);date.setDate(date.getDate()+i);return {title:a.title,startsAt:date.toISOString(),location:p.destination,note:a.note,sourceUrl:a.sourceUrl};}));
 const result=await apiRequest('/api/ai-planner',{method:'POST',body:JSON.stringify({intent:'save_itinerary',tripId,proposalId:packet.id,title:p.title,destination:p.destination,items})});if(owner!==state.session?.user?.id)return;if(result.savedCount!==items.length)throw new Error('Save confirmation is incomplete. Retry without duplicating activities.');
 packet.savedTripId=tripId;saveAiPlannerState();if(typeof rememberConciergeProposal==='function')await rememberConciergeProposal(packet).catch(()=>{});dialog.close();await loadAccountData();await selectAccountTrip(tripId);navigateSafely('itineraryAlerts',{updateHistory:true});
 }catch(error){if(owner===state.session?.user?.id)status.textContent=error.message;}finally{button.disabled=false;}});
 dialog.append(form);document.body.append(dialog);dialog.addEventListener('close',()=>dialog.remove(),{once:true});dialog.showModal();
}
function exportAiProposal(){const packet=currentAiProposal();if(!packet)return generateAiTripProposal();const p=packet.proposal;const text=[p.title,p.summary,...p.days.flatMap((day,i)=>[`Day ${i+1}: ${day.title}`,...day.activities.map(a=>`${a.period}: ${a.title}\n${a.note}`)]),...p.planningNotes].join('\n\n');const url=URL.createObjectURL(new Blob([text],{type:'text/plain;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download='travel-drip-trip-idea.txt';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
