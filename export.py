import os,json,gzip,re,unicodedata,collections,statistics,datetime
from pathlib import Path
import sys
archive=Path.home()/'mandilens-archive'
p=archive/'research'
sys.path.insert(0,str(p/'deps'))
import shapely as sh
def n(v):
 s=re.sub('[^a-z0-9]','',unicodedata.normalize('NFKD',v or '').encode('ascii','ignore').decode().lower())
 return {'nctofdelhi':'delhi','chattisgarh':'chhattisgarh','keralam':'kerala','andamanandnicobar':'andamannicobar','uttrakhand':'uttarakhand'}.get(s,s)
def dump(name,v):Path('public/'+name+'.json').write_text(json.dumps(v,separators=(',',':')))
ids={};names={};districts=collections.defaultdict(list)
for file in ['soi','dist']:
 features=[]
 for l in open(p/(file+'.jsonl')):
  f=json.loads(l);a=f['properties'];s=n(a['STATE_C']);i=len(names)+1
  if file=='soi':ids[s]=i
  else:districts[s,n(a['District_C'])].append(i)
  names[i]=(a['STATE_C' if file=='soi' else 'District_C'] or 'Unassigned').title()
  g=sh.from_geojson(l)
  if not g.is_valid:g=sh.make_valid(g)
  g=sh.simplify(g,.017 if file=='soi' else .008)
  f.update(id=i,properties=dict(i=i,parent=ids.get(s,0),name=names[i]),geometry=json.loads(sh.to_geojson(g)))
  features.append(f)
 dump(file,dict(type='FeatureCollection',features=features))
alias={}
for line in open('aliases.txt'):
 state,*pairs=line.split()
 for pair in pairs:
  old,new=pair.split('=')
  assert len(districts[state,new])==1,(state,new)
  alias[state,old]=new
def resolve(s,d):
 matches=districts[s,alias.get((s,d),d)]
 return matches[0] if len(matches)==1 else 0

today=datetime.date(2026,12,26)
days=[(today-datetime.timedelta(days=j)).strftime('%d/%m/%Y') for j in reversed(range(14))]
daily=json.load(gzip.open(archive/'snapshots/20261226T174608451950.json.gz'))['records']
markets={}
data={}
audit=collections.Counter((x['state'],x['district']) for x in daily if x['commodity'] in ('Tomato','Onion','Wheat','Rice'))
miss={k:v for k,v in audit.items() if not resolve(*map(n,k))}
print(len(audit),sum(audit.values()),miss,sum(miss.values()))
import csv
with open('district-audit.csv','w') as out:
 w=csv.writer(out);w.writerow(['State','District','Rows','Boundary'])
 for (s,d),v in sorted(audit.items()):w.writerow([s,d,v,names.get(resolve(n(s),n(d)),'UNMATCHED')])

for c in ['Tomato','Onion','Wheat','Rice']:
 rows=[]
 for j in range(2):
  page=json.load(gzip.open(p/(c+str(j*10000)+'.gz')))['records']
  day=page[-1]['Arrival_Date']
  rows+= [x for x in page if x['Arrival_Date']!=day and (not j or x['Arrival_Date']!=prev)]
  if day not in days:break
  rows+=json.load(gzip.open(p/('fix'+c+str(j*10000)+'.gz')))['records'];prev=day
 rows+=[{k.title():v for k,v in x.items()} for x in daily if x['commodity']==c]
 a=collections.defaultdict(lambda:collections.defaultdict(list))
 for x in rows:
  day=x['Arrival_Date']
  if day not in days:continue
  v=float(x['Modal_Price']);s=n(x['State']);d=n(x['District'])
  if not 0<float(x['Min_Price'])<=v<=float(x['Max_Price']):continue
  assert s in ids,s
  a[day][s,x['District'],x['Market'].strip()].append(v)
 data[c]=[];markets[c]=[]
 for day in days:
  b=collections.defaultdict(list)
  mm=[]
  for (s,d,m),vs in a[day].items():
   dist=resolve(s,n(d));v=statistics.median(vs)
   mm.append([ids[s],dist,d,m,v])
   for i in [0,ids[s]]+([dist] if dist else []):b[i].append(v)
  markets[c].append(mm)
  data[c].append({i:[statistics.median(vs),len(vs)] for i,vs in b.items()})
for c,v in markets.items():dump(c,v)
dump('data',dict(names=names,data=data,days=days))
