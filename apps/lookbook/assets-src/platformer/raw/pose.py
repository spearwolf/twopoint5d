"""The choreography of the fighter: every frame a side-view skeleton, drawn as OpenPose key points.

    python pose.py <directory>    # needs Pillow

writes one PNG per frame, the second picture the edit model gets (source.json, "poses"). Not part of
`pnpm lookbook:assets`, which starts from the finished paintings.
"""
import math,sys,os
from PIL import Image, ImageDraw
W,H,FLOOR=1152,1024,930
L=dict(thigh=172,shin=172,torso=190,neck=34,head=62,up=112,fore=108)
def rad(a): return math.radians(a)
# angles in degrees from straight down, positive to the right (the way she faces); torso from straight up
G=dict(x=0,lift=0,torso=10,head=0,lt=-28,ls=-48,rt=40,rs=-8,lu=20,lf=135,ru=48,rf=140)
def P(**k): return {**G,**k}
KEY={
 'idle':[P()],
 # near leg r, far leg l
 'run':[P(torso=20,rt=48,rs=22,lt=-32,ls=-72,ru=-50,rf=40,lu=45,lf=130),
        P(torso=22,rt=34,rs=-14,lt=-20,ls=-105,ru=-38,rf=50,lu=35,lf=122),
        P(torso=22,rt=6,rs=-22,lt=24,ls=-90,ru=-8,rf=80,lu=2,lf=92),
        P(torso=20,rt=-22,rs=-40,lt=58,ls=-30,ru=28,rf=118,lu=-34,lf=54,lift=14),
        P(torso=20,lt=48,ls=22,rt=-32,rs=-72,lu=-50,lf=40,ru=45,rf=130),
        P(torso=22,lt=34,ls=-14,rt=-20,rs=-105,lu=-38,lf=50,ru=35,rf=122),
        P(torso=22,lt=6,ls=-22,rt=24,rs=-90,lu=-8,lf=80,ru=2,rf=92),
        P(torso=20,lt=-22,ls=-40,rt=58,rs=-30,lu=28,lf=118,ru=-34,rf=54,lift=14)],
 'punch':[P(torso=4,ru=-30,rf=70,lu=50,lf=140),
          P(torso=22,x=14,rt=48,rs=0,lt=-38,ls=-52,ru=88,rf=90,lu=-10,lf=100),
          P(torso=24,x=18,rt=52,rs=4,lt=-40,ls=-52,ru=92,rf=92,lu=-20,lf=95),
          P(torso=12,ru=60,rf=125,lu=25,lf=130)],
 'kick':[P(torso=0,rt=88,rs=-30,lt=-4,ls=-10,ru=30,rf=120,lu=20,lf=130),
         P(torso=-18,rt=108,rs=40,lt=4,ls=-6,ru=10,rf=90,lu=30,lf=130),
         P(torso=-38,rt=112,rs=112,lt=8,ls=-4,ru=-35,rf=-10,lu=50,lf=130),
         P(torso=-34,rt=108,rs=106,lt=8,ls=-4,ru=-30,rf=0,lu=48,lf=130),
         P(torso=-14,rt=100,rs=5,lt=2,ls=-8,ru=10,rf=80,lu=30,lf=130)],
 'flying-kick':[P(torso=30,rt=70,rs=-40,lt=30,ls=-62,ru=-50,rf=-10,lu=-40,lf=0),
         P(torso=8,rt=80,rs=-60,lt=-16,ls=-36,ru=80,rf=140,lu=60,lf=140,lift=120),
         P(torso=-6,rt=96,rs=20,lt=60,ls=-70,ru=40,rf=120,lu=60,lf=130,lift=190),
         P(torso=-24,rt=94,rs=94,lt=70,ls=-88,ru=-50,rf=-20,lu=60,lf=120,lift=200),
         P(torso=-20,rt=92,rs=90,lt=64,ls=-92,ru=-56,rf=-30,lu=56,lf=120,lift=190),
         P(torso=10,rt=60,rs=-20,lt=10,ls=-50,ru=60,rf=110,lu=-60,lf=-20,lift=90)],
 'jump':[P(torso=6,rt=66,rs=-50,lt=-14,ls=-40,ru=120,rf=160,lu=-30,lf=30,lift=150)],
 'fall':[P(torso=4,rt=38,rs=-30,lt=-10,ls=-60,ru=115,rf=125,lu=-100,lf=-110,lift=150)],
 'land':[P(torso=36,rt=78,rs=-46,lt=20,ls=-70,ru=30,rf=60,lu=-50,lf=-30)],
 'hit':[P(torso=-22,head=-20,rt=26,rs=2,lt=-30,ls=-34,ru=60,rf=80,lu=30,lf=70),
        P(torso=-34,head=-30,rt=36,rs=14,lt=-34,ls=-30,ru=80,rf=70,lu=60,lf=50)],
 'win':[P(torso=-4,rt=10,rs=4,lt=-14,ls=-8,ru=165,rf=178,lu=-30,lf=50)],
}
def joints(p):
    def end(o,a,l): return (o[0]+math.sin(rad(a))*l,o[1]+math.cos(rad(a))*l)
    hip=(0,0)
    j={}
    for s in 'lr':
        o=(hip[0]+(9 if s=='r' else -9),hip[1]); k=end(o,p[s+'t'],L['thigh']); a=end(k,p[s+'s'],L['shin']); j[s+'h'],j[s+'k'],j[s+'a']=o,k,a
    t=p['torso']; neck=(math.sin(rad(t))*L['torso'],-math.cos(rad(t))*L['torso']); j['neck']=neck
    for s in 'lr':
        o=(neck[0]+(10 if s=='l' else -12),neck[1]+8); e=end(o,p[s+'u'],L['up']); w=end(e,p[s+'f'],L['fore']); j[s+'S'],j[s+'E'],j[s+'W']=o,e,w
    h=t*.5+p['head']; c=(neck[0]+math.sin(rad(h))*(L['neck']+L['head']*.6),neck[1]-math.cos(rad(h))*(L['neck']+L['head']*.6))
    hr=rad(p['head']+t*.3); rot=lambda x,y:(c[0]+x*math.cos(hr)-y*math.sin(hr),c[1]+x*math.sin(hr)+y*math.cos(hr))
    j['nose']=rot(38,6); j['reye']=rot(24,-10); j['rear']=rot(-14,-2)
    low=max(j['la'][1],j['ra'][1]); dy=FLOOR-34-low-p['lift']; dx=W*.44+p['x']
    return {k:(x+dx,y+dy) for k,(x,y) in j.items()}
