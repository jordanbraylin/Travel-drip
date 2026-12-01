/* Private, trip-scoped concierge conversation. Public research is projected on the server. */
let personalConcierge={key:'',data:null,pending:false,generation:0};
function resetPersonalConcierge(){personalConcierge={key:'',data:null,pending:false,generation:personalConcierge.generation+1};document.getElementById('conciergePreferencesDialog')?.close();}
function personalKey(){return `${state.session?.user?.id||''}:${state.accountData.activeTrip?.id||''}`;}
function personalNode(tag,text='',className=''){const n=document.createElement(tag);n.textContent=text;n.className=className;return n;}
function setPersonalMode(mode){const shell=document.querySelector('.concierge-layout');if(!shell)return;shell.dataset.conciergeMode=mode==='guided'?'guided':'natural';shell.querySelectorAll('[data-personal-mode]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.personalMode===shell.dataset.conciergeMode)));if(mode==='guided')setConciergeView('conversation');}
function initializePersonalConcierge(){
 const shell=document.querySelector('.concierge-layout'),thread=document.getElementById('conciergeThread');if(!shell||!thread||shell.dataset.personalInitialized)return;
 shell.dataset.personalInitialized='true';shell.dataset.conciergeMode='natural';
 const switcher=personalNode('div','','personal-mode-switch');switcher.setAttribute('role','group');switcher.setAttribute('aria-label','Concierge style');
 for(const [mode,label]of [['natural','Concierge chat'],['guided','Guided questions']]){const b=workspaceButton(label,()=>{setPersonalMode(mode);renderPersonalConcierge();});b.dataset.personalMode=mode;b.setAttribute('aria-pressed',String(mode==='natural'));switcher.append(b);}shell.querySelector('.concierge-chat-header').append(switcher);
 const guided=document.getElementById('aiPlannerFreeformInput')?.closest('.ai-planner-input-row');if(guided){const wrapper=personalNode('div','','guided-composer-wrapper');guided.before(wrapper);wrapper.append(guided);}
 const log=personalNode('div','','personal-concierge-thread');log.id='personalConciergeThread';log.setAttribute('aria-live','polite');thread.prepend(log);
 const form=personalNode('form','','personal-concierge-composer');form.innerHTML='<label class="sr-only" for="personalConciergeInput">Message your concierge</label><textarea id="personalConciergeInput" rows="2" maxlength="1600" placeholder="Tell me what would make this trip yours…" required></textarea><button type="submit" class="primary-button">Send to concierge</button><p role="status" aria-live="polite"></p>';
 form.addEventListener('submit',event=>{event.preventDefault();const input=form.querySelector('textarea');if(input.value.trim())void sendPersonalMessage(input.value.trim());});shell.querySelector('.concierge-composer').append(form);
 const summary=personalNode('div','','personal-concierge-summary');summary.id='personalConciergeSummary';shell.querySelector('.concierge-trip-details')?.prepend(summary);
 const guide=personalNode('div','','personal-concierge-guide');guide.id='personalConciergeGuide';shell.querySelector('.concierge-outline')?.append(guide);
}
function personalStatus(message){const node=document.querySelector('.personal-concierge-composer [role=status]');if(node)node.textContent=message;}
async function loadPersonalConcierge(force=false){
 const key=personalKey();if(personalConcierge.key===key&&!force&&(personalConcierge.data||personalConcierge.pending))return;
 const generation=personalConcierge.generation+1;personalConcierge={key,data:null,pending:true,generation};renderPersonalConcierge();
 try{const data=await apiRequest('/api/concierge?tripId='+encodeURIComponent(state.accountData.activeTrip?.id||''));if(generation!==personalConcierge.generation||key!==personalKey())return;personalConcierge.data=data;personalStatus('Your private trip memory is ready.');}
 catch(error){if(generation===personalConcierge.generation){personalStatus(error.message);personalConcierge.error=error.message;}}
 finally{if(generation===personalConcierge.generation){personalConcierge.pending=false;renderPersonalConcierge();}}
}
function personalAction(action){
 if(action==='generate')return generatePersonalIdea();
 if(action==='preferences')return openConciergePreferences();
 if(action==='budget'){document.getElementById('personalConciergeInput').value='My budget target is ';document.getElementById('personalConciergeInput').focus();return;}
 if(action==='transport'){navigateSafely('transportationPanel',{updateHistory:true});return;}
 if(action==='travel_details'){navigateSafely('importantInfo',{updateHistory:true});return;}
 if(action==='documents'){navigateSafely('importantInfo',{updateHistory:true});return;}
 if(action==='food'||action==='experiences'){const destination=personalConcierge.data?.answers?.destination||state.accountData.activeTrip?.destination||'';navigateSafely('exploreDrops',{updateHistory:true});const input=document.getElementById('destinationDiscoveryInput');if(input&&destination){input.value=destination;void loadDestinationDiscovery(destination,action==='food'?'food':'activities');}return;}
}
function renderPersonalConcierge(){
 if(!state.session?.user||!document.getElementById('aiTravelPlanner'))return;initializePersonalConcierge();
 const host=document.getElementById('personalConciergeThread');if(!host)return;
 if(!state.accountData.loaded||state.accountData.loading){host.replaceChildren(personalNode('p','Opening your trip memory…'));return;}
 if(personalConcierge.key!==personalKey()){void loadPersonalConcierge();return;}
 const data=personalConcierge.data,form=document.querySelector('.personal-concierge-composer');if(form){form.querySelector('button').disabled=personalConcierge.pending;form.querySelector('textarea').disabled=personalConcierge.pending;}
 host.replaceChildren();if(!data){host.append(personalNode('p',personalConcierge.pending?'Opening your private trip memory…':personalConcierge.error||'Your concierge is ready when you are.'));if(!personalConcierge.pending)host.append(workspaceButton('Retry trip memory',()=>loadPersonalConcierge(true)));return;}
 if(!data.messages.length)host.append(personalNode('p',data.greeting,'personal-bubble assistant'));
 for(const message of data.messages){const bubble=personalNode('article','',`personal-bubble ${message.role==='user'?'user':'assistant'}`);bubble.append(personalNode('small',message.role==='user'?'You':'Your Travel-Drip concierge'),personalNode('p',message.text));
  for(const source of message.sources||[])if(/^https:\/\//.test(source.url||'')){const link=personalNode('a',source.title);link.href=source.url;link.target='_blank';link.rel='noopener noreferrer';bubble.append(link);}
  const actions=personalNode('div','','personal-action-row');for(const action of message.actions||[])actions.append(workspaceButton(action.label,()=>personalAction(action.action)));bubble.append(actions);host.append(bubble);
 }
 if(personalConcierge.pending)host.append(personalNode('p','Let me look into that…','personal-bubble assistant'));
 const proposal=data.proposal;if(proposal?.proposal){const p=proposal.proposal,section=personalNode('section','','personal-trip-idea');section.append(personalNode('small',proposal.generated?'AI trip proposal':'Guided trip proposal'),personalNode('h3',p.title),personalNode('p',p.summary));
 for(const [index,day]of p.days.entries()){const card=personalNode('details','','ai-proposal-day');card.open=index===0;card.append(personalNode('summary',`Day ${index+1} · ${day.title.replace(/^Day\s+\d+\s*[:·-]?\s*/i,'')}`));for(const item of day.activities)card.append(personalNode('strong',`${item.period} · ${item.title}`),personalNode('p',item.note));section.append(card);}
 section.append(workspaceButton('Save this trip idea',()=>{activatePersonalProposal();openAiProposalSave();}),workspaceButton('Refresh this idea',generatePersonalIdea));host.append(section);}
 const prompts=personalNode('div','','personal-action-row');for(const prompt of ['Find something we’ll love','Help us find common ground','Build our trip idea'])prompts.append(workspaceButton(prompt,()=>sendPersonalMessage(prompt)));host.append(prompts);
 const summary=document.getElementById('personalConciergeSummary');if(summary){summary.replaceChildren(personalNode('h3','Your trip, remembered'),personalNode('p',data.trip?.title||'A new adventure'),personalNode('p',data.answers.destination||'Destination to discover'),personalNode('p',data.answers.dates||'Dates to decide'),personalNode('p',data.answers.budget?`Budget target: ${data.answers.budget}`:'Budget to decide'),personalNode('p',data.answers.interests||'Tell me what you love'),workspaceButton('Choose a destination',openConciergeDestination),workspaceButton('Share my group preferences',openConciergePreferences),workspaceButton('Refresh trip memory',()=>loadPersonalConcierge(true)));}
 const guide=document.getElementById('personalConciergeGuide');if(guide){guide.replaceChildren(personalNode('h3','A little ahead of you'));for(const tip of data.proactive||[])guide.append(workspaceButton(tip.label,()=>personalAction(tip.action)));guide.append(personalNode('p',data.group.participants?`${data.group.participants} travelers have shared preferences.`:'Group preferences appear when travelers choose to share them.'));}
}
async function sendPersonalMessage(message,updates={}){
 if(personalConcierge.pending||!personalConcierge.data)return;const key=personalKey(),tripId=state.accountData.activeTrip?.id||'',generation=personalConcierge.generation;
 personalConcierge.pending=true;renderPersonalConcierge();personalStatus('Thinking through your trip…');
 try{const data=await apiRequest('/api/concierge',{method:'POST',body:JSON.stringify({tripId,message,updates})});if(generation!==personalConcierge.generation||key!==personalKey())return;personalConcierge.data=data;const input=document.getElementById('personalConciergeInput');if(input)input.value='';personalStatus('Saved privately to this trip’s concierge memory.');personalConcierge.pending=false;renderPersonalConcierge();const thread=document.getElementById('conciergeThread');if(thread)thread.scrollTop=thread.scrollHeight;if(data.autoGenerate)await generatePersonalIdea();}
 catch(error){if(key===personalKey())personalStatus(error.message);}finally{if(generation===personalConcierge.generation){personalConcierge.pending=false;renderPersonalConcierge();}}
}
function activatePersonalProposal(){const data=personalConcierge.data;if(!data?.proposal)return;state.aiPlanner.answers={...data.answers};state.aiPlanner.proposal={...data.proposal,ownerId:state.session.user.id};saveAiPlannerState();}
async function generatePersonalIdea(){
 const data=personalConcierge.data;if(!data||personalConcierge.pending)return;const key=personalKey();personalConcierge.pending=true;renderPersonalConcierge();personalStatus('Putting your trip idea together…');
 try{resetAiTripProposal();state.aiPlanner.answers={...data.answers};
 const group=data.group;if(group.participants){state.aiPlanner.answers.interests=[...new Set([...(data.answers.interests||'').split(', ').filter(Boolean),...group.interests.map(x=>x.name)])].join(', ');if(group.budgetPerPersonUsd&&!data.answers.budget)state.aiPlanner.answers.budget=`Under $${group.budgetPerPersonUsd} per person`;state.aiPlanner.answers.pace=group.paceMix.includes('Relaxed')?'Relaxed':'Balanced';}
 data.answers={...state.aiPlanner.answers};const firstMissing=aiPlannerSteps.findIndex(step=>!Object.hasOwn(data.answers,step.key));state.aiPlanner.step=firstMissing<0?aiPlannerSteps.length:firstMissing;await generateAiTripProposal();if(key!==personalKey())return;const packet=currentAiProposal();if(!packet)throw new Error('Your trip idea could not be generated. Please retry.');data.proposal=packet;
 await apiRequest('/api/concierge',{method:'POST',body:JSON.stringify({tripId:data.trip?.id||'',action:'save_proposal',proposal:packet,answers:data.answers})});personalStatus('Your trip idea is ready and saved privately. Review it before adding activities to a trip.');}
 catch(error){if(key===personalKey())personalStatus(error.message);}finally{if(key===personalKey()){personalConcierge.pending=false;renderPersonalConcierge();const thread=document.getElementById('conciergeThread');if(thread)thread.scrollTop=thread.scrollHeight;}}
}
async function rememberConciergeProposal(packet){if(personalConcierge.data?.proposal?.id!==packet.id)return;await apiRequest('/api/concierge',{method:'POST',body:JSON.stringify({tripId:packet.savedTripId||personalConcierge.data.trip?.id||'',action:'save_proposal',proposal:packet,answers:state.aiPlanner.answers})});}
function openConciergePreferences(){
 const trip=state.accountData.activeTrip;if(!trip){joyDialog('Bring your people',['Choose or create a trip before collecting group preferences.']);return;}
 const owner=state.session?.user?.id,tripId=trip.id;const dialog=document.createElement('dialog');dialog.id='conciergePreferencesDialog';dialog.className='joy-dialog';dialog.setAttribute('aria-label','My group travel preferences');dialog.append(personalNode('h2','Your kind of trip'),workspaceButton('Close',()=>dialog.close()),personalNode('p','Share only what you choose. Your private concierge conversation is never shared with the group.'));
 const form=document.createElement('form');form.className='trip-travel-form';form.innerHTML='<fieldset><legend>What would you enjoy?</legend></fieldset><label>Pace<select name="pace"><option>Balanced</option><option>Relaxed</option><option>Active</option></select></label><label>Personal budget per person (USD, optional)<input name="budget" type="number" min="0" max="1000000" step="0.01"></label><label><input name="shared" type="checkbox"> Share these preferences with active members of this trip</label><p role="status"></p><button type="submit" class="primary-button">Save my preferences</button>';
 const own=personalConcierge.data?.ownPreferences;if(own){form.elements.pace.value=own.pace||'Balanced';form.elements.budget.value=own.budgetPerPersonUsd||'';form.elements.shared.checked=own.shared===true;}
 const fieldset=form.querySelector('fieldset');for(const interest of ['Beaches','Food and Dining','Nightlife','Adventure','Museums','Shopping','Wellness','Local Culture','Photography']){const label=personalNode('label',interest);const check=document.createElement('input');check.type='checkbox';check.name='interest';check.value=interest;check.checked=own?.interests?.includes(interest)||false;label.prepend(check);fieldset.append(label);}
 form.addEventListener('submit',async event=>{event.preventDefault();const button=form.querySelector('[type=submit]'),status=form.querySelector('[role=status]');button.disabled=true;try{const result=await apiRequest('/api/concierge',{method:'POST',body:JSON.stringify({tripId,action:'preferences',preferences:{shared:form.elements.shared.checked,pace:form.elements.pace.value,budgetPerPersonUsd:Number(form.elements.budget.value||0),interests:[...form.querySelectorAll('[name=interest]:checked')].map(n=>n.value)}})});if(owner!==state.session?.user?.id||tripId!==state.accountData.activeTrip?.id)return;if(!result.saved)throw new Error('Preferences were not saved.');status.textContent=result.shared?'Saved and shared with this trip.':'Saved privately. The group cannot see these preferences.';await loadPersonalConcierge(true);}catch(error){status.textContent=error.message;}finally{button.disabled=false;}});dialog.append(form);document.body.append(dialog);dialog.addEventListener('close',()=>dialog.remove(),{once:true});dialog.showModal();
}

function openConciergeDestination(){
 const dialog=document.createElement('dialog');dialog.className='joy-dialog';dialog.setAttribute('aria-label','Choose a concierge destination');dialog.append(personalNode('h2','Where should we explore?'),workspaceButton('Close',()=>dialog.close()));
 const form=document.createElement('form');form.className='trip-travel-form';form.innerHTML='<label>Destination<input name="destination" type="search" maxlength="120" required placeholder="City and country"></label><button type="submit" class="primary-button">Explore this destination</button>';
 form.elements.destination.value=personalConcierge.data?.answers?.destination||'';attachLocationSuggestions(form.elements.destination);form.addEventListener('submit',event=>{event.preventDefault();if(!form.reportValidity())return;const destination=form.elements.destination.value.trim();dialog.close();void sendPersonalMessage('Let’s explore this destination.',{destination});});dialog.append(form);document.body.append(dialog);dialog.addEventListener('close',()=>dialog.remove(),{once:true});dialog.showModal();
}
