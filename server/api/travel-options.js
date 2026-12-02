import {costRecoveryFee} from './_duffel.js';
import {applySecurityHeaders,getRequestBody,methodNotAllowed,requireAuthenticatedUser,requireTripRole,sanitizeText} from './_security.js';
import {takeSearchSlot} from './_search-store.js';
const uuid=x=>typeof x==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(x);
const text=(x,max=240)=>sanitizeText(x,'',max);
export function cleanTravelOption(raw){
 if(!raw||!['flight','hotel'].includes(raw.kind)||!raw.id)throw new Error('Choose a flight or hotel option.');
 if(!['test','production'].includes(raw.mode))throw new Error('The option has no provider environment.');
 const total=String(raw.total??raw.price??'');if(!/^\d{1,9}(\.\d{1,3})?$/.test(total)||!Intl.supportedValuesOf('currency').includes(raw.currency))throw new Error('The option has an invalid amount or currency.');
 const option={id:text(raw.id,200),kind:raw.kind,provider:raw.provider==='duffel'?'duffel':'amadeus',mode:raw.mode,total,currency:raw.currency,providerConfirmed:false,bookingAvailable:false,checkedAt:text(raw.checkedAt||raw.lastUpdated,40)};
 if(option.provider==='duffel'){option.bookingFee=costRecoveryFee(total,raw.currency,raw.kind);option.displayTotal=option.bookingFee.total||total;option.expiresAt=text(raw.expiresAt,40);}
 if(raw.kind==='flight'){
 option.itineraries=(raw.itineraries||[]).slice(0,2).map(i=>({duration:text(i.duration,30),stops:Math.max(0,Math.min(10,Number(i.stops)||0)),segments:(i.segments||[]).slice(0,6).map(s=>Object.fromEntries(['origin','destination','departureAt','arrivalAt','departureTerminal','arrivalTerminal','carrier','airline','number','duration','aircraft'].map(k=>[k,text(s[k],120)])))}));
 if(!option.itineraries.length||!option.itineraries[0].segments.length)throw new Error('The option has no flight itinerary.');
 option.baggage=(raw.baggage||[]).slice(0,12).map(x=>({segmentId:text(x.segmentId,30),cabin:text(x.cabin,40),checkedBags:x.checkedBags&&typeof x.checkedBags==='object'?{quantity:Number.isFinite(x.checkedBags.quantity)?x.checkedBags.quantity:null,weight:Number.isFinite(x.checkedBags.weight)?x.checkedBags.weight:null,weightUnit:text(x.checkedBags.weightUnit,5)}:null}));
 }else{for(const key of ['hotelId','title','location','checkInDate','checkOutDate','room','board','cancellation'])option[key]=text(raw[key],key==='cancellation'||key==='room'?1200:300);if(!option.title||!option.checkInDate||!option.checkOutDate)throw new Error('The option has no hotel stay details.');}
 return option;
}
export async function travelOptionRequest(req,res,supabase,user){
 const body=getRequestBody(req),url=new URL(req.url,'https://travel-drip.com'),tripId=req.method==='GET'?url.searchParams.get('tripId'):body.tripId;
 if(!uuid(tripId))return res.status(400).json({error:'Choose a saved trip.'});if(!await requireTripRole(supabase,tripId,user.id))return res.status(403).json({error:'Active trip membership is required.'});
 const query=()=>supabase.from('saved_places');
 if(req.method==='GET'){const {data,error}=await query().select('id,title,location,provider_ref,metadata,created_at').eq('user_id',user.id).eq('trip_id',tripId).eq('category','travel_option').order('created_at',{ascending:false}).limit(50);if(error)return res.status(503).json({error:'Saved travel options could not load.'});return res.status(200).json({options:data||[],providerConfirmed:false});}
 if(['archive','restore'].includes(body.action)){if(!uuid(body.id))return res.status(400).json({error:'Choose a saved option.'});const {data:existing}=await query().select('id,metadata').eq('id',body.id).eq('user_id',user.id).eq('trip_id',tripId).eq('category','travel_option').maybeSingle();if(!existing)return res.status(404).json({error:'Saved option not found.'});const {error}=await query().update({metadata:{...existing.metadata,archived:body.action==='archive'}}).eq('id',existing.id).eq('user_id',user.id);if(error)return res.status(503).json({error:'The saved option could not be updated.'});return res.status(200).json({saved:true,providerConfirmed:false});}
 if(body.action!=='save')return res.status(400).json({error:'Choose a supported action.'});
 let option;try{option=cleanTravelOption(body.option);}catch(error){return res.status(400).json({error:error.message});}
 const route=option.itineraries?.[0]?.segments||[],title=option.kind==='hotel'?option.title:`${route[0]?.origin||''} → ${route.at(-1)?.destination||''}`,ref=option.kind+':'+option.id;
 const record={user_id:user.id,trip_id:tripId,category:'travel_option',provider_ref:ref,title,location:option.kind==='hotel'?option.location:route.at(-1)?.destination,metadata:{version:1,archived:false,option,savedAt:new Date().toISOString(),providerConfirmed:false}};
 const {data:existing}=await query().select('id').eq('user_id',user.id).eq('trip_id',tripId).eq('category','travel_option').eq('provider_ref',ref).limit(1);
 const write=existing?.[0]?.id?query().update(record).eq('id',existing[0].id).eq('user_id',user.id):query().insert(record);
 const {data,error}=await write.select('id').single();if(error||!data)return res.status(503).json({error:'The travel option was not saved. Please retry.'});return res.status(200).json({saved:true,id:data.id,providerConfirmed:false,notice:'Saved for research. This does not reserve travel, guarantee the price, or make a payment.'});
}

export default async function handler(req,res){applySecurityHeaders(res);if(!['GET','POST'].includes(req.method))return methodNotAllowed(res,'GET, POST');const {user,supabase}=await requireAuthenticatedUser(req,res);if(!user||!supabase)return;if(!await takeSearchSlot(req,res,'travel-options:'+req.method+':'+user.id,40))return;return travelOptionRequest(req,res,supabase,user);}
