---
title: "Adversarial review: VetTwin, a mechanistic virtual canine patient in the browser"
reviewer: Claude (dispatched subagent, in-project review, not an external referee)
role: adversarial
date: 2026-12-05
manuscript: docs/article/vettwin_jvme.tex (English; bibliography docs/article/references.bib)
reporting_standard: reproducibility audit for computational work (code and data availability, versions, provenance, independence of validation data); expectations of a medical-education journal (educational theory, evidence of benefit, novelty claim)
---

## Scope and access

- Manuscript line numbers refer to `docs/article/vettwin_jvme.tex`. Repository paths are relative to `vetsim-kit/`.
- Repository claims were checked by reading the files cited below. No engine run, test run or figure regeneration was done.
- Citations were judged from titles, from the repository's own access notes ("lu / résumé / secondaire") and from reviewer memory. The bibliographic lookup server was unreachable in this session, so no reference was verified online. "Unknown" in the audit table means exactly that.
- Missing-literature items in Major 5 are from reviewer memory and must be verified before they are cited.

## Summary

The manuscript describes a real and substantial piece of software, and it is more candid about its defects than most submissions of this type. It nevertheless makes several claims that its own repository contradicts: evidence labelling "per parameter", bit-identical results "on every platform", an "independent" second implementation, findings that "emerge" when the module prescribes them, and a validation table whose "after" column mixes in-sample refits, an outdated engine version and one row that the repository says was corrected. About a fifth of the text, plus the abstract, keywords and conclusion, is devoted to simulation-room hardware that does not exist, while the educational argument rests on four general reviews and no data, not even usability data. In its present form a reviewer for a medical-education journal would ask for major revision: narrower claims, an honest relabelling of the "validation", removal or drastic reduction of the hardware section, and either learner or usability data or a different article type.

## Major Issues

### 1. "Replay of protocols not used for calibration" is not what the table shows

**Where.** Abstract (line 39: "what a replay of published protocols that had not been used for calibration revealed"); section "Sources, calibration and verification", lines 169 to 192; Table 2.

**Why it matters.** This is the only part of the manuscript that resembles validation, and the heading invites the reader to take it as out-of-sample evidence. On inspection:

- Seven of the ten rows are post-hoc refits. The text admits this (line 169), yet the table still displays "After" next to "Published" as if agreement were a result. Agreement after tuning a parameter to the published number is guaranteed by construction.
- The one "independent" row (dexmedetomidine 2 µg/kg/h) gives 50 % against 43.4 %. No acceptance criterion is stated anywhere, so the reader cannot tell whether this passes. The repository records an unresolved problem behind this row that the manuscript omits: model plasma concentrations are 3 to 6 times higher than those measured in the calibration source at the same infusion rate, and the EC50 was refitted "at the model's concentrations" to compensate (`docs/VALIDATION_HORS_CALIBRAGE.tex:287`). The pharmacodynamic agreement therefore sits on top of a pharmacokinetic disagreement.
- Some replayed data had in fact been used before. The complete-AV-block escape rate of 42/min was already the module's sourced value; the "correction" re-interpreted the same published 42 ± 11 as observed instead of intrinsic (`docs/VALIDATION_HORS_CALIBRAGE.tex:154-156`; `modules/diseases/av_block.json:15`). For the constant rate infusions, the lidocaine data (Valverde) are labelled "données de calage" and dexmedetomidine MAC sparing had been fitted to Pascoe 2006 (`docs/VALIDATION_HORS_CALIBRAGE.tex:287,291`). The sentence "protocols that had played no part in the calibration" (line 169) is too strong for these.
- The "uncorrected" rows compare different endpoints (model: extubation at 39 min; published: standing at 26 min) and show changed values in an "unchanged" block (extubation 44 to 39; respiratory rate 24 to 28) without explanation.
- Several published values come from studies designed for something else (acute-phase proteins, colforsin, citicoline, warming devices, PEEP), with small groups. The recovery row rests on n = 3 dogs that were premedicated with acepromazine or dexmedetomidine (`docs/VALIDATION_HORS_CALIBRAGE.tex:262`; title of `rastas2025`), not on a clean "2 h of isoflurane at 1 MAC" protocol as the row label says.
- Three values were read from abstracts only, and the healthy-dog calibration source itself (Haskins 2005) was read only as an abstract, "means without standard deviation" (`docs/GUIDE_MODELE.tex:269`). The manuscript flags the first but not the second.

**Suggested resolution.** Rename the paragraph and the abstract sentence to what was done: an error-finding exercise followed by recalibration. Split Table 2 into (a) refits, reported as calibration with the parameter changed, and (b) genuinely untouched comparisons, with n, protocol, access level and a pre-stated tolerance for each. State the dexmedetomidine PK inconsistency. Remove AV block and the lidocaine and dexmedetomidine CRIs from the "not used for calibration" list or justify them. Obtain the full text of every abstract-only source before submission.

