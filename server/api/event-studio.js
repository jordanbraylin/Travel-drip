import {applySecurityHeaders,getRequestBody,methodNotAllowed,requireAuthenticatedUser,createSupabaseAdminClient,requireTripRole,sanitizeText,writeAuditLog} from './_security.js';
import {normalizeEventStudio,publicEventProjection,isPublicEvent} from './_event-studio.js';
import {takeSearchSlot} from './_search-store.js';
const uuid=value=>typeof value==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(value);
const managers=['owner','admin','organizer','event_admin'];
const missing=error=>['42P01','42883','PGRST202','PGRST205'].includes(error?.code);
async function cover(client,event,projection){const path=event.settings?.eventStudio?.coverPath;if(path){const {data}=await client.storage.from('travel-memories').createSignedUrl(path,300);if(data?.signedUrl)projection.coverUrl=data.signedUrl;}return projection;}
export default async function handler(req,res){
 applySecurityHeaders(res);res.setHeader('Cache-Control','private, no-store');
 if(!['GET','POST','PATCH'].includes(req.method))return methodNotAllowed(res,'GET, POST, PATCH');
 const url=new URL(req.url,'https://travel-drip.com'),body=getRequestBody(req),scope=url.searchParams.get('scope'),id=body.eventId||url.searchParams.get('eventId');
 if(req.method==='GET'&&scope==='public'){
  if(!await takeSearchSlot(req,res,'public-events',45))return;
  const {client,error}=createSupabaseAdminClient();if(error)return res.status(503).json({error:'Event discovery is unavailable.'});
  if(id&&!uuid(id))return res.status(400).json({error:'Choose a valid event.'});
  let query=client.from('trips').select('*').eq('privacy','public').eq('status','published').is('organization_id',null).in('trip_type',['wedding','birthday','anniversary','family_reunion','conference','graduation_trip','church_retreat','bachelor_bachelorette','special_event']);
  if(id)query=query.eq('id',id);
  const {data,error:readError}=await query.order('starts_on',{ascending:true}).limit(60);
  if(readError)return res.status(503).json({error:'Public events could not load.'});
  const visible=(data||[]).filter(isPublicEvent);const {data:totals,error:totalsError}=await client.rpc('event_registration_totals',{p_events:visible.map(e=>e.id)});const events=await Promise.all(visible.map(async event=>{const projected=await cover(client,event,publicEventProjection(event));if(!totalsError)projected.registeredCount=Number(totals?.find(x=>x.event_id===event.id)?.registered_count||0);return projected;}));
  return res.status(200).json({events});
 }
 const {user,supabase}=await requireAuthenticatedUser(req,res);if(!user||!supabase)return;if(!await takeSearchSlot(req,res,'event-workspace:'+user.id,req.method==='GET'?100:30))return;
 if(req.method==='GET'&&scope==='saved'){
  const {data,error}=await supabase.from('saved_places').select('id,provider_ref').eq('user_id',user.id).eq('category','event').limit(100);
  if(error)return res.status(503).json({error:'Saved events could not load.'});return res.status(200).json({savedIds:[...new Set((data||[]).map(x=>x.provider_ref))]});
 }
 if(!uuid(id))return res.status(400).json({error:'Choose a valid event.'});
 const {data:event,error}=await supabase.from('trips').select('*').eq('id',id).maybeSingle();
 if(error||!event)return res.status(404).json({error:'Event not found.'});
 const member=await requireTripRole(supabase,id,user.id),manage=member&&await requireTripRole(supabase,id,user.id,managers);
 if(!member&&!isPublicEvent(event))return res.status(403).json({error:'An event invitation is required.'});
 if(req.method==='GET'){
  if(manage){const privatePlan=await supabase.from('event_studio_private').select('payload').eq('event_id',id).maybeSingle();event.settings={...event.settings,eventStudio:{...event.settings?.eventStudio,...privatePlan.data?.payload}};}
  const {data:registrations,error:registrationError}=await supabase.from('event_registrations').select('*').eq('event_id',id).order('created_at',{ascending:false}).limit(100);
  const rows=registrations||[],ownResult=await supabase.from('event_registrations').select('*').eq('event_id',id).eq('user_id',user.id).maybeSingle(),own=ownResult.data||null;
  const countQueries=await Promise.all([supabase.from('event_registrations').select('id',{count:'exact',head:true}).eq('event_id',id).in('status',['registered','checked_in']),supabase.from('event_registrations').select('id',{count:'exact',head:true}).eq('event_id',id).eq('status','waitlisted'),supabase.from('event_registrations').select('id',{count:'exact',head:true}).eq('event_id',id).eq('status','checked_in')]);const counts={registered:countQueries[0].count||0,waitlisted:countQueries[1].count||0,checkedIn:countQueries[2].count||0};
  let guests=[];
  if(manage&&rows.length){const ids=[...new Set(rows.map(r=>r.user_id))];const {data:profiles}=await supabase.from('profiles').select('id,full_name,username').in('id',ids);guests=rows.map(r=>({...r,name:profiles?.find(p=>p.id===r.user_id)?.full_name||profiles?.find(p=>p.id===r.user_id)?.username||'Guest'}));}
  return res.status(200).json({event:manage?await cover(supabase,event,event):await cover(supabase,event,publicEventProjection(event)),canManage:Boolean(manage),member:Boolean(member),registration:own,guests,guestsLimit:100,counts,registrationAvailable:!registrationError,registrationMessage:registrationError?'Ticket registration needs the event database update.':null});
 }
 if(body.action==='bookmark'){
  const {data:existing}=await supabase.from('saved_places').select('id').eq('user_id',user.id).eq('category','event').eq('provider_ref',id).limit(1);
  let write;
  if(body.saved===false)write=await supabase.from('saved_places').delete().eq('user_id',user.id).eq('category','event').eq('provider_ref',id);
  else if(!existing?.length)write=await supabase.from('saved_places').insert({user_id:user.id,category:'event',title:'Saved event',provider_ref:id});
  if(write?.error)return res.status(500).json({error:'Saved event could not be updated.'});return res.status(200).json({saved:body.saved!==false});
 }
 if(body.action==='register'){
  const {data,error:registrationError}=await supabase.rpc('register_free_event',{p_event:id,p_user:user.id,p_tier:sanitizeText(body.ticketType,'general',40)});
  if(registrationError)return res.status(missing(registrationError)?503:409).json({error:missing(registrationError)?'Event ticket registration needs a database update.':String(registrationError.message).slice(0,200)});
  await writeAuditLog(supabase,{actorUserId:user.id,tripId:id,action:'event.registered',entityType:'event_registration',entityId:(Array.isArray(data)?data[0]:data)?.id});return res.status(200).json({registration:Array.isArray(data)?data[0]:data});
 }
 if(body.action==='check_in'){
  if(!manage)return res.status(403).json({error:'Event organizer access required.'});
  if(!uuid(body.ticketCode))return res.status(400).json({error:'Enter a valid ticket code.'});
  const {data,error:checkError}=await supabase.from('event_registrations').update({status:'checked_in',checked_in_at:new Date().toISOString()}).eq('event_id',id).eq('ticket_code',body.ticketCode).eq('status','registered').select('id,status').maybeSingle();
  if(checkError||!data)return res.status(409).json({error:'Ticket is invalid, waitlisted, cancelled, or already checked in.'});
  await writeAuditLog(supabase,{actorUserId:user.id,tripId:id,action:'event.checked_in',entityType:'event_registration',entityId:data.id});return res.status(200).json({registration:data});
 }
 if(body.action==='save_studio'){
  if(!manage)return res.status(403).json({error:'Event organizer access required.'});
  if(body.expectedUpdatedAt&&body.expectedUpdatedAt!==event.updated_at)return res.status(409).json({error:'Another change was saved. Reload this event before saving again.'});
  let studio;try{const previous=event.settings?.eventStudio?.coverPath;const existingCover=previous&&body.studio?.coverPath===previous;studio=normalizeEventStudio(existingCover?{...body.studio,coverPath:''}:body.studio,user.id,id);if(existingCover)studio.coverPath=previous;}catch(e){return res.status(400).json({error:e.message});}
  const {budgetItems,checklist,research,...sharedStudio}=studio;
  const {data:rawSaved,error:updateError}=await supabase.rpc('save_event_studio',{p_event:id,p_expected:event.updated_at,p_shared:sharedStudio,p_private:{budgetItems,checklist,research}});
  const data=Array.isArray(rawSaved)?rawSaved[0]:rawSaved;
  if(updateError||!data)return res.status(409).json({error:'The event changed or could not be saved. Reload before retrying.'});
  await writeAuditLog(supabase,{actorUserId:user.id,tripId:id,action:'event.studio_saved',entityType:'event',entityId:id});return res.status(200).json({event:{...data,settings:{...data.settings,eventStudio:studio}}});
 }
 return res.status(400).json({error:'Choose a supported event action.'});
}
