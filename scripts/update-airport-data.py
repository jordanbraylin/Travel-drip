"""Refresh the public-domain airport reference catalogue; never fares or bookings."""
import csv, io, json, urllib.request
from pathlib import Path
from datetime import datetime, timezone
source='https://davidmegginson.github.io/ourairports-data/airports.csv'
text=urllib.request.urlopen(source,timeout=30).read().decode('utf-8-sig')
rows=[]
for r in csv.DictReader(io.StringIO(text)):
 code=r.get('iata_code','')
 if len(code)!=3 or not code.isalpha() or r['type'] not in ['large_airport','medium_airport','small_airport'] or (r['scheduled_service']!='yes' and r['type']!='large_airport'):continue
 rows.append([code,r['name'],r.get('municipality',''),r['iso_country'],r['type']])
rows.sort(key=lambda r:(r[0],r[1]))
Path('airports.json').write_text(json.dumps({'source':'OurAirports','sourceUrl':'https://ourairports.com/data/','license':'Public domain / Unlicense','updatedAt':datetime.now(timezone.utc).date().isoformat(),'notice':'Reference airport information. Not live fares or scheduled flights.','airports':rows},ensure_ascii=False,separators=(',',':')))
print('Wrote',len(rows),'reference airports. No prices or account data included.')
