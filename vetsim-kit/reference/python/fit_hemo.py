import numpy as np, json, os
from scipy.optimize import least_squares
from params import healthy_params
from physio import evaluate
BW=20.0
BSA=10.1*(BW*1000)**(2/3)/1e4
# (cible, tolérance). 08/12/2026 : le débit (IC 4,42 de Haskins 2005, thermodilution) n'est plus ajusté (il reste une cible du banc) ; à sa place le VTD
# 2,9 mL/kg (compromis : Simpson simulé ≈ 2,45 mL/kg, dans l'intervalle de Wess 2021 et Visser 2019 ; débit 2,86 L/min, dans la tolérance de Haskins) et FE 0,58 (Wess 2021)
T=dict(map=(103,1),edv=(2.9*BW,0.3),pap=(14,0.5),la=(5.5,0.3),ef=(0.58,0.003))
def mk(x):
    p=healthy_params(BW); p['hr']=87.0; p['map_set']=103.0
    p['r_sys']*=np.exp(x[0]); p['vol_shift']=x[1]; p['ees_lv']*=np.exp(x[2]); p['r_pul']*=np.exp(x[3]); p['b_lv']*=np.exp(x[4])
    return p
def res(x):
    r=evaluate(mk(x)); h=r['hemo']
    v=dict(map=h['map'],edv=h['edv'],pap=h['pap_mean'],la=h['la_mean'],ef=h['ef'])
    return np.array([(v[k]-T[k][0])/T[k][1] for k in T])
x0=np.array([0.0,-69.22,0.0,0.0,0.0])
s=least_squares(res,x0,diff_step=0.05,bounds=([-1,-300,-0.7,-1,-1.5],[1,1500,0.7,1,1.5]),max_nfev=60)
print(s.x, s.cost, res(s.x))
r=evaluate(mk(s.x));h=r['hemo']
print({k:round(float(h[k]),2) for k in ['map','sap','dap','co','sv','edv','esv','ef','la_mean','pap_mean','cvp','lv_edp']}, r['p']['hr'])
os.makedirs('out',exist_ok=True)
json.dump(s.x.tolist(),open('out/fit_hemo.json','w'))
