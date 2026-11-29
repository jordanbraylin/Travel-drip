import {sanitizeText} from './_security.js';
export const EVENT_CATEGORIES=['birthday','wedding','baby_shower','bridal_shower','bachelor_bachelorette','graduation_trip','family_reunion','class_reunion','holiday','dinner','festival','concert','nightlife','corporate_retreat','conference','networking','team_building','charity','wellness','special_event'];
export const EVENT_TEMPLATES=['tropical','elegant','birthday','retro','urban','wedding','bohemian','minimal','neon','black_gold','floral','festival','corporate','holiday','beach','colorful','family'];
const string=(value,max=240)=>sanitizeText(value,'',max);
const integer=(value,max=100000000)=>{const n=Number(value);if(!Number.isSafeInteger(n)||n<0||n>max)throw new Error('Enter a valid non-negative whole number.');return n;};
const color=(value,fallback)=>/^#[0-9a-f]{6}$/i.test(value||'')?value:fallback;
const date=value=>{if(!value)return null;if(typeof value!=='string'||!Number.isFinite(Date.parse(value)))throw new Error('Enter a valid event date.');return new Date(value).toISOString();};
export function normalizeEventStudio(raw={},userId,eventId) {
  if(!raw||typeof raw!=='object'||Array.isArray(raw))throw new Error('Event settings are invalid.');
  const design=raw.design||{},position=design.position||{};
  const photo=raw.coverPath?string(raw.coverPath,500):'';
  if(photo&&(!photo.startsWith(`${userId}/${eventId}/`)||photo.includes('..')))throw new Error('Choose a cover uploaded to this event.');
  const tickets=Array.isArray(raw.tickets)?raw.tickets.slice(0,6).map((t,i)=>({id:/^[a-z0-9_-]{1,40}$/i.test(t.id||'')?t.id:`tier_${i}`,name:string(t.name,80)||'General admission',kind:['general','vip','early_bird'].includes(t.kind)?t.kind:'general',priceCents:integer(t.priceCents||0),capacity:integer(t.capacity||0,100000),endsAt:date(t.endsAt)})):[];
  if(new Set(tickets.map(t=>t.id)).size!==tickets.length)throw new Error('Ticket categories must have different identifiers.');
  if(raw.startsAt&&raw.endsAt&&Date.parse(raw.endsAt)<Date.parse(raw.startsAt))throw new Error('End time must follow the start time.');
  return {version:1,category:EVENT_CATEGORIES.includes(raw.category)?raw.category:'special_event',coverPath:photo,coverAsset:/^icons\/[a-z0-9-]+\.jpg$/.test(raw.coverAsset||'')?raw.coverAsset:'icons/event-celebration.jpg',capacity:integer(raw.capacity||0,100000),currency:/^[A-Z]{3}$/.test(raw.currency||'')?raw.currency:'USD',startsAt:date(raw.startsAt),endsAt:date(raw.endsAt),dressCode:string(raw.dressCode,160),hostName:string(raw.hostName,160),venue:string(raw.venue,240),address:string(raw.address,350),description:string(raw.description,5000),rsvpDeadline:date(raw.rsvpDeadline),tickets,
    design:{template:EVENT_TEMPLATES.includes(design.template)?design.template:'minimal',font:['Georgia','Arial','Trebuchet MS','Courier New'].includes(design.font)?design.font:'Georgia',accent:color(design.accent,'#b65335'),paper:color(design.paper,'#faf6f1'),ink:color(design.ink,'#1e3045'),layout:['center','left','split'].includes(design.layout)?design.layout:'center',title:string(design.title,180),message:string(design.message,2000),decoration:['sun','palm','floral','stars','heart','none'].includes(design.decoration)?design.decoration:'sun',animated:design.animated===true,position:{x:Math.max(-20,Math.min(20,Number(position.x)||0)),y:Math.max(-20,Math.min(20,Number(position.y)||0))}},
    schedule:Array.isArray(raw.schedule)?raw.schedule.slice(0,50).map(x=>({id:string(x.id,40),title:string(x.title,180),time:date(x.time),location:string(x.location,240)})):[],
    checklist:Array.isArray(raw.checklist)?raw.checklist.slice(0,60).map(x=>({id:string(x.id,40),title:string(x.title,200),done:x.done===true})):[],
    budgetItems:Array.isArray(raw.budgetItems)?raw.budgetItems.slice(0,40).map(x=>({title:string(x.title,160),plannedCents:integer(x.plannedCents||0),spentCents:integer(x.spentCents||0)})):[],
    research:string(raw.research,8000)
  };
}
export function isPublicEvent(event){return event?.privacy==='public'&&event.status==='published'&&!event.organization_id&&!['corporate_retreat','business_event'].includes(event.trip_type);}
export function publicEventProjection(event) {
  const studio=event.settings?.eventStudio||{},details=event.settings?.eventDetails||{};
  return {id:event.id,title:event.title,destination:event.destination,startsOn:event.starts_on,endsOn:event.ends_on,status:event.status,eventType:event.trip_type,privacy:event.privacy,description:studio.description||details.description||'',category:studio.category||event.trip_type,coverAsset:studio.coverAsset||'icons/event-celebration.jpg',hostName:studio.hostName||details.host||'',startsAt:studio.startsAt||null,endsAt:studio.endsAt||null,venue:studio.venue||'',address:studio.address||'',dressCode:studio.dressCode||'',rsvpDeadline:studio.rsvpDeadline||details.rsvpDeadline||null,capacity:studio.capacity||0,currency:studio.currency||'USD',tickets:studio.tickets||[],design:studio.design||null,schedule:studio.schedule||[]};
}
