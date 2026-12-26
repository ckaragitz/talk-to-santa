"""The frost that creeps in from the edges of the screen when the dance music stops: feathers of ice grown from the border inwards.
  pip install numpy scipy pillow
  python tools/assets/frost.py public/assets/ui/frost.webp"""
import sys, numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import gaussian_filter
N=720; S=3; rng=np.random.default_rng(5); im=Image.new('L',(N*S,N*S),0); d=ImageDraw.Draw(im)
def feather(x,y,a,l,w,depth,b,curl):
    """a stem that curls, with close needles leaning forward on both sides, as frost on a window does"""
    step=2.6 if depth else 3.4; n=max(3,int(l/step))
    for i in range(n):
        k=1-i/n; x2,y2=x+np.cos(a)*step,y+np.sin(a)*step; d.line([x*S,y*S,x2*S,y2*S],fill=int(b*(.6+.4*k)),width=max(2,int(w*(.3+.7*k)*S))); x,y=x2,y2; a+=curl+rng.normal(0,.012)
        if depth and i>1:
            for s in (-1,1): feather(x,y,a+s*rng.normal(.72,.05),l*(.06+.20*np.sin(np.pi*min(1,k*1.05))**.8)*rng.uniform(.7,1.1),w*.55,depth-1,b*rng.uniform(.55,.85),-s*.012)
for _ in range(170):
    side,t=rng.integers(4),rng.random(); corner=abs(t-.5)*2; l=rng.uniform(34,80)+150*corner**2.4*rng.uniform(.45,1); a=[np.pi/2,-np.pi/2,0,np.pi][side]+rng.normal(0,.5); x,y=[(t*N,-3),(t*N,N+3),(-3,t*N),(N+3,t*N)][side]
    feather(x,y,a,l,rng.uniform(1.1,2.0),2 if l>60 else 1,rng.uniform(150,240),rng.choice([-1,1])*rng.uniform(.004,.022))
f=np.asarray(im.resize((N,N),Image.LANCZOS)).astype(float)/255
yy,xx=np.mgrid[0:N,0:N]/(N-1); r=np.hypot(np.maximum(0,abs(xx-.5)*2-.35),np.maximum(0,abs(yy-.5)*2-.35))/.92
noise=gaussian_filter(rng.normal(0,1,(N,N)),13); noise/=np.abs(noise).max(); grain=gaussian_filter(rng.normal(0,1,(N,N)),.8); grain/=np.abs(grain).max(); body=gaussian_filter(f,3.2)
haze=np.clip((r-.40+.14*noise)/.42,0,1)**1.6; alpha=np.clip(haze*(.60+.22*grain)+body*1.15*np.clip((r-.2)/.25,0,1)+f*.55*np.clip((r-.15)/.25,0,1),0,.97)
lit=gaussian_filter(f,1.0); relief=np.clip(.5+9*(np.roll(lit,1,0)-np.roll(lit,-1,0)+np.roll(lit,1,1)-np.roll(lit,-1,1)),0,1); glow=np.clip(.74+.20*f+.22*(relief-.5)+.06*grain,0,1)
Image.fromarray((np.dstack([glow*.93,glow*.98,np.clip(glow*1.04,0,1),alpha])*255).clip(0,255).astype(np.uint8),'RGBA').save(sys.argv[1],quality=58,alpha_quality=60,method=6)