### 2. Table 2 and the Limitations contradict the repository on pneumonia respiratory rate, and the "After" column is not the current engine

**Where.** Table 2, last row (line 189: "24 | 28 | 41-61"); line 169 ("Four discrepancies were left uncorrected ... three of them appear in the table"); Limitations line 295 ("Respiratory rate in pneumonia is too low").

**Why it matters.**

- The repository corrected this on 21/11/2026: `rr_mult` gives 42/min and 49/min (`docs/VALIDATION_HORS_CALIBRAGE.tex:438-446`), the module is at version 1.2.0 with the term (`modules/diseases/pneumonia.json:142`), and the CI test now requires 40 to 62/min (`crates/vetsim-core/tests/litterature.rs:191-197`). The manuscript reports a defect that no longer exists, and its count of uncorrected discrepancies is therefore wrong. (`docs/GUIDE_MODELE.tex:605,1035,1241` are stale on the same point, which is probably where the error came from.)
- The "After" values were produced by the engine of 20/11/2026. The hemodynamic core was revised on 24/11/2026 (four-element windkessel, MMVD 2.0.0), and the repository states that the anesthesia targets "have not been replayed since" (`docs/GUIDE_MODELE.tex:1190,1359`). The manuscript concedes this in one clause of the Limitations (line 295) but presents four anesthesia rows of Table 2 under the caption "engine after correction" and gives healthy-dog values for "the current engine" (line 160). A reader will assume one engine version throughout.
- Hemorrhage is listed among the replayed protocols (line 169) but no hemorrhage number appears. The repository shows mechanisms were added afterwards and that death under isoflurane still occurs near 30 mL/kg against 40 ± 12 published (`docs/VALIDATION_HORS_CALIBRAGE.tex:456-479`).

**Suggested resolution.** Re-run every row of Table 2 on a single tagged engine version, state that version and date in the caption, and correct the pneumonia row, the count on line 169 and the Limitations. Report the hemorrhage result or drop it from the list.

### 3. "Findings emerge" is overstated: several listed findings are prescribed by the module

**Where.** Abstract (line 39: "the engine contains no code specific to a disease, and clinical signs such as ... a compensatory tachycardia arise from the couplings"); Design principles (line 65: "are not written anywhere"); Table 1, column "Emergent findings"; line 160 and Figure 2 caption.

**Why it matters.** Emergence is the manuscript's central claim and the basis for the comparison with scripted cases. The repository shows:

- Pneumonia: heart rate is multiplied directly by (1 + 0.7 s), ventilatory drive by (1 + 5 s), chloride is shifted by + 5 s to stand in for a renal compensation "that the engine does not compute", and respiratory rate by (1 + 1.1 s) (`docs/VALIDATION_HORS_CALIBRAGE.tex:121,440-446`; `modules/diseases/pneumonia.json`). Table 1 lists "hypocapnia, tachycardia" as emergent.
- Table 1 contradicts itself within rows. Chronic kidney disease lists "unmeasured anions ... hemoglobin" as modified parameters and "metabolic acidosis, anemia" as emergent findings. AV block lists "PR interval" as modified and "first degree" block as emergent.
- Addison: the acidosis was obtained by adding unmeasured anions, + 8 s (`docs/VALIDATION_HORS_CALIBRAGE.tex:147`).
- MMVD: tachycardia and edema depend on two module terms, "autonomic imbalance" and "late fluid retention", whose coefficients were tuned to stage targets for heart rate and left atrial pressure (`docs/GUIDE_MODELE.tex:986,1004-1006`). Line 160 says these outputs "follow from the regurgitation and are not prescribed stage by stage", while the Figure 2 caption on line 165 says the module "adds fluid retention and autonomic imbalance". Both cannot stand.
- The engine does hold disease- or drug-motivated terms: `rr_mult` is documented as "(pneumonie)" (`docs/GUIDE_MODELE.tex:258`), and a volume-contraction term on nephron mass was introduced as "furosémide 1.4.0" (`docs/VALIDATION_HORS_CALIBRAGE.tex:378`).

**Suggested resolution.** Replace "emergent" with a two-column distinction in Table 1: what the module sets directly and what the engine computes downstream. Remove "compensatory tachycardia" from the abstract's list or restrict it to cases where heart rate is not a module effect. Reword line 160.

### 4. Evidence, provenance and reproducibility claims exceed what the repository supports

**Where and contradiction.**

