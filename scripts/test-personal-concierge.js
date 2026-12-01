import assert from 'node:assert/strict';
import {conciergeIntent,updateConciergeAnswers,groupPreferenceSummary,conciergeRequest,publicReply} from '../server/api/concierge.js';
const tripId='11111111-1111-4111-a111-111111111111',otherTrip='22222222-2222-4222-a222-222222222222';
const user={id:'controlled-user',user_metadata:{full_name:'Test Traveler'}};
assert.equal(conciergeIntent('Help us find common ground'),'group');
assert.equal(conciergeIntent('Build our trip idea'),'plan');
const updated=updateConciergeAnswers({destination:'Paris, France'},'I love museums and street food, under $900 per person, 3 days, less walking');
assert.match(updated.interests,/Museums/);assert.match(updated.interests,/Food and Dining/);assert.equal(updated.budget,'under $900 per person');assert.equal(updated.dates,'3 days');assert.equal(updated.pace,'Relaxed');
assert.throws(()=>updateConciergeAnswers({},'',{destination:'SECRET {booking:123}'}));
assert.equal(updateConciergeAnswers({},'',{pace:'Relaxed'}).pace,'Relaxed');
const group=groupPreferenceSummary([{answers:{shared:true,interests:['Museums','Museums','Food and Dining'],budgetPerPersonUsd:900,pace:'Relaxed'}},{answers:{shared:true,interests:['Museums'],budgetPerPersonUsd:700,pace:'Active'}},{answers:{shared:false,interests:['Nightlife'],budgetPerPersonUsd:1}}]);
assert.equal(group.participants,2);assert.deepEqual(group.commonInterests,['Museums']);assert.equal(group.budgetPerPersonUsd,700);assert.equal(group.interests[0].votes,2);assert.ok(!group.interests.some(x=>x.name==='Nightlife'));
const records=new Map();let allowed=true,stale=false,tripDestination='Paris, France';
const db={from(table){const filters={};let columns='',write=null;
 const q={select(value){columns=value;return q;},eq(k,v){filters[k]=v;return q;},in(){return q;},contains(){return q;},limit(){return q;},update(row){write=row;return q;},upsert(row){write=row;return q;},
 async maybeSingle(){
  if(table==='trip_members')return {data:allowed&&filters.trip_id!==otherTrip?{role:'owner',status:'active'}:null};
  if(table==='trips')return {data:{id:tripId,title:'Controlled Paris trip',destination:tripDestination,starts_on:'2027-01-01',ends_on:'2027-01-03',trip_type:'group_trip'}};
  if(write){assert.equal(write.user_id,user.id);if(stale)return {data:null};records.set(write.id,structuredClone(write));return {data:{id:write.id,updated_at:write.updated_at}};}
  const row=records.get(filters.id);if(row)assert.equal(row.user_id,filters.user_id);return {data:row||null};
 },async single(){return q.maybeSingle();},then(resolve,reject){return Promise.resolve(table==='trip_members'?{data:[{user_id:user.id}]}:table==='ai_travel_plans'?{data:[...records.values()].filter(r=>r.trip_id===filters.trip_id&&r.trip_type===filters.trip_type&&r.answers.shared===true)}:{data:[],count:0}).then(resolve,reject);}};return q;}};
