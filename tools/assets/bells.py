"""Santa's sleigh bells: one generated recording of a strap of bells being shaken, evened out so a phone speaker can play it.
  pip install numpy soundfile scipy
  python tools/assets/bells.py shaken.mp3 public/assets/sounds/bells.mp3      (needs ffmpeg)
Prints the strikes, which src/santa/performance.ts follows with his hand."""
import subprocess, sys, tempfile, numpy as np, soundfile as sf
from scipy.signal import butter, sosfilt, find_peaks
SR=44100; src,dst=sys.argv[1:3]
x=np.frombuffer(subprocess.run(['ffmpeg','-loglevel','error','-i',src,'-f','f32le','-ac','1','-ar',str(SR),'-'],capture_output=True,check=True).stdout,np.float32).astype(float)
x=sosfilt(butter(2,900,'high',fs=SR,output='sos'),x)
# lift the quiet ringing between the strikes, and keep the strikes from clipping
e=np.sqrt(np.convolve(x**2,np.ones(1323)/1323,'same'))+0.01; x=x*(e/e.max())**-0.45; x/=np.abs(x).max(); x=np.tanh(x*2.6)
end=int(2.45*SR); x=x[:end]; f=int(.5*SR); x[-f:]*=np.cos(np.linspace(0,np.pi/2,f))**2; x[:200]*=np.linspace(0,1,200); x*=0.8/np.abs(x).max()
h=441; r=np.array([np.sqrt((x[i:i+h]**2).mean()) for i in range(0,len(x)-h,h)]); d=np.maximum(0,np.diff(np.convolve(r,np.ones(3)/3,'same'))); p,_=find_peaks(d,height=d.max()*.35,distance=22)
with tempfile.NamedTemporaryFile(suffix='.wav') as w: sf.write(w.name,x,SR); subprocess.run(['ffmpeg','-loglevel','error','-y','-i',w.name,'-ac','1','-b:a','80k',dst],check=True)
print('strikes',np.round(p*.01,2),'level',round(float(np.sqrt((x[:int(2*SR)]**2).mean())),3))