- Abstract line 39: "Each parameter carries a level of evidence and a source"; line 67 heading "Every number has a declared origin". The repository says: "La provenance individuelle de nombreuses valeurs du chien sain ... n'est pas documentée ; le niveau de preuve par paramètre n'est pas un champ du JSON" (`docs/GUIDE_MODELE.tex:1361`). `modules/healthy_dog.json` (165 parameters), `auscultation.json`, `echo.json` and `variation.json` carry no `evidence` field. Line 67 itself says "each module", which already disagrees with the abstract.
- Line 67 defines level A ("fitted to published measurements"). No module in `modules/` has `"evidence": "A"`. Furosemide is described on line 125 as "fitted to published canine data" and is labelled B. Either A is unused or the definitions are not applied as written.
- Line 69: "a given case gives the same bits on every platform". `docs/DETERMINISM.md:12`: "Aucune comparaison réelle entre plateformes n'a encore été faite". What is tested is native against WebAssembly in one headless Chrome (`web/README.md`, last line: 882/882 values on 17/11/2026).
- Line 194: "a second, independent implementation of the model in Python, written to check the first". The Python was the original reference and the Rust engine was ported from it (`docs/NOUVELLE_REFERENCE.md:7`, "référence Python, port Rust"); the reference set is generated from the Python (`docs/VALIDATION_HORS_CALIBRAGE.tex:739`); corrections are "mirrored" into it (same file, line 70); and the project rule is that after a discrepancy is settled the Python is updated to match (`CLAUDE.md`). Both were written by the same author with the same generative-AI assistant. This is a port-consistency check. It can catch transcription errors; it cannot catch a wrong equation, as the respiratory-compensation law in this very manuscript shows (both implementations had it).
- Line 123: kidney layer valid "for up to 14 days". `modules/renal/renal_model.json:167` says "Domaine validé : aigu (≤ 24 h). Prises répétées sur plusieurs jours : déplétion sodée surestimée". The validation note says 14 days since 1.4.0 (`docs/VALIDATION_HORS_CALIBRAGE.tex:606`). One of the two is stale; the manuscript must cite the one that is true.
- Line 269: "about 5 ms" per steady-state evaluation. `docs/VARIATION.md:23` says about 12 ms (120 ms in MMVD); `docs/VALIDATION_HORS_CALIBRAGE.tex:93` says about 5 ms. No machine is specified.
- Availability (line 309) is a URL plus a placeholder. There is no code or module licence statement, no version tag, no archive DOI, no commit hash. The keyword "open educational resource" (line 42) and the novelty sentence about tools "freely available to veterinary educators" (line 55) are claims the Availability section does not yet back. (The workspace declares MIT OR Apache-2.0 and the modules CC-BY-4.0, so this is fixable.)
- The heart-sound calibration used a library licensed CC BY-NC-ND (`docs/GUIDE_MODELE.tex:1150`). "None of which is copied or embedded" (line 150) may be sufficient, but parameters fitted to no-derivatives material deserve an explicit statement or the rights holder's agreement.
- The repository's literature searches were done with several publishers and Crossref blocked, and "les DOI ... n'ont pas été revérifiés par Crossref" (`docs/VALIDATION_HORS_CALIBRAGE.tex:749-761`). The same note cites Hezzell 2013 as "5000 chiens" (line 167) while the bibliography title says 10,849 dogs. This level of bibliographic uncertainty is not disclosed.

**Suggested resolution.** Correct each sentence to the repository's actual state; add a reproducibility statement (repository URL, licence, tagged version, archive DOI, command that regenerates Table 2 and Figure 2, hardware used for timings); verify every DOI and abstract-only value against the publisher's full text.

### 5. Novelty claim and state-of-the-art statements are unsupported; relevant prior work is absent

**Where.** Line 55 ("To our knowledge, no comparable integrative model of the dog is freely available ..."); line 51 ("Most virtual patients used in veterinary teaching are scripted", no citation); line 244 ("In most of them the patient's responses are chosen by an instructor at a console or follow a preset scenario", no citation).

**Why it matters.** A "to our knowledge" claim is only as good as the search behind it, and no search is described (databases, terms, dates). The claim is also hedged by four qualifiers at once (comparable, integrative, freely available, no installation), so it is hard to falsify and of little value. The two "most" statements are empirical claims about the field with no source; the two citations that follow on line 244 (`musk2017`, `amitrano2023`) support only the previous sentence.

Prior work a referee will expect, none of it cited (reviewer memory, to be verified):

- Model-driven mannequins have existed in human anesthesia teaching for decades (the METI/CAE Human Patient Simulator), and JVME itself published the use of that simulator for veterinary anesthesia teaching (Modell and colleagues, about 2002). This contradicts the implication that a computing patient in the room is new.
- A high-fidelity canine patient simulator built at Cornell was described in JVME (Fletcher and colleagues, 2012), and that group later released an open-source veterinary simulator platform with low-cost controllers. This is the closest prior art to the simulation-room section and to the "boards any school can afford" argument.
- Open physiology engines other than the two cited: the Pulse Physiology Engine (the maintained successor line of BioGears) and its use in manikin platforms; screen-based anesthesia simulators (Gas Man, the Virtual Anesthesia Machine); virtual physiology laboratories used in veterinary and biomedical courses.
- Model credibility standards for computational physiology (ASME V&V 40; the "ten rules for credible practice of modeling and simulation in healthcare").
- Educational literature on learning from interactive simulations and model-based inquiry (for example de Jong and van Joolingen on discovery learning with simulations), on deliberate practice, on cognitive load, and Norman and colleagues on low- versus high-fidelity simulation.

