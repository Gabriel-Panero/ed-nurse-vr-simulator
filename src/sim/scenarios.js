// Emergency department nursing scenarios, bilingual.
//  - English: UK practice (BTS/SIGN asthma, UK Sepsis Trust "Sepsis Six" + NICE NG51,
//    NICE/BTS ACS, Resuscitation Council UK anaphylaxis 2021, RCP NEWS2).
//  - Italiano: Italian Pronto Soccorso practice (triage a 5 codici, GINA, Surviving Sepsis
//    Campaign hour-1 bundle, ESC 2023 ACS, ERC/EAACI anaphylaxis, NEWS2).
// One physiology and scoring model per scenario; texts and guideline targets switch with the language.
// For simulation-based education only: review against local policy before use.
import { L, glucose, num, tx } from '../i18n/i18n.js';

const clamp01 = (x) => Math.max(0, Math.min(1, x));
const fmtT = (t) => `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
const first = (id) => (S) => S.first(id);
const firstOf = (...ids) => (S) => { const ts = ids.map((i) => S.first(i)).filter((t) => t != null); return ts.length ? Math.min(...ts) : null; };
const after = (id, afterId) => (S) => { const a = S.first(afterId); if (a == null) return null; const t = S.times(id).find((x) => x > a); return t ?? null; };
const o2s = (S) => (S.flags.o2 ? L(' on O₂', ' in O₂') : L(' on air', ' in aria'));
const AV = (S) => (S.acvpu() === 'A' ? L('Alert', 'Vigile') : L('Drowsy: responds to Voice', 'Soporoso/a: risponde alla voce'));

// ===========================================================================
const asthma = {
  id: 'asthma', minutes: 12,
  title: { en: 'Acute severe asthma', it: 'Riacutizzazione asmatica grave' },
  difficulty: { en: 'Intermediate', it: 'Intermedio' }, level: 2,
  avatars: [
    { id: 'Female_Adult_02', name: { en: 'Megan Hughes', it: 'Martina Rossi' } },
    { id: 'Female_Adult_05', name: { en: 'Chloe Bennett', it: 'Sara Conti' } },
  ],
  voice: { gender: 'female', rate: 0.92, pitch: 1.08 },
  patient: { age: 29, sex: { en: 'Female', it: 'F' }, dob: '14/03/1997', hospNo: 'RX4857731', weight: 64, complaint: { en: 'Shortness of breath and wheeze', it: 'Dispnea e respiro sibilante' } },
  objectives: {
    en: ['Perform a structured ABCDE assessment of a breathless patient', 'Recognise features of acute severe asthma and the life-threatening signs that follow', 'Start oxygen to target and O₂-driven bronchodilators without delay', 'Calculate NEWS2 and escalate using SBAR'],
    it: ['Eseguire una valutazione ABCDE strutturata della paziente dispnoica', 'Riconoscere i segni di asma grave e quelli di pericolo di vita', 'Avviare ossigeno titolato (SpO₂ 93–95%, GINA) e broncodilatatori senza ritardo', 'Calcolare il NEWS2 e attivare il medico con la tecnica SBAR'],
  },
  handover: {
    from: { en: 'Triage nurse (Jess)', it: 'Infermiera di triage (Giulia)' },
    S: { en: '{name}, 29, brought in by her partner with worsening shortness of breath and wheeze.', it: '{name}, 29 anni, accompagnata dal compagno per dispnea ingravescente e sibili. Codice di triage 2 (arancione).' },
    B: { en: "Known asthmatic. Two days of a cold, worse since last night. She's used her blue inhaler more than 10 times this morning with little relief.", it: 'Asmatica nota. Da due giorni raffreddore, peggiorata da ieri sera. Stamattina ha usato lo spray di salbutamolo più di 10 volte con scarso beneficio.' },
    A: { en: 'At triage 15 minutes ago: RR 28, SpO₂ 94% on air, HR 116, BP 130/84, T 37.4 °C. Speaking in short phrases. She looks tired.', it: 'Al triage 15 minuti fa: FR 28, SpO₂ 94% in aria, FC 116, PA 130/84, TC 37,4 °C. Parla a frasi brevi. Appare affaticata.' },
    R: { en: "She's yours in Majors 7. Please assess her now; I've told the ED doctor she's here.", it: 'È nel box 7. Valutala subito, ho già avvisato il medico di PS.' },
  },
  baseline: { hr: 122, sbp: 134, dbp: 82, rr: 30, spo2: 93, temp: 37.4, glucose: 6.4, pef: 165, pain: 1, lactate: 1.6, st: 0 },
  drift: { spo2: -0.45, rr: 0.35, hr: 0.9, pef: -5 },
  o2: { nc: 2.5, nrb: 5.5 },
  ecg: { rhythm: { en: 'Sinus tachycardia, ~120 bpm. Normal axis. No ST changes (tachycardia from hypoxia, distress and β-agonist use).', it: 'Tachicardia sinusale ~120 bpm. Asse normale. Nessuna alterazione del tratto ST (tachicardia da ipossia, distress e β₂-agonisti).' } },
  findings: {
    look: (S) => S.flags.exhausted
      ? L('Slumped and exhausted. Too breathless to speak. Lips look dusky. Breathing is shallow.', 'Accasciata ed esausta. Troppo dispnoica per parlare. Labbra cianotiche. Respiro superficiale.')
      : L('Sitting forward, hands braced on her knees (tripod position). Using her accessory muscles. Speaks 3–4 words per breath. Anxious and clammy.', 'Seduta in avanti, mani sulle ginocchia (posizione del treppiede). Usa i muscoli accessori. Parla 3–4 parole per respiro. Ansiosa e sudata.'),
    airway: (S) => S.flags.exhausted ? L('Airway patent but she can barely talk. No stridor.', 'Vie aeree pervie ma riesce a malapena a parlare. Nessuno stridore.') : L('Airway patent: she can talk in short phrases. No stridor.', 'Vie aeree pervie: parla a frasi brevi. Nessuno stridore.'),
    breathing: (S) => S.flags.exhausted
      ? L(`RR ${S.r('rr')}/min and shallow. Very quiet chest on auscultation: SILENT CHEST, a life-threatening feature. SpO₂ ${S.r('spo2')}%.`, `FR ${S.r('rr')}/min, superficiale. Torace quasi muto all'auscultazione: TORACE SILENTE, segno di pericolo di vita. SpO₂ ${S.r('spo2')}%.`)
      : L(`RR ${S.r('rr')}/min. Prolonged expiration with widespread polyphonic expiratory wheeze. Reduced air entry bilaterally. Equal expansion, trachea central. SpO₂ ${S.r('spo2')}%${o2s(S)}.`, `FR ${S.r('rr')}/min. Espirio prolungato con sibili espiratori diffusi. Murmure vescicolare ridotto bilateralmente. Espansione simmetrica, trachea in asse. SpO₂ ${S.r('spo2')}%${o2s(S)}.`),
    circulation: (S) => L(`HR ${S.r('hr')}, regular. BP ${S.r('sbp')}/${S.r('dbp')}. CRT 2 s, warm peripheries.`, `FC ${S.r('hr')}, ritmica. PA ${S.r('sbp')}/${S.r('dbp')}. Refill capillare 2 s, estremità calde.`),
    disability: (S) => L(`${AV(S)}. PERL. Capillary glucose ${glucose(S.v.glucose)}.`, `${AV(S)}. Pupille isocoriche e reagenti. Glicemia capillare ${glucose(S.v.glucose)}.`),
    exposure: (S) => L(`T ${num(S.v.temp)} °C. No rash. Calves soft and non-tender. Nothing else of note.`, `TC ${num(S.v.temp)} °C. Nessun rash. Polpacci morbidi, non dolenti. Nient'altro da segnalare.`),
    pef: (S) => {
      if (S.flags.exhausted || S.v.spo2 < 88) return L('Too breathless to perform peak flow. Do not persist; this itself suggests life-threatening asthma.', 'Troppo dispnoica per eseguire il picco di flusso: non insistere, è di per sé un segno di asma a rischio di vita.');
      const pct = Math.round((S.v.pef / 430) * 100), v = Math.round(S.v.pef / 5) * 5;
      return L(`PEF ${v} L/min (best 430) = ${pct}% of best. ${pct < 33 ? 'LIFE-THREATENING asthma (<33%).' : pct <= 50 ? 'ACUTE SEVERE asthma (33–50%).' : pct <= 75 ? 'Moderate (50–75%).' : 'Improving (>75%).'}`,
        `PEF ${v} L/min (migliore personale 430) = ${pct}%. ${pct < 33 ? 'Asma a RISCHIO DI VITA (<33%).' : pct <= 50 ? 'Asma GRAVE (≤50%).' : pct <= 75 ? 'Moderata (50–75%).' : 'In miglioramento (>75%).'}`);
    },
    vbg: (S) => L(`VBG: pH 7.38, pCO₂ ${S.flags.exhausted ? '6.8 kPa (rising: worrying in asthma, needs an ABG + senior review)' : '4.6 kPa'}, HCO₃ 24, lactate ${S.v.lactate.toFixed(1)}, K⁺ ${S.medCount('salbutamol') ? '3.4 (β-agonists lower potassium)' : '3.9'}.`,
      `EGA venosa: pH 7,38, pCO₂ ${S.flags.exhausted ? '51 mmHg (in aumento: preoccupante nell\'asma, serve EGA arteriosa e rivalutazione medica)' : '35 mmHg'}, HCO₃⁻ 24, lattati ${num(S.v.lactate)}, K⁺ ${S.medCount('salbutamol') ? '3,4 (i β₂-agonisti riducono il potassio)' : '3,9'}.`),
  },
  answers: {
    q_feel: (S) => S.flags.exhausted ? L("Can't... tired...", 'Non... ce la faccio... stanca...') : L("Can't... get my breath... inhaler's... not working...", 'Non... respiro... lo spray... non funziona...'),
    q_onset: { en: 'Cold... two days... much worse... last night.', it: 'Raffreddore... da due giorni... molto peggio... da ieri sera.' },
    q_pain: { en: 'Chest feels... tight... not pain.', it: 'Il petto è... chiuso... non è dolore.' },
    q_history: { en: 'Asthma... since a kid... ICU once... when I was seventeen.', it: 'Asma... da bambina... una volta in rianimazione... a diciassette anni.' },
    q_meds: { en: 'Blue inhaler... and the brown one... I forget it... sometimes.', it: 'Lo spray blu... e quello per la prevenzione... a volte lo dimentico.' },
    q_allergy: { en: 'Aspirin... makes my asthma worse. Nothing else.', it: "L'aspirina... mi peggiora l'asma. Nient'altro." },
    id: { en: '{name}... fourteenth of March... ninety-seven.', it: '{name}... quattordici marzo... novantasette.' },
    reassure: { en: 'Okay... thank you...', it: 'Va bene... grazie...' },
  },
  meds: {
    salbutamol: {
      indicated: true,
      apply(S) {
        const n = S.medCount('salbutamol'), k = n === 1 ? 1 : 0.6;
        S.phys.addEffect({ param: 'rr', delta: -7 * k, tau: 150, hold: 900 });
        S.phys.addEffect({ param: 'pef', delta: 70 * k, tau: 180, hold: 900 });
        S.phys.addEffect({ param: 'spo2', delta: 2.5 * k, tau: 150, hold: 900 });
        S.phys.addEffect({ param: 'hr', delta: 5, tau: 120, hold: 600 });
        S.phys.scaleDrift(['spo2', 'rr', 'hr', 'pef'], n === 1 ? 0.3 : 0.05);
        S.flags.nebRunning = S.t; S.flags.exhausted = false;
        if (!S.flags.o2) S.warn(L('Nebuliser driven by air: in acute severe asthma nebulisers should be OXYGEN-driven (6 L/min or more).', "Aerosol erogato con aria: nell'asma grave con ipossiemia l'aerosol va erogato con OSSIGENO."));
        return L('Salbutamol 5 mg nebuliser running (about 10 minutes). Expect tremor and a rise in heart rate.', 'Salbutamolo 5 mg in aerosol (circa 10 minuti). Attesi tremori e aumento della frequenza cardiaca.');
      },
    },
    ipratropium: { indicated: true, apply(S) { S.phys.addEffect({ param: 'rr', delta: -2, tau: 240 }); S.phys.addEffect({ param: 'pef', delta: 25, tau: 300 }); S.phys.addEffect({ param: 'spo2', delta: 1, tau: 240 }); S.flags.nebRunning = S.t; return L('Ipratropium 500 micrograms added to the nebuliser.', "Ipratropio bromuro 500 microgrammi aggiunto all'aerosol."); } },
    prednisolone: { indicated: true, apply() { return L('Prednisolone 40 mg given orally. Steroids reduce relapse and admission; they take hours to act.', 'Prednisone 50 mg per os. I corticosteroidi sistemici riducono recidive e ricoveri; agiscono in alcune ore.'); } },
    hydrocortisone: { indicated: true, apply() { return L('Hydrocortisone given IV (alternative if unable to take oral prednisolone; 100 mg is the usual asthma dose).', 'Idrocortisone ev (alternativa se non può assumere per os).'); } },
    aspirin: { harmful: { en: 'Aspirin in a patient who reports aspirin-sensitive asthma can cause severe bronchospasm.', it: "L'aspirina in una paziente con asma sensibile all'aspirina può causare broncospasmo grave." }, apply(S) { S.phys.addEffect({ param: 'spo2', delta: -3, tau: 60 }); S.phys.addEffect({ param: 'rr', delta: 4, tau: 60 }); return null; } },
    morphine: { harmful: { en: 'Opioid sedation in acute asthma depresses respiratory drive.', it: "Gli oppioidi nell'asma acuto deprimono il drive respiratorio." }, apply(S) { S.phys.addEffect({ param: 'rr', delta: -6, tau: 60 }); S.phys.addEffect({ param: 'spo2', delta: -4, tau: 90 }); return null; } },
  },
  escalation: {
    doctor(S) {
      if (!S.obsKnown()) return { text: L('ED doctor: "What are her obs and NEWS2? I need those before I can prioritise her."', 'Medico di PS: "Quali sono i parametri e il NEWS2? Mi servono per decidere le priorità."'), quality: 'poor' };
      S.flags.prescribed = true;
      const lt = S.v.spo2 < 92 || S.flags.exhausted;
      return { text: L(`ED doctor (Dr Patel): "Thanks, I'm coming now. ${lt ? "She's got life-threatening features. Put out a 2222 call, I want an anaesthetist and an ABG. " : ''}Give O₂ to 94–98%, salbutamol 5 mg back-to-back with ipratropium 500 mcg, O₂-driven, and prednisolone 40 mg. If she doesn't improve I'll give IV magnesium 2 g."`,
        `Medico di PS (dott.ssa Ferrari): "Grazie, arrivo subito. ${lt ? "Ha segni di pericolo di vita: fai la chiamata d'emergenza, voglio l'anestesista e un'EGA arteriosa. " : ''}Ossigeno titolato a SpO₂ 93–95%, salbutamolo 5 mg ripetuto con ipratropio 500 mcg in aerosol con ossigeno, prednisone 50 mg. Se non migliora, magnesio solfato 2 g ev."`), quality: 'good' };
    },
    nic: () => ({ text: L('Nurse in charge: "OK, I\'ll get a HCA to help and keep Resus free in case she needs to move."', 'Coordinatore infermieristico: "Ok, ti mando un OSS e tengo libera la sala emergenze nel caso debba spostarla."') }),
    emergency: (S) => ({ text: S.flags.exhausted || S.v.spo2 < 92
      ? L('Resus team arrives: anaesthetist assesses the airway, ABG taken, IV magnesium started. Well escalated.', "Arriva il team d'emergenza: l'anestesista valuta le vie aeree, EGA arteriosa, avviato magnesio ev. Attivazione corretta.")
      : L('Resus team arrives: "She is acute severe, not peri-arrest yet. Appropriate to call early if you were worried; we\'ll move her to Resus."', 'Arriva il team d\'emergenza: "È un\'asma grave, non ancora in peri-arresto. Giusto chiamare presto se eri preoccupato; la spostiamo in sala emergenze."') }),
  },
  script(S) {
    if (!S.medCount('salbutamol') && S.t > 420 && !S.flags.exhausted) {
      S.flags.exhausted = true;
      S.phys.setDrift('rr', -1.4); S.phys.setDrift('spo2', -1.1); S.phys.setDrift('hr', -0.4);
      S.event(L(`${S.fname()} is tiring. Her breathing is becoming shallower and quieter.`, `${S.fname()} si sta esaurendo. Il respiro diventa più superficiale e silenzioso.`), 'warn');
    }
    if (S.flags.exhausted && S.t > 600 && !S.flags.vResp) { S.flags.vResp = true; S.flags.acvpu = 'V'; S.event(L(`${S.fname()} is now drowsy and only responds to voice.`, `${S.fname()} ora è soporosa e risponde solo alla voce.`), 'warn'); }
  },
  signs(S, v) {
    const sev = clamp01((v.rr - 16) / 16) * 0.6 + clamp01((96 - v.spo2) / 8) * 0.4;
    return {
      posture: S.flags.exhausted ? 'slumped' : sev > 0.35 ? 'tripod' : 'upright',
      distress: S.flags.exhausted ? 0.35 : clamp01(sev * 1.1), anxiety: S.flags.exhausted ? 0.1 : 0.35 + sev * 0.4, drowsy: S.flags.exhausted ? 0.6 : 0,
      cyanosis: clamp01((91 - v.spo2) / 9), pallor: 0.2 + clamp01((92 - v.spo2) / 10) * 0.4, sweat: 0.25 + sev * 0.3,
      obstructive: 1, wheeze: S.flags.exhausted ? 0.1 : clamp01(sev * 1.2), stridor: 0, tremor: S.medCount('salbutamol') ? 0.35 : 0,
    };
  },
  expected: [
    { id: 'hygiene', domain: 'Safety', weight: 3, by: 120, check: first('hygiene'), label: { en: 'Hand hygiene / PPE before patient contact', it: 'Igiene delle mani / DPI prima del contatto' }, why: { en: 'Infection prevention before touching the patient or equipment.', it: 'Prevenzione delle infezioni prima di toccare la paziente o i dispositivi.' } },
    { id: 'introduce', domain: 'Communication', weight: 3, by: 180, check: firstOf('introduce', 'id_check'), label: { en: 'Introduced self and confirmed identity', it: 'Presentazione e identificazione della paziente' }, why: { en: 'Positive patient identification and consent.', it: 'Corretta identificazione e consenso.' } },
    { id: 'abcde', domain: 'Assessment', weight: 10, by: 300, check: (S) => S.abcdeComplete(), label: { en: 'Completed A to E assessment', it: 'Valutazione ABCDE completa' }, why: { en: 'A structured ABCDE approach finds and treats the most life-threatening problems first.', it: "L'approccio ABCDE individua e tratta per primi i problemi più pericolosi." } },
    { id: 'monitor', domain: 'Assessment', weight: 6, by: 180, check: first('monitor'), label: { en: 'Continuous monitoring (SpO₂, ECG, NIBP)', it: 'Monitoraggio continuo (SpO₂, ECG, PNI)' }, why: { en: 'Acute severe asthma can deteriorate quickly. SpO₂ and HR guide treatment.', it: "L'asma grave può peggiorare rapidamente: SpO₂ e FC guidano il trattamento." } },
    { id: 'o2', domain: 'Treatment', weight: 10, critical: true, by: 240, check: firstOf('o2_nrb', 'o2_nc'), label: { en: 'Oxygen titrated to target 94–98%', it: 'Ossigeno titolato a SpO₂ 93–95%' }, why: { en: 'BTS: give controlled oxygen to maintain SpO₂ 94–98%. Hypoxia is the main killer in acute asthma.', it: "GINA: ossigenoterapia titolata per mantenere SpO₂ 93–95%. L'ipossia è la principale causa di morte nell'asma acuto." } },
    { id: 'salbutamol', domain: 'Treatment', weight: 14, critical: true, by: 360, check: first('salbutamol'), label: { en: 'Salbutamol 5 mg O₂-driven nebuliser', it: 'Salbutamolo 5 mg in aerosol con ossigeno' }, why: { en: 'High-dose inhaled β₂-agonist is first-line. Give it early and repeat (back-to-back) if severe.', it: 'Il β₂-agonista a breve durata ad alte dosi è la prima linea: precoce e ripetuto se grave.' } },
    { id: 'ipratropium', domain: 'Treatment', weight: 5, by: 600, check: first('ipratropium'), label: { en: 'Ipratropium 500 micrograms nebulised', it: 'Ipratropio 500 mcg in aerosol' }, why: { en: 'Add for acute severe or life-threatening asthma, or poor response to β₂-agonist.', it: 'Da associare nell\'asma grave o a rischio di vita, o se la risposta al β₂-agonista è scarsa.' } },
    { id: 'steroid', domain: 'Treatment', weight: 5, by: 720, check: firstOf('prednisolone', 'hydrocortisone'), label: { en: 'Steroid given (prednisolone 40–50 mg)', it: 'Corticosteroide sistemico (prednisone 50 mg)' }, why: { en: 'Steroids reduce mortality, relapse and need for β₂-agonists. Give in all acute asthma attacks.', it: 'I corticosteroidi sistemici riducono recidive e necessità di β₂-agonisti: da dare nelle riacutizzazioni moderate-gravi.' } },
    { id: 'pef', domain: 'Assessment', weight: 4, by: 420, check: first('pef'), label: { en: 'Peak flow (severity assessment)', it: 'Picco di flusso (valutazione della gravità)' }, why: { en: 'PEF as a % of best/predicted classifies severity: 33–50% is acute severe, under 33% is life-threatening.', it: 'Il PEF in % del migliore personale classifica la gravità: ≤50% grave, <33% a rischio di vita.' } },
    { id: 'news2', domain: 'Assessment', weight: 6, by: 360, check: (S) => S.newsCorrect(), label: { en: 'NEWS2 calculated correctly', it: 'NEWS2 calcolato correttamente' }, why: { en: 'NEWS2 standardises recognition of deterioration and sets the escalation response (7+ = emergency).', it: 'Il NEWS2 standardizza il riconoscimento del peggioramento e la risposta (≥7 = emergenza).' } },
    { id: 'escalate', domain: 'Escalation', weight: 10, critical: true, by: 300, check: first('call_doctor'), label: { en: 'Urgent escalation to ED doctor using SBAR', it: 'Attivazione urgente del medico con SBAR' }, why: { en: 'High NEWS2 and acute severe features need immediate senior medical review.', it: 'NEWS2 alto e segni di gravità richiedono una valutazione medica immediata.' } },
    { id: 'reassess', domain: 'Assessment', weight: 6, by: 840, check: (S) => { const t = S.first('salbutamol'); return t == null ? null : S.times('obs_set').concat(S.times('breathing'), S.times('pef')).filter((x) => x > t + 60).sort((a, b) => a - b)[0] ?? null; }, label: { en: 'Reassessed after bronchodilator', it: 'Rivalutazione dopo il broncodilatatore' }, why: { en: 'Response to treatment must be measured: repeat obs, chest assessment and PEF 15–30 min after the neb.', it: "La risposta va misurata: parametri, auscultazione e PEF a 15–30 minuti dall'aerosol." } },
    { id: 'reassure', domain: 'Communication', weight: 3, by: 900, check: first('q_reassure'), label: { en: 'Explained and reassured', it: 'Spiegazione e rassicurazione' }, why: { en: 'Anxiety worsens breathlessness. Calm, clear explanation helps.', it: "L'ansia peggiora la dispnea: una spiegazione calma e chiara aiuta." } },
  ],
  avoid: [
    { id: 'aspirin', weight: 8, label: { en: 'Gave aspirin (aspirin-sensitive asthma)', it: "Somministrata aspirina (asma sensibile all'aspirina)" } },
    { id: 'morphine', weight: 8, label: { en: 'Gave an opioid (respiratory depression)', it: 'Somministrato un oppioide (depressione respiratoria)' } },
  ],
  reflection: {
    en: ['Which features made this acute SEVERE rather than moderate asthma? Which would have made it life-threatening?', 'Why is a falling respiratory rate in a tiring asthmatic a danger sign rather than an improvement?', 'What did the patient tell you that changed which medicines were safe for her?', 'How did you structure your SBAR call, and what did you ask the doctor for?'],
    it: ['Quali segni rendevano questa riacutizzazione GRAVE e non moderata? Quali l\'avrebbero resa a rischio di vita?', 'Perché una frequenza respiratoria in calo in una paziente asmatica esausta è un segno di pericolo e non un miglioramento?', 'Che cosa ti ha detto la paziente che ha cambiato i farmaci sicuri per lei?', 'Come hai strutturato la chiamata SBAR e che cosa hai chiesto al medico?'],
  },
};

