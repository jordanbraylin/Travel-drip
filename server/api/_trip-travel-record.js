import {sanitizeText} from './_security.js';

export function tripTravelRecord(body, userId) {
  const text=(key,max=180)=>sanitizeText(body[key],'',max);
  const date=key=>{
    if(!body[key])return null;
    if(typeof body[key]!=='string'||!/^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:\d{2})$/.test(body[key])||!Number.isFinite(Date.parse(body[key])))throw new Error(`Enter a valid ${key} date and time.`);
    const calendar=body[key].slice(0,10);
    if(new Date(`${calendar}T00:00:00Z`).toISOString().slice(0,10)!==calendar)throw new Error(`Enter a valid ${key} calendar date.`);
    return new Date(body[key]).toISOString();
  };
  const kind=body.kind;
  if(!['flight','stay','ride','train','bus','shuttle','ferry','cruise','activity','restaurant'].includes(kind))throw new Error('Choose a supported travel or reservation type.');
  const starts=date('startsAt'),ends=date('endsAt');
  if(!starts)throw new Error('Add a start date and time.');
  if(ends&&ends<=starts)throw new Error('The end must be after the start.');
  const details={notes:text('notes',1500),source:'user_entered',confirmation_number:text('reference',100)};
  const base={trip_id:body.tripId,user_id:userId,details};
  if(kind==='flight'){
    const airline=text('name',120),flight=text('number',30),from=text('from',80),to=text('to',80),boarding=date('boardingAt');
    if(!airline||!flight||!from||!to)throw new Error('Add the airline, flight number, and both airports.');
    if(boarding&&boarding>starts)throw new Error('Boarding must not be after departure.');
    return {table:'flights',record:{...base,airline,flight_number:flight,departure_airport:from,arrival_airport:to,departs_at:starts,arrives_at:ends,status:'saved',provider_ref:details.confirmation_number,details:{...details,boarding_time:boarding,gate:text('gate',40),seat:text('seat',40)}}};
  }
  if(kind==='stay'){
    const name=text('name');if(!name)throw new Error('Add the name of your stay.');
    return {table:'hotels',record:{...base,hotel_name:name,address:text('from',240),check_in_at:starts,check_out_at:ends,confirmation_number:details.confirmation_number,visibility:'assigned_user'}};
  }
  if(kind==='cruise'){
    const line=text('name'),ship=text('number',120),from=text('from',240),to=text('to',240),boarding=date('boardingAt');
    if(!line||!ship||!from)throw new Error('Add the cruise line, ship name and departure port.');
    if(boarding&&boarding>starts)throw new Error('Boarding must not be after sailing.');
    const nights=ends?Math.max(0,Math.round((Date.parse(ends.slice(0,10))-Date.parse(starts.slice(0,10)))/86400000)):0;
    return {table:'cruise_bookings',record:{trip_id:body.tripId,cruise_line:line,ship_name:ship,booking_confirmation:details.confirmation_number,sailing_date:starts.slice(0,10),return_date:ends?.slice(0,10)||null,departure_port:from,arrival_port:to,number_of_nights:nights,departure_terminal:text('gate',40),boarding_time:boarding,reservation_status:'planned',metadata:{...details,added_by:userId,sailing_at:starts,return_at:ends,cabin_number:text('seat',40)}}};
  }
  if(['activity','restaurant'].includes(kind)){
    const title=text('name');if(!title)throw new Error('Add the activity or restaurant name.');
    return {table:'schedule_items',record:{trip_id:body.tripId,created_by:userId,title,item_type:kind==='restaurant'?'dining':'activity',starts_at:starts,ends_at:ends,location_name:text('from',180),location_address:text('to',240),visibility:'members',details:{...details,reservation_kind:kind,status:'saved'}}};
  }
  const name=text('name'),from=text('from',240),to=text('to',240);
  if(!name||!from||!to)throw new Error('Add the provider, starting point, and destination.');
  return {table:'transportation_records',record:{...base,provider_name:name,transportation_type:kind==='ride'?'ride_share':kind,pickup_location:from,dropoff_location:to,pickup_at:starts,status:'planned',details:{...details,arrival_at:ends,service_number:text('number',120)}}};
}