**Suggested resolution.** Either document the search and narrow the claim to what it found, or delete the claim. Add a comparison table (species, model-driven or scripted, open or commercial, validation reported, screen or manikin) covering at least the items above. Cite or remove the two "most" statements.

### 6. The simulation-room section is speculation and should be cut or reduced to a short outlook

**Where.** Abstract, last third (line 39); keywords "simulation room; microcontroller" (line 42); Introduction line 57; whole section lines 241 to 269 with Table 4; Limitations line 297; Conclusion line 303.

**Why it matters.**

- Nothing has been built, run or timed (line 269). The section nonetheless occupies about a fifth of the body, a table, part of the abstract and two keywords, and the Conclusion uses the future indicative ("students will put their hands on real instruments and the model will answer them"; "boards that any school can afford").
- "The main purpose of the engine lies beyond the web application" (line 244) and "It is not where the project is meant to stop" (line 57) tell the reader that the thing actually described is a by-product. That undermines the submission.
- The feasibility argument is weak on the manuscript's own numbers. An MMVD evaluation costs about 120 ms on a desktop (line 269); the repository states that in the browser an expensive patient such as MMVD already "avance moins vite que la vitesse demandée" (`web/README.md:40`). "Already bounds the cost of each step" (line 265) therefore means that simulated time falls behind, which is the opposite of what a manikin with a palpable pulse needs. A single-board computer will be slower. The flagship disease of the paper is the one least likely to run in real time.
- Table 4's right column is captioned as "actions that the anesthesia session already accepts", but it includes the position of an ultrasound probe, which belongs to the echocardiography view and not to the session.
- Cost and accessibility claims ("cost little", "within reach of schools that cannot buy commercial patient simulators") have no bill of materials, no comparison price and no account of the staff time needed to build and maintain devices.
- The argument from determinism (line 265) does not transfer: a room has human timing, sensor noise and wireless latency, so "a scenario replayed in the room gives the same patient" holds only for identical inputs at identical times.

**Suggested resolution.** Reduce to one paragraph in a "Future work" section, drop Table 4, remove the two keywords and the hardware sentences from the abstract and conclusion, and delete line 244's opening sentence. Submit the hardware as a separate paper once a prototype has been timed.

### 7. No educational evidence, thin educational framing, and "the case for simulation is settled"

**Where.** Line 53; section "Teaching uses" (lines 218 to 238); "Evaluation" paragraph (line 285).

**Why it matters.**

- "The case for simulation itself is settled" is rhetorical and not what the cited reviews show. Cook 2011 compares simulation with no intervention in human health professions, with high heterogeneity; it does not address screen-based mechanistic models, veterinary students or physiology teaching. For virtual patients against other active instruction, Cook 2010 found small and inconsistent effects; the sentence on line 53 ("improve skills in comparison with traditional teaching and give at least equivalent knowledge") fits Kononowicz 2019 better than Cook 2010.
- The evidence cited supports simulation in general. None supports the specific premise of this paper, namely that a computed patient teaches better than a scripted one. That premise is asserted in the abstract, Introduction and line 218 ("each relies on something that a scripted case cannot provide") and is then called a hypothesis on line 285.
- There are no learner data of any kind: no usability test, no pilot, no expert face-validity review by clinicians other than the author. For an innovation report most education journals expect at least Kirkpatrick level 1 data or a structured expert review. Line 57 says students "can already use it"; if any have, say so and report it; if none have, say that.
- The evaluation plan (line 285) has no design, population, outcome measures, comparator detail or timeline. "Whether students who have worked with the model reason better about real patients" is a goal, not a plan.
- No learning theory is engaged beyond one sentence each on Issenberg's features and Hamstra's fidelity argument. Open-ended exploratory simulations are known to overload novices without guidance; the manuscript does not discuss scaffolding, debriefing or assessment alignment.
- The risk named on line 285 (a learner takes a wrong output for fact) is serious given the defects listed and those not listed (Major 9). "The display of evidence levels ... is our first answer" is not evidence that the risk is mitigated.
- The interface is in French only (line 297), which limits use by the journal's readership today.

**Suggested resolution.** Replace "settled" with a bounded statement of what the reviews found and in whom. Add a small usability or expert-review study, or reframe the paper explicitly as a technical description and choose the article category accordingly. Give the evaluation plan as a protocol (design, sample, instruments, primary outcome).

### 8. Missing comparison with scripted virtual patients and with existing tools

**Where.** Introduction (lines 51 to 55); Teaching uses.

**Why it matters.** The paper is built on a contrast with scripted cases, but the scripted case is described only by its limits. Scripted cases carry things this model cannot: history, signalment, owner communication, imaging, differential lists, cost decisions, and fidelity to a real patient. The limitations of the mechanistic approach as pedagogy (plausible-but-wrong outputs, no clinical narrative, exploration without guidance) are not weighed against them. No existing veterinary virtual-patient system is compared feature by feature, and the three cited (`byron2014`, `kleinsorgen2017`, `reeh2022`) are used only as examples that such things exist.