// ===========================================================================
const sepsis = {
  id: 'sepsis', minutes: 14,
  title: { en: 'Sepsis: community-acquired pneumonia', it: 'Sepsi: polmonite acquisita in comunità' },
  difficulty: { en: 'Advanced', it: 'Avanzato' }, level: 3,
  avatars: [
    { id: 'Male_Adult_03', name: { en: 'Arthur Pennington', it: 'Giuseppe Bianchi' } },
    { id: 'Male_Adult_14', name: { en: 'Kenneth Walsh', it: 'Franco Moretti' } },
  ],
  voice: { gender: 'male', rate: 0.85, pitch: 0.85 },
  patient: { age: 76, sex: { en: 'Male', it: 'M' }, dob: '02/09/1950', hospNo: 'RX2210948', weight: 78, complaint: { en: 'Cough, fever, new confusion', it: 'Tosse, febbre, confusione di nuova insorgenza' } },
  objectives: {
    en: ['Recognise red-flag sepsis in an older adult with new confusion', 'Deliver the Sepsis Six within the first hour (O₂, cultures, antibiotics, fluids, lactate, urine output)', 'Identify allergy risks before giving antibiotics', 'Escalate a NEWS2 of 7+ as an emergency'],
    it: ['Riconoscere la sepsi in un anziano con confusione di nuova insorgenza', 'Avviare il bundle della prima ora (Surviving Sepsis Campaign): lattati, emocolture, antibiotico, fluidi', 'Verificare le allergie prima dell\'antibiotico', 'Attivare la risposta d\'emergenza per NEWS2 ≥7'],
  },
  handover: {
    from: { en: 'Paramedic crew', it: 'Equipaggio del 118' },
    S: { en: '{name}, 76, three days of productive cough and fever; today his daughter found him confused and off his legs.', it: '{name}, 76 anni, da tre giorni tosse produttiva e febbre; oggi la figlia l\'ha trovato confuso e incapace di stare in piedi. Codice di triage 2 (arancione).' },
    B: { en: 'Type 2 diabetes and hypertension. Lives alone and is normally independent. Ex-smoker.', it: 'Diabete tipo 2 e ipertensione. Vive da solo, normalmente autonomo. Ex fumatore.' },
    A: { en: "En route: RR 24, SpO₂ 92% on air, HR 110, BP 98/56, T 38.7 °C, BM 11. He's confused about where he is.", it: 'Durante il trasporto: FR 24, SpO₂ 92% in aria, FC 110, PA 98/56, TC 38,7 °C, glicemia 200 mg/dL. Disorientato.' },
    R: { en: "He screens positive for sepsis. He's been allocated to you in Majors 7.", it: 'Screening sepsi positivo. È stato assegnato a te nel box 7.' },
  },
  baseline: { hr: 112, sbp: 96, dbp: 54, rr: 24, spo2: 92.5, temp: 38.7, glucose: 11.2, pef: 300, pain: 3, lactate: 4.1, st: 0 },
  drift: { sbp: -1.1, hr: 0.8, spo2: -0.18, rr: 0.3, lactate: 0.06, temp: 0.02 },
  acvpu: 'C',
  o2: { nc: 3, nrb: 5.5 },
  ecg: { rhythm: { en: 'Sinus tachycardia ~110 bpm. No acute ischaemic changes.', it: 'Tachicardia sinusale ~110 bpm. Nessuna alterazione ischemica acuta.' } },
  findings: {
    look: { en: 'Older man, flushed face but cool hands. Shivering intermittently (rigors). Coughing up green sputum. Muddled and keeps asking for his daughter.', it: 'Anziano, volto arrossato ma mani fredde. Brividi intermittenti. Tosse con espettorato verde. Confuso, chiede continuamente della figlia.' },
    airway: { en: 'Airway patent. He talks in full sentences but they are muddled. No stridor.', it: 'Vie aeree pervie. Parla in frasi complete ma confuse. Nessuno stridore.' },
    breathing: (S) => L(`RR ${S.r('rr')}/min. Coarse crackles and bronchial breathing at the right base, dull to percussion there. SpO₂ ${S.r('spo2')}%${o2s(S)}.`, `FR ${S.r('rr')}/min. Crepitii grossolani e soffio bronchiale alla base destra, ottusità alla percussione. SpO₂ ${S.r('spo2')}%${o2s(S)}.`),
    circulation: (S) => L(`HR ${S.r('hr')} regular, thready. BP ${S.r('sbp')}/${S.r('dbp')} (usually 140s systolic, he says). CRT 4 s. Cool, mottled knees. Dry mucous membranes. Daughter says he hasn't passed urine since this morning.`,
      `FC ${S.r('hr')} ritmica, polso debole. PA ${S.r('sbp')}/${S.r('dbp')} (abitualmente sistolica 140, riferisce). Refill 4 s. Ginocchia fredde e marezzate. Mucose secche. La figlia riferisce che non urina da stamattina.`),
    disability: (S) => L(`NEW confusion (C on ACVPU), disorientated to place and time. PERL. BM ${glucose(S.v.glucose)}.`, `Confusione di NUOVA insorgenza (C all'ACVPU), disorientato nel tempo e nello spazio. Pupille isocoriche reagenti. Glicemia ${glucose(S.v.glucose)}.`),
    exposure: (S) => L(`T ${num(S.v.temp)} °C. No rash, no non-blanching spots. Sacrum intact. No other obvious source (abdomen soft, no urinary symptoms reported).`, `TC ${num(S.v.temp)} °C. Nessun rash né petecchie. Sacro integro. Nessun'altra fonte evidente (addome trattabile, nessun sintomo urinario riferito).`),
    pef: { en: 'Not indicated here. The patient is too confused to perform it reliably.', it: 'Non indicato: il paziente è troppo confuso per eseguirlo in modo affidabile.' },
    vbg: (S) => L(`VBG: pH 7.31, pCO₂ 4.4 kPa, HCO₃ 18, LACTATE ${S.v.lactate.toFixed(1)} mmol/L${S.v.lactate >= 4 ? ' (≥4: septic shock risk, needs critical care referral)' : ''}, glucose ${glucose(S.v.glucose)}, K⁺ 4.8, creatinine pending.`,
      `EGA venosa: pH 7,31, pCO₂ 33 mmHg, HCO₃⁻ 18, LATTATI ${num(S.v.lactate)} mmol/L${S.v.lactate >= 4 ? ' (≥4: alto rischio di shock settico, coinvolgere il rianimatore)' : ''}, glicemia ${glucose(S.v.glucose)}, K⁺ 4,8, creatinina in corso.`),
  },
  answers: {
    q_feel: { en: "I'm... I don't know. Where's my daughter? Is this... the hospital?", it: "Io... non lo so. Dov'è mia figlia? È... l'ospedale?" },
    q_onset: { en: "This cough... few days, I think. I can't remember.", it: 'Questa tosse... da qualche giorno, credo. Non mi ricordo.' },
    q_pain: { en: 'My chest hurts on the right when I cough. Like a knife.', it: 'Mi fa male il petto a destra quando tossisco. Come una coltellata.' },
    q_history: { en: 'Sugar diabetes... and blood pressure. I used to smoke.', it: 'Il diabete... e la pressione. Una volta fumavo.' },
    q_meds: { en: 'Metformin... and the ramipril. My daughter does them.', it: 'La metformina... e il ramipril. Me li prepara mia figlia.' },
    q_allergy: { en: 'Penicillin. I came out in a rash all over.', it: 'La penicillina. Mi sono riempito di bolle dappertutto.' },
    id: { en: '{name}. Second of September... nineteen fifty.', it: '{name}. Due settembre... millenovecentocinquanta.' },
    reassure: { en: 'Thank you, nurse.', it: 'Grazie, grazie mille.' },
  },
  meds: {
    antibiotics: {
      indicated: true,
      apply(S) {
        S.phys.scaleDrift(['sbp', 'hr', 'lactate', 'spo2', 'temp'], 0.35);
        const ok = S.flags.allergyKnown;
        if (!ok) S.warn(L('Antibiotics given without confirming allergy status. The patient is PENICILLIN-ALLERGIC. Always check allergies before administering.', 'Antibiotico somministrato senza verificare le allergie. Il paziente è ALLERGICO ALLA PENICILLINA. Verifica sempre le allergie prima della somministrazione.'));
        if (!S.first('cultures')) S.warn(L('Blood cultures were not taken before antibiotics. Take them first, but never delay antibiotics for them.', "Emocolture non prelevate prima dell'antibiotico: vanno fatte prima, ma senza mai ritardare l'antibiotico."));
        return ok ? L('IV antibiotics given per the hospital CAP policy (non-penicillin regimen, as prescribed for penicillin allergy).', 'Antibiotico ev somministrato secondo il protocollo aziendale per la polmonite (schema senza penicilline, come prescritto per l\'allergia).') : L('IV antibiotics given.', 'Antibiotico ev somministrato.');
      },
    },
    paracetamol: { indicated: true, apply(S) { S.phys.addEffect({ param: 'temp', delta: -0.9, tau: 900 }); S.phys.addEffect({ param: 'hr', delta: -3, tau: 600 }); return L('Paracetamol 1 g given for fever and comfort.', 'Paracetamolo 1 g per la febbre e il comfort.'); } },
    gtn: { harmful: { en: 'GTN in a hypotensive septic patient worsens hypotension.', it: 'La nitroglicerina in un paziente settico ipoteso peggiora l\'ipotensione.' }, apply(S) { S.phys.addEffect({ param: 'sbp', delta: -15, tau: 60, hold: 300 }); return null; } },
    morphine: { harmful: { en: 'Opioid in a confused, hypotensive patient risks hypotension and respiratory depression.', it: 'Un oppioide in un paziente confuso e ipoteso rischia ipotensione e depressione respiratoria.' }, apply(S) { S.phys.addEffect({ param: 'sbp', delta: -6, tau: 90 }); S.phys.addEffect({ param: 'rr', delta: -3, tau: 90 }); return null; } },
  },
  fluids(S) {
    const n = S.count('fluids'), k = n <= 2 ? 1 : 0.5;
    S.phys.addEffect({ param: 'sbp', delta: 13 * k, tau: 420, hold: 1200 });
    S.phys.addEffect({ param: 'hr', delta: -7 * k, tau: 420, hold: 1200 });
    S.phys.addEffect({ param: 'lactate', delta: -0.7 * k, tau: 600 });
    return L(`Bolus ${n}: 500 mL Hartmann's running over 15 min. Reassess BP, HR, CRT, lactate and lung bases after each bolus.`, `Bolo ${n}: 500 mL di Ringer lattato in 15 minuti. Rivaluta PA, FC, refill, lattati e basi polmonari dopo ogni bolo (SSC: 30 mL/kg nelle prime 3 ore se ipotensione o lattati ≥4).`);
  },
  escalation: {
    doctor(S) {
      if (!S.obsKnown()) return { text: L('ED doctor: "What\'s his NEWS2 and obs? Is he septic?"', 'Medico di PS: "Quanto fa il NEWS2? Che parametri ha? È settico?"'), quality: 'poor' };
      S.flags.prescribed = true;
      const icu = S.v.lactate >= 4 || S.v.sbp < 90;
      return { text: L(`ED registrar (Dr Okoye): "Red-flag sepsis, likely right lower lobe pneumonia. Start the Sepsis Six now: cultures, then IV antibiotics. He's penicillin-allergic, so I've prescribed clarithromycin plus levofloxacin per policy. 500 mL Hartmann's stat, repeat lactate, catheter for hourly urine output. ${icu ? "Lactate's high and he's hypotensive, so I'm referring to critical care outreach now." : "I'll review him after the first bolus."}"`,
        `Medico di PS (dott. Esposito): "Sepsi, probabile polmonite basale destra. Avvia il bundle della prima ora: lattati, emocolture e poi antibiotico ev. È allergico alla penicillina: ho prescritto claritromicina più levofloxacina secondo protocollo. Ringer lattato 500 mL subito, ripeti i lattati, catetere vescicale per la diuresi oraria. ${icu ? 'Lattati alti e ipoteso: chiamo subito il rianimatore.' : 'Lo rivaluto dopo il primo bolo.'}"`), quality: 'good' };
    },
    nic: () => ({ text: L('Nurse in charge: "Thanks. Sepsis Six within the hour. I\'ll send a HCA to help with cultures and the catheter."', 'Coordinatore infermieristico: "Grazie. Bundle sepsi entro la prima ora: ti mando un OSS per emocolture e catetere."') }),
    emergency: (S) => ({ text: S.v.sbp < 85
      ? L('Medical emergency team attends: fluid resuscitation continued, critical care admitting.', "Arriva il team d'emergenza: prosegue la rianimazione volemica, ricovero in terapia intensiva.")
      : L('Medical emergency team attends: agrees high-risk sepsis and asks critical care outreach to review. Appropriate escalation for NEWS2 7+.', "Arriva il team d'emergenza: conferma la sepsi ad alto rischio e chiede la valutazione del rianimatore. Attivazione appropriata per NEWS2 ≥7.") }),
  },
  script(S) {
    if (S.t > 60 && !S.flags.cough1) { S.flags.cough1 = true; S.cough(3); }
    if (S.t > 300 && !S.flags.cough2) { S.flags.cough2 = true; S.cough(2); }
  },
  signs(S, v) {
    return {
      posture: 'slumped', distress: clamp01((v.rr - 18) / 16) * 0.6, anxiety: 0.25, drowsy: S.acvpu() === 'A' ? 0.15 : 0.45,
      cyanosis: clamp01((90 - v.spo2) / 9), pallor: 0.3 + clamp01((100 - v.sbp) / 30) * 0.4, flush: v.temp > 38 ? 0.25 : 0,
      sweat: v.temp > 38.3 ? 0.4 : 0.15, mottle: clamp01((100 - v.sbp) / 25), rigor: v.temp > 38.3 ? 0.9 : 0, obstructive: 0, wheeze: 0, crackles: 1,
    };
  },
  expected: [
    { id: 'hygiene', domain: 'Safety', weight: 3, by: 120, check: first('hygiene'), label: { en: 'Hand hygiene / PPE (infection risk)', it: 'Igiene delle mani / DPI (rischio infettivo)' }, why: { en: 'Infection prevention before contact, especially with a productive cough.', it: 'Prevenzione delle infezioni prima del contatto, specie con tosse produttiva.' } },
    { id: 'introduce', domain: 'Communication', weight: 3, by: 180, check: firstOf('introduce', 'id_check'), label: { en: 'Introduced self, confirmed identity', it: 'Presentazione e identificazione del paziente' }, why: { en: 'Positive identification. A confused patient needs ID band confirmation.', it: 'Identificazione corretta: con un paziente confuso serve il braccialetto identificativo.' } },
    { id: 'allergy', domain: 'Safety', weight: 8, critical: true, by: 9999, check: (S) => { const a = S.allergyTime(); const ab = S.first('antibiotics'); return a != null && (ab == null || a < ab) ? a : null; }, label: { en: 'Allergy status established before antibiotics', it: 'Allergie verificate prima dell\'antibiotico' }, why: { en: 'The patient is penicillin-allergic. Unchecked allergy status is a never-miss medication safety step.', it: 'Il paziente è allergico alla penicillina: la verifica delle allergie è un passaggio di sicurezza irrinunciabile.' } },
    { id: 'abcde', domain: 'Assessment', weight: 8, by: 300, check: (S) => S.abcdeComplete(), label: { en: 'Completed A to E assessment', it: 'Valutazione ABCDE completa' }, why: { en: 'Systematic assessment identifies the source (chest) and severity (hypotension, confusion, mottling).', it: 'La valutazione sistematica identifica la fonte (polmone) e la gravità (ipotensione, confusione, marezzature).' } },
    { id: 'news2', domain: 'Assessment', weight: 6, by: 300, check: (S) => S.newsCorrect(), label: { en: 'NEWS2 calculated correctly', it: 'NEWS2 calcolato correttamente' }, why: { en: 'NEWS2 7+ in suspected infection triggers an emergency response and the sepsis pathway.', it: 'Un NEWS2 ≥7 con sospetta infezione attiva la risposta d\'emergenza e il percorso sepsi.' } },
    { id: 'escalate', domain: 'Escalation', weight: 10, critical: true, by: 300, check: firstOf('call_doctor', 'call_2222'), label: { en: 'Escalated urgently (doctor / emergency call)', it: 'Attivazione urgente (medico / chiamata d\'emergenza)' }, why: { en: 'Red-flag sepsis needs immediate senior review (NICE NG51).', it: 'La sepsi ad alto rischio richiede una valutazione medica immediata.' } },
    { id: 'o2', domain: 'Treatment', weight: 6, by: 300, check: firstOf('o2_nc', 'o2_nrb'), label: { en: 'Sepsis Six 1: O₂ to target 94–98%', it: 'Ossigeno per SpO₂ 94–98%' }, why: { en: 'Correct hypoxaemia. No COPD diagnosis, so the target is 94–98%.', it: "Correggere l'ipossiemia; senza BPCO nota il target è 94–98%." } },
    { id: 'cultures', domain: 'Treatment', weight: 8, critical: true, by: 600, check: (S) => { const c = S.first('cultures'), a = S.first('antibiotics'); return c != null && (a == null || c < a) ? c : null; }, label: { en: 'Sepsis Six 2: blood cultures (before antibiotics)', it: 'Emocolture (prima dell\'antibiotico)' }, why: { en: 'Take cultures before antibiotics where possible, but never delay antibiotics.', it: 'Prelevare le emocolture prima dell\'antibiotico quando possibile, senza mai ritardarlo.' } },
    { id: 'antibiotics', domain: 'Treatment', weight: 14, critical: true, by: 720, check: first('antibiotics'), label: { en: 'Sepsis Six 3: IV antibiotics', it: 'Antibiotico ev entro la prima ora' }, why: { en: 'Every hour of delay in septic shock increases mortality. Aim within 1 hour of recognition.', it: 'Nello shock settico ogni ora di ritardo dell\'antibiotico aumenta la mortalità (SSC: entro 1 ora).' } },
    { id: 'fluids', domain: 'Treatment', weight: 10, critical: true, by: 600, check: first('fluids'), label: { en: 'Sepsis Six 4: IV fluid bolus', it: 'Bolo di cristalloidi ev' }, why: { en: 'Hypotension/lactate ≥2 needs a crystalloid bolus (500 mL over <15 min), then reassessment.', it: 'Ipotensione o lattati ≥4: cristalloidi (SSC 30 mL/kg in 3 ore), con rivalutazione dopo ogni bolo.' } },
    { id: 'lactate', domain: 'Assessment', weight: 6, by: 600, check: first('vbg'), label: { en: 'Sepsis Six 5: lactate measured', it: 'Lattati misurati' }, why: { en: 'Lactate ≥4 mmol/L indicates high risk and needs critical care referral.', it: 'Lattati ≥4 mmol/L indicano alto rischio e necessità di coinvolgere la terapia intensiva.' } },
    { id: 'uo', domain: 'Treatment', weight: 5, by: 840, check: first('fluid_balance'), label: { en: 'Sepsis Six 6: urine output monitoring', it: 'Monitoraggio della diuresi' }, why: { en: 'Urine output (target ≥0.5 mL/kg/h) is a key marker of perfusion and AKI.', it: 'La diuresi (obiettivo ≥0,5 mL/kg/h) è un indicatore chiave di perfusione e danno renale acuto.' } },
    { id: 'monitor', domain: 'Assessment', weight: 4, by: 240, check: first('monitor'), label: { en: 'Continuous monitoring', it: 'Monitoraggio continuo' }, why: { en: 'NEWS2 7+ requires continuous monitoring.', it: 'Un NEWS2 ≥7 richiede monitoraggio continuo.' } },
  ],
  avoid: [
    { id: 'gtn', weight: 8, label: { en: 'Gave GTN to a hypotensive patient', it: 'Nitroglicerina a paziente ipoteso' } },
    { id: 'morphine', weight: 5, label: { en: 'Gave opioid to a confused, hypotensive patient', it: 'Oppioide a paziente confuso e ipoteso' } },
  ],
  reflection: {
    en: ['Which findings made this RED-FLAG sepsis (NICE high-risk criteria)?', 'Why is new confusion in an older adult so important, and how did it change his NEWS2?', 'How did you balance "cultures before antibiotics" against "antibiotics within the hour"?', 'What would make you escalate to critical care after the first fluid bolus?'],
    it: ['Quali segni indicavano una sepsi ad alto rischio?', 'Perché la confusione di nuova insorgenza in un anziano è così importante, e come ha modificato il NEWS2?', 'Come hai bilanciato "emocolture prima dell\'antibiotico" con "antibiotico entro un\'ora"?', 'Che cosa ti farebbe coinvolgere il rianimatore dopo il primo bolo?'],
  },
};

