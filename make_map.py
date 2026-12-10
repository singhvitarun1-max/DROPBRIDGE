import json, numpy as np, rivers, matplotlib
matplotlib.use('Agg'); import matplotlib.pyplot as plt
import matplotlib.patheffects as pe
from shapely.geometry import shape, Polygon, LineString, MultiLineString, Point
from shapely.ops import unary_union, nearest_points

d=json.load(open('countries.geojson'))
g={f['properties']['name']:shape(f['geometry']).buffer(0) for f in d['features']}
# Approximate India's official boundary: add PoK/Gilgit-Baltistan, Aksai Chin, Shaksgam, Siachen
pok_claim=Polygon([(74.75,32.0),(74.62,32.82),(74.2,32.9),(73.65,33.05),(73.55,33.6),(73.47,34.1),
    (73.45,34.45),(73.65,34.8),(73.75,35.05),(73.55,35.3),(73.0,35.42),(72.6,35.85),(72.5,36.1),
    (72.95,36.5),(73.2,36.9),(73.5,38.0),(78.0,38.0),(78.0,32.0)])
china_claim=Polygon([(74.5,37.3),(75.9,37.05),(76.8,36.45),(77.8,35.95),(79.0,36.05),(80.3,35.75),
    (80.25,35.3),(79.9,34.9),(79.5,34.3),(78.6,33.9),(77.5,33.5),(74.5,35)])
india=unary_union([g['India'],g['Siachen Glacier'],g['Pakistan'].intersection(pok_claim),
                   g['China'].intersection(china_claim)]).buffer(0.02).buffer(-0.02)
land=unary_union([v for k,v in g.items() if v.intersects(Polygon([(55,0),(105,0),(105,45),(55,45)]))])

segs=[LineString(a) for a in rivers.load('f') if len(a)>1]
rv=unary_union([s.intersection(india) for s in segs if s.intersects(india)])
lines=list(getattr(rv,'geoms',[rv]))
lines=[l for l in lines if l.geom_type=='LineString']
allr=MultiLineString(lines)

def polys(geom): return list(getattr(geom,'geoms',[geom]))
X0,X1,Y0,Y1=67.2,98.2,5.6,37.6
fig=plt.figure(figsize=(14,15.2)); ax=fig.add_axes([0,0,1,1])
ax.set_facecolor('#e6f0f7')
for p in polys(land):
    ax.fill(*p.exterior.xy,color='#f2f1ee',lw=0)
for p in polys(india):
    ax.fill(*p.exterior.xy,color='#fffdf6',ec='#5b5b5b',lw=1.1,zorder=2)
for l in lines:
    x,y=l.xy; ax.plot(x,y,color='#1565c0',lw=0.9,solid_capstyle='round',zorder=3)

labels=[ # name, lon, lat, fontsize
 ('Indus',77.0,34.45,12),('Jhelum',74.75,34.1,9.5),('Chenab',75.55,33.25,9.5),('Ravi',76.05,32.45,8.5),
 ('Beas',76.95,31.85,8.5),('Sutlej',75.5,31.05,9.5),('Yamuna',78.4,27.05,11),('Ganga',82.3,25.35,14),
 ('Ganga',79.6,27.2,11),('Ghaghara',82.1,26.95,10),('Gomti',81.3,26.35,9),('Gandak',84.55,26.6,9),('Kosi',86.95,26.05,9.5),
 ('Son',82.6,24.35,10.5),('Chambal',76.6,25.25,11),('Betwa',78.7,24.75,9),('Brahmaputra',93.4,26.85,13.5),
 ('Teesta',88.55,26.75,8.5),('Narmada',77.5,22.7,13),('Tapi',75.2,21.15,11),('Mahi',74.2,23.1,9.5),
 ('Sabarmati',72.65,23.55,9),('Luni',72.6,25.7,10),('Mahanadi',84.3,20.85,12.5),('Godavari',78.7,18.85,13),
 ('Wainganga',80.0,21.0,9),('Wardha',78.9,20.25,9),('Indravati',81.3,19.2,9.5),('Krishna',77.7,16.25,13),
 ('Bhima',75.9,17.5,10),('Tungabhadra',76.3,15.35,10),('Kaveri',77.9,11.45,12.5),('Pennar',79.2,14.6,10),
 ('Damodar',86.9,23.55,9),('Subarnarekha',86.2,22.4,8.5),('Hooghly',88.15,22.55,8.5),
 ('Periyar',76.55,10.05,8.5),('Barak',92.8,24.85,9),('Sharavati',74.75,14.2,8),('Ken',80.25,25.05,8.5),
]
halo=[pe.withStroke(linewidth=3.2,foreground='#fffdf6')]
for name,x,y,fs in labels:
    p=Point(x,y); q=nearest_points(p,allr)[1]
    l=min(lines,key=lambda l:l.distance(q)); t=l.project(q)
    a=l.interpolate(max(t-0.25,0)); b=l.interpolate(min(t+0.25,l.length))
    ang=np.degrees(np.arctan2((b.y-a.y),(b.x-a.x)*np.cos(np.radians(y))))
    if name=='Brahmaputra': ang=24
    if ang>90: ang-=180
    if ang<-90: ang+=180
    ax.text(x,y,name,fontsize=fs,color='#0b3d7a',style='italic',fontweight='semibold',fontfamily='DejaVu Serif',
            rotation=ang,rotation_mode='anchor',ha='center',va='center',path_effects=halo,zorder=5)
    if p.distance(q)>0.6: print('far from river:',name,round(p.distance(q),2))

for name,x,y in [('ARABIAN SEA',70.0,16.5),('BAY OF BENGAL',87.6,14.5),('INDIAN OCEAN',79.5,6.4)]:
    ax.text(x,y,name,fontsize=15,color='#6f93b3',ha='center',va='center',fontfamily='DejaVu Serif',style='italic')
ax.text(92.0,20.6,'RIVERS OF INDIA',fontsize=30,fontweight='bold',color='#0b3d7a',fontfamily='DejaVu Serif',va='top',ha='center')
ax.text(92.0,19.15,'Major river systems  •  no state boundaries',fontsize=13,color='#4a6a8a',va='top',ha='center')
# north arrow
ax.annotate('',xy=(96.6,36.2),xytext=(96.6,34.6),arrowprops=dict(arrowstyle='-|>',color='#333',lw=2,mutation_scale=22))
ax.text(96.6,36.45,'N',ha='center',fontsize=15,fontweight='bold',color='#333')
# scale bar 500 km at ~10N
km=1/111.32/np.cos(np.radians(8))
sx,sy=68.3,7.2; ax.plot([sx,sx+500*km],[sy,sy],color='#333',lw=3); ax.plot([sx,sx+250*km],[sy,sy],color='white',lw=1.5)
ax.text(sx,sy+0.35,'0',ha='center',fontsize=10); ax.text(sx+500*km,sy+0.35,'500 km',ha='center',fontsize=10)
ax.text(X1-0.3,Y0+0.25,'Rivers: GSHHG/WDBII (full res.)  •  Outline: Natural Earth, adjusted to approximate India\'s official boundary; not to scale for legal use',
        fontsize=8,color='#777',ha='right',va='bottom')
ax.set_xlim(X0,X1); ax.set_ylim(Y0,Y1); ax.set_aspect(1/np.cos(np.radians(22))); ax.axis('off')
fig.savefig('/home/user/DROPBRIDGE/india_rivers_map.png',dpi=200,facecolor='#e6f0f7')
fig.savefig('preview.png',dpi=60,facecolor='#e6f0f7')