**Suggested resolution.** Add a balanced comparison (what each approach can and cannot teach) and position the tool as a complement, which is what line 283 already concedes for manual skills.

### 9. Clinical face validity gaps that are not disclosed

**Where.** Limitations (lines 291 to 297); Figure 2; Figure 3 panel (a); Table 3 ("a dog in stage C").

**Why it matters.** The Limitations list is commendable but incomplete relative to the repository, and the omissions concern the paper's showcase disease:

- At mid stage C the model gives a left atrial pressure of 15.1 mmHg and a PaO2 of 98.9 mmHg; hypoxemia appears only in stage D (`docs/GUIDE_MODELE.tex`, Table "MMVD 2.0.0", about lines 988 to 999, and line 1009). ACVIM stage C is defined by current or past congestive failure. A student opening "MMVD stage C" sees a dog without pulmonary edema.
- Respiratory rate does not rise in congestive failure: 23/min against a published median of 64 (`docs/GUIDE_MODELE.tex:605`). Tachypnea is the cardinal sign that owners and clinicians monitor.
- Stage B2 heart rate is acknowledged as too low and the B2 E-wave velocity is 1.04 against 1.47 m/s; at severity 0.6 the regurgitant orifice equals the published stage C value (`docs/GUIDE_MODELE.tex:1004,1224`; `docs/ECHO.tex:243-252`).
- The severity-to-stage mapping in Figure 2 ("as mapped by the module") is the author's choice and has no external check.
- MMVD is a disease of small dogs, and small dogs are where the model is worst: resting heart rate 124/min at 5 kg from the allometric law (`docs/VALIDATION_HORS_CALIBRAGE.tex:167`), left atrial pressure at mid stage C that varies from 19.7 mmHg at 3 kg to 13.4 at 60 kg, and a 3 kg dog that dies at severity 1.0 (`docs/GUIDE_MODELE.tex:1009`; `docs/VALIDATION_HORS_CALIBRAGE.tex:746`). Line 115 advertises the comparison of a 5 kg and a 40 kg dog as a teaching feature.
- Other repository-recorded gaps absent from the manuscript: no cardiorenal contribution to azotemia beyond the terms added, crystalloid kinetics without the slow tail, ketamine MAC-sparing sources unreconciled, death under isoflurane hemorrhage too early.

**Suggested resolution.** Add these to the Limitations, state the stage C behaviour in the Figure 2 caption, and qualify line 115. Have a cardiologist and an anesthetist outside the project review the outputs and report their findings.

## Minor Issues

1. **Agent count.** Abstract line 39 says "twelve injectable anesthetic agents"; line 152 says "twelve injectable agents with their antagonists". The twelve files in `modules/anesthesia/agents/` include two antagonists (atipamezole, naloxone) and a local anesthetic for blocks (bupivacaine). The abstract overstates.
2. **Heart rate 86/min** (line 160). The repository value is 86.7 (`docs/GUIDE_MODELE.tex:267`) and the repository uses 87 everywhere else. Round consistently.
3. **Title scope.** "for teaching integrative physiology, pharmacology, cardiology and anesthesia" promises teaching; the paper reports none. Consider "designed for".
4. **"Digital twin".** Line 55 disclaims the term, yet it is a keyword (line 42) and is in the product name. Remove the keyword and explain the name once.
5. **"Students can already use it"** (line 57) against "the interface is in French at present" (line 297) and no evidence of any student use.
6. **"No data leave the device"** (line 71; abstract). True of computation; say whether the hosting platform logs requests, and how the telephone-as-probe option (line 200) links two devices without a relay.
7. **"depends on four small libraries"** (line 73). Correct as a count (`crates/vetsim-core/Cargo.toml`), but of no interest to this readership and "small" is arguable.
8. **Uncited bibliography entries.** `oyama2004`, `thrasher2001`, `hall2023` are in `references.bib` and never cited; Addisonian crisis and hemorrhage are named on line 169 with no source.
9. **Sources cited for numbers their titles do not suggest.** `viitanen2017`, `goggs2022`, `young2022`, `itami2019`, `kato2024`, `mosing2025`, `rastas2025`, `vanbavel2023`: give table or page, n, and state that the values are baseline or incidental data.
10. **`vanbavel2023`** is an experimental (ablation-induced) AV block model. Say so; it is not spontaneous canine third-degree block.
11. **`wood2024`** concerns horses; it is cited for auscultation "of real patients" in a canine tool (line 283).
12. **`vinten2016`** is cited for "students find [clinical reasoning] hard to acquire from lectures alone" (line 53); the study is a single-school qualitative investigation and the paraphrase is stronger than the title suggests.
13. **`knight2007`** is an advocacy-oriented review; pair it with a neutral source for the claim about replacing live-animal practicals.
14. **Scripted cases "are cheap to play"** and "faithful to the real case" (line 51): uncited.
15. **Figure 1.** The arrow from "Disease modules" to "Drug modules" has no stated meaning; the figure is built in TikZ at `\resizebox`, which will not survive journal production.
16. **Figure 3** screenshots are in French in an English-language journal.
17. **Table 2 units and comparators.** "Before/After" for the weight row reads "56 | unchanged"; give the number. For the recovery row compare like with like or drop it.
18. **Line 194, "2,024 values".** Matches `docs/ECHO.tex:474`; the validation note says 1862 and the web README 882. State which set and date.
19. **Line 194, "21 steady-state checks".** Matches `docs/VALIDATION_HORS_CALIBRAGE.tex:484`. Say how the ranges were set (several are wide: pneumonia heart rate 100 to 140) and that the ranges were chosen after seeing the model output.
20. **Apneic desaturation "too fast"** (line 295). The validation note argues the model agrees with arterial measurements and that the published delay is a pulse-oximeter lag (`docs/VALIDATION_HORS_CALIBRAGE.tex:245`); the guide lists it as a defect (`docs/GUIDE_MODELE.tex`, open points). Decide which.
21. **Single author, "we" throughout.** Journal style permitting, but "To our knowledge" and "we intend" read oddly.
22. **Abstract length.** About 380 words in one unstructured block; almost certainly over the journal limit (check the author guidelines).
23. **Generative-AI declaration** (line 315) covers the software. The repository indicates the literature comparison and documentation were produced in the same assisted workflow; the declaration should cover those and the manuscript.
24. **Several `\todo` placeholders** remain (affiliation, category, availability, funding, conflict of interest, acknowledgments). Not reviewable as submitted.
25. **Reference style** is `unsrtnat`; `iris2026` and `tiho` are web pages with access dates only; give archived versions.