// ===========================================================================
// Cuneo MVP: one adult man with a severe heart attack (anterior STEMI), followed through
// his whole journey in a Pronto Soccorso in Cuneo: face-to-face handover from the triage
// nurse at the bedside, assessment, 12-lead ECG, recognition and cath-lab activation,
// first treatment, and the nurse's own structured handover to the cath lab team.
// Italian practice (ESC 2023 ACS guidance, Italian 5-code triage) in both languages.
const stemi = {
  id: 'stemi', minutes: 15,
  undress: true,     // the nurse asks him to undress before electrodes and pads go on
  onUndress(S) { S.say(L("Of course... could you help me with the sleeves? It hurts to lift my arm.", "Certo... mi aiuta con le maniche? Mi fa male alzare il braccio.")); },
  startPosition: 'sit',   // instructor can change it (config.json scenarios.stemi.startPosition or ?pos=semi|flat)
  title: { en: 'Heart attack: triage to cath lab', it: 'Infarto: dal triage all\'emodinamica' },
  difficulty: { en: 'Intermediate', it: 'Intermedio' }, level: 2,
  setting: { en: 'Pronto Soccorso, Cuneo · Box 7', it: 'Pronto Soccorso, Cuneo · Box 7' },
  avatars: [
    { id: 'Male_Adult_03', name: { en: 'Roberto Colombo', it: 'Roberto Colombo' } },
    { id: 'Male_Adult_14', name: { en: 'Giorgio Bertola', it: 'Giorgio Bertola' } },
  ],
  voice: { gender: 'male', rate: 0.92, pitch: 0.92 },
  patient: { age: 58, sex: { en: 'Male', it: 'M' }, dob: '21/06/1968', hospNo: 'PS 26/048213', weight: 92, complaint: { en: 'Crushing central chest pain', it: 'Dolore toracico oppressivo' } },
  objectives: {
    en: ['Take a face-to-face handover from triage actively: ask, clarify, read back', 'Record a 12-lead ECG within 10 minutes of arrival and recognise an anterior STEMI', 'Escalate at once so the cath lab is activated; give aspirin and nitrate safely (oxygen only if SpO₂ < 90%)', 'Hand the patient over to the cath lab team with a complete, structured SBAR'],
    it: ['Ricevere la consegna dal triage in modo attivo: domandare, chiarire, ripetere', 'Eseguire l\'ECG a 12 derivazioni entro 10 minuti dall\'arrivo e riconoscere uno STEMI anteriore', 'Attivare subito il medico e l\'emodinamica; ASA e nitrato in sicurezza (ossigeno solo se SpO₂ < 90%)', 'Consegnare il paziente all\'équipe di emodinamica con un SBAR completo e strutturato'],
  },
  // The triage nurse stands at the bedside and gives this handover aloud.
  colleague: {
    avatar: 'Female_Adult_17', scrubs: '#3f74ad',
    name: { en: 'Giulia', it: 'Giulia' }, role: { en: 'Triage nurse', it: 'Infermiera di triage' },
    voice: { gender: 'female', rate: 1.02, pitch: 1.08 },
    badge: { en: ['GIULIA', 'Triage nurse · ED'], it: ['GIULIA', 'Infermiera · PS'] },
    sheet: { en: ['TRIAGE SHEET', 'CODE 2 · ORANGE', 'COLOMBO Roberto, 58 M', 'Chest pain since 09:40', 'BP 160/94  HR 96  SpO2 97%', 'RR 20  Pain 8/10', 'ECG: not done', 'Allergies: denies'],
      it: ['SCHEDA DI TRIAGE', 'CODICE 2 · ARANCIONE', 'COLOMBO Roberto, 58 M', 'Dolore toracico dalle 09:40', 'PA 160/94  FC 96  SpO2 97%', 'FR 20  NRS 8/10', 'ECG: non eseguito', 'Allergie: nega'] },
    leave: { en: "Okay, he's all yours. I'm back at triage if you need me.", it: 'Ok, te lo affido. Se hai bisogno sono al triage.' },
    questions: [
      { id: 'c_onset', q: { en: 'When exactly did the pain start?', it: 'A che ora è iniziato il dolore?' }, a: { en: 'At twenty to ten, carrying the shopping up the stairs. So about fifty minutes ago, and it hasn\'t let up at all.', it: 'Alle dieci meno venti, mentre portava la spesa su per le scale. Quindi circa cinquanta minuti fa, e non è mai passato.' } },
      { id: 'c_given', q: { en: 'Has he had anything yet?', it: 'Ha già fatto qualche farmaco?' }, a: { en: 'Nothing. No aspirin, no GTN. I wanted the ECG first, but triage is full.', it: 'Niente. Né aspirina né nitrato. Volevo fare prima l\'ECG, ma il triage è pieno.' } },
      { id: 'c_allergy', q: { en: 'Any allergies?', it: 'Allergie?' }, a: { en: 'He told me none. Check his wristband with him, though.', it: 'Mi ha detto di no. Però ricontrolla il braccialetto con lui.' } },
      { id: 'c_family', q: { en: 'Is anyone with him?', it: 'C\'è qualcuno con lui?' }, a: { en: 'His wife Anna drove him in. She\'s in the waiting room, very worried. He keeps asking if he\'s going to die.', it: 'L\'ha accompagnato la moglie, Anna. È in sala d\'attesa, molto preoccupata. Lui continua a chiedere se sta morendo.' } },
      { id: 'c_readback', q: { en: 'Read back: Roberto, 58, chest pain for 50 minutes, code 2, no ECG, no medicines. ECG now.', it: 'Ripeto: Roberto, 58 anni, dolore da 50 minuti, codice 2, niente ECG né farmaci. ECG subito.' }, a: { en: 'Exactly. Thanks.', it: 'Esatto. Grazie.' } },
    ],
  },
  // The cath lab nurse who walks in to take the patient, and listens to the learner's handover.
  receiver: {
    avatar: 'Male_Adult_12', scrubs: '#3d8a6b',
    name: { en: 'Marco', it: 'Marco' }, role: { en: 'Cath lab nurse', it: 'Infermiere di emodinamica' },
    voice: { gender: 'male', rate: 1.0, pitch: 0.95 },
    badge: { en: ['MARCO', 'Cath lab nurse'], it: ['MARCO', 'Inf. emodinamica'] },
    greet: { en: "Hi, we're from the cath lab. Can you hand Roberto over to us?", it: "Ciao, siamo dell'emodinamica. Ci passi le consegne su Roberto?" },
  },
  handover: {
    from: { en: 'Giulia, triage nurse (at the bedside)', it: 'Giulia, infermiera di triage (al letto)' },
    S: { en: "Hi. This is {name}, 58. He's had crushing central chest pain since twenty to ten, about fifty minutes. His wife drove him in five minutes ago, and I've given him code 2, orange.", it: 'Ciao. Lui è {name}, 58 anni. Ha un dolore toracico oppressivo dalle dieci meno venti, circa cinquanta minuti. L\'ha accompagnato la moglie cinque minuti fa, gli ho dato codice 2, arancione.' },
    B: { en: 'He smokes twenty a day, with high blood pressure and cholesterol. His father had a heart attack at fifty-five.', it: 'Fuma un pacchetto al giorno, è iperteso e ha il colesterolo alto. Il padre ha avuto un infarto a cinquantacinque anni.' },
    A: { en: "He's grey and sweaty, pain eight out of ten into the left arm and jaw. Heart rate 96, BP 160 over 94, sats 97% on air. No ECG yet, and no medicines.", it: 'È grigio e sudato, dolore otto su dieci che va al braccio sinistro e alla mandibola. Frequenza 96, pressione 160 su 94, saturazione 97% in aria. Niente ECG e nessun farmaco.' },
    R: { en: 'He needs a 12-lead ECG right now. He\'s yours in Box 7.', it: 'Gli serve subito un ECG a 12 derivazioni. Te lo lascio nel box 7.' },
  },
  // Stages shown in the debrief "Journey" tab (times come from the session record).
  journey: [
    { id: 'arrival', label: { en: 'Arrival + triage handover', it: 'Arrivo + consegna dal triage' }, at: () => 0 },
    { id: 'intro', label: { en: 'First contact', it: 'Primo contatto' }, at: (S) => S.first('introduce') ?? S.first('id_check') },
    { id: 'ecg', label: { en: '12-lead ECG', it: 'ECG 12 derivazioni' }, at: (S) => S.flags.ecg12 ?? null, target: 300 },
    { id: 'cathlab', label: { en: 'Cath lab activated', it: 'Emodinamica attivata' }, at: (S) => S.flags.ppciAt ?? null, target: 420 },
    { id: 'aspirin', label: { en: 'Aspirin given', it: 'ASA somministrato' }, at: (S) => S.first('aspirin') },
    { id: 'team', label: { en: 'Cath lab team at the bedside', it: 'Équipe di emodinamica al letto' }, at: (S) => S.flags.cathTeam ?? null },
    { id: 'handover', label: { en: 'Handover + departure', it: 'Consegna + partenza' }, at: (S) => S.flags.departed ?? null },
  ],
  baseline: { hr: 98, sbp: 158, dbp: 94, rr: 20, spo2: 97, temp: 36.8, glucose: 7.1, pef: 450, pain: 8, lactate: 1.8, st: 2.5 },
  drift: { pain: 0.08, hr: 0.6, sbp: 0.4 },
  o2: { nc: 1.5, nrb: 2 },
  ecg: {
    rhythm: { en: 'Sinus rhythm ~100 bpm with occasional ventricular ectopics.', it: 'Ritmo sinusale ~100 bpm con occasionali extrasistoli ventricolari.' },
    stemi: 'anterior',
    interp: { en: 'ST elevation 3–4 mm in V1–V4 with reciprocal ST depression in II, III and aVF: ANTERIOR STEMI (likely LAD occlusion).', it: 'Sopraslivellamento ST 3–4 mm in V1–V4 con sottoslivellamento speculare in II, III e aVF: STEMI ANTERIORE (probabile occlusione della discendente anteriore).' },
  },
  findings: {
    look: { en: 'Grey, clammy and sweating, beads of sweat on his forehead. Right fist pressed to his sternum (Levine sign). Swallowing, nauseated. Frightened but alert. Every so often a wave of pain makes him hold his breath and screw up his eyes.', it: 'Grigio, sudato, cute fredda, gocce di sudore sulla fronte. Pugno destro premuto sullo sterno (segno di Levine). Deglutisce spesso, nauseato. Spaventato ma vigile. A ondate il dolore gli fa trattenere il respiro e chiudere gli occhi.' },
    airway: { en: 'Airway patent: talking in full sentences.', it: 'Vie aeree pervie: parla in frasi complete.' },
    breathing: (S) => L(`RR ${S.r('rr')}/min. Chest clear, equal air entry. No crackles. SpO₂ ${S.r('spo2')}%${o2s(S)}.`, `FR ${S.r('rr')}/min. Torace libero, murmure vescicolare simmetrico. Nessun crepitio. SpO₂ ${S.r('spo2')}%${o2s(S)}.`),
    circulation: (S) => L(`HR ${S.r('hr')}, occasional irregular beats. BP ${S.r('sbp')}/${S.r('dbp')}. CRT 3 s, cool and sweaty. Heart sounds normal, no murmur. JVP not raised.`, `FC ${S.r('hr')}, con occasionali battiti irregolari. PA ${S.r('sbp')}/${S.r('dbp')}. Refill 3 s, cute fredda e sudata. Toni cardiaci normali, nessun soffio. Turgore giugulare assente.`),
    disability: (S) => L(`Alert. PERL. BM ${glucose(S.v.glucose)}. Pain score ${Math.round(S.v.pain)}/10.`, `Vigile. Pupille isocoriche reagenti. Glicemia ${glucose(S.v.glucose)}. Dolore NRS ${Math.round(S.v.pain)}/10.`),
    exposure: (S) => L(`T ${num(S.v.temp)} °C. No rash. Calves soft. No signs of aortic dissection (equal arm BPs, no tearing back pain).`, `TC ${num(S.v.temp)} °C. Nessun rash. Polpacci morbidi. Nessun segno di dissezione aortica (PA simmetrica alle braccia, nessun dolore lacerante al dorso).`),
    pef: { en: 'Peak flow is not relevant to chest pain assessment.', it: 'Il picco di flusso non è rilevante nella valutazione del dolore toracico.' },
    vbg: () => L('VBG: pH 7.39, lactate 1.8, K⁺ 4.1, glucose 7.1. Troponin sent (lab).', 'EGA venosa: pH 7,39, lattati 1,8, K⁺ 4,1, glicemia 128 mg/dL. Troponina inviata al laboratorio.'),
  },
  answers: {
    q_feel: { en: "It's like an elephant's sitting on my chest. I feel sick... and I'm soaking wet.", it: 'È come se avessi un elefante sul petto. Ho la nausea... e sono tutto bagnato.' },
    q_onset: { en: 'Twenty to ten. I was carrying the shopping up the stairs.', it: 'Alle dieci meno venti. Stavo portando la spesa su per le scale.' },
    q_pain: { en: "Right in the middle, heavy and crushing. It's going into my left arm and my jaw. Nine out of ten. Nothing makes it better.", it: 'Proprio al centro, pesante, opprimente. Mi va al braccio sinistro e alla mandibola. Nove su dieci. Niente lo fa passare.' },
    q_history: { en: 'Blood pressure and cholesterol. I smoke about twenty a day. My dad had a heart attack at fifty-five.', it: 'Pressione alta e colesterolo. Fumo circa un pacchetto al giorno. Mio padre ha avuto un infarto a cinquantacinque anni.' },
    q_meds: { en: "Amlodipine and a statin. No, nothing like Viagra, if that's what you're asking.", it: 'Amlodipina e una statina. No, niente Viagra, se è questo che mi chiede.' },
    q_allergy: { en: 'None that I know of.', it: 'Nessuna, che io sappia.' },
    id: { en: '{name}, twenty-first of June, sixty-eight.', it: '{name}, ventuno giugno sessantotto.' },
    reassure: { en: "Thanks... Is my wife here? I'm scared it's my heart.", it: 'Grazie... Mia moglie è qui? Ho paura che sia il cuore.' },
  },
  meds: {
    aspirin: { indicated: true, apply(S) { S.phys.scaleDrift(['pain', 'hr'], 0.6); return L('Aspirin 300 mg chewed. Antiplatelet loading reduces mortality in ACS.', 'Acido acetilsalicilico 300 mg per os, masticato (ESC: 150–300 mg). L\'antiaggregazione riduce la mortalità nella SCA.'); } },
    gtn: {
      indicated: true,
      apply(S) {
        if (S.v.sbp < 90) S.warn(L('GTN given with SBP < 90 mmHg: contraindicated.', 'Nitroglicerina con PAS < 90 mmHg: controindicata.'));
        const before = S.r('sbp');
        S.phys.addEffect({ param: 'sbp', delta: -16, tau: 60, hold: 240, decay: 300 });
        S.phys.addEffect({ param: 'pain', delta: -2, tau: 90, hold: 300, decay: 300 });
        S.phys.addEffect({ param: 'hr', delta: 4, tau: 60, hold: 240 });
        return L(`GTN 400 micrograms sublingual given (SBP before ${before}). He reports a mild headache.`, `Nitroglicerina 0,4 mg sublinguale (PAS prima ${before}). Riferisce una lieve cefalea.`);
      },
    },
    morphine: { indicated: true, apply(S) { S.phys.addEffect({ param: 'pain', delta: -4, tau: 120, hold: 900 }); S.phys.addEffect({ param: 'rr', delta: -2, tau: 120 }); S.phys.addEffect({ param: 'sbp', delta: -6, tau: 120 }); S.phys.addEffect({ param: 'hr', delta: -5, tau: 180 }); return L('Morphine titrated IV with an antiemetic: pain easing. Monitor RR and sedation.', 'Morfina ev titolata con antiemetico: il dolore si riduce. Monitorare FR e sedazione.'); } },
  },
  escalation: {
    doctor(S) {
      if (!S.first('ecg12')) return { text: L('ED doctor (Dr Romano): "Chest pain? Get me a 12-lead ECG now, and show it to me as soon as it\'s done."', 'Medico di PS (dott. Romano): "Dolore toracico? Fammi subito un ECG a 12 derivazioni e mostramelo appena è pronto."'), quality: 'partial' };
      S.flags.prescribed = true;
      if (!S.flags.ppci) { S.flags.ppci = true; S.flags.ppciAt = S.t; }
      return { text: L('ED doctor (Dr Romano): "That\'s an anterior STEMI. I\'m activating the cath lab for primary PCI now: the team will come down for him. Aspirin 300 mg if not given; I\'m giving ticagrelor and heparin. Pads on, keep him monitored, IV access, and get him ready to go."', 'Medico di PS (dott. Romano): "È uno STEMI anteriore. Attivo subito l\'emodinamica per la PCI primaria: scendono a prenderlo. ASA 300 mg se non già dato; somministro ticagrelor ed eparina. Metti le piastre, monitoraggio continuo, accesso venoso e preparalo alla partenza."'), quality: 'good' };
    },
    nic: () => ({ text: L('Nurse coordinator: "STEMI? I\'ll bring the transport monitor and let his wife know where he\'s going."', 'Coordinatore infermieristico: "STEMI? Porto il monitor da trasporto e avviso la moglie di dove lo portiamo."') }),
    emergency: (S) => { if (S.first('ecg12') && !S.flags.ppci) { S.flags.ppci = true; S.flags.ppciAt = S.t; } return { text: L('Emergency team attends: STEMI confirmed, pads on, cath lab activated. Appropriate, but the key step is showing the ECG to the ED doctor straight away.', "Arriva il team d'emergenza: STEMI confermato, piastre applicate, emodinamica attivata. Corretto, ma il passaggio chiave è mostrare subito l'ECG al medico.") }; },
  },
  // The nurse's handover to the cath lab team: which facts were passed on.
  cathHandover(S) {
    const f = S.flags, last = S.obsRecords[S.obsRecords.length - 1];
    const has = {
      onset: f.asked.q_onset != null || f.colleagueAsked?.c_onset != null,
      ecg: f.ecg12 != null,
      aspirin: S.first('aspirin') != null,
      allergy: !!f.allergyKnown,
      obs: !!last || f.monitor,
      access: !!f.iv,
      pads: !!f.pads,
    };
    const parts = [];
    parts.push(L(`Situation: ${S.pname()}, 58, anterior STEMI${has.onset ? ', pain since 09:40' : ''}.`, `Situazione: ${S.pname()}, 58 anni, STEMI anteriore${has.onset ? ', dolore dalle 09:40' : ''}.`));
    parts.push(L(`Background: ${f.asked.q_history != null ? 'smoker, hypertension, high cholesterol, father MI at 55. ' : ''}${has.allergy ? 'No known allergies.' : ''}`, `Background: ${f.asked.q_history != null ? 'fumatore, iperteso, ipercolesterolemia, padre con infarto a 55 anni. ' : ''}${has.allergy ? 'Nessuna allergia nota.' : ''}`));
    const given = ['aspirin', 'gtn', 'morphine'].filter((m) => S.first(m) != null).map((m) => L({ aspirin: 'aspirin 300 mg', gtn: 'GTN', morphine: 'morphine' }[m], { aspirin: 'ASA 300 mg', gtn: 'nitroglicerina', morphine: 'morfina' }[m]));
    parts.push(L(`Assessment: ${has.ecg ? `ECG at ${fmtT(f.ecg12)}. ` : ''}${last ? `BP ${last.sbp}/${last.dbp}, HR ${last.hr}, SpO₂ ${last.spo2}%. ` : f.monitor ? `HR ${S.r('hr')}, SpO₂ ${S.r('spo2')}%. ` : ''}${f.nsvt ? 'One run of NSVT. ' : ''}Given: ${given.length ? given.join(', ') : 'nothing'}${has.access ? '; IV in' : ''}${has.pads ? '; pads on' : ''}.`,
      `Valutazione: ${has.ecg ? `ECG alle ${fmtT(f.ecg12)}. ` : ''}${last ? `PA ${last.sbp}/${last.dbp}, FC ${last.hr}, SpO₂ ${last.spo2}%. ` : f.monitor ? `FC ${S.r('hr')}, SpO₂ ${S.r('spo2')}%. ` : ''}${f.nsvt ? 'Un episodio di TV non sostenuta. ' : ''}Somministrati: ${given.length ? given.join(', ') : 'nessun farmaco'}${has.access ? '; accesso venoso' : ''}${has.pads ? '; piastre applicate' : ''}.`));
    parts.push(L(`Recommendation: ready for primary PCI.${f.colleagueAsked?.c_family != null ? ' His wife Anna is in the waiting room.' : ''}`, `Richiesta: pronto per la PCI primaria.${f.colleagueAsked?.c_family != null ? ' La moglie Anna è in sala d\'attesa.' : ''}`));
    const missing = [];
    if (!has.onset) missing.push(L('What time did the pain start?', 'A che ora è iniziato il dolore?'));
    if (!has.allergy) missing.push(L('Any allergies? We\'re about to give contrast.', 'Allergie? Stiamo per usare il mezzo di contrasto.'));
    if (!has.aspirin) missing.push(L('Has he had aspirin?', 'Ha fatto l\'ASA?'));
    if (!has.access) missing.push(L('No IV access yet? We need one now.', 'Non ha ancora un accesso venoso? Ci serve subito.'));
    if (!has.pads) missing.push(L('Pads on for the transfer, please.', 'Mettiamo le piastre per il trasferimento.'));
    const quality = missing.length === 0 ? 'good' : missing.length <= 2 ? 'partial' : 'poor';
    const reply = quality === 'good'
      ? L('Cath lab nurse (Marco): "Clear and complete, thanks. We\'ll take him from here."', 'Infermiere di emodinamica (Marco): "Chiaro e completo, grazie. Da qui lo prendiamo noi."')
      : L(`Cath lab nurse (Marco): "Thanks. ${missing.join(' ')}"`, `Infermiere di emodinamica (Marco): "Grazie. ${missing.join(' ')}"`);
    return { text: parts.join(' '), reply, quality, missing: missing.length };
  },
  // What moving the backrest does to him (by the nurse, or by himself).
  onPosition(S, pos, by) {
    const f = S.flags;
    if (by !== 'nurse') return null;
    if (pos === 'flat' && f.faintUntil > S.t) {
      f.faintUntil = S.t + 6; f.laidFlatWhenFaint = S.t;
      S.phys.addEffect({ param: 'sbp', delta: 14, tau: 25, hold: 120, decay: 200 });
      return L(`Backrest down: ${S.fname()} is lying flat. Colour returns to his face and he opens his eyes: "That's better..."`, `Schienale abbassato: ${S.fname()} è supino. Riprende colore e riapre gli occhi: "Va meglio..."`);
    }
    if (pos === 'flat') { f.flatSince = S.t; return L(`Backrest down: ${S.fname()} is lying flat. He looks uneasy: "I feel worse lying down... I feel sick."`, `Schienale abbassato: ${S.fname()} è supino. È a disagio: "Sdraiato sto peggio... ho la nausea."`); }
    f.flatSince = null;
    if (pos === 'semi') return L(`Backrest at 45°: ${S.fname()} settles back a little: "That's a bit easier."`, `Schienale a 45°: ${S.fname()} si appoggia un po': "Così va un po' meglio."`);
    return L(`Backrest up: ${S.fname()} is sitting up.`, `Schienale alzato: ${S.fname()} è seduto.`);
  },
  script(S) {
    const f = S.flags;
    // a wave of nausea: he leans forward with his hand to his mouth
    if (S.t > 30 && !f.nausea) { f.nausea = true; f.nauseaUntil = S.t + 9; S.say(L('I think I might be sick...', 'Mi sa che vomito...')); }
    if (S.t > 30 && f.flatSince != null && S.t > f.flatSince + 45 && !f.flatComplaint && !(f.faintUntil > S.t)) {
      f.flatComplaint = true; f.nauseaUntil = S.t + 6;
      S.say(L('Can I sit up a bit? Lying flat makes me feel sick.', 'Posso tirarmi su un po\'? Sdraiato mi viene da vomitare.'));
    }
    if (S.t > 480 && !f.ppci && !f.nsvt) {
      f.nsvt = true; f.ectopy = 0.35;
      // he goes faint: blood pressure falls, he sags back (lying flat helps)
      f.faintUntil = S.t + (S.position === 'flat' ? 12 : 45);
      S.phys.addEffect({ param: 'sbp', delta: -30, tau: 15, hold: 50, decay: 150 });
      S.phys.addEffect({ param: 'hr', delta: 14, tau: 10, hold: 40, decay: 120 });
      S.event(L(`Monitor: run of non-sustained VT (6 beats), then back to sinus with frequent ectopics. ${S.fname()} goes grey, says he's going to faint and sags back.${S.position === 'flat' ? '' : ' (Lying him flat will help.)'}`, `Monitor: tachicardia ventricolare non sostenuta (6 battiti), poi ritmo sinusale con frequenti extrasistoli. ${S.fname()} diventa grigio, dice che sta per svenire e si accascia.${S.position === 'flat' ? '' : ' (Metterlo supino lo aiuterà.)'}`), 'warn');
    }
    // the cath lab team comes down about 4 minutes (simulated) after activation
    if (S.flags.ppciAt != null && S.flags.cathTeam == null && S.t > S.flags.ppciAt + 240) {
      S.flags.cathTeam = S.t;
      S.event(L('The cath lab team is here: nurse Marco and Dr Rinaldi (interventional cardiologist), with a transport monitor. They are waiting for your handover: point at Marco to give it.', "È arrivata l'équipe di emodinamica: l'infermiere Marco e il dott. Rinaldi (emodinamista), con il monitor da trasporto. Aspettano la tua consegna: punta Marco per dargliela."), 'event');
      // Marco walks in and greets the nurse (the app speaks the greeting when he reaches the bedside)
      S._push('staff', `${tx(stemi.receiver.name)}: "${tx(stemi.receiver.greet)}"`);
      S.cue('receiverArrives');
    }
    if (S.flags.cathTeam != null && S.flags.departed == null && S.opts.coach && !S.hinted.cathHandover && S.t > S.flags.cathTeam + 90) {
      S.hinted.cathHandover = true;
      S._push('coach', L('Coach: hand over to the cath lab team now (SBAR: onset time, ECG, medicines given, allergies, last obs). Every minute counts.', "Coach: fai subito la consegna all'emodinamica (SBAR: ora d'inizio, ECG, farmaci dati, allergie, ultimi parametri). Ogni minuto conta."));
    }
    if (S.flags.departed != null && S.t > S.flags.departed + 8) S.end('transfer');
  },
  signs(S, v) {
    const f = S.flags, faint = f.faintUntil > S.t, sick = f.nauseaUntil > S.t;
    // posture follows his condition: sick (leaning forward), faint (sagging back), fist on the
    // sternum while the pain is bad, relaxed once it eases
    const posture = faint ? 'faint' : sick ? 'nauseous' : v.pain >= 4 ? 'chest' : 'relaxed';
    return { posture, pain: clamp01(v.pain / 9), painWaves: faint ? 0 : clamp01((v.pain - 3) / 6), nausea: sick ? 1 : f.ppci ? 0.3 : 0.6, distress: 0.15, anxiety: faint ? 0.2 : 0.5, drowsy: faint ? 0.55 : 0, cyanosis: 0, pallor: faint ? 0.95 : 0.75, sweat: 0.9, obstructive: 0, wheeze: 0, ectopy: f.ectopy || 0.08 };
  },
  expected: [
    { id: 'handover_in', domain: 'Communication', weight: 4, by: 9999, check: (S) => (S.flags.colleagueQs ? 0 : null), label: { en: 'Took the triage handover actively (asked, clarified or read back)', it: 'Consegna dal triage ricevuta in modo attivo (domande, chiarimenti, ripetizione)' }, why: { en: 'Handovers are where information gets lost. Asking about onset time, medicines given and allergies, and reading back, closes the gaps before the triage nurse leaves.', it: "Nelle consegne si perdono informazioni. Chiedere ora d'inizio, farmaci già dati e allergie, e ripetere, chiude le lacune prima che l'infermiera di triage se ne vada." } },
    { id: 'hygiene', domain: 'Safety', weight: 3, by: 120, check: first('hygiene'), label: { en: 'Hand hygiene / PPE', it: 'Igiene delle mani / DPI' }, why: { en: 'Infection prevention.', it: 'Prevenzione delle infezioni.' } },
    { id: 'introduce', domain: 'Communication', weight: 3, by: 180, check: firstOf('introduce', 'id_check'), label: { en: 'Introduced self, confirmed identity', it: 'Presentazione e identificazione del paziente' }, why: { en: 'Positive identification.', it: 'Identificazione corretta.' } },
    { id: 'ecg', domain: 'Assessment', weight: 16, critical: true, by: 300, check: first('ecg12'), label: { en: '12-lead ECG within 10 minutes of arrival', it: 'ECG a 12 derivazioni entro 10 minuti dall\'arrivo' }, why: { en: 'ESC: record and interpret a 12-lead ECG within 10 minutes of first contact. He arrived 5 minutes before the handover, so you had 5 minutes left.', it: 'ESC: ECG a 12 derivazioni registrato e interpretato entro 10 minuti dal primo contatto. Era arrivato 5 minuti prima della consegna: ne restavano 5.' } },
    { id: 'escalate', domain: 'Escalation', weight: 14, critical: true, by: 420, check: (S) => after('call_doctor', 'ecg12')(S) ?? after('call_2222', 'ecg12')(S), label: { en: 'ECG shown / STEMI escalated: cath lab activated', it: 'ECG mostrato al medico / STEMI attivato: emodinamica' }, why: { en: 'STEMI is time-critical ("time is muscle"). Immediate senior review activates primary PCI.', it: 'Lo STEMI è tempo-dipendente: la valutazione immediata attiva la PCI primaria.' } },
    { id: 'aspirin', domain: 'Treatment', weight: 10, critical: true, by: 480, check: first('aspirin'), label: { en: 'Aspirin 300 mg given', it: 'Acido acetilsalicilico somministrato' }, why: { en: 'Loading dose of aspirin unless contraindicated (check allergy and bleeding risk).', it: 'Dose di carico di ASA salvo controindicazioni (allergia, rischio emorragico).' } },
    { id: 'allergy', domain: 'Safety', weight: 5, by: 9999, check: (S) => { const a = S.allergyTime(); const m = S.firstMedTime(); return a != null && (m == null || a < m) ? a : null; }, label: { en: 'Allergies checked with the patient before medicines', it: 'Allergie verificate con il paziente prima dei farmaci' }, why: { en: 'Medication safety: the triage note says "denies", but confirm with the patient and the wristband yourself.', it: 'Sicurezza: la scheda di triage dice "nega", ma va verificato con il paziente e il braccialetto.' } },
    { id: 'monitor', domain: 'Assessment', weight: 6, by: 180, check: first('monitor'), label: { en: 'Continuous cardiac monitoring', it: 'Monitoraggio ECG continuo' }, why: { en: 'Arrhythmia (VF/VT) risk is highest in the first hours of STEMI.', it: 'Il rischio di aritmie (FV/TV) è massimo nelle prime ore dello STEMI.' } },
    { id: 'iv', domain: 'Treatment', weight: 6, by: 480, check: first('iv'), label: { en: 'IV access + bloods incl. troponin', it: 'Accesso venoso + prelievi con troponina' }, why: { en: 'Needed for analgesia, antithrombotics (heparin) and baseline troponin; the cath lab needs it on arrival.', it: 'Serve per analgesia, antitrombotici (eparina) e troponina basale; in emodinamica serve all\'arrivo.' } },
    { id: 'pads', domain: 'Safety', weight: 5, by: 720, check: first('pads'), label: { en: 'Defibrillator pads applied before transfer', it: 'Piastre del defibrillatore applicate prima del trasferimento' }, why: { en: 'High arrhythmia risk. Pads are best placed before transfer to the cath lab.', it: 'Alto rischio di aritmie: meglio applicarle prima del trasferimento.' } },
    { id: 'gtn', domain: 'Treatment', weight: 4, by: 600, check: first('gtn'), label: { en: 'GTN for ongoing pain (SBP > 90)', it: 'Nitrato per il dolore persistente (PAS > 90)' }, why: { en: 'Sublingual nitrate relieves ischaemic pain. Check BP and PDE-5 inhibitor use first.', it: 'Il nitrato sublinguale allevia il dolore ischemico: verifica prima PA e uso di inibitori PDE-5.' } },
    { id: 'pain', domain: 'Assessment', weight: 3, by: 600, check: (S) => S.times('q_pain')[0] ?? null, label: { en: 'Pain assessed and reassessed', it: 'Dolore valutato e rivalutato' }, why: { en: 'Pain score guides analgesia and shows ongoing ischaemia.', it: 'Il punteggio del dolore guida l\'analgesia e indica ischemia in corso.' } },
    { id: 'position', domain: 'Safety', weight: 4, by: 9999, check: (S) => (S.flags.nsvt ? S.flags.laidFlatWhenFaint ?? null : (S.positions.find((p) => p.by === 'nurse' && p.pos === 'semi') || {}).t ?? null), label: { en: 'Positioned for comfort and safety (semi-reclined; flat when he felt faint)', it: 'Posizionato per comfort e sicurezza (semiseduto; supino quando si sentiva svenire)' }, why: { en: 'Semi-reclined eases pain and nausea and keeps the airway safe if he vomits. If he becomes faint or hypotensive, lie him flat at once.', it: "La posizione semiseduta allevia dolore e nausea e protegge le vie aeree in caso di vomito. Se diventa ipoteso o sta per svenire, mettilo subito supino." } },
    { id: 'cath_handover', domain: 'Communication', weight: 10, critical: true, by: 9999, check: (S) => S.first('handover_cath'), label: { en: 'Handed over to the cath lab team (SBAR)', it: "Consegna all'équipe di emodinamica (SBAR)" }, why: { en: 'The patient leaves only when the receiving team has the full picture. A delayed or incomplete handover delays reperfusion.', it: "Il paziente parte solo quando l'équipe ricevente ha il quadro completo. Una consegna lenta o incompleta ritarda la riperfusione." } },
    { id: 'cath_handover_q', domain: 'Communication', weight: 6, by: 9999, check: (S) => (S.flags.cathHandoverQuality === 'good' ? S.first('handover_cath') : null), label: { en: 'Handover complete: onset time, ECG, medicines, allergies, access, pads', it: "Consegna completa: ora d'inizio, ECG, farmaci, allergie, accesso, piastre" }, why: { en: 'The cath lab team needs the time of onset, the ECG, antithrombotics given, allergies (contrast), IV access and pads, without having to ask.', it: "L'emodinamica deve sapere ora d'inizio, ECG, antitrombotici dati, allergie (mezzo di contrasto), accesso venoso e piastre, senza doverli chiedere." } },
  ],
  avoid: [
    { id: 'o2', weight: 4, check: (S) => S.flags.o2Unneeded, label: { en: 'Gave oxygen with SpO₂ ≥ 90% (not indicated, ESC)', it: 'Ossigeno con SpO₂ ≥ 90% (non indicato, ESC)' } },
  ],
  reflection: {
    en: ['What did you ask Giulia before she went back to triage? What would you have missed if you had not asked?', 'How long after arrival did you record the ECG? What delayed it, if anything?', 'What checks did you make before giving GTN?', 'Listen back to your handover to the cath lab: what did Marco have to ask you for?'],
    it: ["Che cosa hai chiesto a Giulia prima che tornasse al triage? Che cosa ti sarebbe sfuggito senza domandare?", "Dopo quanto tempo dall'arrivo hai eseguito l'ECG? Che cosa lo ha ritardato?", 'Quali controlli hai fatto prima di somministrare la nitroglicerina?', "Ripensa alla tua consegna all'emodinamica: che cosa ha dovuto chiederti Marco?"],
  },
};

