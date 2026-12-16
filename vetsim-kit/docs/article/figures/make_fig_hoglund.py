# Figure « comparison with a clinical series » : modèle contre Höglund et al. 2016 (témoins, n = 8).
# Lit anesthesia_hoglund.csv / _events.txt (anesthesia_hoglund.rs) et anesthesia_case.csv / _events.txt.
# Usage (depuis vetsim-kit/) : python3 docs/article/figures/make_fig_hoglund.py
import csv
import matplotlib; matplotlib.use('Agg')
import matplotlib.pyplot as plt
D='docs/article/figures/'
def load(n):
    R=list(csv.DictReader(open(D+n+'.csv')))
    E=[l.strip().split(',') for l in open(D+n+'_events.txt')]
    return R,E
def mean(R,k,a,b):
    v=[float(r[k]) for r in R if a<float(r['t_s'])/60<=b]; return sum(v)/len(v)
# Publié : tableaux 3, 4 et 5 de l'article (moyenne, écart type), groupe témoin
PUB={'sap':([77.6,88.5,105.6,98.8],[12,18,20,21]),'hr':([89.5,91.5,89.6,95.2],[22,22,20,19]),'fe_iso':([2.2,2.0,2.1,1.9],[0.3,0.2,0.2,0.2])}
R,E=load('anesthesia_hoglund'); ph={e[2]:float(e[1]) for e in E if e[0]=='PHASE'}
B=[ph['phase0_start'],ph['phase1_start'],ph['phase2_start'],ph['phase3_start'],ph['end']]
REP={k:[mean(R,k,B[i],B[i+1]) for i in range(4)] for k in PUB}
C,EC=load('anesthesia_case'); ev={e[2]:float(e[1]) for e in EC if e[0]=='EVENT'}
BC=[ev['step_skin_incision']-10,ev['step_skin_incision'],ev['step_exteriorize'],ev['step_cervix'],ev['end_surgery']]
CAS={k:[mean(C,k,BC[i],BC[i+1]) for i in range(4)] for k in PUB}
INK='#222222'; BLUE='#1f4e8c'; ORANGE='#c8611a'; GREY='#888888'
plt.rcParams.update({'font.size':8,'font.family':'DejaVu Sans','axes.spines.top':False,'axes.spines.right':False})
fig,ax=plt.subplots(1,3,figsize=(7.2,2.7))
x=[0,1,2,3]; lab=['before\nincision','incision','ovarian\npedicles','cervix,\nclosure']
T=[('sap','Systolic arterial pressure (mmHg)',(40,160)),('hr','Heart rate (/min)',(40,160)),('fe_iso','End-tidal isoflurane (%)',(0,3))]
for a,(k,t,yl) in zip(ax,T):
    m,s=PUB[k]
    a.errorbar(x,m,yerr=s,color=INK,marker='o',ms=4,lw=1.2,capsize=2,elinewidth=0.8)
    a.plot(x,REP[k],color=BLUE,marker='s',ms=4,lw=1.5)
    a.plot(x,CAS[k],color=ORANGE,marker='^',ms=4,lw=1.5)
    a.set_title(t,fontsize=8,loc='left',pad=6); a.set_ylim(*yl); a.set_xlim(-0.4,3.4)
    a.set_xticks(x); a.set_xticklabels(lab,fontsize=7)
    a.grid(axis='y',color='#dddddd',lw=0.5); a.tick_params(length=2,color=GREY)
    for sp in a.spines.values(): sp.set_color(GREY)
from matplotlib.lines import Line2D
H=[Line2D([],[],color=INK,marker='o',ms=4,lw=1.2),Line2D([],[],color=BLUE,marker='s',ms=4,lw=1.5),Line2D([],[],color=ORANGE,marker='^',ms=4,lw=1.5)]
fig.legend(H,['published, 8 dogs (mean, SD)','model, same protocol','model, case of Figure 3'],loc='lower center',ncol=3,frameon=False,fontsize=7.5)
fig.tight_layout(w_pad=1.0,rect=(0,0.07,1,1))
fig.savefig(D+'fig_hoglund.pdf'); fig.savefig('/tmp/claude-0/s/781388829544/scratchpad/fig_hog.png',dpi=120)
for k in PUB: print(k,'pub',PUB[k][0],'replay',[round(v,1) for v in REP[k]],'case',[round(v,1) for v in CAS[k]])
