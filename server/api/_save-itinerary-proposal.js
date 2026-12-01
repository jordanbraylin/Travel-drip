import {createHash} from 'node:crypto';
import {requireAuthenticatedUser,requireTripRole,sanitizeText,writeAuditLog} from './_security.js';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function proposalScheduleRows(body,userId){
 if(!uuid.test(body.tripId||'')||!uuid.test(body.proposalId||''))throw new Error('Choose a saved trip and generate a proposal first.');
 if(!Array.isArray(body.items)||!body.items.length||body.items.length>42)throw new Error('Choose between 1 and 42 proposed activities.');
 return body.items.map((item,index)=>{
  if(!item.title||!item.startsAt||!Number.isFinite(Date.parse(item.startsAt)))throw new Error('Each activity needs a title and valid date.');
  const hex=createHash('sha256').update(`${userId}:${body.tripId}:${body.proposalId}:${index}`).digest('hex');
  const id=`${hex.slice(0,8)}-${hex.slice(8,12)}-4${hex.slice(13,16)}-a${hex.slice(17,20)}-${hex.slice(20,32)}`;
  return {id,trip_id:body.tripId,created_by:userId,title:sanitizeText(item.title,'Proposed activity',160),item_type:'activity',starts_at:new Date(item.startsAt).toISOString(),location_name:sanitizeText(item.location||body.destination,'',180),visibility:'members',details:{status:'planned',source:'ai_trip_proposal',proposalId:body.proposalId,proposalTitle:sanitizeText(body.title,'Trip proposal',160),notes:sanitizeText(item.note,'',1000),sourceUrl:/^https:\/\//.test(item.sourceUrl||'')?String(item.sourceUrl).slice(0,600):'',providerConfirmed:false}};
 });
}
export async function saveItineraryProposal(req,res,body,dependencies={}){
 const {user,supabase}=await (dependencies.authenticate||requireAuthenticatedUser)(req,res);if(!user||!supabase)return;
 let rows;try{rows=proposalScheduleRows(body,user.id);}catch(error){return res.status(400).json({error:error.message});}
 if(!await (dependencies.authorize||requireTripRole)(supabase,body.tripId,user.id,['owner','admin','organizer','team_lead']))return res.status(403).json({error:'Trip organizer access is required to save this itinerary.'});
 // One atomic bulk insert. Stable IDs make retries safe without replacing edits.
 const {error}=await supabase.from('schedule_items').upsert(rows,{onConflict:'id',ignoreDuplicates:true});
 if(error)return res.status(500).json({error:'Your itinerary could not be saved. Retry with the same proposal; existing items will not be duplicated.'});
 const {data,error:readError}=await supabase.from('schedule_items').select('id').eq('trip_id',body.tripId).in('id',rows.map(r=>r.id));
 if(readError||data?.length!==rows.length)return res.status(500).json({error:'Save confirmation could not be verified. Retry to check the saved items without duplicating them.'});
 await (dependencies.audit||writeAuditLog)(supabase,{actorUserId:user.id,tripId:body.tripId,action:'itinerary.proposal_saved',entityType:'schedule_items',metadata:{proposalId:body.proposalId,itemCount:rows.length,providerConfirmed:false}});
 res.status(200).json({tripId:body.tripId,savedCount:data.length,providerConfirmed:false});
}