// ===========================================================================
const anaphylaxis = {
  id: 'anaphylaxis', minutes: 10,
  title: { en: 'Anaphylaxis', it: 'Anafilassi' },
  difficulty: { en: 'Advanced', it: 'Avanzato' }, level: 3,
  avatars: [
    { id: 'Female_Adult_17', name: { en: 'Sophie Clarke', it: 'Chiara Ferri' } },
    { id: 'Female_Adult_13', name: { en: 'Hannah Price', it: 'Elena Galli' } },
  ],
  voice: { gender: 'female', rate: 1.0, pitch: 1.0 },
  patient: { age: 31, sex: { en: 'Female', it: 'F' }, dob: '08/11/1994', hospNo: 'RX7120544', weight: 60, complaint: { en: 'Allergic reaction: lip swelling, rash, breathless', it: 'Reazione allergica: edema delle labbra, orticaria, dispnea' } },
  objectives: {
    en: ['Recognise anaphylaxis: sudden airway/breathing/circulation problems with skin changes', 'Call for help early and give IM adrenaline without delay', 'Know the place of oxygen, fluids, repeat adrenaline, antihistamines and steroids (RCUK 2021)', 'Monitor for deterioration and refractory anaphylaxis'],
    it: ['Riconoscere l\'anafilassi: problemi improvvisi di vie aeree, respiro o circolo con alterazioni cutanee', 'Chiedere aiuto precocemente e somministrare adrenalina IM senza ritardo', 'Conoscere il ruolo di ossigeno, fluidi, adrenalina ripetuta, antistaminici e corticosteroidi (ERC/EAACI)', 'Monitorare il peggioramento e l\'anafilassi refrattaria'],
  },
  handover: {
    from: { en: 'Reception / triage', it: 'Accettazione / triage' },
    S: { en: '{name}, 31, came in with a friend 10 minutes ago. Itchy rash and swollen lips after a Thai meal 20 minutes ago.', it: '{name}, 31 anni, arrivata con un\'amica 10 minuti fa: prurito diffuso e labbra gonfie dopo un pasto thailandese di 20 minuti fa. Codice di triage 1 (rosso).' },
    B: { en: 'Peanut allergy since childhood, mild asthma. She does not have her adrenaline auto-injector with her.', it: 'Allergia alle arachidi dall\'infanzia, asma lieve. Non ha con sé l\'autoiniettore di adrenalina.' },
    A: { en: 'She says her throat feels tight and her voice is hoarse. Not yet triaged properly: the triage nurse took her straight through.', it: 'Riferisce costrizione alla gola e voce rauca. Il triagista l\'ha fatta entrare subito.' },
    R: { en: 'Please see her immediately in Majors 7.', it: 'Valutala immediatamente nel box 7.' },
  },
  baseline: { hr: 132, sbp: 86, dbp: 48, rr: 26, spo2: 93, temp: 37.0, glucose: 5.8, pef: 280, pain: 2, lactate: 2.6, st: 0 },
  drift: { sbp: -2.4, spo2: -0.8, rr: 0.6, hr: 1.4 },
  o2: { nc: 2, nrb: 5 },
  ecg: { rhythm: { en: 'Sinus tachycardia ~130 bpm. No ST changes.', it: 'Tachicardia sinusale ~130 bpm. Nessuna alterazione del tratto ST.' } },
  findings: {
    look: (S) => L(`Flushed, with widespread urticarial rash. Lips and tongue swollen. ${S.flags.stridor ? 'Audible STRIDOR. ' : ''}Very anxious: "something terrible is happening". Scratching at her neck.`, `Arrossata, con orticaria diffusa. Labbra e lingua edematose. ${S.flags.stridor ? 'STRIDORE udibile. ' : ''}Molto ansiosa: "sta succedendo qualcosa di terribile". Si gratta il collo.`),
    airway: (S) => S.flags.stridor && !S.adrenalineGiven() ? L('AIRWAY AT RISK: inspiratory stridor, hoarse voice, swollen tongue and lips.', 'VIE AEREE A RISCHIO: stridore inspiratorio, voce rauca, lingua e labbra edematose.') : L('Hoarse voice, swollen lips. Airway patent at present, but watch for stridor.', 'Voce rauca, labbra edematose. Vie aeree al momento pervie, attenzione allo stridore.'),
    breathing: (S) => L(`RR ${S.r('rr')}/min. Bilateral expiratory wheeze. SpO₂ ${S.r('spo2')}%${o2s(S)}.`, `FR ${S.r('rr')}/min. Sibili espiratori bilaterali. SpO₂ ${S.r('spo2')}%${o2s(S)}.`),
    circulation: (S) => L(`HR ${S.r('hr')}, weak. BP ${S.r('sbp')}/${S.r('dbp')}. CRT 3 s. Feels dizzy when she sits up straight.`, `FC ${S.r('hr')}, polso debole. PA ${S.r('sbp')}/${S.r('dbp')}. Refill 3 s. Ha le vertigini quando si mette dritta.`),
    disability: (S) => L(`${AV(S)}. PERL. BM ${glucose(S.v.glucose)}.`, `${AV(S)}. Pupille isocoriche reagenti. Glicemia ${glucose(S.v.glucose)}.`),
    exposure: (S) => L(`T ${num(S.v.temp)} °C. Widespread raised urticaria (hives) on trunk, neck and arms. Flushed. No obvious injection site or sting.`, `TC ${num(S.v.temp)} °C. Orticaria diffusa (pomfi) su tronco, collo e braccia. Eritema. Nessuna puntura d'insetto né sede di iniezione.`),
    pef: { en: 'Peak flow is not appropriate here: treat the airway and breathing first.', it: 'Il picco di flusso non è appropriato: tratta prima vie aeree e respiro.' },
    vbg: () => L('VBG: pH 7.33, lactate 2.6, K⁺ 3.8. (Mast cell tryptase is a separate sample, not part of the gas.)', "EGA venosa: pH 7,33, lattati 2,6, K⁺ 3,8. (La triptasi è un prelievo separato, non fa parte dell'EGA.)"),
  },
  answers: {
    q_feel: (S) => S.adrenalineGiven() ? L("It's a bit easier... my throat's less tight...", 'Va un po\' meglio... la gola è meno chiusa...') : L("My throat... it's closing... I feel like I'm going to die...", 'La gola... si sta chiudendo... ho paura di morire...'),
    q_onset: { en: 'Twenty minutes ago... after a curry... there must have been peanuts in it.', it: "Venti minuti fa... dopo un curry... dentro c'erano le arachidi." },
    q_pain: { en: "My throat is tight... and I'm itching all over.", it: 'Ho la gola chiusa... e mi prude tutto.' },
    q_history: { en: 'Peanut allergy... since I was little... and mild asthma.', it: 'Allergia alle arachidi... da piccola... e asma lieve.' },
    q_meds: { en: "Just my blue inhaler... I didn't bring my EpiPen...", it: 'Solo lo spray al bisogno... non ho portato la penna di adrenalina...' },
    q_allergy: { en: 'Peanuts! Only peanuts.', it: 'Arachidi! Solo arachidi.' },
    id: { en: '{name}... eighth of November... ninety-four.', it: '{name}... otto novembre... novantaquattro.' },
    reassure: { en: "Okay... please don't leave me...", it: 'Va bene... per favore non mi lasci sola...' },
  },
  meds: {
    adrenaline: {
      indicated: true,
      apply(S) {
        const n = S.medCount('adrenaline'), k = n === 1 ? 1 : 0.8;
        S.phys.addEffect({ param: 'sbp', delta: 34 * k, tau: 70, hold: n === 1 ? 240 : 1800, decay: 360 });
        S.phys.addEffect({ param: 'spo2', delta: 4.5 * k, tau: 80, hold: n === 1 ? 300 : 1800, decay: 360 });
        S.phys.addEffect({ param: 'rr', delta: -7 * k, tau: 80, hold: n === 1 ? 300 : 1800, decay: 360 });
        S.phys.addEffect({ param: 'hr', delta: -10 * k, tau: 120, hold: n === 1 ? 300 : 1800, decay: 360 });
        S.phys.scaleDrift(['sbp', 'spo2', 'rr', 'hr'], n === 1 ? 0.25 : 0);
        S.flags.stridor = false;
        if (n === 2 && S.t - S.medTimes('adrenaline')[0] < 280) S.warn(L('Repeat IM adrenaline is given after 5 minutes if there is no improvement.', "La dose ripetuta di adrenalina IM va data dopo 5 minuti se non c'è miglioramento."));
        return n === 1
          ? L('Adrenaline 500 micrograms IM into the anterolateral thigh. Note the time: repeat after 5 minutes if no improvement.', "Adrenalina 0,5 mg IM nella coscia anterolaterale. Annota l'orario: ripeti dopo 5 minuti se non migliora.")
          : L('Second dose of IM adrenaline given. If still no better: refractory anaphylaxis, needs critical care for an adrenaline infusion.', "Seconda dose di adrenalina IM. Se ancora non migliora: anafilassi refrattaria, serve la terapia intensiva per l'infusione di adrenalina.");
      },
    },
    chlorphenamine: { indicated: false, apply(S) { if (!S.adrenalineGiven()) S.warn(L('Antihistamine given before adrenaline. Antihistamines do not treat airway, breathing or circulation problems and must not delay IM adrenaline.', "Antistaminico prima dell'adrenalina: gli antistaminici non trattano i problemi di vie aeree, respiro o circolo e non devono ritardare l'adrenalina IM.")); return L('Chlorphenamine given IV. RCUK 2021: no longer part of the initial emergency treatment of anaphylaxis.', "Clorfenamina ev. Le linee guida attuali non la includono nel trattamento d'emergenza iniziale dell'anafilassi."); } },
    cetirizine: { indicated: true, apply(S) { if (!S.adrenalineGiven()) S.warn(L('Oral antihistamine given before adrenaline. It treats skin symptoms only, after stabilisation.', "Antistaminico orale prima dell'adrenalina: tratta solo i sintomi cutanei, dopo la stabilizzazione.")); return L('Cetirizine 10 mg orally for skin symptoms, after initial stabilisation.', 'Cetirizina 10 mg per os per i sintomi cutanei, dopo la stabilizzazione.'); } },
    hydrocortisone: { indicated: false, apply(S) { if (!S.adrenalineGiven()) S.warn(L('Steroid given before adrenaline. Routine steroids are not advised (RCUK 2021) and must never delay adrenaline.', "Corticosteroide prima dell'adrenalina: non è raccomandato di routine e non deve mai ritardare l'adrenalina.")); return L('Hydrocortisone given IV. RCUK 2021: corticosteroids are no longer routinely recommended.', 'Idrocortisone ev. I corticosteroidi non sono più raccomandati di routine.'); } },
    salbutamol: { indicated: true, apply(S) { S.phys.addEffect({ param: 'rr', delta: -2, tau: 120 }); S.phys.addEffect({ param: 'spo2', delta: 1, tau: 120 }); S.flags.nebRunning = S.t; if (!S.adrenalineGiven()) S.warn(L('Bronchodilator before adrenaline: wheeze in anaphylaxis needs IM adrenaline first.', "Broncodilatatore prima dell'adrenalina: i sibili nell'anafilassi richiedono prima l'adrenalina IM.")); return L('Salbutamol nebuliser for persistent bronchospasm.', 'Salbutamolo in aerosol per il broncospasmo persistente.'); } },
  },
  fluids(S) {
    S.phys.addEffect({ param: 'sbp', delta: 10, tau: 300, hold: 1200 });
    S.phys.addEffect({ param: 'hr', delta: -5, tau: 300 });
    return L('500 mL crystalloid bolus running. RCUK: give a fluid bolus for anaphylactic shock (adults 500–1000 mL).', 'Bolo di cristalloidi 500 mL in corso. Nello shock anafilattico va somministrato un bolo di fluidi (adulti 500–1000 mL).');
  },
  escalation: {
    doctor(S) { S.flags.prescribed = true; return { text: L(`ED doctor: "${S.adrenalineGiven() ? 'Good, adrenaline given.' : "Give IM adrenaline 500 mcg NOW, don't wait for me."} Put out a 2222 call, I want an anaesthetist for her airway. High-flow oxygen, IV access, 500 mL fluid bolus. Repeat adrenaline in 5 minutes if no improvement."`, `Medico di PS: "${S.adrenalineGiven() ? 'Bene, adrenalina già fatta.' : 'Fai SUBITO adrenalina 0,5 mg IM, non aspettare me.'} Fai la chiamata d'emergenza, voglio l'anestesista per le vie aeree. Ossigeno ad alti flussi, accesso venoso, bolo da 500 mL. Ripeti l'adrenalina tra 5 minuti se non migliora."`), quality: S.first('call_2222') ? 'good' : 'partial' }; },
    nic: () => ({ text: L('Nurse in charge: "I\'ll bring the anaphylaxis box and the airway trolley. Have you given adrenaline?"', 'Coordinatore infermieristico: "Porto il kit anafilassi e il carrello per le vie aeree. Hai già fatto l\'adrenalina?"') }),
    emergency: (S) => ({ text: L(`Resus/medical emergency team attends with an anaesthetist${S.adrenalineGiven() ? '. Adrenaline already given: well done. They review the airway and plan observation for biphasic reaction.' : ' and gives IM adrenaline immediately. You should have given it: it can be given before the team arrives.'}`,
      `Arriva il team d'emergenza con l'anestesista${S.adrenalineGiven() ? ". Adrenalina già somministrata: ottimo. Valutano le vie aeree e pianificano l'osservazione per la reazione bifasica." : " e somministra subito l'adrenalina IM. Avresti dovuto farla tu: si può dare prima dell'arrivo del team."}`) }),
  },
  script(S) {
    if (!S.adrenalineGiven() && S.t > 150 && !S.flags.stridor) { S.flags.stridor = true; S.event(L(`${S.fname()} now has audible inspiratory STRIDOR.`, `${S.fname()} ora ha uno STRIDORE inspiratorio udibile.`), 'warn'); }
    if (!S.adrenalineGiven() && S.t > 420 && !S.flags.vResp) { S.flags.vResp = true; S.flags.acvpu = 'V'; S.event(L(`${S.fname()} is becoming drowsy. Peri-arrest.`, `${S.fname()} sta diventando soporosa. Peri-arresto.`), 'warn'); }
    if (S.medCount('adrenaline') === 1 && S.t - S.medTimes('adrenaline')[0] > 330 && !S.flags.wearOff) {
      S.flags.wearOff = true; S.phys.setDrift('sbp', -1.2); S.phys.setDrift('spo2', -0.3);
      S.event(L(`${S.fname()}'s symptoms are returning: wheeze is worse and BP is drifting down.`, `I sintomi di ${S.fname()} stanno tornando: sibili in aumento e pressione in calo.`), 'warn');
    }
  },
  signs(S, v) {
    const better = S.adrenalineGiven() ? Math.min(1, (S.t - S.medTimes('adrenaline')[0]) / 180) : 0;
    return {
      posture: 'anxious', distress: clamp01((v.rr - 16) / 14) * 0.8, anxiety: 0.9 - better * 0.4, drowsy: S.acvpu() === 'A' ? 0 : 0.6,
      flush: 0.75 - better * 0.45, hives: 0.95 - better * 0.4, cyanosis: clamp01((91 - v.spo2) / 9), pallor: clamp01((90 - v.sbp) / 30) * 0.4,
      sweat: 0.3, obstructive: 0.6, wheeze: 0.6 - better * 0.4, stridor: S.flags.stridor ? 1 : 0, tremor: S.adrenalineGiven() ? 0.3 : 0,
    };
  },
  expected: [
    { id: 'hygiene', domain: 'Safety', weight: 2, by: 120, check: first('hygiene'), label: { en: 'Hand hygiene / PPE', it: 'Igiene delle mani / DPI' }, why: { en: 'Infection prevention, done quickly in an emergency.', it: 'Prevenzione delle infezioni, rapidamente in emergenza.' } },
    { id: 'help', domain: 'Escalation', weight: 14, critical: true, by: 150, check: first('call_2222'), label: { en: 'Called for help early (2222 / resus team)', it: "Richiesta d'aiuto precoce (chiamata d'emergenza)" }, why: { en: 'RCUK: call for help immediately. Anaphylaxis can progress to airway obstruction and cardiac arrest within minutes.', it: "Chiamare subito aiuto: l'anafilassi può evolvere in ostruzione delle vie aeree e arresto cardiaco in pochi minuti." } },
    { id: 'adrenaline', domain: 'Treatment', weight: 20, critical: true, by: 180, check: first('adrenaline'), label: { en: 'IM adrenaline 500 micrograms', it: 'Adrenalina 0,5 mg IM' }, why: { en: 'IM adrenaline is the first-line, life-saving treatment. Give it as soon as anaphylaxis is suspected.', it: "L'adrenalina IM è il trattamento salvavita di prima linea: va data appena si sospetta l'anafilassi." } },
    { id: 'abcde', domain: 'Assessment', weight: 8, by: 300, check: (S) => S.abcdeComplete(), label: { en: 'ABCDE assessment (airway first)', it: 'Valutazione ABCDE (prima le vie aeree)' }, why: { en: 'Recognise airway (stridor/hoarseness), breathing (wheeze/hypoxia) and circulation (shock) problems.', it: 'Riconoscere i problemi di vie aeree (stridore, raucedine), respiro (sibili, ipossia) e circolo (shock).' } },
    { id: 'o2', domain: 'Treatment', weight: 8, by: 240, check: first('o2_nrb'), label: { en: 'High-flow oxygen', it: 'Ossigeno ad alti flussi' }, why: { en: 'Give high-flow O₂ (15 L/min reservoir mask) initially in anaphylaxis.', it: 'Ossigeno ad alti flussi (15 L/min con maschera con reservoir) all\'inizio dell\'anafilassi.' } },
    { id: 'iv', domain: 'Treatment', weight: 5, by: 360, check: first('iv'), label: { en: 'IV access', it: 'Accesso venoso' }, why: { en: 'For fluids and further treatment. Do not delay adrenaline for it.', it: "Per fluidi e trattamenti successivi: non deve ritardare l'adrenalina." } },
    { id: 'fluids', domain: 'Treatment', weight: 8, by: 480, check: first('fluids'), label: { en: 'IV fluid bolus for hypotension', it: "Bolo di fluidi ev per l'ipotensione" }, why: { en: 'Anaphylactic shock causes major fluid shifts. Give a crystalloid bolus.', it: 'Lo shock anafilattico provoca grandi spostamenti di liquidi: bolo di cristalloidi.' } },
    { id: 'repeat', domain: 'Treatment', weight: 8, by: 9999, check: (S) => { const t = S.medTimes('adrenaline'); return t.length >= 2 && t[1] - t[0] >= 270 ? t[1] : (S.flags.wearOff ? null : (t.length ? t[0] : null)); }, label: { en: 'Repeat adrenaline after 5 min if not improving', it: 'Adrenalina ripetuta dopo 5 minuti se non migliora' }, why: { en: 'RCUK: repeat IM adrenaline after 5 minutes if there is no improvement in A, B or C.', it: "Ripetere l'adrenalina IM dopo 5 minuti se non c'è miglioramento di A, B o C." } },
    { id: 'monitor', domain: 'Assessment', weight: 5, by: 240, check: first('monitor'), label: { en: 'Continuous monitoring', it: 'Monitoraggio continuo' }, why: { en: 'SpO₂, ECG and BP monitoring to judge the response and detect biphasic deterioration.', it: 'SpO₂, ECG e PA per valutare la risposta e cogliere un peggioramento bifasico.' } },
    { id: 'news2', domain: 'Assessment', weight: 3, by: 600, check: (S) => S.newsCorrect(), label: { en: 'NEWS2 calculated', it: 'NEWS2 calcolato' }, why: { en: 'Standardised deterioration score (high here).', it: 'Punteggio standardizzato di peggioramento (qui alto).' } },
    { id: 'tryptase', domain: 'Treatment', weight: 3, by: 9999, check: first('tryptase'), label: { en: 'Mast cell tryptase sample', it: 'Prelievo per triptasi' }, why: { en: 'Timed tryptase samples help confirm the diagnosis later.', it: 'I dosaggi seriati di triptasi aiutano a confermare la diagnosi.' } },
  ],
  avoid: [
    { id: 'chlorphenamine_first', weight: 6, check: (S) => { const c = S.first('chlorphenamine') ?? S.first('cetirizine'); const a = S.first('adrenaline'); return c != null && (a == null || c < a); }, label: { en: 'Antihistamine before adrenaline', it: "Antistaminico prima dell'adrenalina" } },
    { id: 'hydrocortisone_first', weight: 6, check: (S) => { const c = S.first('hydrocortisone'); const a = S.first('adrenaline'); return c != null && (a == null || c < a); }, label: { en: 'Steroid before adrenaline', it: "Corticosteroide prima dell'adrenalina" } },
  ],
  reflection: {
    en: ['At what point did you recognise this as anaphylaxis rather than a simple allergic reaction?', 'How long from first seeing the patient to IM adrenaline? What could shorten it?', 'Why are antihistamines and steroids no longer part of the initial emergency treatment?', 'What is a biphasic reaction, and how long should she be observed?'],
    it: ["In quale momento hai riconosciuto l'anafilassi e non una semplice reazione allergica?", "Quanto tempo è passato dal primo contatto all'adrenalina IM? Come potresti ridurlo?", "Perché antistaminici e corticosteroidi non fanno più parte del trattamento d'emergenza iniziale?", "Che cos'è una reazione bifasica e per quanto tempo va osservata la paziente?"],
  },
};

export const SCENARIOS = [stemi, asthma, sepsis, anaphylaxis];
export const SCENARIO = Object.fromEntries(SCENARIOS.map((s) => [s.id, s]));
