"""The elves' song: "Jingle Bells" (James Lord Pierpont, 1857), sung by a small choir.

A music model sings the right words to a tune of its own, so this one is built note by note: three voices speak the words,
and every syllable is moved to the pitch and the length it has in the song. Bells and a small room come on top.
  pip install numpy scipy soundfile pyworld "setuptools<80"
  ELEVENLABS_API_KEY=... python tools/assets/elves.py public/assets/sounds/elves.mp3      (needs ffmpeg)
"""
import base64, json, os, subprocess, sys, tempfile, urllib.request
import numpy as np, pyworld as pw, soundfile as sf
from scipy.signal import fftconvolve, butter, sosfilt
SR=24000; HOP=5.0; BPM=212; Q=60/BPM; TON=67 # G4
SYL=['Jin','gle',' bells,',' jin','gle',' bells,',' jin','gle',' all',' the',' way!',' Oh',' what',' fun',' it',' is',' to',' ride,',' in',' a',' one',' horse',' o','pen',' sleigh!',' Hey!']
DEG=[4,4,4,4,4,4,4,7,0,2,4,5,5,5,5,5,4,4,4,4,7,7,5,2,0,7]
DUR=[1,1,2,1,1,2,1,1,1.5,.5,4,1,1,1.5,.5,1,1,1,.5,.5,1,1,1,1,3,1]
LOW={4:0,7:4,0:-5,2:-1,5:2} # a simple second part below the tune
start=np.concatenate([[0],np.cumsum(DUR)])[:-1]*Q; LEAD=0.12; TOTAL=sum(DUR)*Q+1.1
TEXT='Jingle bells, jingle bells, jingle all the way! Oh what fun it is to ride, in a one horse open sleigh! Hey!'
VOICES={'jessica':'cgSgspJ2msm6clMCkdW9','laura':'FGY2WhTYpPnrIDTdsKH5','maisie':'QtY3JBOUKEB5xzrRfOKc'}; SAID={}
def speak(id):
    q=urllib.request.Request(f'https://api.elevenlabs.io/v1/text-to-speech/{VOICES[id]}/with-timestamps?output_format=pcm_24000',json.dumps({'text':TEXT,'model_id':'eleven_multilingual_v2','voice_settings':{'stability':.5,'similarity_boost':.8,'style':.3,'speed':.8}}).encode(),{'xi-api-key':os.environ['ELEVENLABS_API_KEY'],'content-type':'application/json'})
    j=json.load(urllib.request.urlopen(q,timeout=60)); SAID[id]=(np.frombuffer(base64.b64decode(j['audio_base64']),np.int16)/32768.0,j['alignment'])
def syl(id):
    a=SAID[id][1]; ch=''.join(a['characters']); s=a['character_start_times_seconds']; e=a['character_end_times_seconds']; i=0; out=[]
    for y in SYL:
        assert ch[i:i+len(y)]==y,(ch[i:i+6],y); on=[k for k in range(i,i+len(y)) if ch[k].isalpha()]; out.append((s[on[0]],e[on[-1]])); i+=len(y)
    return out