C=[(255,0,0),(255,85,0),(255,170,0),(255,255,0),(170,255,0),(85,255,0),(0,255,0),(0,255,85),(0,255,170),(0,255,255),(0,170,255),(0,85,255),(0,0,255),(85,0,255),(170,0,255),(255,0,255),(255,0,170),(255,0,85)]
N=['nose','neck','rS','rE','rW','lS','lE','lW','rh','rk','ra','lh','lk','la','reye',None,'rear',None]
B=[(1,2),(1,5),(2,3),(3,4),(5,6),(6,7),(1,8),(8,9),(9,10),(1,11),(11,12),(12,13),(1,0),(0,14),(14,16)]
def draw(p):
    j=joints(p); im=Image.new('RGB',(W,H)); d=ImageDraw.Draw(im)
    for i,(a,b) in enumerate(B):
        A,Z=j[N[a]],j[N[b]]; d.line([A,Z],fill=tuple(int(c*.6) for c in C[i]),width=14)
    for i,n in enumerate(N):
        if n: x,y=j[n]; d.ellipse([x-9,y-9,x+9,y+9],fill=C[i])
    return im
if __name__ == '__main__':
    out = sys.argv[1]
    os.makedirs(out, exist_ok=True)
    for name, poses in KEY.items():
        for i, p in enumerate(poses):
            draw(p).save(os.path.join(out, f'{name}-{i}.png'))
