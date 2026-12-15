"""One sequential, cached public-map request per undersupplied prefecture.
Honour provider cooldowns; no application or personal GPS data is used."""
from pathlib import Path
import argparse,json,urllib.request,urllib.parse,urllib.error,time
from datetime import datetime,timezone
parser=argparse.ArgumentParser()
parser.add_argument('--prefecture',action='append',default=[],help='Explicit prefecture codes to refresh when coverage checks request them')
parser.add_argument('--endpoint',choices=['main','asia'],default='main',help='Documented public server; never switch to bypass a429 cooldown')
args=parser.parse_args()
endpoint={'main':'https://overpass-api.de/api/interpreter','asia':'https://ovp.dresel.systems/api-as/interpreter'}[args.endpoint]
root=Path(__file__).resolve().parents[1]
s=(root/'packages/backend/src/data/starterRoadLoops.ts').read_text(encoding='utf-8')
data=json.loads(s.split('starterRoadLoops:',1)[1].split('=',1)[1].strip().removesuffix(';'))
out=root/'tmp/starter-streets';out.mkdir(exist_ok=True)
for code,loops in data.items():
 if args.prefecture:
  if code not in args.prefecture:continue
 elif sum(10000<=p[1]<=100000 for p in loops)>=25:continue
 target=out/(code+'.json')
 if target.exists():continue
 # The densest existing public candidate cluster is a geographic seed only.
 centre=max(loops,key=lambda p:sum(abs(q[2]-p[2])<.08 and abs(q[3]-p[3])<.08 for q in loops))
 lat,lon=centre[2:4];d=.035
 query=f'[out:json][timeout:30];way[highway~"^(residential|living_street|unclassified|pedestrian|footway|path)$"]({lat-d},{lon-d},{lat+d},{lon+d});out geom;'
 body=urllib.parse.urlencode({'data':query}).encode()
 req=urllib.request.Request(endpoint,data=body,headers={'User-Agent':'foope-map-build/1.0 (+https://github.com/taiki0814/PhysiProof)'})
 try:
  with urllib.request.urlopen(req,timeout=50) as r:raw=r.read(16*1024*1024+1)
  if len(raw)>16*1024*1024:raise ValueError('Map response too large')
  parsed=json.loads(raw)
  if parsed.get('remark') or not isinstance(parsed.get('elements'),list):raise ValueError('Incomplete response')
  temporary=target.with_suffix('.part');temporary.write_bytes(raw);temporary.replace(target)
  target.with_suffix('.meta.json').write_text(json.dumps({'prefecture':code,'endpoint':endpoint,'bbox':[lat-d,lon-d,lat+d,lon+d],'retrieved_at':datetime.now(timezone.utc).isoformat(),'osm_base':parsed.get('osm3s',{}).get('timestamp_osm_base')}),encoding='utf-8')
  print(json.dumps({'prefecture':code,'ways':len(parsed['elements']),'bytes':len(raw)}),flush=True)
 except urllib.error.HTTPError as e:
  print(json.dumps({'prefecture':code,'status':e.code,'retryAfter':e.headers.get('Retry-After'),'stopped':True}),flush=True);raise SystemExit(1)
 except Exception as e:
  print(json.dumps({'prefecture':code,'failure':type(e).__name__,'stopped':True}),flush=True);raise SystemExit(1)
 time.sleep(8)