def sing(id,shift=0,part='tune',warp=1.14,seed=0,late=0.0):
    x=SAID[id][0]; f0,t=pw.harvest(x,SR,f0_floor=90,f0_ceil=700,frame_period=HOP); f0=pw.stonemask(x,f0,t,SR); sp=pw.cheaptrick(x,f0,t,SR); ap=pw.d4c(x,f0,t,SR); n=int(TOTAL*1000/HOP); rng=np.random.default_rng(seed)
    F=np.zeros(n); SP=np.full((n,sp.shape[1]),1e-12); AP=np.ones((n,sp.shape[1])); bins=np.arange(sp.shape[1]); cents=0
    for k,(a,b) in enumerate(syl(id)):
        t0=start[k]+LEAD+late+rng.normal(0,0.007); held=DUR[k]*Q; gap=0.035 if DUR[k]<2 else 0.16; want=held-gap; src=b-a; on=min(0.075,src*0.3); off=min(0.05,src*0.2)
        deg=DEG[k] if part=='tune' else LOW[DEG[k]]; note=TON+shift+deg; N=int(want*1000/HOP); prev=None
        for q in range(N):
            u=q*HOP/1000
            if u<on: v=a+u
            elif u>want-off: v=b-(want-u)
            else: v=a+on+(u-on)*(src-on-off)/max(1e-3,want-on-off)
            j=min(len(f0)-1,max(0,int(round(v*1000/HOP)))); o=int((t0+u)*1000/HOP)
            if not 0<=o<n: continue
            env=min(1,u/0.02)*min(1,(want-u)/0.05); src_b=np.clip(bins/warp,0,bins[-1]); lo=src_b.astype(int); fr=src_b-lo; hi=np.minimum(lo+1,bins[-1]); g=1.0
            SP[o]=(sp[j][lo]*(1-fr)+sp[j][hi]*fr)*env*env; AP[o]=ap[j][lo]*(1-fr)+ap[j][hi]*fr
            if f0[j]>0: F[o]=440*2**((note-69+ -0.9*np.exp(-u/0.035)+0.16*np.sin(2*np.pi*(5.8+seed*.17)*u+seed)*min(1,max(0,(u-.18)/.2)) + 0.05*np.sin(seed*2+o*.013))/12)
    y=pw.synthesize(F,SP,AP,SR,HOP); return y[:int(TOTAL*SR)]
def bell(f,t0,d,v,out,harm=((1,1),(2.76,.35),(5.4,.12))):
    n=int(d*4*SR); t=np.arange(n)/SR; s=sum(a*np.sin(2*np.pi*f*h*t)*np.exp(-t*(3+h*1.6)/d) for h,a in harm if f*h<11000); i=int(t0*SR); m=min(n,len(out)-i); out[i:i+m]+=v*s[:m]*np.minimum(1,t[:m]/0.002)
def norm(y): return y/np.sqrt(np.mean(y[np.abs(y)>1e-3]**2))
if __name__=='__main__':
    for v in VOICES: speak(v)
    parts=[('jessica',0,'tune',1.15,1,0),('laura',0,'tune',1.2,2,.012),('maisie',0,'tune',1.17,3,-.008),('jessica',0,'low',1.1,4,.015),('laura',12,'tune',1.24,5,.006)]; gain=[1,.8,.85,.42,.16]; pan=[0,-.45,.45,-.2,.25]
    n=int(TOTAL*SR); L=np.zeros(n); R=np.zeros(n)
    for p,g,x in zip(parts,gain,pan):
        y=norm(sing(*p))*g*0.075; y=np.pad(y,(0,n-len(y))); L+=y*np.sqrt((1-x)/2)*1.4; R+=y*np.sqrt((1+x)/2)*1.4
    m=np.zeros(n)
    for d,t0,k in zip(DEG,start,DUR): bell(440*2**((TON+12+d-69)/12),t0+LEAD,0.35,0.035,m)
    rng=np.random.default_rng(9)
    for b in range(int(sum(DUR))+1):
        for _ in range(5): bell(3000+rng.random()*3200,b*Q+LEAD+rng.random()*.018,0.05 if b%2 else 0.08,0.008 if b%2 else .012,m,((1,1),(1.51,.5)))
    for d in (0,4,7,12): bell(440*2**((TON+12+d-69)/12),sum(DUR)*Q+LEAD+d*.006,0.6,0.03,m)
    ir=np.random.default_rng(3).normal(size=(2,int(.5*SR)))*np.exp(-np.arange(int(.5*SR))/SR*11); ir/=np.sqrt((ir**2).sum(1,keepdims=True)); o=[]
    for y,i in ((L,ir[0]),(R,ir[1])): y=y+m; y=y+0.16*fftconvolve(y,i)[:n]; o.append(sosfilt(butter(2,170,'high',fs=SR,output='sos'),y))
    o=np.tanh(np.stack(o,1)*1.6); o*=.8/np.abs(o).max(); k=int(.35*SR); o[-k:]*=np.linspace(1,0,k)[:,None]; w=os.path.join(tempfile.mkdtemp(),'elves.wav'); sf.write(w,o,SR)
    subprocess.run(['ffmpeg','-y','-v','error','-i',w,'-af','loudnorm=I=-14.5:TP=-1.2','-ar','44100','-b:a','96k','-map_metadata','-1',sys.argv[1]],check=True)
