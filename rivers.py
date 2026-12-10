import numpy as np, os, mpl_toolkits.basemap as b
def load(res='h', bbox=(60,100,5,40)):
    d=b.basemap_datadir; out=[]
    f=open(os.path.join(d,f'rivers_{res}.dat'),'rb')
    for line in open(os.path.join(d,f'riversmeta_{res}.dat')):
        s=line.split(); S,N=float(s[3]),float(s[4])
        if N<bbox[2] or S>bbox[3]: continue
        f.seek(int(s[5])); a=np.frombuffer(f.read(int(s[6])),'<f4').astype(float).reshape(int(s[2]),2)
        if a[:,0].max()<bbox[0] or a[:,0].min()>bbox[1]: continue
        out.append(a)
    return out
