// Catalogue of nursing actions available in every scenario, grouped into the
// tabs of the bedside workstation (bilingual: UK English / Italian).
// only: [scenario ids] = action shown only in those scenarios.
// rx: 'pgd' = nurse protocol (UK PGD / Italian protocollo aziendale), 'rx' = needs a prescriber,
//     'emergency' = life-saving medicine that can be given without waiting for a prescriber.
import { tx } from '../i18n/i18n.js';

export const TABS = ['assess', 'obs', 'ask', 'treat', 'meds', 'escalate'];

const A = (id, tab, en, it, dur, extra = {}) => ({ id, tab, label: { en: en[0], it: it[0] }, sub: { en: en[1] || '', it: it[1] || '' }, dur, ...extra });

export const ACTIONS = [
  // --- assessment
  A('hygiene', 'assess', ['Hand hygiene + PPE', 'Gel hands, apron, gloves'], ['Igiene mani + DPI', 'Gel, grembiule, guanti'], 5),
  A('introduce', 'assess', ['Introduce yourself', 'Name, role, consent'], ['Presentati', 'Nome, ruolo, consenso'], 4),
  A('id_check', 'assess', ['Check ID band + allergies', 'Name, DOB, hospital no.'], ['Braccialetto + allergie', 'Nome, data di nascita, codice'], 5),
  A('look', 'assess', ['End-of-bed look', 'Appearance, distress, colour'], ['Osservazione generale', 'Aspetto, distress, colorito'], 4),
  A('airway', 'assess', ['A – Airway', 'Patency, voice, added sounds'], ['A – Vie aeree', 'Pervietà, voce, rumori'], 5),
  A('breathing', 'assess', ['B – Breathing', 'RR, effort, auscultate, SpO₂'], ['B – Respiro', 'FR, lavoro, auscultazione, SpO₂'], 12),
  A('circulation', 'assess', ['C – Circulation', 'Pulse, CRT, BP, skin'], ['C – Circolo', 'Polso, refill, PA, cute'], 10),
  A('disability', 'assess', ['D – Disability', 'ACVPU, pupils, glucose'], ['D – Neurologico', 'ACVPU, pupille, glicemia'], 8),
  A('exposure', 'assess', ['E – Exposure', 'Skin, temperature, other'], ['E – Esposizione', 'Cute, temperatura, altro'], 8),

  // --- monitoring and tests
  A('monitor', 'obs', ['Attach monitoring', '3-lead ECG, SpO₂ probe, NIBP cuff'], ['Collega il monitor', 'ECG 3 derivazioni, SpO₂, PNI'], 8),
  A('obs_set', 'obs', ['Record full obs set', 'RR, SpO₂, O₂, BP, HR, ACVPU, temp'], ['Registra i parametri', 'FR, SpO₂, O₂, PA, FC, ACVPU, TC'], 15),
  A('news2', 'obs', ['Calculate NEWS2', 'From the last recorded obs'], ['Calcola il NEWS2', 'Dagli ultimi parametri'], 2),
  A('nibp', 'obs', ['Cycle NIBP now', 'Repeat blood pressure'], ['Misura PNI ora', 'Ripeti la pressione'], 2, { needs: 'monitor' }),
  A('ecg12', 'obs', ['12-lead ECG', 'Record and review'], ['ECG 12 derivazioni', 'Registra e valuta'], 20),
  A('bm', 'obs', ['Capillary blood glucose', 'Finger-prick BM'], ['Glicemia capillare', 'Stick glicemico'], 10),
  A('pef', 'obs', ['Peak expiratory flow', 'Best of 3 if able'], ['Picco di flusso (PEF)', 'Il migliore di 3 se possibile'], 12),
  A('vbg', 'obs', ['Venous blood gas + lactate', 'Point-of-care analyser'], ['EGA venosa + lattati', 'Analizzatore point-of-care'], 15, { needs: 'iv' }),
  A('fluid_balance', 'obs', ['Fluid balance / urine output', 'Start chart, measure UO'], ['Bilancio idrico / diuresi', 'Scheda, diuresi oraria'], 6),
  A('silence', 'obs', ['Silence monitor alarm', '2 minutes'], ['Silenzia allarme', '2 minuti'], 1, { needs: 'monitor' }),

  // --- questions
  A('q_feel', 'ask', ['"How are you feeling?"'], ['"Come si sente?"'], 1),
  A('q_onset', 'ask', ['"When did this start?"'], ['"Quando è iniziato?"'], 1),
  A('q_pain', 'ask', ['"Do you have any pain?"', 'SOCRATES'], ['"Ha dolore?"', 'Sede, tipo, irradiazione, intensità'], 1),
  A('q_history', 'ask', ['"Any medical problems?"'], ['"Ha altre malattie?"'], 1),
  A('q_meds', 'ask', ['"What medicines do you take?"'], ['"Che farmaci prende?"'], 1),
  A('q_allergy', 'ask', ['"Any allergies?"'], ['"Ha allergie?"'], 1),
  A('q_reassure', 'ask', ['Explain + reassure', 'What is happening and why'], ['Spiega e rassicura', 'Cosa succede e perché'], 3),

  // --- interventions
  A('position', 'treat', ['Position of comfort', 'Sit upright / support'], ['Posizione di comfort', 'Semiseduto/a, sostegno'], 4),
  // trolley backrest (bed control): sitting up, semi-reclined 45°, lying flat
  A('undress', 'ask', ['Ask him to undress', 'To his underwear for the ECG and examination; sheet over him'], ['Chiedigli di spogliarsi', 'In mutande per ECG ed esame; coprilo con un lenzuolo'], 30, { only: ['stemi'] }),
  A('pos_sit', 'treat', ['Sit him up', 'Backrest up'], ['Mettilo seduto', 'Schienale alzato'], 5, { only: ['stemi'] }),
  A('pos_semi', 'treat', ['Semi-reclined 45°', 'Position of comfort'], ['Semiseduto 45°', 'Posizione di comfort'], 5, { only: ['stemi'] }),
  A('pos_flat', 'treat', ['Lie him flat', 'Backrest down'], ['Mettilo supino', 'Schienale abbassato'], 5, { only: ['stemi'] }),
  A('o2_nc', 'treat', ['O₂ nasal cannula', '2–4 L/min'], ['O₂ occhialini nasali', '2–4 L/min'], 6),
  A('o2_nrb', 'treat', ['O₂ non-rebreather', '15 L/min, reservoir mask'], ['O₂ maschera reservoir', '15 L/min, non-rebreather'], 6),
  A('o2_off', 'treat', ['Titrate / remove O₂', 'Back to room air'], ['Titola / sospendi O₂', 'Torna in aria ambiente'], 3),
  A('iv', 'treat', ['IV cannula + bloods', 'FBC, U&E, CRP, LFT, troponin/coag'], ['Accesso venoso + prelievi', 'Emocromo, elettroliti, PCR, troponina'], 25),
  A('cultures', 'treat', ['Blood cultures', 'Aseptic, before antibiotics'], ['Emocolture', 'In asepsi, prima dell\'antibiotico'], 15),
  A('fluids', 'treat', ['IV fluid bolus', "500 mL Hartmann's over 15 min"], ['Bolo di fluidi ev', '500 mL Ringer lattato in 15 min'], 8, { needs: 'iv', rx: 'rx' }),
  A('pads', 'treat', ['Apply defib pads', 'Connect to defibrillator'], ['Applica le piastre', 'Collega al defibrillatore'], 8),
  A('tryptase', 'treat', ['Mast cell tryptase', 'Timed sample'], ['Triptasi sierica', 'Prelievo a orario'], 4, { needs: 'iv' }),

  // --- medicines (adult doses)
  A('salbutamol', 'meds', ['Salbutamol 5 mg', 'Nebulised, O₂-driven'], ['Salbutamolo 5 mg', 'Aerosol con ossigeno'], 10, { rx: 'pgd' }),
  A('ipratropium', 'meds', ['Ipratropium 500 mcg', 'Nebulised'], ['Ipratropio 500 mcg', 'Aerosol'], 8, { rx: 'pgd' }),
  A('prednisolone', 'meds', ['Prednisolone 40 mg', 'Oral'], ['Prednisone 50 mg', 'Per os'], 6, { rx: 'pgd' }),
  A('hydrocortisone', 'meds', ['Hydrocortisone 200 mg', 'IV'], ['Idrocortisone 200 mg', 'Ev'], 10, { rx: 'rx', needs: 'iv' }),
  A('adrenaline', 'meds', ['Adrenaline 500 mcg IM', '0.5 mL of 1 mg/mL, anterolateral thigh'], ['Adrenalina 0,5 mg IM', '0,5 mL di 1 mg/mL, coscia anterolaterale'], 8, { rx: 'emergency' }),
  A('chlorphenamine', 'meds', ['Chlorphenamine 10 mg', 'IV'], ['Clorfenamina 10 mg', 'Ev'], 8, { rx: 'rx', needs: 'iv' }),
  A('cetirizine', 'meds', ['Cetirizine 10 mg', 'Oral, non-sedating'], ['Cetirizina 10 mg', 'Per os, non sedativa'], 5, { rx: 'pgd' }),
  A('aspirin', 'meds', ['Aspirin 300 mg', 'Oral, chewed'], ['Acido acetilsalicilico 300 mg', 'Per os, masticato'], 5, { rx: 'pgd' }),
  A('gtn', 'meds', ['GTN 400 mcg', 'Sublingual spray'], ['Nitroglicerina 0,4 mg', 'Spray sublinguale'], 4, { rx: 'pgd' }),
  A('morphine', 'meds', ['Morphine IV titrated', '+ antiemetic, as prescribed'], ['Morfina ev titolata', '+ antiemetico, da prescrizione'], 12, { rx: 'rx', needs: 'iv' }),
  A('antibiotics', 'meds', ['IV antibiotics', 'As prescribed, per sepsis policy'], ['Antibiotico ev', 'Da prescrizione, protocollo sepsi'], 12, { rx: 'rx', needs: 'iv' }),
  A('paracetamol', 'meds', ['Paracetamol 1 g', 'IV/oral'], ['Paracetamolo 1 g', 'Ev / per os'], 6, { rx: 'pgd' }),

  // --- escalation
  A('call_doctor', 'escalate', ['Call ED doctor (SBAR)', 'Urgent medical review'], ['Chiama il medico (SBAR)', 'Valutazione medica urgente'], 10),
  A('call_nic', 'escalate', ['Inform nurse in charge', 'Request help / support'], ['Avvisa il coordinatore', 'Chiedi aiuto / supporto'], 5),
  A('call_2222', 'escalate', ['Emergency call 2222', 'Resus / medical emergency team'], ['Chiamata d\'emergenza', 'Team MET / rianimatore'], 6),
  // only in scenarios where a receiving team comes for the patient
  A('handover_cath', 'escalate', ['Hand over to the cath lab', 'SBAR to the receiving team'], ['Consegna all\'emodinamica', 'SBAR all\'équipe ricevente'], 12, { only: ['stemi'] }),
];

export const ACTION = Object.fromEntries(ACTIONS.map((a) => [a.id, a]));
export const aLabel = (a) => tx(a.label);
export const aSub = (a) => tx(a.sub);