## Editorial

- Line 63: "Six decisions shaped the tool. Each one answers a teaching need." Two of the six (engine separate from any screen; four libraries) answer an engineering need.
- Line 81 defers "equations, parameter values and sources" to "the project repository", which the Availability section does not identify.
- Lines 200 and 244 to 246 repeat "the web application is the test bench" three times across abstract, body and conclusion.
- "Limitations" ends with "Lastly ... And this article reports no data on learning." The last sentence is the most important limitation and should come first.
- Tense: the Conclusion mixes present ("gives veterinary students a patient") with unqualified future ("will put their hands"). Use conditional for anything unbuilt.
- "Emergent" appears in a table header; "arise from the couplings" in the abstract; "produces without further instruction" in the Table 1 caption. Pick one term after resolving Major 3.
- Table 3 column "What the model adds" restates the tab contents; consider a column for the learning objective and how it would be assessed.

## Padding and empty sentences (quoted)

Abstract
- "The web application is the bench on which the model is tested." (Repeated in Introduction, "The application" and Conclusion.)
- "so that students act on real instruments and the patient answers as the model computes." (Rhetorical; nothing is built.)

Introduction
- "The case for simulation itself is settled." (Rhetorical and unsupported as phrased; see Major 7.)
- "Veterinary education has reasons of its own to adopt these methods, among them ..." (The first clause says nothing; start at the reason.)
- "A virtual patient driven by a model reverses the arrangement of the scripted case." (Restates the abstract; the next sentence carries the content.)
- "The browser is where the model is tested and where students can already use it. It is not where the project is meant to stop: ..." (Repetition of the abstract; also undercuts the paper.)

Design principles
- "Six decisions shaped the tool. Each one answers a teaching need." (Signposting; the second sentence is not true of all six.)
- "The application shows these levels to the learner, who can see how uneven the evidence base of veterinary medicine is." (The second clause is an aside about the field, not the tool.)
- "This separation is what allows the patient to leave the browser, as described below." (Forward reference to the speculative section.)

The model
- "Students can therefore meet the limits of compensation without harm to anyone." (Rhetorical.)
- "A learner can thus compare a 5 kg and a 40 kg dog with the same disease." (Contradicted by the Limitations; see Major 9.)

Sources, calibration and verification
- "Comparing a model with the data used to fit it says little." (True, and then seven of ten rows do exactly that.)

The application
- "The web application is the test interface of the model: every output of the engine can be inspected there, by the developer who checks it and by the student who learns from it." (Third statement of the same idea.)

Teaching uses
- "They are chosen because each relies on something that a scripted case cannot provide." (Asserted, not shown; the echocardiography and auscultation activities do not obviously need a mechanistic model.)
- "The screen looks nothing like a clinic." (Rhetorical lead-in.)

