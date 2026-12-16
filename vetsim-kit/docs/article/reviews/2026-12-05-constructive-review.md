---
title: "Constructive review of 'VetTwin: a mechanistic virtual canine patient in the browser for teaching integrative physiology, pharmacology, cardiology and anesthesia'"
reviewer: Claude (in-project review, not an external referee)
role: constructive
date: 2026-12-05
manuscript: docs/article/vettwin_jvme.tex (English version; 20 pages, about 7,650 words in the compiled PDF including tables and references; abstract 341 words)
reporting_standard: "Reproducibility audit for computational work (code and data availability, versions, provenance, limits) and the usual expectations for a description of an educational innovation (educational rationale, practical how-to, honest limits). CONSORT and STROBE do not apply. No pre-registered plan exists."
---

## Summary

The manuscript describes a real and unusual piece of work: a canine virtual patient whose findings are computed by a physiological model, runs in a browser without installation, and declares the evidence behind its numbers. Its strongest feature is its candor about calibration versus validation and about remaining errors, and the factual claims I checked against the repository mostly hold. The article is weakened by three things: it tries to be two articles (an existing browser tool and an unbuilt simulation room), it gives a teacher too little to act on (no worked activity, no evidence of any use, French interface, availability left as a placeholder), and it repeats its own caveats and framing so often that the text reads heavier than its content. All three can be fixed by cutting and by adding a small amount of concrete material.

What I checked against the repository, and what I could not: see "Methodological Assessment". Literature checks were limited to confirming that six references exist (all six do); I had no full texts, so whether each source reports the value attributed to it is not verified here.

## Major Issues

### 1. The article describes two projects, and the unbuilt one takes over the framing

**Where.** Abstract (last four sentences before the disclaimer); Introduction, paragraph 4 ("It is not where the project is meant to stop..."); Design principles, "The engine is separate from any screen"; The application, first sentence; the whole section "From the browser to the simulation room" with Table 4; Limitations, paragraph 4; Conclusion (four of seven sentences).

**Why it matters.** The simulation room does not exist: "No device has been built, and the engine has not been run or timed on these boards." Yet it receives a full section, a table, a slot in the keywords ("simulation room; microcontroller") and the last word of the conclusion. To make room for it, the text demotes what does exist four times ("the bench on which the model is tested", "the test interface of the model", "The browser application is its test bench", "The main purpose of the engine lies beyond the web application"). A JVME reader evaluating an educational innovation will conclude that the innovation is not finished, and a referee will ask why a plan occupies a fifth of a descriptive article. The title says "in the browser"; the conclusion says the patient "is meant for the simulation room". The reader does not know which article this is.

