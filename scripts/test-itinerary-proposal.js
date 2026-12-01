import assert from 'node:assert/strict';
import {createItineraryProposal,proposalPreferences,validateGeneratedDays} from '../server/api/_itinerary-proposal.js';
import {saveItineraryProposal,proposalScheduleRows} from '../server/api/_save-itinerary-proposal.js';
const savedFetch=globalThis.fetch,env={GEMINI_API_KEY:process.env.GEMINI_API_KEY,GEMINI_FREE_TIER_CONFIRMED:process.env.GEMINI_FREE_TIER_CONFIRMED};
const guides={excursions:[{title:'Museum',description:'Public museum guide',sourceUrl:'https://en.wikipedia.org/?curid=1',category:'Museums'}],restaurants:[{title:'Market',description:'Public restaurant guide',sourceUrl:'https://en.wikipedia.org/?curid=2',category:'Food'}]};
const answers={destination:'Paris, France',tripType:'Solo Travel',interests:'Museums',dates:'3 days',budget:'PRIVATE-BUDGET $900',travelers:'PRIVATE-TRAVELERS',accessibility:'PRIVATE-MEDICAL',dining:'PRIVATE-ALLERGY',accommodations:'Boutique hotel',transportation:'Public transit'};
try{
 delete process.env.GEMINI_FREE_TIER_CONFIRMED;
 const fallback=await createItineraryProposal(answers,{discover:async()=>guides});assert.equal(fallback.generated,false);assert.equal(fallback.proposal.days.length,3);assert.equal(fallback.proposal.days[0].activities.length,3);assert.equal(fallback.proposal.budget,answers.budget);assert.match(fallback.proposal.planningNotes.join(' '),/PRIVATE-MEDICAL/);
 assert.equal(proposalPreferences({destination:'Recommend destinations',interests:'Adventure',dates:'Long weekend'}).destination,'Marrakesh, Morocco');
 assert.equal(proposalPreferences({dates:'2027-01-01 to 2027-01-03'}).days,3);assert.equal(proposalPreferences({dates:'30 days'}).days,14);
 assert.throws(()=>proposalPreferences({destination:'Private details {booking:123}'}));
 process.env.GEMINI_FREE_TIER_CONFIRMED='true';process.env.GEMINI_API_KEY='test-only';let sent;
 const generated={title:'Paris art escape',summary:'A museum-focused trip with a flexible pace.',days:Array.from({length:3},()=>({title:'A cultural day',activities:[{sourceIndex:0,note:'Explore the supplied museum.'},{sourceIndex:-1,note:'Leave time for lunch and transit.'},{sourceIndex:1,note:'Research local food options.'}]}))};
 globalThis.fetch=async(url,options)=>{assert.ok(String(url).startsWith('https://generativelanguage.googleapis.com/'));sent=JSON.parse(options.body);return {ok:true,json:async()=>({candidates:[{finishReason:'STOP',content:{parts:[{text:JSON.stringify(generated)}]}}]})};};
 const result=await createItineraryProposal(answers,{discover:async()=>guides});assert.equal(result.generated,true);assert.equal(result.proposal.days[0].activities[0].title,'Museum');assert.equal(result.proposal.days[0].activities[2].sourceUrl,guides.restaurants[0].sourceUrl);assert.doesNotMatch(JSON.stringify(sent),/PRIVATE-BUDGET|PRIVATE-TRAVELERS|PRIVATE-MEDICAL|PRIVATE-ALLERGY/);assert.match(JSON.stringify(sent),/Museums|Boutique hotel|Public transit/);assert.match(JSON.stringify(sent),/Budget-conscious/);assert.equal(sent.tools,undefined);
 assert.throws(()=>validateGeneratedDays({...generated,days:[]},proposalPreferences(answers),guides.excursions));assert.throws(()=>validateGeneratedDays({...generated,days:generated.days.map(day=>({...day,activities:day.activities.map(a=>({...a,note:'Enjoy free admission'}))}))},proposalPreferences(answers),[...guides.excursions,...guides.restaurants]));
 globalThis.fetch=async()=>({ok:false,status:429});const limited=await createItineraryProposal(answers,{discover:async()=>guides});assert.equal(limited.generated,false);assert.equal(limited.proposal.days.length,3);assert.equal(limited.aiErrorCode,'provider_quota_or_rate_limit');
 const unavailable=await createItineraryProposal(answers,{discover:async()=>{throw new Error('no guide');}});assert.equal(unavailable.proposal.days.length,3);assert.match(unavailable.proposal.planningNotes.join(' '),/without verified venues/);
}finally{globalThis.fetch=savedFetch;for(const [name,value]of Object.entries(env))if(value===undefined)delete process.env[name];else process.env[name]=value;}
const body={tripId:'11111111-1111-4111-a111-111111111111',proposalId:'22222222-2222-4222-a222-222222222222',destination:'Paris',title:'Trip idea',items:[{title:'Museum',startsAt:'2027-01-01T09:00:00Z',note:'Planned, not booked',sourceUrl:'https://en.wikipedia.org/?curid=1'}]};
const rows=proposalScheduleRows(body,'owner');assert.deepEqual(rows,proposalScheduleRows(body,'owner'),'Retries must use the same IDs');assert.notEqual(rows[0].id,proposalScheduleRows(body,'another-owner')[0].id);assert.notEqual(rows[0].id,proposalScheduleRows({...body,tripId:'33333333-3333-4333-a333-333333333333'},'owner')[0].id);assert.equal(rows[0].details.providerConfirmed,false);assert.equal(rows[0].created_by,'owner');assert.throws(()=>proposalScheduleRows({...body,items:[]},'owner'));assert.throws(()=>proposalScheduleRows({...body,items:[{title:'No date'}]},'owner'));
console.log('Itinerary proposals passed: preference-driven AI, private-field boundary, sourced venues, complete fallback, duration validation, stable save IDs and planned-only records.');

let savedRows=[],writes=0,allowed=true,failWrite=false;
const db={from(){return {upsert:async(rows,options)=>{writes++;assert.equal(options.ignoreDuplicates,true);savedRows=rows;return {error:failWrite?{message:'PRIVATE DATABASE ERROR'}:null};},select(){return this;},eq(){return this;},in:async()=>({data:savedRows.map(row=>({id:row.id})),error:null})};}};
const dependencies={authenticate:async()=>({user:{id:'owner'},supabase:db}),authorize:async()=>allowed,audit:async()=>{}};
const reply=()=>({status(n){this.code=n;return this;},json(value){this.body=value;}});
let result=reply();await saveItineraryProposal({},result,body,dependencies);assert.equal(result.code,200);assert.equal(result.body.savedCount,1);assert.equal(result.body.providerConfirmed,false);
allowed=false;result=reply();await saveItineraryProposal({},result,body,dependencies);assert.equal(result.code,403);assert.equal(writes,1,'Unauthorized members cannot write');
allowed=true;failWrite=true;result=reply();await saveItineraryProposal({},result,body,dependencies);assert.equal(result.code,500);assert.doesNotMatch(JSON.stringify(result.body),/PRIVATE DATABASE ERROR/);
console.log('Proposal save passed: organizer authorization, atomic bulk write, idempotent conflict handling, verified saved count and safe failure.');
