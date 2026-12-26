"""The noisy toy box and the dance music: generated recordings, trimmed and evened out so a phone speaker can play them.
  pip install numpy scipy soundfile
  python tools/assets/zoo.py <folder with cow.mp3, pig.mp3 … polka.mp3> public/assets/sounds      (needs ffmpeg)
The animals were made with ElevenLabs sound effects ("a single friendly cow mooing once, close up, no background" and so on),
the polka with ElevenLabs music (132 beats a minute, no vocals). src/call/shows.ts says where the dance stops."""
import subprocess, sys, tempfile, numpy as np, soundfile as sf
from scipy.signal import butter, sosfilt
src,dst=sys.argv[1:3]; SR=44100
def read(n,ch): return np.frombuffer(subprocess.run(['ffmpeg','-loglevel','error','-i',f'{src}/{n}.mp3','-f','f32le','-ac',str(ch),'-ar',str(SR),'-'],capture_output=True,check=True).stdout,np.float32).astype(float).reshape(-1,ch)
def save(x,n,rate):
    with tempfile.NamedTemporaryFile(suffix='.wav') as w: sf.write(w.name,x,SR); subprocess.run(['ffmpeg','-loglevel','error','-y','-i',w.name,'-b:a',rate,f'{dst}/{n}.mp3'],check=True)
for n in ('cow','pig','horse','sheep','duck','dog','cat','owl'):
    x=read(n,1)[:,0]; x=sosfilt(butter(2,140,'high',fs=SR,output='sos'),x); x/=np.abs(x).max(); e=np.sqrt(np.convolve(x**2,np.ones(882)/882,'same')); on=np.where(e>0.02)[0]; x=x[max(0,on[0]-400):on[-1]+2000]
    x=np.tanh(x*(0.24/np.sqrt((x[np.abs(x)>.02]**2).mean()))*1.1); x*=0.85/max(.85,np.abs(x).max()); a,b=200,int(.09*SR); x[:a]*=np.linspace(0,1,a); x[-b:]*=np.cos(np.linspace(0,np.pi/2,b))**2
    save(x,n,'64k'); print(n,round(len(x)/SR,2),'s, loudness',round(float(np.sqrt((x**2).mean())),3))
x=read('polka',2); x=np.stack([sosfilt(butter(2,70,'high',fs=SR,output='sos'),c) for c in x.T],1); x=np.tanh(x*(0.2/np.sqrt((x[:20*SR]**2).mean())))*0.95; save(x,'polka','96k'); print('polka',round(len(x)/SR,2),'s, loudness',round(float(np.sqrt((x[:20*SR]**2).mean())),3))