**Suggested resolution.** Decide that this article is about the browser tool. Reduce the room to one paragraph of about 150 words in a "Future directions" section (what the engine's design allows, why cheap open boards, nothing built yet). Delete Table 4 or move it to supplementary material. Remove "simulation room; microcontroller" from the keywords and every "test bench" sentence. Keep the room for a second article once a prototype has been timed. This single change removes roughly 900 words and most of the redundancy listed below.

### 2. A teacher cannot yet reproduce a teaching session from this article

**Where.** Teaching uses (Table 3 and the two paragraphs around it); Limitations, paragraph 4 ("the interface is in French at present"); Figure 3 caption.

**Why it matters.** The article type promises a practical description. Table 3 gives six activities in one line each, with no learning objectives, no duration, no case link, no expected values and no debriefing questions. The manuscript does not say whether the tool has ever been opened by a student or by a colleague, even informally. And the interface is French, which the manuscript itself says must change "before use elsewhere": for most readers of this journal the tool is therefore not usable today. "Proposals" without any trace of use is the point on which an educational journal is most likely to return the manuscript.

**Suggested resolution.** (a) Replace two or three rows of Table 3 with one fully worked activity in a box: objectives, audience, the actual link, the steps, the numbers the student should find (the engine is deterministic, so these can be printed), three debriefing questions, time needed, and which known discrepancy the teacher should mention. "From orifice to edema" is the natural choice because Figure 2 already shows its results. (b) Provide an English interface before submission, or state a date. (c) If at all possible, add a minimal first use: a usability questionnaire and free comments from a handful of students or teachers. If not, say plainly that the tool has not been used in a course, once. (d) State practical requirements: browsers and devices tested, behavior on a phone, computation times a student will meet. The web README reports about 12 s to compute three days of treatment in mitral valve disease, and that a costly patient advances more slowly than the requested speed in the anesthesia view; a teacher needs to know this.

### 3. Availability and versioning are placeholders; the reported numbers are not tied to a version

**Where.** Availability ("[To complete: state the availability and license of the source code and modules, and archive the version described here with a DOI]"); The model, first paragraph ("documented block by block in the project repository", with no address); Sources, calibration and verification (all numbers).

**Why it matters.** The whole argument of the article is traceability ("Every number has a declared origin", "Results are reproducible"). The manuscript cannot then leave its own code availability open. The numbers also move with the engine: the model guide gives 86.7/min for the healthy dog on the engine of 24 November, the current build gives 85.9/min (I ran `vetsim-cli eval --bw 20`; the other values in the calibration paragraph match: MAP 103.5, CO 3.32, PAP 14.06, LA 5.42, pH 7.380, PaCO2 40.2). The validation table's "before" column refers to a specific commit (386478e, 19 November) that the manuscript does not name.

**Suggested resolution.** Give the repository URL, the license (the workspace `Cargo.toml` declares "MIT OR Apache-2.0"; state it, and state the license of the modules and documentation separately), a tagged release archived with a DOI, and the engine version or commit that produced every number, Figure 2 and Table 2. Say that Figure 2 is regenerated by a script in the repository (`docs/article/figures/make_fig_mmvd_sweep.py`), and that the detailed model documentation is in French. Mention the license of the Hannover heart sound library (CC BY-NC-ND 4.0 according to the model guide) and confirm that measuring acoustic features on its recordings is within its terms.

### 4. Several verification statements say slightly more than the repository supports

**Where.** Sources, calibration and verification, paragraphs "Replay of protocols not used for calibration" and "Automated verification"; Limitations, paragraph 3; From the browser to the simulation room, last paragraph.

**Why it matters.** Honesty about limits is the manuscript's main asset. A referee who finds one overstatement will discount the rest. These are small and easy to correct.

- "A reference set of 2,024 values is compared with a second, independent implementation of the model in Python, written to check the first." In the repository the Python code was the original reference and is now a secondary one, maintained by the same author and updated "en miroir" after each correction (VALIDATION_HORS_CALIBRAGE.tex, Méthode). It does not cover the dynamic kidney, the creatinine and urea kinetics, the anesthesia session or the echocardiography view (MODEL_SPEC.md: "pas de port Python"; `reference/python/` has no such modules). "Independent" and "of the model" both overstate. Suggested wording: "a second implementation in Python of the steady-state core, pharmacokinetics, rhythm and signals; the dynamic kidney, the anesthesia session and the echocardiography view have no second implementation". I could not confirm the figure 2,024: the repository documents give 1,862 (20 November) and 882 for the browser self-test (17 November). Give the count with its date or commit.
- "Four discrepancies were left uncorrected ...; three of them appear in the table." The fourth is never named. In the validation report the candidates are hemorrhage (the subsection is titled "non corrigé" although the summary table marks it corrected, with a fall in mean arterial pressure of 10 and 23 mmHg against 15 and 35 published) and the kinetics of crystalloid boluses. Name it.
- Limitations lists the anesthesia discrepancy only "at two times the minimum alveolar concentration". The model guide (limit note of the anesthesia section) and `anesthesie_calibration.txt` also record a heart rate response that is too small at 1.2 MAC (sevoflurane +27 % against +60 %), ketamine with midazolam (+19 % against +75 %), no atrioventricular block under dexmedetomidine, and a propofol concentration at loss of consciousness above published induction targets. Since "First anesthetic" is one of the six proposed activities, list these.
- "about 120 ms in mitral valve disease": I found the 5 ms figure in the validation report but not the 120 ms figure anywhere in the documentation. Give the machine and the method, or remove.
- Abstract: "Each parameter carries a level of evidence and a source". Design principles: "Each module carries a level of evidence". The modules carry one level each, with a few additional levels on pharmacodynamic blocks; the model guide annotates parameters individually. Use one statement, the accurate one.
- "the pharmacodynamics of three of the five drugs" are placeholders: MODEL_SPEC.md agrees (atropine, beta-blocker, pimobendan) and adds the pharmacokinetics of atropine and of the beta-blocker. The atropine module now declares level C four times. Reconcile and name the drugs.

**Suggested resolution.** Correct each sentence as indicated. None of this weakens the article; it makes the verification section the strongest part.

### 5. "Nothing is written" is the central teaching claim, and Table 1 contradicts part of it

**Where.** Abstract ("the engine contains no code specific to a disease, and clinical signs ... arise from the couplings"); Design principles, "Findings emerge from mechanisms" ("The engine knows no disease and no drug", "are not written anywhere"); Table 1; Figure 2 caption; Sources, calibration ("are not prescribed stage by stage").

**Why it matters.** Table 1 lists, among the parameters that the mitral module modifies, "late fluid retention, autonomic imbalance", and among its emergent findings "tachycardia, pulmonary edema". The chronic kidney disease module sets unmeasured anions, phosphate and hemoglobin, and the table then lists "metabolic acidosis, anemia" as emergent. The hypoadrenocorticism module sets sodium, chloride and potassium, and "low Na:K ratio" is listed as emergent. The model guide says the same more bluntly for kidney disease: electrolytes are offsets fixed by severity. Murmur grade comes from thresholds declared as placeholders. A student who "asks why and traces an answer through the model" will, for these findings, arrive at a ramp chosen by the author. The claim is true for much of the model (left atrial pressure from the orifice, hypoxemia from left atrial pressure, azotemia under furosemide, the acid-base consequences of a given ion change), and overstated as a universal.

**Suggested resolution.** Say once, precisely: the engine has no disease-specific code; modules set parameters; some findings follow at one remove from a parameter the module sets directly, others through several couplings. Split the "emergent findings" column of Table 1 into "set by the module" and "computed by the engine", or mark the directly set ones. Replace "are not written anywhere" by a sentence that names two or three findings that are really multi-step (Figure 2 is the evidence). This makes the claim smaller and unassailable.

### 6. Two proposed uses rest on outputs that the manuscript lists as wrong

**Where.** The model, "Healthy dog and body size" ("A learner can thus compare a 5 kg and a 40 kg dog with the same disease"); Table 2, row "Difference in resting heart rate between a 5 kg and a 55 kg dog" (56/min against about 10); Table 3, "Reading an acid-base disorder" (includes pneumonia, whose respiratory rate is 28 against 41 to 61) and "First anesthetic"; Other opportunities, "Evaluation" ("A learner may take a plausible but wrong output for a fact").

**Why it matters.** The manuscript recommends the body-weight comparison and, three pages later, shows that the main weight effect on heart rate is five times too large and uncorrected. The model guide adds that left atrial pressure in stage C also depends on weight (19.7 mmHg at 3 kg, 13.4 at 60 kg). The risk of negative learning is named by the author but treated as a future research question, while the article already hands teachers the affected activities.

**Suggested resolution.** Add to Table 3 a column "Known discrepancy to tell students" (or put it in the worked activity), and remove or qualify the body-weight comparison sentence. Say whether the application shows the known discrepancies at the place where the student meets the number, or only in a general list. This turns the weakness into a teaching feature the article already claims.

### 7. Length and repetition (the author's own complaint is justified)

**Where.** Whole manuscript; details in "Sentences to cut or rewrite".

**Why it matters.** The content is dense and mostly concrete. The heaviness comes from four habits: (i) the same caveat stated in up to seven places (no learner data; room not built; teaching tool only; placeholders); (ii) a closing sentence at the end of many paragraphs that restates the paragraph as a benefit ("Students can therefore...", "A learner can thus...", "This lets a learner..."); (iii) engineering detail that a veterinary teacher cannot use (integration scheme, windkessel order, software libraries, bit-level comparison); (iv) a catalogue section ("Other opportunities") of six unbuilt ideas.

**Suggested resolution.** Apply the cuts below. My estimate is that the main text can lose 30 to 35 % without losing one fact a JVME reader needs, and the freed space pays for the worked activity of Major Issue 2.

## Minor Issues

1. **Abstract.** 341 words, unstructured, with a list of nine subsystems in one sentence. Check the journal's limit and format; a 200 to 250 word version is proposed below (item R1).
2. **Single author and "we".** One author is listed; the text uses "we" and "our" throughout. Use "I"/"the author", or add the co-authors.
3. **Open placeholders.** Affiliation, article category, funding, conflict of interest, acknowledgments, AI statement on manuscript preparation are all "[To complete]". The AI statement on the software will draw a question from referees ("how was AI-written code checked?"); answer it by pointing to the verification section in one sentence.
4. **Novelty claim.** "To our knowledge, no comparable integrative model of the dog is freely available..." needs a stated search (where, when, which terms) and a sentence on neighbors the reader will think of: model-driven human patient simulators used in veterinary anesthesia teaching, the Pulse physiology engine, and physiology teaching simulators. In the room section, "In most of them the patient's responses are chosen by an instructor at a console or follow a preset scenario" has no reference, and model-driven manikins have existed in human simulation for decades; cite or soften.
5. **"The case for simulation itself is settled."** Too strong for the references that follow (gains against no intervention; virtual patients "at least equivalent" for knowledge). See item D3.
6. **Digital twin.** The text rightly says the model "makes no such claim", yet "digital twin" is a keyword and the product is named VetTwin. Keep the disclaimer, drop the keyword, and consider one clause acknowledging the name.
7. **Healthy-dog calibration.** Seven model values are listed without the Haskins values next to them. A three-column mini-table (quantity, model, published) would let the reader judge the fit; alternatively cut the list to three values.
8. **Table 2.** The "Before" column documents the debugging history, which interests developers more than teachers; consider keeping only "Model" and "Published" with a status column, and moving the before/after version to supplementary material. Four of the ten published values were read from abstracts only; reading the full texts before submission would remove a footnote and a limitation.
9. **Incidental sources.** Rastas 2025 (a warming study) is cited for recovery time, Itami 2019 (colforsin) and Kato 2024 (alfaxalone) for PaO2 under oxygen, Wood 2024 (horses) for "auscultation of real patients". The values may well be in those papers, but say which group or table, and say "in horses" for Wood.
10. **Missing source.** The edema threshold of 24 mmHg (Figure 2 caption) has a source in the repository (Guyton and Lindsey 1959) that the manuscript does not cite.
11. **Evidence levels.** Table 1 caption defines B, C and D; A is defined only in the text; level A is not attained by any disease module, which is worth one clause. Pimobendan and the opioid carry two levels each in the repository; the manuscript says "the evidence level of each is displayed" without giving them. A small table of the five drugs with level and what is fitted would replace two vague sentences.
12. **Determinism claim.** "the same bits on every platform": state which platforms were compared (the repository documents a Chrome self-test against the native binary; mobile and other browsers are not mentioned).
13. **Human heart shape.** A human-shaped heart in a canine echocardiography view is a risk for the "Finding the views" activity. It is in the limitations; it should also be in the activity.
14. **Figure 1.** It is the developer's architecture diagram. The arrow from "Disease modules" to "Drug modules" suggests a causal link that is only an order of application; "two nested fixed points" in the caption means nothing to the intended reader. Simplify or re-caption.
15. **Figure 3.** Screenshots are in French and small at half width. Retake in English after translation; consider two larger panels.
16. **Jargon to remove or gloss.** "time-varying elastance", "four-element windkessels", "inertial ejection", "adaptive Dormand and Prince scheme", "two nested fixed points", "transcendental functions", "portable software library", "log-normal individual multiplier", "seed", "Monte Carlo", "effect-site compartment", "schema", "versioned programming interface".
17. **Evaluation plan.** "usability and acceptance first, and then learning outcomes" names no instrument, design or outcome. Two sentences with specifics (for example a usability scale, a pre/post test of causal reasoning on unseen cases, a comparison arm using a scripted case on the same topic) would make "the questions that an evaluation with learners should address" (promised in the abstract) real.
18. **Educational framing.** The rationale rests on Issenberg's features and on one fidelity paper cited twice. Nothing is said about cognitive load (eight views, evidence levels and a model diagram for a preclinical student), about scaffolding (predict, observe, explain is implied in Table 3 but not named), or about where in a curriculum the tool would sit.
19. **Anesthesia paragraph.** "nociception during two surgical procedures": name them (ovariohysterectomy and castration in the repository). "twelve injectable agents with their antagonists": the twelve include the two antagonists (atipamezole, naloxone) and two local anesthetics; say "twelve injectable agents, including two antagonists".
20. **Dynamic kidney.** "within a validated domain that is at present limited to furosemide given for up to 14 days": "validated" conflicts with the manuscript's own careful distinction between calibration and validation. Use "tested domain", and say what happens outside it (the repository says the interface returns a warning).
21. **Unused references.** `oyama2004`, `thrasher2001` and `hall2023` are in `references.bib` but not cited. Thrasher suggests a hemorrhage row was removed from Table 2; see Major Issue 4.
22. **Reference style.** Numeric, unsorted; adapt to the journal. IRIS and the Hannover library are web sources with access dates; fine, but check the IRIS URL resolves.

## Editorial

- Section order. "Design principles", "The model" and "The application" each describe the same object from a different side and overlap (see redundancies G1 to G9). A lighter order: Introduction; What the learner sees (application, Figure 3) with the design choices folded in; How the patient is computed (model, shortened, Table 1); How far to trust it (calibration, replay, known discrepancies, in one place); Teaching uses with one worked activity; Limitations (only what was not said before); Future directions (room, authoring, evaluation plan); Conclusion (three sentences).
- Paragraph closers. Many paragraphs end with a sentence that converts the preceding fact into a benefit for the learner. Keep the two or three that carry a real idea (reproducibility for class discussion; a link as a case) and cut the rest.
- "already" appears nine times and "real instruments/real equipment" five times, almost all in the room material; they signal a text arguing for a plan.
- Hedging is otherwise well controlled and the prose is plain. The problem is repetition, not style.
- Units and notation are consistent. "PaO2" and "arterial PO2" are both used (Figure 2 caption and text); pick one.
- "Lastly, ... And this article reports no data on learning." (Limitations): a sentence starting with "And" after "Lastly" reads as an afterthought.

## Sentences to cut or rewrite

Sections are given in brackets. Quotations are exact. (a) = delete, (b) = rewrite, (c) = redundancy.

### (a) Delete: empty, vague, self-evident or repeated

- **D1** [Abstract] "The web application is the bench on which the model is tested." It tells the reader nothing about the tool and undersells it. Delete here and in its three other forms (G2).
- **D2** [Abstract] "We outline this path, teaching uses, and the questions that an evaluation with learners should address." A table of contents inside an abstract. Delete; the preceding sentences already say what is reported.
- **D3** [Introduction, §2] "The case for simulation itself is settled." Overclaims and is not needed; the next sentence carries the evidence.
- **D4** [Introduction, §4] "The browser is where the model is tested and where students can already use it." Says the tool runs in a browser, which the previous sentence said.
- **D5** [Introduction, §4] "It is not where the project is meant to stop: the engine was written to become the patient of a simulation room, connected to a manikin and to real equipment through inexpensive electronics." Delete with Major Issue 1; one clause in Future directions is enough.
- **D6** [Design principles] "Six decisions shaped the tool. Each one answers a teaching need." Announcement without content; the six run-in headings do the work. (The second sentence is also not true of "The engine is separate from any screen", which answers an engineering need.)
- **D7** [Design principles, Findings] "The engine then solves the same equations as for the healthy dog." Already implied by "The engine knows no disease"; and repeated in the Figure 1 caption.
- **D8** [Design principles, Every number] "The project rule is that no clinical or pharmacological value is invented without being labelled D." Repeats the definition of level D given one sentence earlier.
- **D9** [Design principles, Results are reproducible] "A deterministic mode without noise is used for verification." Developer detail; the calibration section says "In deterministic mode" where it matters.
- **D10** [Design principles, The engine is separate] "It receives and returns messages, and the caller decides what to do with them." Means nothing to a teacher and adds nothing for an engineer.
- **D11** [Design principles, The engine is separate] "This separation is what allows the patient to leave the browser, as described below." Forward reference serving the room narrative.
- **D12** [The model, Circulation] "Ejection is inertial, and both arterial trees are four-element windkessels." No JVME reader can use this; it belongs in the repository documentation.
- **D13** [The model, Circulation] "The equations are integrated with an adaptive Dormand and Prince scheme \citep{dormand1980} until the cardiac cycle is periodic." Same reason; also frees one reference.
- **D14** [The model, Regulation] "Students can therefore meet the limits of compensation without harm to anyone." Self-evident for any simulation; the "without risk" idea is already in Table 3.
- **D15** [The model, Healthy dog] "A learner can thus compare a 5~kg and a 40~kg dog with the same disease." Delete or qualify: this is the comparison that Table 2 shows to be wrong for heart rate (Major Issue 6).
- **D16** [The model, Anesthesia] "A session without drugs reproduces the steady state to numerical precision, which is checked by a test." Internal consistency check; of no use to the reader, and "property tests" are described later.
- **D17** [Sources, Replay] "Comparing a model with the data used to fit it says little." True and nicely put, but the calibration paragraph has just said "These are calibration results and not a validation, since no data were held out." Keep one; I would keep the earlier, more specific one.
- **D18** [The application] "The web application is the test interface of the model: every output of the engine can be inspected there, by the developer who checks it and by the student who learns from it." Third statement of the test-bench idea; the section should open with what the learner does ("The learner chooses a body weight...").
- **D19** [Teaching uses] "They are chosen because each relies on something that a scripted case cannot provide." The last column of Table 3 ("What the model adds") shows this; the sentence only asserts it.
- **D20** [Teaching uses] "Table~\ref{tab:uses} gives them in a form that a teacher can adapt." A one-line table row is not yet a form a teacher can adapt; replace the claim by the worked activity (Major Issue 2) and cite the table in the previous sentence.
- **D21** [Teaching uses, last §] "The screen looks nothing like a clinic." Rhetorical setup for the next sentence; merge (see R12).
- **D22** [From the browser..., §1] "The main purpose of the engine lies beyond the web application." Fourth demotion of the existing tool.
- **D23** [From the browser..., §1] "We intend to give the room a patient that computes its own answers." Slogan; the following paragraph says how.
- **D24** [From the browser..., §4] "The choice of Arduino, Raspberry Pi and ESP32 boards is deliberate." Empty; the next sentence gives the reasons.
- **D25** [From the browser..., §4] "What matters for learning is that the response of the patient to a real gesture is coherent \citep{hamstra2014}, and coherence is what a mechanistic model provides." Second use of the same reference for the same idea (see G8), and "coherence is what a mechanistic model provides" is an assertion that the list of known discrepancies qualifies.
- **D26** [From the browser..., §5] "This part of the project is a plan." Said in the Table 4 caption, the next sentence, the Limitations and the Conclusion (G3).
- **D27** [Other opportunities, Evaluation] "The claims above are hypotheses." Repeats "the following uses are proposals" and the Introduction.
- **D28** [Other opportunities, Evaluation] "A specific risk deserves study." Announcement; go straight to the risk.
- **D29** [Limitations, §1] "VetTwin is a teaching tool." Third occurrence (Abstract, here, Conclusion in substance). Start with the next sentence.
- **D30** [Limitations, §3] "Only the dog is modeled." The title and every page say so.
- **D31** [Limitations, §4] "The connection to a simulation room described above is a plan: no hardware has been built or tested." Fifth statement (G3).
- **D32** [Limitations, §4] "And this article reports no data on learning." Fourth statement (G4).
- **D33** [Conclusion] "The browser application is its test bench." (G2)
- **D34** [Conclusion] "Both are the work that comes next." Empty closer; the previous sentence ends the article better.
- **D35** [The model, first §] "Figure~\ref{fig:architecture} summarizes the structure." Fold the figure reference into the next sentence.
- **D36** [Other opportunities, Populations] "A seed defines a dog." Cryptic to the intended reader and not needed for the sentence that follows.

### (b) Rewrite: heavy, unclear or too technical (proposed shorter version)

- **R1** [Abstract, whole]. Proposed version of about 215 words, browser-focused:
  "Most virtual patients in veterinary education are scripted: a learner who changes a dose, waits a day or asks an unplanned question gets no answer. VetTwin is a virtual dog whose findings are computed. One deterministic model links circulation, autonomic control, cardiac conduction, gas exchange, acid-base balance, renal function, drug kinetics and effects, thermoregulation and a real-time anesthesia session. Diseases and drugs are data files that change physiological parameters; signs such as a murmur, pulmonary edema or azotemia under diuretics follow from the model. Nine diseases, five drugs for conscious patients, twelve injectable anesthetic agents and two inhalants are available. From one simulated state the application derives an electrocardiogram, heart sounds, an animated heart, a virtual echocardiography view, blood gases, biochemistry and time courses under treatment. It runs entirely in the browser, with nothing to install and no data sent to a server, and any case can be given to a class as a link. Each module declares its level of evidence and sources, and automated tests replay published canine data at every change. I report how the model was calibrated, what a replay of published protocols not used for calibration revealed, and which discrepancies remain. I propose learning activities and describe a planned extension to manikin-based simulation. The tool has not yet been evaluated with learners and must not be used for clinical decisions."
- **R2** [Abstract] "A deterministic engine links a six-compartment cardiovascular loop, baroreflex and autonomic control, cardiac conduction, gas exchange, Stewart acid-base chemistry, renal function, two-compartment pharmacokinetics with effect-site pharmacodynamics, thermoregulation and a real-time anesthesia session." → see the third sentence of R1 (drops "six-compartment", "Stewart", "two-compartment ... effect-site").
- **R3** [Introduction, §1] "The relations between the findings, which are the object of physiology and pharmacology teaching, stay in the author's head." Good idea, slightly oblique. → "The relations between the findings, which are what physiology and pharmacology teach, are not in the case."
- **R4** [Introduction, §3] "A virtual patient driven by a model reverses the arrangement of the scripted case. The software holds a mathematical model of the organism, and the findings are outputs of that model." → "In a model-driven virtual patient, the software holds a mathematical model of the organism and the findings are its outputs."
- **R5** [Introduction, §3] "The term digital twin usually implies a model that is continuously updated from the data of one real individual \citep{katsoulakis2024}; the model described here is a generic virtual dog and makes no such claim." → "VetTwin is a generic virtual dog, not a digital twin in the strict sense of a model updated from one individual's data \citep{katsoulakis2024}."
- **R6** [Introduction, §4] "Our aims are to present the principles of its design, to describe the model and the way its values were sourced and checked, to state its known discrepancies, and to outline the teaching uses that it opens, first on screen and then in the room. No learner outcome data are reported: the evaluation of the tool with students is the next step, and the last sections say how we intend to approach it." → "This article describes its design, how its values were sourced and checked, where it is known to be wrong, and how it could be used in teaching. It reports no learner data."
- **R7** [Design principles, Findings] "The murmur, the rise in left atrial pressure, the tachycardia, the hypoxemia of pulmonary edema and the prerenal azotemia under diuretics are not written anywhere. This lets a learner ask ``why'' and trace an answer through the model, and it lets two diseases or a disease and a drug be combined without anyone having written the combination." → "The rise in left atrial pressure, the hypoxemia of pulmonary edema and the prerenal azotemia under diuretics are then computed, not written. A learner can trace why a value changed, and diseases and drugs can be combined freely." (Wording to be aligned with Major Issue 5.)
- **R8** [Design principles, Results are reproducible] "Randomness comes from an explicit seed, and all transcendental functions use a portable software library, so that a given case gives the same bits on every platform." → "A given case produces exactly the same numbers on every device tested."
- **R9** [Design principles, Access] Five sentences ("The engine is written in Rust ... learning management system.") → "The engine is compiled to WebAssembly and all computation takes place in the student's browser: nothing to install, no account, no data leaving the device. The application is a folder of static files that any web server or learning management system can host."
- **R10** [The model, first §] "The description below is limited to what a teacher needs in order to judge what the tool can and cannot show; the equations, parameter values and sources are documented block by block in the project repository." → "Figure 1 shows the structure. Equations, parameter values and sources are documented in the repository (URL); only what a teacher needs to judge the outputs is given here." Then hold the section to that promise (D12, D13, D16).
- **R11** [The model, Circulation] "Valves leak according to the orifice equation, so that a regurgitant orifice area in square centimeters has the same meaning in the model as on an echocardiography report; the mitral orifice enlarges with the ventricle, within an anatomical bound." → "Valve regurgitation is defined by an orifice area in square centimeters, as on an echocardiography report; the mitral orifice enlarges as the ventricle dilates."
- **R12** [Teaching uses, last §] "The screen looks nothing like a clinic. What the model reproduces is the relations between variables, and a conceptual learning objective calls for that kind of fidelity \citep{hamstra2014}." → "The screen does not resemble a clinic; what it reproduces faithfully is the relations between variables, which is the fidelity that conceptual objectives require \citep{hamstra2014}."
- **R13** [Sources, Calibration] "Figure~\ref{fig:sweep} shows what the engine produces when only the severity of mitral valve disease is increased: left atrial pressure, heart rate and arterial oxygen follow from the regurgitation and are not prescribed stage by stage." Not exact: the module also adds fluid retention and autonomic imbalance late in the disease (the caption says so). → "Figure 2 shows the outputs as severity increases. No output is set stage by stage; the module enlarges the orifice and, late in the disease, adds fluid retention and autonomic imbalance."
- **R14** [Sources, Replay] "Once a published value has been used to correct a parameter, the agreement in the last column is no longer an independent test. The only check in the table on data kept out of the fit is the dexmedetomidine infusion at 2~\textmu g/kg/h." → "After a correction, agreement with the value used for it is no longer an independent test; in Table 2 only the dexmedetomidine row remains one." The same information is in the table caption: keep it in one of the two places.
- **R15** [Sources, Automated verification] "Finally, the browser build recomputes the reference cases and compares them bit for bit with the native program before the site is published." → "Before each publication of the site, the browser version is checked to give exactly the same results as the reference program."
- **R16** [The application] The paragraph of eight views is one block of about 190 words. → A two-column table (view; what the learner does and sees), or a bulleted list, and cut "a telephone can serve as the probe through its gyroscope" to the echocardiography row.
- **R17** [From the browser..., §3] "Three properties of the engine make this plausible. It is deterministic, so a scenario replayed in the room gives the same patient, and a session can be reconstructed afterwards for the debriefing with the full internal state, including what no monitor shows. It advances in steps of real time and already bounds the cost of each step in the browser. And the orientation of the virtual ultrasound probe can already be driven by the gyroscope of a telephone, a first instance of a physical object steering the model." → if the section is kept at all: "The engine is deterministic, so a session can be replayed for debriefing with its full internal state, and it already runs in real time in the anesthesia view."
- **R18** [From the browser..., §5] "One evaluation of the steady state takes about 5~ms on a desktop computer and about 120~ms in mitral valve disease, where the regurgitant orifice is solved iteratively; whether a single-board computer keeps pace with real time in every case, how much latency a pulse or a heart sound tolerates before students notice it, and whether a microcontroller could one day run the engine alone are open questions that only a prototype will answer." → "The engine has not been timed on such boards; whether it keeps pace with real time there is an open question."
- **R19** [Other opportunities, Teachers as authors] "Because diseases, drugs and procedures are declarative files checked against a schema, a teacher can in principle add a condition without programming, by stating which parameters it changes and on what evidence. A module editor built as a form is planned to make this practical." → "Diseases and drugs are data files, so a teacher could add a condition without programming by stating which parameters it changes and on what evidence; a form-based editor is planned."
- **R20** [Other opportunities, Populations] "A teacher can give each student a different dog with the same disease, which makes copying pointless and makes the class discussion richer, or generate cohorts for exercises in clinical epidemiology and in the interpretation of reference intervals." → "Each student can receive a different dog with the same disease, and a teacher can generate cohorts for exercises on reference intervals." (Note that the amplitudes of variation are declared placeholders, which limits the epidemiology use.)
- **R21** [Other opportunities, Integration and games] "The engine exposes a versioned programming interface and also runs on mobile and desktop platforms. Planned work includes a connection to learning management systems, so that an activity can record what the learner did, and the use of the engine as the patient in serious games, a format that is spreading in veterinary education \citep{toftaker2026}." → "Planned work includes recording learner activity in a learning management system and using the engine in serious games \citep{toftaker2026}."
- **R22** [Limitations, §1] "Its parameters are partly fitted to published canine averages and are not clinically validated, and no output may be used to decide a dose, a treatment or a prognosis for a real animal. This warning is displayed in the application." → "The model is fitted in part to published canine averages and is not clinically validated; no output may be used for a real animal, as the application states."
- **R23** [Limitations, §3] "At two times the minimum alveolar concentration of an inhalant, arterial pressure falls more and heart rate rises less than published, and the anesthesia targets have not been replayed since the last revision of the hemodynamic engine." Two unrelated facts in one sentence, the second one important. → "Under inhalants, arterial pressure falls too much at 2 MAC and heart rate rises too little from 1.2 MAC. The anesthesia calibration predates the last revision of the hemodynamic engine and has not been replayed since." (Figures in Major Issue 4.)
- **R24** [Conclusion, whole] Seven sentences → "VetTwin gives veterinary students a patient whose findings are computed, in a browser, with the origin and the weakness of each number in view. The model is incomplete, and several outputs are wrong in ways listed here. Whether it improves learning is not known and is the next question."
- **R25** [Design principles, Every number] "The application shows these levels to the learner, who can see how uneven the evidence base of veterinary medicine is." The level reflects how well this model is sourced, not the state of veterinary evidence in general. → "The application shows these levels to the learner."
- **R26** [Other opportunities, Reasoning under uncertainty] "This would give learners a quantitative picture of a differential diagnosis and of the value of each additional test." Speculative benefit of an unbuilt feature; → cut, or reduce the whole paragraph to one clause in Future directions.

### (c) Redundancies: say it once, here

- **G1. No learner data / not evaluated.** Stated in: Abstract (implicitly, "questions that an evaluation ... should address"); Introduction §4 ("No learner outcome data are reported"); Teaching uses ("has not yet been evaluated with learners, and the following uses are proposals"); Other opportunities, Evaluation ("The claims above are hypotheses"); Limitations ("this article reports no data on learning"); Conclusion ("Neither ... the effect on learning exists yet as a result"). Keep: one clause in the Abstract, one sentence in the Introduction, one in the Conclusion. Delete the other three.
- **G2. The application as test bench.** Abstract (D1); Introduction (D4); The application (D18); Conclusion (D33). Keep nowhere.
- **G3. The room is not built.** Table 4 caption ("None of these devices has been built yet"); room section §2 ("what remains to be built"); room section §5 ("This part of the project is a plan. No device has been built"); Limitations §4; Conclusion ("Neither that room ... exists yet"). Keep once, in Future directions.
- **G4. Teaching tool, not for clinical decisions.** Abstract (last sentence); Limitations §1 (twice in two sentences). Keep the Abstract sentence and the single sentence of R22.
- **G5. Runs in the browser, nothing to install, no data sent.** Abstract; Introduction §3 ("open without installing anything") and §4; Design principles "Access requires nothing"; Conclusion. Keep Abstract and Design principles.
- **G6. Disease modules only change parameters; findings follow.** Abstract; Design principles "Findings emerge"; Figure 1 caption; Table 1 caption ("findings that the engine then produces without further instruction"); Sources, calibration ("are not prescribed stage by stage"); Figure 2 caption ("are outputs"). Keep Abstract, Design principles and Figure 2; trim both captions.
- **G7. A case is a link.** Abstract; Design principles "A case is a link"; Table 3 caption; room section §4 ("a student prepares it in the browser from a link"). Keep Abstract and Design principles.
- **G8. Functional fidelity (Hamstra).** Teaching uses, last § and room section §4, same reference, same argument. Keep in Teaching uses.
- **G9. Evidence levels A to D.** Abstract; Design principles; The model, Drugs ("The evidence level of each is displayed; several pharmacodynamic constants are placeholders"); Table 1 caption; Model diagram view ("with their evidence level"); Evaluation ("The display of evidence levels..."). Define once in Design principles; give levels in tables; delete the Drugs sentence in favor of the drug table suggested in Minor Issue 11.
- **G10. Placeholders.** The model, Drugs; The model, A dog followed over time ("The amplitudes are placeholders at this stage"); Limitations §2 (full list). Keep the list in Limitations; in the model section a "(D)" mark is enough.
- **G11. Human heart shape.** The model, Signals (with two references and the reason); Limitations §2 ("whose heart shape is human"). Keep the first; in Limitations it can stay as three words, as now.
- **G12. Furosemide domain of 14 days / kidney.** Fine as is, said once. No action.
- **G13. Engine runs natively, in browser, on mobile and desktop.** Design principles "The engine is separate" ("already runs as a native program, in the browser and in a mobile and desktop application"); Other opportunities, Integration ("also runs on mobile and desktop platforms"). Keep the first.
- **G14. Scripted cases cannot answer the unplanned.** Abstract; Introduction §1 (well done, keep); Teaching uses (D19); room section §1 ("which brings back the limit of the scripted case: the manikin answers only what was foreseen"). Keep Abstract and Introduction.
- **G15. Gyroscope telephone probe.** The application; room section §3. Keep in The application.
- **G16. Manikins for anesthesia (Musk, Amitrano).** Cited as a pair three times (Introduction §2; room section §1; Other opportunities, Preparation). Once in the Introduction, once where the future work is described.
- **G17. Known discrepancies.** Sources, Replay with Table 2 (three uncorrected rows) and Limitations §3 (repeats heart rate by weight, respiratory rate in pneumonia, slow recovery, then adds five new ones). Put all remaining discrepancies in one place: either extend the lower part of Table 2, or make Limitations §3 a short table, and refer to it from the other.
- **G18. Replacement of live animals (Knight).** Introduction §2 and Other opportunities, Preparation. Keep the Introduction mention; the second ("a mechanistic simulation is a candidate replacement to be evaluated") can be one clause in the evaluation plan.

### Whole paragraphs or sections to cut or merge

1. **"From the browser to the simulation room"** (five paragraphs and Table 4): reduce to one paragraph in Future directions (Major Issue 1). Largest single gain.
2. **"Other opportunities"** (six run-in paragraphs): keep "Teachers as authors" and "Populations and assessment" at two sentences each because they follow from existing features; merge "Reasoning under uncertainty" and "Integration and games" into one sentence of planned work; move "Preparation for the clinic" into Teaching uses (it is a use, not an opportunity) at two sentences; move "Evaluation" to its own short subsection with specifics (Minor Issue 17).
3. **"Design principles"**: merge "Access requires nothing" and "A case is a link" (both are about distribution); delete "The engine is separate from any screen" (engineering, serves the room); fold "Results are reproducible" into two sentences. Six principles become four: computed findings, declared evidence, reproducible cases, free access by link.
4. **"The model"**: cut "A dog followed over time" to one sentence attached to "Healthy dog and body size" (individual variability), since all its amplitudes are placeholders; cut the Circulation paragraph by half (D12, D13, R11); keep Table 1, corrected as in Major Issue 5.
5. **"The application"**: convert to a table or list (R16).
6. **Limitations**: after the cuts above it should contain only what has not been said: author-only literature comparison, abstract-only values, the list of placeholders, the discrepancies not in Table 2, French interface.
7. **Conclusion**: three sentences (R24).

### What a reader of this journal is missing

1. One complete, reproducible learning activity with its link and expected values (Major Issue 2).
2. Any trace of use: by whom, in which course, how long, what went wrong. If none, a clear statement and a concrete evaluation plan.
3. Learning objectives and curricular placement for each activity (year, discipline, prerequisite knowledge), and the teacher's role during the session.
4. Practical conditions: language, browsers and devices, computation delays, offline use, accessibility, how to host it locally, how to report an error in the model.
5. Where the code is, under which license, and which version the article describes.
6. How the learner is told that a given number is known to be wrong, at the moment of seeing it.
7. A positioning against existing tools a veterinary teacher may know (scripted virtual patient platforms such as those cited, commercial model-driven simulators), in three or four sentences, with what VetTwin does not do that they do (history taking, communication, images of real patients, species other than the dog).
8. How much teacher time it costs to prepare a case, and whether a non-programmer has ever written a module.

## Methodological Assessment

**Standard applied.** Reproducibility audit for computational work, plus expectations for an educational-innovation description.

| Item | Status | Comment |
|---|---|---|
| Code availability | Not met in the manuscript | Placeholder in "Availability". The repository exists and declares a license in `Cargo.toml` (MIT OR Apache-2.0). |
| Version and archive | Not met | No tag, commit or DOI. Numbers drift between engine dates (heart rate 86.7 on 24 November in the model guide, 85.9 today). |
| Provenance of parameters | Largely met in the repository, partly reported | Evidence levels and sources per module; access level per published value (full text, abstract, secondary) is recorded in the repository and summarized honestly in the manuscript. |
| Calibration versus validation | Met, and a strength | The manuscript says that no data were held out and that corrected rows are no longer independent tests. Only one out-of-sample check remains (dexmedetomidine, 50 % against 43.4 %). |
| Independent verification | Partly met; overstated | The Python implementation is secondary, same author, mirrored, and covers only part of the model (Major Issue 4). The literature comparison is by the author alone, as the manuscript says. |
| Automated tests | Met | 21 steady-state literature checks confirmed in the model guide (`tests/litterature.rs`), property tests for anesthesia confirmed, browser bit-for-bit self-test confirmed (web README and Pages workflow). The count of 2,024 reference values was not confirmed. |
| Figures reproducible | Met for Figure 2 | Script present; 39 simulations from 0.05 to 1.0 in steps of 0.025 as the caption states; stage bounds match the model guide. |
| Known limits | Largely met | A few discrepancies recorded in the repository are missing from the manuscript (Major Issue 4), and two proposed uses rely on wrong outputs (Major Issue 6). |
| Educational rationale | Partly met | Rests on general simulation literature; no learning objectives, no theory of how the tool produces learning beyond feedback and repetition. |
| Practical how-to | Not met | Table 3 is a list of ideas (Major Issue 2). |
| Evidence of feasibility in teaching | Not met | No use reported. |
| Declarations | Not met | Placeholders. |

**Claims about the software checked against the repository.**

| Manuscript claim | Repository | Verdict |
|---|---|---|
| Nine diseases, five conscious-patient drugs, twelve injectable agents, two inhalants | `modules/diseases` (9), `modules/drugs` (5), `modules/anesthesia/agents` (12, including atipamezole and naloxone), `inhalants` (2) | Matches; "twelve ... with their antagonists" should read "including" |
| Evidence levels in Table 1 | `"evidence"` fields of the nine disease modules | Match (B for kidney disease, D for premature complexes and sick sinus, C for the rest) |
| Healthy 20 kg dog: 86/min, 103 mmHg, 3.3 L/min, 14 mmHg, 5.4 mmHg, 7.38, 40 mmHg | CLI run today: 85.9, 103.5, 3.32, 14.06, 5.42, 7.380, 40.2 | Matches |
| Allometric exponents; fourteen log-normal parameters | MODEL_SPEC.md section 1; GUIDE_MODELE.tex ("quatorze paramètres") | Matches |
| Core "depends on four small libraries" | `crates/vetsim-core/Cargo.toml`: serde_json, thiserror, rand_chacha, libm | Matches |
| One engine defect, one wrong law, eleven calibration errors, four uncorrected | VALIDATION_HORS_CALIBRAGE.tex, Résumé | Matches; fourth uncorrected item not named in the manuscript |
| Table 2 values | Same document, Table "Bilan" | Match row by row; the hemorrhage, Addison bicarbonate, opioid plateau and Pascoe rows of the source table were not carried over (acceptable for "examples", but hemorrhage is the weakest "corrected" row) |
| Edema threshold 24 mmHg | MODEL_SPEC.md section 5 | Matches; source not cited in the manuscript |
| Eight views; case encoded in the address | web/README.md (`tab` values; URL parameters) | Matches |
| Telephone gyroscope as probe | `web/echo.js` | Matches |
| Anesthesia step cost bounded in the browser | web/README.md, "Ergonomie" | Matches; the same passage says costly patients run slower than requested |
| Second heart sound too late | GUIDE_MODELE.tex: 0.207 s against 0.18 s recorded | Matches |
| Kidney disease lacks early acidosis and potassium changes | GUIDE_MODELE.tex, limit note of the kidney disease module | Matches |
| Inhalant discrepancy "at two times MAC" only | GUIDE_MODELE.tex and anesthesie_calibration.txt | Incomplete (Major Issue 4) |
| Python "independent implementation of the model", 2,024 values | CLAUDE.md, MODEL_SPEC.md, `reference/python/` | Overstated; count unconfirmed |
| Steady state 5 ms; 120 ms in mitral disease | 5 ms in VALIDATION_HORS_CALIBRAGE.tex; 120 ms not found | Half confirmed |

**Cited evidence audit.** I could confirm that the references exist (lookup by DOI or title in OpenAlex); I had no access to full texts, so the attribution of each value was not checked against the source.

| Citation | Used for | Reference exists | Attribution checked | Remark |
|---|---|---|---|---|
| Hamstra 2014 | functional fidelity suits conceptual objectives | Yes (DOI) | Not checked against full text; consistent with the title | Used twice for the same point |
| Toftaker 2026 | serious games "spreading in veterinary education" | Yes (DOI) | Not checked | A scoping review; "spreading" should be supported by a figure from it or softened |
| Rastas 2025 | sternal recumbency 14.7 to 18.0 min after 2 h isoflurane | Yes (DOI) | Not checked | The paper is a warming study; say which group and table |
| Hezzell 2013 | heart rate difference of about 10/min between 5 and 55 kg | Yes (DOI) | Abstract only, as the manuscript states | Read the full text before submission |
| Madias 1984 | compensation slope 0.74 | Yes (DOI) | Abstract only, as the manuscript states | The repository also holds a full-text secondary source (0.7); cite it or read Madias |
| Haskins 2005 | reference values for the healthy dog | Yes (title; no DOI in the bib) | Not checked | Give the published values beside the model values |

## Falsification Test

There is no pre-registered plan, so the question is whether the manuscript says what evidence would refute its claims.

**Claims about the model: yes, to a good standard.** Each numerical claim is paired with a published value and a source, so it can be refuted by rerunning the protocol; the manuscript reports the cases where this refutation already happened (one engine defect, one wrong law, eleven calibration errors) and those where the model remains refuted (lower part of Table 2, Limitations §3). It also states which agreements are not tests because the data were used in the fit. What is missing is a stated tolerance: the reader is not told what difference between model and publication counts as a failure (the dexmedetomidine row, 50 % against 43.4 %, is presented as the only independent check without saying whether it passed). State the acceptance rule used by the automated tests (published range, or a percentage) and apply it in Table 2. The version problem (Major Issue 3) also limits refutability: a claim about "the current engine" cannot be checked later.

**The claim of emergence: partly.** "Findings arise from the couplings" could be tested by listing, for each finding in Table 1, whether any module sets it directly. The manuscript does not offer this test, and Table 1 suggests it would fail for several findings (Major Issue 5). The proposed split of the table is that test.

**The claim of novelty: not stated.** "To our knowledge" with no search description cannot be refuted or confirmed. One sentence on where and when the author searched fixes this.

**Claims about teaching: no, and the manuscript says so.** The uses are labeled proposals and hypotheses. But no hypothesis is formulated in a refutable form. A constructive addition would be two or three explicit predictions with their refuting observation, for example: students using the "From orifice to edema" activity will explain a causal chain on an unseen case better than students using a scripted case on the same topic, and no better on recall; students shown evidence levels will rate their confidence in level D outputs lower than in level A or B outputs (if not, the display does not protect against negative learning). Writing these now costs four sentences and gives the "next step" a shape.

**Claims about the simulation room: not refutable at present.** The manuscript admits that timing, latency and feasibility on the boards are unknown. This is another reason to reduce the section: it contains no claim that the article can support or that a reader can test.

## Overall recommendation (constructive role)

Worth submitting after revision. The work is original for veterinary education and the author's frankness about its limits is rare. Before submission: refocus on the browser tool, add one worked activity and the availability statement with a version, correct the six verification statements of Major Issue 4, qualify the emergence claim, and apply the cuts. The article will then be shorter, more useful to a teacher and harder to attack.
