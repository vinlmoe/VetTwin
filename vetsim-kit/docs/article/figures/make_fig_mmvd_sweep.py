# Figure 2 de l'article : balayage de la sévérité de la MMVD (chien de 20 kg, mode déterministe).
# Usage (depuis vetsim-kit/, après cargo build --release -p vetsim-cli) : python3 docs/article/figures/make_fig_mmvd_sweep.py
import json, subprocess, sys
import matplotlib; matplotlib.use('Agg')
import matplotlib.pyplot as plt
C='target/release/vetsim-cli'
S=[round(0.05+0.025*i,3) for i in range(39)]
rows=[]
for s in S:
    r=subprocess.run([C,'eval','--bw','20','--disease',f'mmvd:{s}'],capture_output=True,text=True)
    if r.returncode!=0: print('fail',s,r.stderr[:100]); continue
    rows.append((s,json.loads(r.stdout)))
P=[('reg_fraction','Regurgitant fraction',lambda v:v*100,'%'),('la_mean','Mean LA pressure',lambda v:v,'mmHg'),('hr','Heart rate',lambda v:v,'/min'),('pao2','Arterial PO$_2$',lambda v:v,'mmHg')]
plt.rcParams.update({'font.size':8,'font.family':'DejaVu Sans','axes.spines.top':False,'axes.spines.right':False})
fig,ax=plt.subplots(1,4,figsize=(7.2,2.2))
B=[(0.05,0.3,'B1'),(0.3,0.6,'B2'),(0.6,0.85,'C'),(0.85,1.0,'D')]
for a,(k,t,f,u) in zip(ax,P):
    x=[s for s,_ in rows]; y=[f(d[k]) for _,d in rows]
    for i,(lo,hi,n) in enumerate(B):
        if i%2: a.axvspan(lo,hi,color='#000000',alpha=0.05,lw=0)
        a.text((lo+hi)/2,1.0,n,transform=a.get_xaxis_transform(),ha='center',va='bottom',fontsize=7,color='#555555')
    a.plot(x,y,color='#1f4e8c',lw=1.6)
    a.set_title(f'{t} ({u})',fontsize=8,pad=12,loc='left')
    a.set_xlabel('Severity $s$'); a.set_xlim(0.05,1.0); a.set_xticks([0.05,0.3,0.6,0.85,1.0]); a.set_xticklabels(['0.05','0.3','0.6','0.85','1'])
    a.grid(axis='y',color='#dddddd',lw=0.5); a.tick_params(length=2,color='#888888')
    for sp in a.spines.values(): sp.set_color('#888888')
fig.tight_layout(w_pad=1.2)
fig.savefig('docs/article/figures/fig_mmvd_sweep.pdf'); print(len(rows), rows[-1][0])
