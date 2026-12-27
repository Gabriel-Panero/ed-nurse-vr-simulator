# ED Nurse VR Simulator (WebXR for Meta Quest)

A virtual-reality Emergency Department **Majors cubicle** with a realistic, seated
patient on an ED trolley, for training nurses on Meta Quest headsets. It runs as a
website in the **Meta Quest Browser** (WebXR), so nothing needs to be installed on the
headset, and it also has a desktop preview mode.

**Room from a 360° photo** (new):
* **Put the scenario in your own department.** Upload a 360° photo of a real room in the dashboard. It becomes the room
  around the 3D trolley, monitor and equipment, or replaces only the corridor outside the cubicle. Line it up with sliders
  while a **live preview** shows the simulator itself, then download one update with `config.json` and the photo.
  One room for every scenario, or a different one per scenario. See [Room from a 360° photo](#room-from-a-360-photo).
* **A clearer dashboard:** results and set-up tabs are grouped, settings sit in cards, and a bar at the bottom shows
  changes that are not on your site yet and packs them for publishing.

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
| **Chest pain: STEMI** | Graham Fletcher, 58 M (alt. Daniel Boateng) · IT: Roberto Colombo | 12-lead ECG within 10 min (anterior STEMI is generated on the ECG), immediate escalation to primary PCI, aspirin, GTN safety, avoid routine O₂. Shows that a **low NEWS2 can be falsely reassuring**. |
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
Open the URL in Chrome or Edge and click **Desktop preview**: drag to look, WASD to move, click buttons,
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
* **Point + trigger** (or **pinch** with hand tracking): press buttons on the workstation screen
* **B / Y** (or grip away from the patient): bring the panel in front of you (it starts docked on the workstation on wheels)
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
   **Scenarios → Talking patient relay**, then **Download** in the bar at the bottom. Then replace the `config.json` next to `index.html`.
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
* **Scenarios:** switch scenarios on or off and change time limits, the target time of each
  expected action, coach hints, speed, default language and whether a learner ID is required.
* **Room (360° photo):** see [Room from a 360° photo](#room-from-a-360-photo).
* Changes in **Scenarios** and **Room** are kept in the browser until you publish them. A bar at the bottom shows
  that the site does not have them yet. **Download update** gives a `.zip` with `config.json` (which every headset reads
  from next to `index.html`) and any new photos; with no photos it is just `config.json`.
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
  "scenarios": { "sepsis": { "minutes": 15, "deadlines": { "abx": 1800 } }, "stemi": { "enabled": false } },
  "room": { "photo": "assets/backdrops/room.jpg", "mode": "room", "turn": 0, "height": 1.6, "size": 12, "x": 0, "z": 0,
            "brightness": 1, "wallKit": true, "lightFromPhoto": true }
}
```
A scenario can have its own `"room"` inside `"scenarios"`, e.g. `"scenarios": { "anaphylaxis": { "room": { … } } }`.

### Room from a 360° photo
Learners train best in a place they recognise. In the dashboard, open **Room (360° photo)**:
1. **Applies to:** all scenarios, or one scenario (it then uses its own photo instead of the shared one).
2. **360° photo:** drop or choose an equirectangular photo (2:1, e.g. 6000 × 3000, from any 360° camera or phone app).
   The dashboard checks the shape and resolution and resizes it for headsets: **Standard 4096 × 2048** works on every
   headset including Quest 2; **High 8192 × 4096** is for Quest 3, Vision Pro and desktop. **Try the test room** loads
   `assets/backdrops/test-room.jpg`, a generated room with labelled walls and a 1 m floor grid for checking alignment.
3. **Where the photo goes:**
   * **Outside the cubicle:** the modelled cubicle stays; the photo replaces the corridor seen through the open curtain.
   * **The whole room:** the photo is the room. The trolley, patient, monitor, IV stand, workstation, bins and chair
     stay in 3D; optionally the bed-head wall (oxygen, suction, nurse call, clock) too. The patient can be lit by the photo.
4. **Line it up:** turn, camera height, distance to the walls, move left/right and forward/back, brightness. The live
   preview is the simulator itself (drag to look, W A S D to walk).
5. **Download update** in the bar at the bottom, unzip into the site folder, and publish.

How it works: the photo is projected onto a sphere whose lower half is flattened into a floor at the camera height, so
the floor stays at the right depth and scale as the learner walks. Parts of the room are tagged (`bay`, `outside`,
`wall`, movable kit) before batching, and a batched mesh is split by tag only when a photo is used. The baked lightmap
therefore still matches, and on Quest 2 the full-room mode draws fewer meshes than the modelled room.

**Taking the photo:** stand where the learner would stand beside the bed, camera at eye height (about 1.6 m), with the bed
in front of you. Clear the room of patients, staff and anything showing patient information, and get permission from the
ward. **Rights:** use only photos you may publish. `assets/backdrops/` is ignored by git, so a licensed or real-ward photo
is not pushed to a public repository by accident. Add one deliberately with `git add -f assets/backdrops/<file>.jpg`.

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
assets/backdrops/          360° room photos (git-ignored except the generated test-room.jpg)
src/main.js                renderer, XR session, app state machine, wiring
src/world/environment.js   ED cubicle, lighting, trolley, wall services, IV stand, workstation
src/world/materials.js     shared PBR materials
src/world/bake.js          baked lighting: static-set export, lightmap materials, room reflections
src/world/optimize.js      static batching for Quest 2 (keeps each part's room layer)
src/world/backdrop.js      360° photo room: grounded projection, layer hiding, light from the photo
src/world/layout.js        fixed placements shared by app and baker
src/patient/palpation.js   examining by touch (pulse, skin, capillary refill, chest)
src/ai/realtime.js         talking patient: WebRTC voice link to the OpenAI Realtime API
src/ai/persona.js          who each patient is, their live state, and phrases that count as actions
src/world/monitor.js       live bedside monitor (canvas texture)
src/world/ecg12.js         12-lead ECG generator
src/patient/patient.js     avatar loading, seated pose/IK, breathing, gaze, face, devices
src/patient/skin.js        clinical skin-sign shader (pallor, cyanosis, flush, hives, sweat)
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
* xatlas (lightmap UV unwrapping, used by the bake tool only): MIT (`tools/bake/third_party/xatlas/LICENSE`)
* Simulator source code: written for this project; add the licence you prefer.