From the browser to the simulation room
- "The main purpose of the engine lies beyond the web application." (See Major 6.)
- "We intend to give the room a patient that computes its own answers." (Slogan.)
- "Three properties of the engine make this plausible." (Signposting; the third property, a telephone gyroscope, is not a property of the engine.)
- "The choice of Arduino, Raspberry Pi and ESP32 boards is deliberate." (Empty.)
- "The same case would then serve twice: a student prepares it in the browser from a link, and meets it again in the room with instruments in hand." (Speculative and rhetorical.)
- "What matters for learning is that the response of the patient to a real gesture is coherent, and coherence is what a mechanistic model provides." (Circular; attributes more to Hamstra 2014 than the paper says.)
- "This part of the project is a plan." (Then repeated on line 297: "The connection to a simulation room described above is a plan: no hardware has been built or tested." and again in the Conclusion.)

Other opportunities
- "Writing a module is also a demanding exercise for advanced students or residents, who must decide what a disease does to the organism and defend each number." (Speculation presented as fact.)
- "which makes copying pointless and makes the class discussion richer" (Two unsupported claims in one clause.)
- "a format that is spreading in veterinary education" (Filler attached to a citation.)
- "The claims above are hypotheses." (Correct, and it should lead the section, not close it.)

Conclusion
- "The browser application is its test bench." (Fourth occurrence.)
- "The patient is meant for the simulation room, driven by boards that any school can afford, where students will put their hands on real instruments and the model will answer them." (Unqualified future; unsupported cost claim.)
- "Neither that room nor the effect on learning exists yet as a result. Both are the work that comes next." (Rhetorical close; the first sentence is the honest one and suffices.)

## Cited Evidence Audit

Judged from titles, repository access notes and reviewer memory; none verified online in this session.

| Citation | Claim it is attached to | Supports? | Note |
|---|---|---|---|
| cook2011 | Simulation gives large gains against no intervention; "the case is settled" | partial | Supports the effect sizes against no intervention in human health professions. Does not support "settled", veterinary students or screen-based models. |
| issenberg2005 | Features of effective simulation: feedback, repetition, range of difficulty, curriculum integration | yes | Review of high-fidelity simulators; the authors noted the weak quality of the primary studies. |
| scalese2007 | Same sentence | partial | Narrative overview; adds nothing to Issenberg. |
| cook2010 | Virtual patients improve skills against traditional teaching, at least equal knowledge | partial | Large effects against no intervention; small, inconsistent effects against non-computer instruction. Sentence fits kononowicz2019. |
| kononowicz2019 | Same sentence | yes | Human health professions. |
| knight2007 | Wish to reduce live-animal use; simulation as replacement candidate | partial | Advocacy-oriented review. |
| valliyate2012 | Same | yes | General review. |
| musk2017 | Models support anesthesia teaching; "simulation rooms do this with manikins and real equipment" | partial | Survey-based comparison of two models and live animals. Does not describe how rooms drive patient responses. |
| amitrano2023 | Same | partial | Same remark. |
| byron2014, kleinsorgen2017, reeh2022 | Virtual patients used from basic sciences to clinical years | yes | Existence examples only. |
| vinten2016 | Clinical reasoning is hard to acquire from lectures alone | partial | Single-school qualitative study; paraphrase is strong. |
| hester2011 | HumMod as a human integrative engine, "some of them open" | yes | |
| baird2020 | BioGears as an open engine | yes | Pulse engine not cited. |
| rovati2024 | Digital twins tested for critical-care teaching | yes | Usability study. |
| katsoulakis2024 | Usual meaning of "digital twin" | partial | Scoping review; definitions vary within it. |
| hamstra2014 | Conceptual objectives call for functional fidelity (line 238); coherence of response is what matters (line 267) | partial | First use fair. Second use extends the argument to a claim the paper does not make. |
| dormand1980 | Integration scheme | yes | |
| constable2005 | Canine buffer constants for the strong ion model | yes | |
| koh2021 | Furosemide kinetics and diuretic effect in dogs | yes | Five beagles of about 11.7 kg, scaled to 20 kg (module note). |
| keene2019 | ACVIM staging | yes | But the model's stage C lacks congestion (Major 9). |
| iris2026 | IRIS staging | unknown | Web document; existence of a 2026 revision not verified. |
| bogucki2015 | Short-term HRV in healthy dogs | yes | |
| tiho | Heart sound library used to measure features | yes | Licence CC BY-NC-ND per repository; see Major 4. |
| rodero2021, rodero2021data | Open human heart meshes | yes | |
| haskins2005 | Healthy-dog reference values | partial | Read as abstract only, means without SD (`GUIDE_MODELE.tex:269`); not flagged in the manuscript. |
| koch2024 | Regurgitant orifice and fraction by ACVIM stage | partial | Cavalier King Charles spaniels and Chihuahuas by PISA; model run at 20 kg; model overshoots stage C orifice. |
| madias1984 | Respiratory compensation slope 0.74 | yes | Abstract only; chronic acidosis and alkalosis. |
| viitanen2017 | PaCO2 28.8 and respiratory rate in pneumonia | partial | Title concerns acute-phase proteins; values incidental, n = 19 (repository: read). |
| goggs2022, young2022 | Heart rate 117 to 130 in pneumonia | partial | Biomarker and citicoline studies; incidental values. Heart rate is now prescribed by the module. |
| vanbavel2023 | Ventricular rate 43 to 47 in complete AV block | partial | Experimental AV-block model. The original 42 ± 11 (n = 97) source is not cited. |
| kato2024, itami2019, mosing2025 | PaO2 523 to 579 under oxygen | partial | Baseline values from studies of other questions. |
| rastas2025 | Sternal recumbency 14.7 to 18.0 min after 2 h isoflurane at 1 MAC | partial | Warming pilot, n = 3, premedicated dogs. |
| redondo2012 | Temperature fall 2.0, 2.6, 2.9 °C | unknown | Abstract only; title concerns prevalence of hypothermia. |
| acevedo2014 | MAC sparing 43.4 % with dexmedetomidine 2 µg/kg/h | yes | Loading dose in the protocol should be stated. |
| hezzell2013 | About 10/min heart-rate difference between 5 and 55 kg | unknown | Abstract only; repository misquotes sample size (5000 against 10,849 in the title). |
| lopez2009 | Standing at 26 min after 2 h isoflurane at 1.5 MAC | unknown | Abstract only; endpoint differs from the model's. |
| wood2024 | Preparation before auscultation of real patients | no | Horses. |
| huh2024 | Focused cardiac ultrasound training | yes | |
| toftaker2026 | Serious games are spreading in veterinary education | unknown | Not verifiable here; a scoping review rarely supports "is spreading". |

