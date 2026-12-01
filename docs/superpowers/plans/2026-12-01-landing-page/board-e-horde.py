import random
random.seed(7)
g=""".....OOOOOO.....
...OOBBBBBBOO...
..OBHHBBBBBBBO..
.OBHBWWWWWWBBBO.
.OBBWWWWWWWWBBO.
OBBWWWWPPWWWWBBO
OBBWWWWPPWWWWBBO
OBBBWWWWWWWWBBBO
OBBBBWWWWWWBBBBO
OBBBBBBBBBBBBBBO
OBBOOOOOOOOOOBBO
OBOTTOTTOTTOTOBO
OBBOOOOOOOOOOBBO
.OBBO.OBBO.OBBO.
.OBO..OBO..OBO..
..O....O....O...""".split("\n")
fill={'O':'fill="#000"','B':'fill="currentColor"','H':'fill="#fff" fill-opacity=".55"','W':'fill="#f5f5f0"','T':'fill="#f5f5f0"','P':'fill="#000"'}
r=[]
for y,row in enumerate(g):
  x=0
  while x<16:
    ch=row[x]
    if ch=='.': x+=1;continue
    n=1
    while x+n<16 and row[x+n]==ch: n+=1
    # merge H onto B base: draw B under H
    if ch=='H': r.append(f'<rect x="{x}" y="{y}" width="{n}" height="1" fill="currentColor"></rect>')
    r.append(f'<rect x="{x}" y="{y}" width="{n}" height="1" {fill[ch]}></rect>')
    x+=n
defs='<defs><g id="hc">'+''.join(r)+'</g></defs>'
cols=['#b6ff3b','#ff3d8b','#ffd400','#ff4a1c','#9b3dff']
# tracks: list of landing points, hop height, count
tracks=[
 ([(1480,860),(1330,900),(1180,950),(1030,990),(880,1030),(730,1075),(580,1110),(430,1150),(280,1185),(130,1215),(-40,1250)],70,12),
 ([(-40,1500),(130,1470),(300,1505),(470,1460),(640,1500),(810,1465),(980,1505),(1150,1470),(1320,1500),(1480,1480)],120,10),
 ([(-40,1585),(90,1590),(220,1580),(350,1592),(480,1583),(610,1590),(740,1582),(870,1591),(1000,1584),(1130,1590),(1260,1583),(1390,1588),(1500,1585)],95,16),
 ([(1480,1660),(1290,1730),(1100,1790),(910,1850),(720,1905),(530,1950),(340,1990),(150,2020),(-40,2045)],140,12),
]
uses=[];paths=[];shadows=[];ci=0
for pts,h,count in tracks:
  d=f'M{pts[0][0]} {pts[0][1]}'
  for (x0,y0),(x1,y1) in zip(pts,pts[1:]):
    d+=f' Q {(x0+x1)/2:.0f} {min(y0,y1)-h*1.6:.0f} {x1} {y1}'
  paths.append(f'<path d="{d}" fill="none" stroke="#f5f5f0" stroke-opacity=".3" stroke-width="2" stroke-dasharray="3 7"></path>')
  hops=len(pts)-1
  for k in range(count):
    t=(k+random.uniform(0.15,0.85))/count*hops
    i=min(int(t),hops-1); s=t-i
    (x0,y0),(x1,y1)=pts[i],pts[i+1]
    gx=x0+(x1-x0)*s; gy=y0+(y1-y0)*s
    air=4*s*(1-s)
    y=gy-h*air*random.uniform(.7,1.15)
    size=random.choice([20,24,26,28,32,36])
    left = x1<x0
    col=cols[ci%5]; ci+=1
    sc=size/16
    if left: tr=f'translate({gx+size/2:.1f} {y-size:.1f}) scale({-sc:.3f} {sc:.3f})'
    else: tr=f'translate({gx-size/2:.1f} {y-size:.1f}) scale({sc:.3f})'
    uses.append(f'<use href="#hc" color="{col}" transform="{tr}"></use>')
    sw=size*(1-0.55*air)
    shadows.append(f'<ellipse cx="{gx:.1f}" cy="{gy+2:.1f}" rx="{sw/2:.1f}" ry="{max(2,sw/9):.1f}" fill="#000" fill-opacity="{0.55-0.3*air:.2f}"></ellipse>')
print(defs+''.join(paths)+''.join(shadows)+''.join(uses))
