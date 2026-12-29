"""Leitet die Parameter in src/lib/growth/bayes-sitar.ts aus den KiGGS-Perzentilen ab.

Aufruf: python3 scripts/fit-bayes-sitar.py (braucht numpy und scipy)

Gesucht sind eine Preece-Baines-Kurve und Streuungen von alpha und beta, mit denen die
simulierte Bevölkerung P3, P50 und P97 von KiGGS ab 7 Jahren trifft. Schubalter,
Spitzenrate und Streuung des Schubalters (T) gehen als weiche Vorgaben ein,
Tempostreuung (sc) und Korrelation Schubalter/Tempo (RBC) sind fest angenommen.
Ausgegeben werden die Parameter und die Abweichungen von KiGGS in cm.
"""
import re
from pathlib import Path
import numpy as np
from scipy.optimize import least_squares
from numpy.polynomial.hermite_e import hermegauss
src=open(Path(__file__).parent.parent / 'src/lib/growth/reference/kiggs-height.ts').read()
def table(sex):
    s=src.split(f"  {sex}: [")[1].split("\n  ],")[0]
    return np.array([[float(x) for x in m.split(',')] for m in re.findall(r"\[([\d., ]+)\]",s)])
def pb(t,p):
    h1,ht,s0,s1,th=p
    return h1-2*(h1-ht)/(np.exp(np.clip(s0*(t-th),-50,50))+np.exp(np.clip(s1*(t-th),-50,50)))
def H(t,p,t0,b,c): return pb(t0*np.exp((np.log(t/t0)-b)*np.exp(c)),p)
x,w=hermegauss(31); w=w/w.sum()
x2,w2=hermegauss(9); w2=w2/w2.sum()
B,C=np.meshgrid(x,x2,indexing='ij'); W=np.outer(w,w2).ravel(); B=B.ravel(); C=C.ravel()
from scipy.stats import norm
def quant(p,t0,sa,sb,sc,rho,ages):
    # alpha|beta normal; log H = a + log pb. Quantile per Bisektion
    out=[]
    mu=[np.log(H(a,p,t0,sb*B,sc*(RBC*B+(1-RBC**2)**.5*C)))+rho*sa*B for a in ages]; s=sa*np.sqrt(1-rho**2)
    for m in mu:
        r=[]
        for q in (.03,.5,.97):
            lo,hi=m.min()-.4,m.max()+.4
            for _ in range(40):
                mid=(lo+hi)/2
                if (W*norm.cdf((mid-m)/s)).sum()<q: lo=mid
                else: hi=mid
            r.append(np.exp(mid))
        out.append(r)
    return np.array(out)
RBC=-.4
T={'male':(13.8,1.0,9.5,7,[176.5+2.5,164,.11,1.2,14.2]),'female':(11.8,1.0,8.3,7,[165.8,153,.12,1.2,12.2])}
def peak(p):
    t=np.arange(9,17,.01); v=np.gradient(pb(t,p),t); i=v.argmax(); return t[i],v[i]
if __name__=='__main__':
  for sex,(apv,sdt,pv,amin,p0) in T.items():
    tab=table(sex); tab=tab[(tab[:,0]>=amin)]
    sc=.13
    def f(z,full=False):
        p=z[:5]; sa,sb,rho=z[5:8]
        q=quant(p,apv,sa,sb,sc,rho,tab[:,0])
        a,v=peak(p)
        r=np.r_[((q-tab[:,1:])/.4).ravel(),(a-apv)/.1,(v-pv)/.3,(sb-sdt/apv)/.004]
        return (q,a,v) if full else r
    s=least_squares(f,p0+[.037,sdt/apv,0.],x_scale=[5,5,.02,.2,.5,.01,.01,.2],diff_step=1e-3)
    q,a,v=f(s.x,True)
    print(sex,'h1 hTheta s0 s1 theta sdAlpha sdBeta rho =',np.round(s.x,5),'apv',a,'pv',v); print(np.round(np.c_[tab[:,0],q-tab[:,1:]],2))
