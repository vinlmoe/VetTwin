# Figure « simulated anesthetic record » : lit anesthesia_case.csv et anesthesia_case_events.txt
# (produits par anesthesia_case.rs, voir son en-tête).
# Usage (depuis vetsim-kit/) : python3 docs/article/figures/make_fig_anesthesia_case.py
import csv
import matplotlib; matplotlib.use('Agg')
import matplotlib.pyplot as plt
D='docs/article/figures/'
R=list(csv.DictReader(open(D+'anesthesia_case.csv')))
t=[float(r['t_s'])/60 for r in R]
g=lambda k:[float(r[k]) for r in R]
ev={}
for l in open(D+'anesthesia_case_events.txt'):
    p=l.strip().split(',')
    if p[0]=='EVENT': ev[p[2]]=float(p[1])
INK='#222222'; BLUE='#1f4e8c'; ORANGE='#c8611a'; GREY='#888888'
plt.rcParams.update({'font.size':8,'font.family':'DejaVu Sans','axes.spines.top':False,'axes.spines.right':False})
fig,ax=plt.subplots(5,1,figsize=(7.2,7.6),sharex=True,gridspec_kw={'height_ratios':[1.25,1,1,1,0.8]})
def lab(a,x,y,s,c,**k): a.text(x,y,s,color=c,fontsize=7.5,**k)
a=ax[0]; a.plot(t,g('map'),color=BLUE,lw=1.5); a.plot(t,g('hr'),color=ORANGE,lw=1.5)
a.set_ylim(40,150); lab(a,3,112,'Mean arterial pressure (mmHg)',BLUE); lab(a,3,56,'Heart rate (/min)',ORANGE)
a=ax[1]; a.plot(t,g('fi_iso'),color=GREY,lw=1.2); a.plot(t,g('fe_iso'),color=BLUE,lw=1.5)
a.set_ylim(0,2.2); lab(a,3,1.75,'Isoflurane (%): inspired',GREY); lab(a,3,1.35,'end-tidal',BLUE)
a=ax[2]; a.plot(t,g('delta'),color=BLUE,lw=1.5); a.plot(t,g('nu'),color=ORANGE,lw=1.5)
a.axhline(1.0,color=GREY,lw=0.6,ls=(0,(4,3))); a.set_ylim(0,1.6)
lab(a,3,1.3,'Depth index $\\Delta$ (surgical plane from 1)',BLUE); lab(a,3,0.5,'Nociceptive response $\\nu$',ORANGE)
a=ax[3]; a.plot(t,g('etco2'),color=BLUE,lw=1.5); a.plot(t,g('rr'),color=ORANGE,lw=1.5)
a.set_ylim(0,55); lab(a,3,45,'End-tidal CO$_2$ (mmHg)',BLUE); lab(a,3,29,'Respiratory rate (/min)',ORANGE)
a=ax[4]; a.plot(t,g('temp_c'),color=BLUE,lw=1.5); a.set_ylim(36.4,38.8); lab(a,3,37.6,'Body temperature (°C)',BLUE)
a.set_xlabel('Time (min)'); a.set_xlim(0,max(t))
marks=[('premedication','Methadone\nIM'),('induction','Propofol IV,\nintubation'),('vaporizer_0','Vaporizer\noff'),('extubation','Extubation')]
for a in ax:
    a.axvspan(ev['step_skin_incision'],ev['end_surgery'],color='#000000',alpha=0.06,lw=0)
    for k,_ in marks: a.axvline(ev[k],color=GREY,lw=0.6)
    a.grid(axis='y',color='#dddddd',lw=0.5); a.tick_params(length=2,color=GREY)
    for sp in a.spines.values(): sp.set_color(GREY)
tr=ax[0].get_xaxis_transform()
for k,s in marks:
    ha='right' if k=='vaporizer_0' else 'left'; dx=-0.6 if k=='vaporizer_0' else 0.6
    ax[0].text(ev[k]+dx,1.04,s,transform=tr,ha=ha,va='bottom',fontsize=7,color=INK)
ax[0].text((ev['step_skin_incision']+ev['end_surgery'])/2,1.04,'Surgery',transform=tr,ha='center',va='bottom',fontsize=7,color=INK)
a=ax[2]; a.annotate('ovarian\npedicles',xy=(48.5,0.42),xytext=(54.5,0.66),fontsize=7,color=INK,arrowprops=dict(arrowstyle='-',color=GREY,lw=0.6))
fig.tight_layout(h_pad=0.6); fig.subplots_adjust(top=0.93)
fig.savefig(D+'fig_anesthesia_case.pdf'); fig.savefig('/tmp/claude-0/s/781388829544/scratchpad/fig_case.png',dpi=110)
import statistics
def at(m,k): return min(R,key=lambda r:abs(float(r['t_s'])/60-m))[k]
for m in (20,24.5,25.5,27,31,41,46,48.5,50,62,66,80): print(m,{k:round(float(at(m,k)),2) for k in ('hr','map','etco2','rr','temp_c','fe_iso','delta','nu','spo2')})
print('min rr',min(g('rr')),'max etco2',max(g('etco2')),'min map',min(g('map')),'max nu',max(g('nu')),'end',t[-1])