const reply=()=>({status(code){this.code=code;return this;},json(body){this.body=body;return this;}});
const request=async(body={},method='POST')=>{const r=reply();await conciergeRequest({method,url:'/api/concierge',body:{tripId,...body}},r,db,user,{discover:async()=>({excursions:[{title:'Public museum reference',description:'A sourced cultural stop',sourceUrl:'https://example.org/museum'}],restaurants:[{title:'Public museum reference',description:'A source fixture',sourceUrl:'https://example.org/market'}]})});return r;};
let r=await request({},'GET');assert.equal(r.code,200);assert.equal(r.body.trip.id,tripId);assert.match(r.body.greeting,/Test/);assert.equal(r.body.group.participants,0);
r=await request({message:'I like museums and street food, under $900 per person, 3 days, less walking'});assert.equal(r.code,200);assert.equal(r.body.messages.length,2);assert.equal(r.body.answers.pace,'Relaxed');assert.match(r.body.messages[1].text,/Public museum reference/);
r=await request({},'GET');assert.equal(r.body.messages.length,2);assert.equal(r.body.answers.budget,'under $900 per person');tripDestination='Lisbon, Portugal';r=await request({},'GET');assert.equal(r.body.answers.destination,'Lisbon, Portugal','Trip edits refresh concierge context');tripDestination='Paris, France';
const prefs={shared:false,interests:['Museums'],budgetPerPersonUsd:800,pace:'Relaxed'};await request({action:'preferences',preferences:prefs});r=await request({},'GET');assert.equal(r.body.ownPreferences.shared,false);assert.equal(r.body.answers.pace,'Relaxed');assert.equal(r.body.answers.budget,'Under $800 per person');assert.equal(r.body.group.participants,0);
await request({action:'preferences',preferences:{...prefs,shared:true}});r=await request({},'GET');assert.equal(r.body.group.participants,1);assert.equal(r.body.group.budgetPerPersonUsd,800);
assert.ok([...records.values()].filter(x=>x.trip_type==='concierge_preferences').every(x=>!x.answers.messages));
r=await request({action:'save_proposal',proposal:{proposal:{days:[{title:'A day',activities:[]}]},savedTripId:otherTrip}});assert.equal(r.code,403);
r=await request({message:'From Paris to Tokyo'});assert.equal(r.body.answers.destination,'Tokyo, Japan');
r=await request({message:'Not Paris, please'});assert.equal(r.body.answers.destination,'Tokyo, Japan');
stale=true;await assert.rejects(()=>request({message:'hello'}),e=>e.status===409);stale=false;
allowed=false;await assert.rejects(()=>request({},'GET'),e=>e.status===403);allowed=true;
const savedFetch=globalThis.fetch,oldKey=process.env.GEMINI_API_KEY,oldFree=process.env.GEMINI_FREE_TIER_CONFIRMED;let sent;
try{process.env.GEMINI_API_KEY='test-only';process.env.GEMINI_FREE_TIER_CONFIRMED='true';globalThis.fetch=async(url,options)=>{sent=JSON.parse(options.body);return {ok:true,json:async()=>({candidates:[{finishReason:'STOP',content:{parts:[{text:'A sourced museum morning leaves room for a relaxed lunch. Would you like a quieter afternoon?'}]}}]})};};
const research=await publicReply({answers:{destination:'Paris, France',budget:'PRIVATE-MONEY $900',dates:'2027-01-01 to 2027-01-03',accessibility:'PRIVATE-MEDICAL',travelers:'PRIVATE-NAME',interests:'Museums',pace:'Relaxed'},messages:[{role:'user',text:'PRIVATE-CHAT'}],group:{interests:[]}},'experiences',{discover:async()=>({excursions:[{title:'Museum',description:'Public guide',sourceUrl:'https://example.org/museum'}],restaurants:[]})});assert.equal(research.provider,'gemini');assert.doesNotMatch(research.text,/Would you like a quieter afternoon/);assert.match(research.text,/Which of these stops/);assert.doesNotMatch(JSON.stringify(sent),/PRIVATE-|2027-01-01|900/);assert.match(JSON.stringify(sent),/Museums|Relaxed/);
globalThis.fetch=async()=>({ok:true,json:async()=>({candidates:[{finishReason:'STOP',content:{parts:[{text:'This museum is free. What dates are you traveling?'}]}}]})});const safeReply=await publicReply({answers:{destination:'Paris, France',dates:'3 days',budget:'$900',interests:'Museums',pace:'Relaxed'},messages:[],group:{interests:[],participants:0}},'experiences',{discover:async()=>({excursions:[{title:'Museum reference',sourceUrl:'https://example.org/museum'}],restaurants:[]})});assert.equal(safeReply.provider,'guided_concierge');assert.doesNotMatch(safeReply.text,/is free|What dates/);
}finally{globalThis.fetch=savedFetch;for(const [k,v]of [['GEMINI_API_KEY',oldKey],['GEMINI_FREE_TIER_CONFIRMED',oldFree]])if(v===undefined)delete process.env[k];else process.env[k]=v;}
console.log('Personal concierge passed: trip authorization, private persistent memory, conflict protection, opt-in group votes/budget/pace, real reference projection, sensitive-field boundary, destination correction, and proposal membership.');
