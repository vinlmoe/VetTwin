import json,urllib.request,urllib.parse,sys,os
os.environ.setdefault("SSL_CERT_FILE","/root/.ccr/ca-bundle.crt")
Q=[
 "canine physiology simulation model veterinary education",
 "virtual patient veterinary physiological model simulator dog",
 "computational model canine cardiovascular teaching simulator",
 "veterinary anesthesia simulator physiological model",
 "human patient simulator veterinary students anesthesia",
 "model-driven veterinary patient simulator high-fidelity",
 "digital twin dog veterinary education",
 "web-based physiology simulator veterinary students",
 "open source physiology engine patient simulation Pulse",
 "veterinary virtual patient pharmacokinetic simulation teaching",
 "canine simulator manikin model-driven physiology veterinary training",
 "interactive computer simulation cardiovascular physiology veterinary students",
]
seen={}
for q in Q:
    u="https://api.openalex.org/works?per-page=25&search="+urllib.parse.quote(q)
    d=json.load(urllib.request.urlopen(u))
    print("##",q,"| total",d["meta"]["count"])
    for w in d["results"]:
        src=(w.get("primary_location") or {}).get("source") or {}
        seen[w["id"]]=(w["publication_year"],w["title"],src.get("display_name"),w.get("doi"),w["cited_by_count"])
json.dump(seen,open("hits.json","w"))
for k,v in sorted(seen.items(),key=lambda x:str(x[1][1])): print(v)