Five-citation spot check against the repository's own notes: `madias1984` (0.74, abstract; consistent), `viitanen2017` (28.8 and A-a 46.5, read; consistent), `acevedo2014` (43.4 %, read; consistent), `hezzell2013` (10.5/min, abstract; sample size inconsistent between repository note and bibliography), `rastas2025` (13.7 to 18.0 in the repository table at line 262, 14.7 to 18.0 in its summary table at line 55 and in the manuscript; lower bound inconsistent).

## Methodological Assessment

**Code and data availability.** Not met as written. A deployed URL is given; source, licence, version and archive are placeholders (line 309).

**Versions.** Not met. No engine version, module versions, commit or date in the manuscript. Table 2 mixes at least two engine states (Major 2).

**Provenance.** Partly met at module level; not met at parameter level, contrary to the abstract (Major 4). Access level (full text or abstract) is reported for Table 2 only.

**Independence of validation data.** One row out of ten, with no tolerance and an undisclosed pharmacokinetic inconsistency (Major 1). The automated "literature bench" uses ranges set by the author after seeing the outputs, so it is a regression guard and should be called that.

**Independence of verification.** The cross-implementation check is a port-consistency check by the same author and tool chain (Major 4). The negative controls described in the repository (three "must fail without the mechanism" tests) are good practice and are undersold: they are the only checks that can fail for the reason they test.

**Determinism.** Design supports it; cross-platform identity is untested according to the repository.

**Uncertainty.** No sensitivity analysis, no uncertainty on any output, no statement of which outputs are robust to the D-level placeholders.

**External review.** None. The author did all comparisons (stated on line 293).

**Educational reporting.** No needs assessment, no stated learning objectives mapped to assessment, no pilot, no usability data, no theory beyond two citations, no protocol for the planned evaluation.

**Ethics and declarations.** Placeholders; AI-use statement incomplete.

## Falsification Test

There is no pre-registered plan, so the question is whether the manuscript states what would refute its claims.

- **Model accuracy.** No. There are no acceptance criteria. Table 2 reports numbers side by side and leaves "agreement" undefined; discrepancies become either "corrected" (by refitting) or "left uncorrected" (by declaring a missing mechanism). Under that procedure no comparison can count against the model. A falsifiable version would state, before the replay, a tolerance per variable and which comparisons are held out, then report the pass rate.
- **Emergence.** Partly testable and not tested in the manuscript. The repository's negative controls (remove a mechanism, the check must fail) are the right instrument. Applied to Table 1 they would show which findings disappear when the module's direct terms are removed, and several would not qualify as emergent (Major 3).
- **Reproducibility.** Stated as fact; the test that would refute it (cross-platform comparison) has not been run.
- **Novelty.** "To our knowledge" with no search is not refutable by the reader and is contradicted in spirit by prior model-driven simulators (Major 5).
- **Educational benefit.** Correctly labelled a hypothesis on line 285, but no outcome, comparator threshold or sample is given, so nothing yet could refute it. The specific hypothesis that needs a refutation criterion is the one the paper is built on: that a computed patient yields better learning than a scripted case on the same objectives.
- **Simulation room.** The manuscript does state what would decide feasibility (timing on the boards, tolerated latency) and admits none of it is known. That is honest, and it is the reason the section belongs in an outlook paragraph.

## Overall recommendation (adversarial role)

Major revision before submission. The nine major issues are all repairable from material already in the repository, with two exceptions that need new work: an external or held-out validation with stated tolerances, and some form of learner or expert evaluation.
