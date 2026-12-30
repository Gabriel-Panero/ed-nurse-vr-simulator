# ED Nurse VR Simulator (WebXR for Meta Quest)

A virtual-reality Emergency Department **Majors cubicle** with a realistic, seated
patient on an ED trolley, for training nurses on Meta Quest headsets. It runs as a
website in the **Meta Quest Browser** (WebXR), so nothing needs to be installed on the
headset, and it also has a desktop preview mode.

**Video: how the tool is used (65 s).** [Watch it](https://gabriel-panero.github.io/ed-nurse-vr-simulator/media/ED-VR-simulator-how-it-works.mp4) or [download it](https://github.com/Gabriel-Panero/ed-nurse-vr-simulator/raw/main/media/ED-VR-simulator-how-it-works.mp4). It follows one nurse through the heart-attack case, from the handover to the debrief.

**Rooms from a 3D scan (test).** Add `?room=kitchen-test` to the address to play the case in a room built from a phone scan, here a kitchen scanned with Polycam's Room mode:
* the walls, floor, ceiling, door and window come from the scan at their real size
* the door becomes a hospital door and the window gets daylight and blinds
* storage units clear of the bay become clinical cupboards, and the sink becomes a hand-wash sink
* kitchen items in the bay are removed, and a doorless opening on the equipment wall is closed
* staff walk in and out through the scanned door

The room uses real-time lighting, since the baked lighting belongs to the standard bay. Convert a new scan with `python3 tools/scan-room/convert.py scan.glb ROOM_ID --head <wall> --side <wall>`, which writes `assets/rooms/ROOM_ID/room.json`. The same steps are meant for a scan of the real Cuneo bay.

**Version 7 (Cuneo MVP, current)** lets the nurse undress Roberto:
* **Ask him to undress** (point at his face, then *Ask him to undress*). He works at his shirt buttons with both hands while you help. Then the view dips to black for a moment, and he is in his underwear with a hospital sheet over him from the waist down. His chest is exposed for electrodes and pads, and his dignity is kept.
* **Undressing comes first.** Monitoring, the 12-lead ECG and pads go on bare skin. Until he is undressed, the menu says his clothes are in the way.
* **On the bare chest:**
  * monitor electrodes in IEC colours, with leads to a junction on his left side
  * defibrillator pads (right infraclavicular and apex), wired to the defibrillator
  * the blood pressure cuff sized to the bare arm
* **The sheet** drapes over his real knees and toes, follows a raised knee and hangs over the trolley edges.
* **The undressed body** is the free **MakeHuman** base body (CC0), built offline (`tools/bare-body/`):
  * shaped as a 58-year-old man, average build, a little heavy
  * fitted joint by joint to Roberto's skeleton and weighted to his bones
  * his own head and expressions stay on top; the body's neck narrows just inside his head's neck and takes the head's bone weights at the join, so there is no seam when he turns
  * the skin is painted procedurally to match his neck and hands: pores, redder knees and elbows, areolae, a little grey chest hair and navy briefs
  * the clinical skin signs (pallor, sweat) reach the torso
  * the arms keep clear of the slimmer bare body too, because the body volumes switch with it
* Only Roberto (the default patient) has the undressed body for now. With the alternative patient, undressing is recorded but he stays dressed.

**Version 6** made Roberto behave like a person:
* **A behaviour AI runs in the background on the headset** (`src/patient/mind.js`), with no internet needed. It perceives the bay:
  * where you are and what you are looking at
  * who is talking or walking in
  * monitor alarms
  * what has just been done to him

  It keeps a small emotional state (fear, trust, relief, physical discomfort) driven by his physiology and by your care, and from these it chooses what he does on his own:
  * **Attention:** he turns to whoever speaks, watches Marco walk in, follows your eyes to the monitor, looks down when worried, glances at the door, looks at his new cannula, and lets his eyes rest when lying back.
  * **Body:** he wipes the sweat from his forehead, rubs his chest, tugs his collar, brings a hand to his mouth when nauseated, and grips the rail or the sheet when frightened or in pain. He reaches out for you when scared, adjusts the oxygen tubing, shifts on the mattress, draws a knee up, and changes where his hands rest.
  * **Voice:** he speaks without being asked. He asks whether it is his heart, wants his wife told where he is, and asks about the beeping. He says he feels sweaty, asks for water, asks what the cath lab will do to him, says "I'm scared" and reaches for you, and thanks you when the pain eases. These lines appear in the case log.
  * **Gestures while he talks:** nods and head shakes, a hand to the chest on "here", a glance at the door when he mentions his wife, and small beat gestures.

  Behaviours are scored by how much his state calls for them, chosen with some randomness and given cooldowns, so no two runs look the same. With the optional AI voice, his body follows the AI's words as they stream in, and the AI is told how he feels so its tone matches.
* **Arms that stay outside the body.** At load, the torso and thighs are measured from the avatar's own mesh, jacket included. The arm solver then picks the elbow position that keeps the upper arm and forearm out of the body and the mattress. Resting hands land on the surface of the thigh or belly or on the mattress, not inside them, and drift outwards if an arm still cannot clear. Hands rest where the bed position allows: top of the thigh, on the belly, or on the mattress beside the hip.
* **No computer in the bay.** The workstation and its black screen are gone, and the lighting was rebaked without them. Status, pause and end are on the patient chart hooked over the foot of the bed.

**Version 5** made the case simpler to play and more lifelike:
* **One scenario only.** The app opens straight into the heart attack case: no scenario library, no picking. The asthma, sepsis and anaphylaxis cases are still in the code, switched off in `config.json` (`"enabled": false`).
* **No floating screen.** You work by pointing at real objects in the bay. A soft blue ring marks each thing you can use. Point at it to see its name, press the trigger for a short menu of what you can do with it, and the result appears as a small card beside it for a few seconds:
  * **Giulia** for the handover questions
  * **Roberto's face** to talk to him, **his chest** to examine him
  * **the monitor** for obs and NIBP
  * **the ECG cart** for the 12-lead, which prints as a paper sheet you hold and can show to the doctor
  * **the defibrillator** for pads
  * **the medicine tray** for aspirin, GTN and morphine
  * **the IV tray** for cannula, bloods and BM
  * **the oxygen flowmeter**, **the wall phone** (doctor, nurse in charge, 2222), **the gel dispenser** and **the bed handset**
  * **Marco** for the cath lab handover
  * **the patient chart** on a clipboard at the foot of the bed, for status, pause and ending the case

  There is no computer in the bay. The menu and the debrief float beside you, outside the case.
* **Positions that change with the case.** The trolley backrest really moves, at 64° sitting, 45° semi-recumbent or 10° lying flat, and Roberto lies back with it. The instructor chooses the arrival position (`"startPosition"` in `config.json`, or `?pos=sit|semi|flat` in the URL), and the nurse changes it from the bed handset. Roberto's posture also follows his condition:
  * relaxed back against the pillow when comfortable
  * leaning forward with a hand to his mouth when nauseated
  * slumped and grey in a faint during the run of VT

  Lying him flat during the faint raises his blood pressure. Lying him flat at other times makes him uneasy and nauseated, and he asks to sit up. The debrief scores whether you positioned him safely.
* **You start at the foot of the bed**, with Giulia beside the trolley and the monitor, equipment and patient all in view.

**Version 4** focused on one tailor-made case: **a severe heart attack followed through the patient's whole journey** in a Pronto Soccorso in Cuneo, Italy.
* **The triage nurse hands over in person.** Giulia stands at the bedside in scrubs with the triage sheet and gives the SBAR handover aloud (lip-synced, with subtitles above her head). She glances at the patient and her notes while she talks. Before she goes back to triage you can ask her five questions (onset time, medicines given, allergies, family, read-back). Then she walks out of the bay.
* **The full journey, start to finish.** Assessment, 12-lead ECG within 10 minutes, STEMI recognised, cath lab activated, aspirin and nitrate, IV and pads. Then the **cath lab nurse, Marco, walks in from the corridor** and you hand Roberto over with SBAR. Marco asks for whatever you left out, and the patient leaves for the cath lab.
* **A Journey tab in the debrief** shows each stage on a timeline against its target: arrival, first contact, ECG, cath lab activation, aspirin, team arrival, handover and departure.
* **A more human-like patient** (see *Realistic rendering*): skin that scatters light instead of looking like plastic, an ashen-grey face, sweat beading on the forehead and upper lip, wet eyes that catch the room lights, waves of chest pain (breath held, grimace, head down, fist pressed to the sternum), sighs, swallowing from nausea, uneven breathing and small living head movements.

**Version 3** adds:
* **A patient you can talk to.** Hold A / X and speak. An AI patient answers in a realistic voice, in English or Italian, and replies according to how ill they are at that moment.
* **Examining by touch.** Feel the radial and carotid pulse (the controller vibrates at the live heart rate), skin temperature and sweat, capillary refill and chest movement.
* **A larger screen**, with an M / L / XL size setting.

**Version 2** adds:
* **UK English and Italian.** Each language has its own guidance: UK (BTS/SIGN, NICE, RCUK, NEWS2) and Italian Pronto Soccorso (triage codes 1–5, GINA, ESC 2023, Surviving Sepsis, ERC/EAACI).
* **Tuning for Quest 2.**
* **Baked, path-traced lighting** for a far more photographic room.
* **More patient realism:** 8 avatars, handheld equipment, reactions to procedures and optional recorded voices.
* **An instructor dashboard** with results collected from every headset.

The learning design follows the approach of screen- and VR-based clinical simulation
platforms such as Oxford Medical Simulation. The learner meets a virtual patient in
the ED, uses clinical reasoning to assess, treat and escalate, talks to the patient,
and then gets instant feedback and a debrief in which every action is tracked, timed,
scored against a skill domain and explained. This project is independent and is not
affiliated with or endorsed by Oxford Medical Simulation.

---

## Scenarios

| Scenario | Patient | Key learning |
|---|---|---|
| **Acute severe asthma** | Megan Hughes, 29 F (alt. Chloe Bennett) · IT: Martina Rossi / Sara Conti | ABCDE, PEF severity, O₂ to 94–98%, O₂-driven salbutamol + ipratropium, steroids, NEWS2, SBAR. Tires and develops a silent chest if untreated. She has **aspirin-sensitive asthma**. |
| **Sepsis (pneumonia)** | Arthur Pennington, 76 M (alt. Kenneth Walsh) · IT: Giuseppe Bianchi / Franco Moretti | Red-flag sepsis with new confusion, Sepsis Six within the hour, **penicillin allergy** check before antibiotics, cultures before antibiotics, lactate ≥4, critical care referral. |
| **Heart attack: triage to cath lab (Cuneo MVP, featured)** | Roberto Colombo, 58 M (alt. Giorgio Bertola), same names in both languages | Face-to-face handover from triage nurse Giulia (ask, clarify, read back), 12-lead ECG within 10 min (anterior STEMI is generated on the ECG), immediate escalation and cath-lab activation, aspirin, GTN safety, oxygen only if SpO₂ < 90% (ESC), IV and pads before transfer, then a structured SBAR handover to cath lab nurse Marco. A **low NEWS2 can be falsely reassuring**. Italian practice (ESC 2023, Italian 5-code triage) in both languages. |
| **Anaphylaxis** | Sophie Clarke, 31 F (alt. Hannah Price) · IT: Chiara Ferri / Elena Galli | Early 2222 call, IM adrenaline 500 mcg without delay, high-flow O₂, fluid bolus, repeat adrenaline at 5 min, why antihistamines and steroids are no longer first-line (RCUK 2021), biphasic reaction. |

Each scenario has two patient variants (press **⟳** on the handover screen) and includes a handover in SBAR form, learning objectives, a physiology model that
deteriorates if untreated and responds realistically to treatment, scripted events, an
expected-actions list with time targets and rationale, "avoid" actions, and reflection
questions.

### What the nurse can do
* **Assess (ABCDE):** hand hygiene/PPE, introduction, ID band + allergy band, end-of-bed look, A, B, C, D, E
* **Monitor + tests:** attach monitoring (3-lead ECG, SpO₂, NIBP), record a full obs set, **calculate NEWS2** (scored quiz with RCP bands), cycle NIBP, 12-lead ECG viewer, BM, peak flow, VBG + lactate, fluid balance, silence alarms
* **Talk to the patient:** feelings, onset, pain (SOCRATES), history, medicines, allergies, explain + reassure. The patient answers in their own voice (text-to-speech), with lip-sync and subtitles.
* **Interventions:** position, nasal cannula, non-rebreather, titrate O₂, IV cannula + bloods, blood cultures, fluid bolus, defib pads, mast cell tryptase
* **Medicines:** UK adult doses, each behind a **five-rights check** (identity, allergy status, prescription / PGD / emergency authority, dose and route)
* **Escalate:** SBAR call to the ED doctor (composed from what you have actually found), nurse in charge, 2222 emergency call

### Debrief
A score out of 100, a score per domain (Assessment, Treatment, Escalation, Safety, Communication),
each expected action marked done, late or missed with its time and the evidence-based reason,
safety notes (for example a missed allergy check or a medicine given without a prescription),
vital-sign and NEWS2 trend charts with treatment markers, a full timeline, and reflection prompts.
An optional **coach mode** prompts learners when a critical step is overdue.

---

## Realistic rendering

* **Human-like pass (v4):**
  * **Skin.** A cheap subsurface-scattering approximation: light wraps round the face, and a faint red bleed shows at the shadow edge, as it does through real skin. The over-saturated source textures are toned down, and pallor is an ashen grey that reaches the scalp of balding men.
  * **Sweat.** Diaphoresis is mapped per vertex, so it gathers on the forehead, temples and upper lip, with glossy beads that glint as the head moves.
  * **Eyes.** A thin glossy cornea over each eyeball adds only reflections, so the eyes catch the ceiling panels and the examination light.
  * **Behaviour.** Waves of ischaemic pain every 12–35 s: he holds his breath, screws up his eyes, drops his head and presses his fist into his sternum. He also sighs when anxious and swallows when nauseated. No two breaths are the same, and his head is never perfectly still.
  * **Arrival.** The patient arrives already grey and sweaty, with no fade-in.
  * **Fixes.** The hand now comes up to the mouth when he takes tablets or a drink. Before, it went out beside his head whenever he was looking at someone.
* **Staff avatars (v4):** the triage nurse and the cath lab nurse use the same Rocketbox avatars and skin shader, with their clothes re-dyed as scrubs in the shader. Each has a name badge, and the triage nurse holds a clipboard with the triage sheet. They are posed procedurally: standing with weight shifts, gestures while talking, gaze to the learner, the patient or the notes, blinking, lip-sync, and a procedural walk in and out of the bay. Speech uses the browser's text-to-speech, and subtitles appear above the speaker's head.
* **Realism ceiling:** this is close to the limit for a browser on a Quest headset. Film-like humans (for example MetaHumans in Unreal Engine on a tethered PC) would need a separate native build. The scenario, physiology and scoring here are the part that would carry over.
* **Patients:** Microsoft Rocketbox avatars (MIT licence) with 2K source textures
  (shipped at 2048 px for faces and 1024 px for bodies), normal maps and roughness derived from specular maps,
  alpha-to-coverage hair and eyelashes, and **38 facial blendshapes** (Oculus visemes, ARKit and FACS action units).
* **Procedural animation:** the patient sits upright on the trolley. The pose is solved at runtime
  (pelvis tilt, spine curve, two-bone IK for the arms, forearm pronation). Breathing runs at the **live
  respiratory rate**, with prolonged expiration in obstructive disease and accessory-muscle shoulder lift.
  Other motion includes posture changes (tripod position in asthma, fist on the sternum in ACS (Levine sign),
  hand to throat in anaphylaxis, slumped in sepsis), rigors, cough, eyes and head that follow you with
  saccades, natural blinking, pain/distress/anxiety/drowsiness expressions, flared nostrils and lip-sync.
* **Clinical skin shader:** pallor, central cyanosis (strongest at the lips), flushing, urticaria (hives),
  mottling and diaphoresis (clear-coat sweat sheen with beads). These are applied only to skin through a
  per-vertex face and neck mask plus a colour classifier.
* **Handheld equipment and reactions (v2):** peak-flow meter at the mouth, medicine cup, GTN spray,
  stethoscope during auscultation, tympanic thermometer, glucometer at the fingertip. The patient winces at
  cannulation and IM injections, follows the cuff, nods when reassured, and shifts and fidgets while waiting.
* **Recorded voices (optional):** drop audio clips in `assets/voice/` and list them in `manifest.json`
  (`{"en": {"asthma": {"q_feel": "en/asthma/q_feel.mp3"}}, "it": {...}}`, add `@1` for the second variant).
  The patient then speaks with the recording and lip-syncs to it. Lines without a clip use text-to-speech.
* **Devices that appear on the patient:** SpO₂ finger probe, NIBP cuff, ECG leads, non-rebreather mask with
  reservoir bag, nasal cannula, nebuliser mask with animated mist, IV cannula, giving set and fluid bag.
  Cables and oxygen tubing are routed to the monitor and wall flowmeter.
* **Baked global illumination (v2):** the cubicle is lit offline by a path tracer, the way game engines and
  commercial VR simulators do it. The result is soft shadows from the LED panels and the ceiling examination light,
  light bouncing off walls and curtains, darker corners and contact shadows under the trolley, bins and
  workstation. The result is stored in a 2048² lightmap (about 1 cm per texel in the bay). Static surfaces then need **no real-time
  lights at all**: the headset only reads a texture, which is cheaper than v1 and looks far more real. Reflections
  (vinyl floor, chrome, monitor glass) come from a cube map captured inside the baked room. The patient is lit
  by the same examination light in real time and casts a live shadow onto the baked trolley and floor.
  Add `?bake=0` to compare with the real-time lighting fallback.
* **Materials:** PBR with procedural textures (safety vinyl floor with flecks, painted walls, mineral ceiling
  tiles, pleated privacy curtains with a mesh top band, brushed steel, cellular blanket, linen) and Khronos PBR
  Neutral tone mapping for true-to-life skin colour.
* **Bedside monitor:** a sweep-style ECG with ST shift and ectopics, plethysmograph, impedance
  respiration, NIBP cycling, and alarms by priority in the style of IEC 60601-1-8.
* **Spatial audio:** the QRS tone pitch falls as SpO₂ falls (as on a real oximeter), with alarm tones,
  wheeze, stridor, crackles, cough, oxygen hiss and ED ambience.

---

## Running it on a Meta Quest

WebXR needs a **secure context**: HTTPS, or `http://localhost`.

### Option A: host it (recommended for classes)
Upload the whole folder to any static HTTPS host, then open the URL in the **Meta Quest Browser** and press **Enter VR**.
* **GitHub Pages:** push the folder to a repository, then Settings → Pages → deploy from branch
  (this project: https://gabriel-panero.github.io/ed-nurse-vr-simulator/).
* **Netlify Drop** (drag and drop the folder), **Cloudflare Pages**, **Vercel**, or your university web server.

### Option B: local testing over USB
```bash
cd ed-vr-sim
python3 -m http.server 8080          # or: npx http-server -p 8080
adb reverse tcp:8080 tcp:8080        # Quest connected by USB, developer mode on
```
Then open `http://localhost:8080` in the Quest Browser. (Meta Quest Developer Hub can also set up the port forward.)

### Desktop preview
Open the URL in Chrome or Edge and click **Desktop preview**: drag to look, WASD to move, click a blue ring to use an object,
Space to reset the view, click-and-hold a ring on the patient to examine, hold **T** to talk. To test VR on a desktop, use Meta's *Immersive Web Emulator* browser extension.

### Quality settings
The **Quest 2** is detected automatically and gets the `low` profile:
* static meshes batched into about 60 draw calls
* shadow map 1024² updated every third frame
* monitor redrawn at 15 fps
* fixed foveation
* framebuffer at 0.95×

With the baked lightmap there are no area lights to evaluate, so it holds frame rate comfortably. Override
with `?quality=low|default|ultra` (`ultra` gives Quest 3 / Pro sharper text through a 1.3× framebuffer).

### Language
Use the EN/IT buttons on the landing page or in the VR menu, or add `?lang=it`. Each language uses its own
clinical guidance:
* glucose in mmol/L (UK) or mg/dL (IT)
* triage codes
* oxygen targets
* drug names
* decimal commas in Italian

### Controls in VR
* **Point + trigger** (or **pinch** with hand tracking) at a blue ring: open that object's menu and choose an action
* **B / Y** (or grip away from the patient) during the case: show a short status card (time, position, what has been done)
* **Grip on a blue ring on the patient:** examine by touch (pulse, skin, capillary refill, chest)
* **Hold A / X:** talk to the patient (when the talking patient is set up)
* **Left thumbstick:** move · **Right thumbstick:** snap turn 30°
* Walk around the trolley physically. The patient will follow you with their eyes.

---

## Talking to the patient (optional, needs an OpenAI key)

The Quest Browser has no built-in speech recognition, so the talking patient uses OpenAI's **Realtime API**.
It hears the nurse, decides what the patient says, and speaks it in one step with very little lag. The OpenAI key stays on a tiny
**relay** that you deploy for free on Cloudflare. The headset only ever receives a 2-minute session key.

**What the learner does:** hold **A / X** (or **T** on desktop, or tap **🎤 Talk** on the panel) and speak, then let go.
The patient answers aloud. Their mouth moves with the voice, and the reply appears as a subtitle.
* **What the patient knows:** the same case facts as the handover and the debrief (history, medicines, allergies, worries).
* **How the patient speaks:** according to the live state. They gasp single words when very breathless, are muddled when septic, and sound calmer once treated.
* **What counts as an action:** introducing yourself, asking how they feel, about onset, pain, history, medicines or allergies, and explaining or reassuring.
  These are recognised from what the nurse says and credited, so you don't also have to press the buttons.
* **What is saved:** the conversation is stored with the result and shown in the dashboard (Attempts → click an attempt).

### Set it up (about 15 minutes)
1. **OpenAI:** at platform.openai.com create a *project*, set a **monthly budget** (e.g. £10), and create an API key in that project.
2. **Cloudflare:** create a free account at dash.cloudflare.com, then go to **Workers & Pages → Create → Create Worker** and press **Deploy**.
   Then **Edit code**, paste the whole of `tools/ai-relay/worker.js`, and **Deploy** again.
3. In the worker go to **Settings → Variables and Secrets** and add:
   * `OPENAI_API_KEY`: *Secret*, your key
   * `ACCESS_CODE`: *Secret*, a short code your learners type once per headset (e.g. `WARD7`)
   * `ALLOWED_ORIGINS`: *Text*, your site address, e.g. `https://gabriel-panero.github.io`
4. Copy the worker address (`https://<name>.<you>.workers.dev`). Open it in a browser: it should show `"ok":true`.
5. Put the worker address in `config.json` as `"aiRelay": "https://…workers.dev"`. You can also do this in the dashboard:
   **Scenario settings → Talking patient relay → Download config.json**. Then replace the `config.json` next to `index.html`.
6. On each headset, start a scenario. Allow the microphone when asked, and type the access code on the keypad the first time.

Defaults:
* **Conversation:** `gpt-realtime-2.1-mini`
* **Transcription:** `gpt-4o-mini-transcribe`
* **Voices:** a different OpenAI voice per patient

To change the models, set `MODEL` / `TRANSCRIBE_MODEL` in the worker settings.

**Cost:** usage is billed by OpenAI per second of audio. With the mini model a scenario costs pence, but **set a budget on the OpenAI project**.

**Privacy:** the learner's voice is sent to OpenAI to be transcribed and answered. Transcripts are saved with the results, so tell learners this.
No real patient data is involved, as every patient is simulated.

Without a relay, everything else works as before. Patient lines use recorded clips (`assets/voice/`) if you provide them, otherwise text-to-speech plus subtitles.
On the Quest Browser, text-to-speech is often unavailable, so you get subtitles only.

---

## Examining by touch

Bring a controller to the patient: a **blue ring** appears on a point you can examine. **Hold the grip** to examine it. With hand tracking, rest your index fingertip on the point. On desktop, click and hold.

| Point | What you feel |
|---|---|
| Wrist (radial) | The controller vibrates with every beat, at the live heart rate and strength. After about 7 s: rate, rhythm, volume, and warm or cool hands. |
| Neck (carotid) | The pulse, which can still be felt when the radial is weak (shock). |
| Forehead | Temperature, sweat, flushing, rash. |
| Fingertip | Capillary refill. Press for about 5 s and let go: the skin blanches, then refills at the live refill time (normal ≤ 2 s). |
| Chest | One vibration per breath. Rate, depth, accessory muscles, and equal or reduced expansion. |

The patient looks at your hand while you examine them. Findings appear beside the point and in the session log.
Pulse, capillary refill and skin together count as the **C – Circulation** assessment.

**Screen size:** use **Screen: M / L / XL** in the main menu. L is the default and about a third larger than v2. **B / Y** brings the panel in front of you at any time.

---

## Instructor dashboard and results

Open **`dashboard.html`** (link on the landing page) on a desktop browser.
* **Overview:**
  * mean score, pass rate and critical actions completed on time
  * score by scenario and by domain
  * weekly trend
  * patient status at the end of the scenario
  * the most-missed critical actions
* **Item analysis:** for every expected action, the share done on time, done late or missed, the median time
  against the target, and the unsafe actions given.
* **Learners** and **Attempts:** sortable tables. Click an attempt for its full debrief: domains, timeline,
  safety events and action log.
* Filters for period, cohort, scenario, learner and language. Export to CSV or JSON.
* **Scenario settings:** switch scenarios on or off and change time limits, the target time of each
  expected action, coach hints, speed, default language and whether a learner ID is required. The page then
  **writes `config.json`**, which every headset reads from next to `index.html`.
* **Data:**
  * load from a Google Sheet, from this device, or from exported files
  * or try the built-in **demo cohort**
  * or open `dashboard.html?demo=1`

### Collecting results from all headsets (Google Sheets)
1. Create a Google Sheet, then open Extensions → Apps Script and paste `tools/google-apps-script.gs`.
2. Set `SHARED_KEY` in the script.
3. Deploy it as a **Web app** (Execute as: me · Access: anyone) and copy the `/exec` URL.
4. In `config.json` set `"resultsEndpoint"` to that URL and `"resultsKey"` to the key. Each finished attempt is then posted
   automatically. If the headset is offline, attempts are queued and sent later.
5. In the dashboard's **Data** tab, paste the same URL and key.

Learners enter a **pseudonymous ID** on the headset keypad, never their name. The script header lists the
data-protection points: retention, access, and keeping the ID-to-person lookup elsewhere. Attempts are also kept
on each headset (last 500).

### config.json
```json
{
  "institution": "St Elsewhere ED", "cohort": "Band 5 preceptorship · Mar 2027",
  "resultsEndpoint": "https://script.google.com/macros/s/…/exec", "resultsKey": "…",
  "defaultLang": "en", "requireLearnerId": true, "coach": true, "speed": 1, "voice": true,
  "scenarios": {
    "stemi": { "startPosition": "sit" },
    "asthma": { "enabled": false }, "sepsis": { "enabled": false }, "anaphylaxis": { "enabled": false }
  }
}
```
This is the Cuneo set-up: only the heart attack case is switched on, so the headset goes straight into it, and Roberto arrives sitting up. Use `"semi"` or `"flat"` for another arrival position, or add `?pos=flat` to the URL for a single session. When only one scenario is enabled and `requireLearnerId` is true, the learner enters their ID first and the case then starts.

---

## Rebaking the lighting (after changing the room)

The lightmap must match the room geometry. If `src/world/environment.js` changes, the app detects the
mismatch, falls back to real-time lighting and logs a warning. To rebake:
```bash
python3 -m http.server 8765                      # from the folder that contains ed-vr-sim/
pip install numpy pillow playwright && playwright install chrome
python3 ed-vr-sim/tools/bake/bake.py --url http://127.0.0.1:8765/ed-vr-sim/ --spp 384
```
The baker:
* `tools/bake/export.html` builds the room exactly as the app does
* `tools/bake/lmbake.cpp`, compiled automatically with g++ or clang:
  * unwraps a UV atlas with xatlas (MIT)
  * gives more resolution to surfaces visible from the bay
  * path-traces irradiance per light group
* the script then denoises, dilates and writes `assets/bake/lightmap.png` + `bake.json`

Brightness can be tuned without re-tracing: `--skip-export --skip-trace --bay 16 --corridor 12`. A full
2048² bake takes about 15 minutes on two CPU cores.

---

## Project structure
```
index.html                 landing page, import map, Enter VR button
dashboard.html             instructor dashboard (src/dashboard/dashboard.js)
config.json                headset settings (written by the dashboard)
src/main.js                renderer, XR session, app state machine, wiring
src/world/environment.js   ED cubicle, lighting, trolley, wall services, IV stand, bedside kit
src/world/materials.js     shared PBR materials
src/world/bake.js          baked lighting: static-set export, lightmap materials, room reflections
src/world/optimize.js      static batching for Quest 2
src/world/layout.js        fixed placements shared by app and baker
src/patient/palpation.js   examining by touch (pulse, skin, capillary refill, chest)
src/ai/realtime.js         talking patient: WebRTC voice link to the OpenAI Realtime API
src/ai/persona.js          who each patient is, their live state, and phrases that count as actions
src/world/monitor.js       live bedside monitor (canvas texture)
src/world/ecg12.js         12-lead ECG generator
src/patient/patient.js     avatar loading, seated pose/IK, breathing, gaze, face, devices
src/patient/mind.js        behaviour AI: attention, self-touch, comfort moves, unprompted speech, co-speech gestures
src/patient/body.js        torso and thigh volumes measured from the avatar, so the arms stay outside the body
tools/bare-body/           offline build of the undressed body (MakeHuman CC0 fitted to the avatar)
src/world/room.js          treatment room built on a scanned room (?room=<id>)
tools/scan-room/           converts a Polycam Room-mode scan (GLB) into assets/rooms/<id>/room.json
src/patient/skin.js        clinical skin-sign shader (pallor, cyanosis, flush, hives, sweat, subsurface, scrubs)
src/patient/colleague.js   staff at the bedside (triage nurse, cath lab nurse): pose, gaze, lip-sync, walking
src/patient/cable.js       drooping cables and tubing
src/sim/scenarios.js       the four scenarios (clinical content, physiology, scoring)
src/sim/session.js         simulation engine, actions, escalation, debrief scoring
src/sim/physiology.js      vital-sign model (drift + treatment effects + noise)
src/sim/news2.js           NEWS2 (RCP 2017)
src/sim/actions.js         nursing action catalogue
src/ui/panel.js            VR canvas UI panels and subtitles
src/ui/screens.js          menu, handover, action console, modals, debrief
src/xr/input.js            controllers, hands, locomotion, desktop mouse/keyboard
src/core/audio.js          procedural spatial audio
src/core/speech.js         text-to-speech voices (en-GB / it-IT)
src/core/voicebank.js      optional recorded voice lines
src/i18n/                  English (UK) and Italian strings
assets/patients/           8 converted Rocketbox avatars (GLB + JPG textures)
assets/bake/               baked lightmap + second UV set for every static mesh
assets/voice/              optional recorded voice clips + manifest.json
vendor/three/              three.js (MIT), served locally so it works offline
tools/                     convert-avatar.html + convert_textures.py: add more patients
tools/bake/                lightmap baker (export page, C++ path tracer, driver script)
tools/google-apps-script.gs  results collector for Google Sheets
tools/ai-relay/worker.js   Cloudflare Worker that keeps the OpenAI key off the headset
```

### Adding a scenario
Copy one of the objects in `src/sim/scenarios.js`. Each has `patient`, `handover` (SBAR), `baseline`
vitals, `drift` per minute, `findings` and `answers` (strings or functions of the live state),
`meds` (effects on physiology), `escalation` responses, `script` (timed events), `signs` (maps vitals to
the patient's appearance), `expected` (scored actions with time targets and rationale), `avoid` and
`reflection`.

### Adding a patient avatar
Open `tools/convert-avatar.html` through a local server, choose a Rocketbox `*_facial.fbx` file and save
the GLB. Then run `python3 tools/convert_textures.py <Rocketbox Adults folder> <Name>` and register the
avatar in `AVATARS` in `src/patient/patient.js`.

---

## Clinical content, sources and limits
Content is aligned with the guidance current at the time of writing.
* **English (UK):**
  * BTS/SIGN acute asthma
  * UK Sepsis Trust Sepsis Six and NICE NG51
  * NICE/ESC acute coronary syndromes (ECG within 10 minutes, primary PCI, oxygen only if SpO₂ < 94%)
  * Resuscitation Council UK anaphylaxis (2021)
  * RCP NEWS2 (2017)
* **Italian:**
  * GINA (O₂ target 93–95%)
  * Surviving Sepsis Campaign hour-1 bundle
  * ESC 2023 ACS (aspirin 150–300 mg, O₂ only if SpO₂ < 90%)
  * ERC/EAACI anaphylaxis
  * triage codes 1–5 (Accordo Stato-Regioni 2019)
**It is for simulation-based education only.** Before using it with students, it should be reviewed by
your clinical educators and adapted to local policy (PGDs, prescribing, antibiotic choices, escalation numbers).
The physiology model is deliberately simplified.

## Licences
* three.js: MIT (`vendor/three/LICENSE`)
* Microsoft Rocketbox avatars: MIT, © 2020 Microsoft (`assets/patients/LICENSE-Rocketbox.txt`)
* Undressed body: built from the MakeHuman base mesh, targets, skeleton and weights, CC0 (`tools/bare-body/`)
* xatlas (lightmap UV unwrapping, used by the bake tool only): MIT (`tools/bake/third_party/xatlas/LICENSE`)
* Simulator source code: written for this project; add the licence you prefer.
