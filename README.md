# My Visit Prep: a patient-facing SMART on FHIR app

**Live app:** https://mshaik-0416.github.io/Smart-App/
**Start sign-in:** https://mshaik-0416.github.io/Smart-App/launch.html
**Repository:** https://github.com/mshaik-0416/Smart-App

My Visit Prep helps a patient get ready for an appointment. After signing in, the patient sees their latest test results (newest first, with dates), health problems, allergies, medications and immunizations on one page. They can then share an IPS-style demonstration document with a QR code (SMART Health Link) instead of filling out an intake clipboard.

All data comes from **synthetic test patients** in the SMART Health IT R4 sandbox. No real patient data is used.

---

## Launch instructions (for reviewers)

| Setting | Value |
| --- | --- |
| First URL to open | https://mshaik-0416.github.io/Smart-App/launch.html |
| Sandbox | SMART Health IT R4 sandbox (`https://launch.smarthealthit.org`) |
| Launch mode | Standalone patient launch (the app starts on its own, not inside an EHR) |
| Client ID | `my_web_app` (public client, no secret) |
| Redirect URI | `https://mshaik-0416.github.io/Smart-App/index.html` |
| Settings to enter | None. All values are already in `launch.html` |

Steps:

1. Open https://mshaik-0416.github.io/Smart-App/launch.html.
2. The browser goes to the SMART Health IT sandbox. Choose any test patient from the list and continue (no password is needed).
3. If the sandbox asks you to approve access, approve it.
4. The sandbox sends you back to `index.html`.

**A successful launch shows:** the heading **My Visit Prep**, a notice that the data is synthetic, the patient's name, gender, birth date and age, a **Latest results** table, then Problems, Allergies, Medications, Immunizations, a **Create health link** button and a collapsed **Connection details** panel.

Optional: `launch/launch.html` opens the full SMART patient browser so you can search all sandbox patients instead of the short login list. Allow pop-ups for the site if you use it.

To start over, click **Sign out**, then open `launch.html` again.

---

## Requirement 1: Working app and clear purpose

- **Intended user:** a patient (or a caregiver helping a patient) preparing for a doctor's visit.
- **Problem:** patients are asked the same questions at every visit and often cannot remember their latest test results, medications or allergies.
- **What the user can do:** sign in, review their latest results and record in one place, and share a summary by QR code.

**What I added beyond the starter app** (the starter showed each section as an unsorted plain list):

| Change | Why it helps |
| --- | --- |
| **Latest results table**: one row per test with its newest value, date and a High/Low flag when the record provides one | A patient can see "what is my most recent A1c and when was it taken" at a glance |
| Full result history in a "Show every result loaded" list, newest first, with dates | Older values are still available without cluttering the page |
| Readable dates (`July 16, 2002` instead of `2002-07-16`) and blood pressure shown as systolic/diastolic | Easier for patients to read |
| **Medication list for the visit**: active medicines first, repeated prescriptions combined ("× 9 prescriptions"), and names filled in from linked Medication resources | A short, readable list instead of 50 repeated lines and "name not recorded" |
| Status and dates on problems, allergies and immunizations | Shows whether a problem is active or resolved, and when vaccines were given |
| Separate messages for "could not load", "none recorded" and "more than shown" | Missing data is never shown as "you have none" (see Requirement 4) |
| **Connection details** panel showing the SMART settings actually used, including requested vs granted scopes | Makes the SMART workflow visible and explainable |
| Synthetic-data and not-medical-advice notice | Sets the right expectations |
| **Record at a glance** counts (tests, active problems, allergies, active medicines, vaccines) and a note of when the record was read | Quick overview. A failed request shows "—" and "could not load", never 0 |
| **Trend over time** chart for any test with two or more number values, with hover details and a table view | Shows whether a value is going up or down. The reference band appears only when the record supplies a range in compatible units. |
| **Choose what to share** with a preview before creating the health link | The patient explicitly selects sections; none are preselected |
| **Visit preparation checklist** | Helps patients confirm medications and allergies, discuss older results, and prepare questions without diagnosis or treatment recommendations |

## Requirement 2: FHIR data retrieval and use

- **Sandbox:** SMART Health IT R4 sandbox. The FHIR base URL (`iss`) is built in `launch.html` as `https://launch.smarthealthit.org/v/r4/sim/<launch options>/fhir`.
- **Resources and requests** (all in `loadSummary()` and `search()` in `index.html`):

| Resource | Request | Used for |
| --- | --- | --- |
| Patient | `client.patient.read()` → `GET Patient/{id}` | Name, gender, birth date, age |
| Observation | `GET Observation?patient={id}&_count=50&_sort=-date` | Latest results table and result history |
| Condition | `GET Condition?patient={id}&_count=50` | Problems |
| AllergyIntolerance | `GET AllergyIntolerance?patient={id}&_count=50` | Allergies |
| MedicationRequest (+ Medication) | `GET MedicationRequest?patient={id}&_count=50&_include=MedicationRequest:medication` | Medications. `_include` also returns the Medication resources that requests point to through `medicationReference`, so their names can be shown |
| Immunization | `GET Immunization?patient={id}&_count=50` | Immunizations |

- **How the resources relate:** the patient ID comes from the SMART launch context (`client.patient.id`). Every other resource is searched with `?patient={id}`, and each one points back to the patient through `subject` or `patient` (for example `Observation.subject.reference = "Patient/{id}"`). This is how the app only shows the signed-in patient's data.
- **How the app uses the responses:** each search returns a FHIR `Bundle`. The app takes `entry[].resource`. For Observations it groups by `code` (LOINC), keeps the newest by `effectiveDateTime`, and reads `valueQuantity` (or `component` for blood pressure). Selected fields from the same resources are reused to build the IPS-style document for the health link.

## Requirement 3: SMART workflow and settings

Library: [`fhirclient` 3.0.1](http://docs.smarthealthit.org/client-js/) (SMART's JavaScript client), loaded from a CDN.

| Item | In this app |
| --- | --- |
| **Launch type** | **Standalone patient launch.** The patient opens `launch.html` directly. The FHIR server is configured in the code (not sent by an EHR), and patient context comes from the `launch/patient` scope: the patient picks who they are at the sandbox login. |
| **FHIR server base URL (`iss`)** | `https://launch.smarthealthit.org/v/r4/sim/.../fhir`. fhirclient discovers the authorization and token endpoints by reading `{iss}/.well-known/smart-configuration`. |
| **Client ID** | `my_web_app`. It identifies **which app** is asking. It is public and not a secret. A **client secret** would be a password for the app (this public browser app has none). An **access token** is the short-lived permission the server issues *after* the patient approves. |
| **Scopes** | `launch/patient`: put a patient in context. `openid fhirUser`: who signed in. `patient/Patient.read`, `patient/Observation.read`, `patient/Condition.read`, `patient/AllergyIntolerance.read`, `patient/MedicationRequest.read`, `patient/Medication.read`, `patient/Immunization.read`: read-only access to those resources for the patient in context (`.read` is the older form of `.rs`). The app only reads, so it requests no write scopes. The server may grant fewer scopes than requested. The **Connection details** panel shows both lists. |
| **Redirect URI** | `index.html`, which fhirclient turns into `https://mshaik-0416.github.io/Smart-App/index.html`. After sign-in the sandbox sends the browser back here with `?code=...&state=...`. It must match the app's registered redirect URI, so an attacker cannot have codes sent to their own site. |
| **Starting authorization** | `FHIR.oauth2.authorize({...})` in `launch.html`. It reads the discovery document, creates a PKCE code verifier/challenge and a `state` value, saves them in `sessionStorage`, and redirects the browser to the authorization endpoint. |
| **Completing authorization** | `FHIR.oauth2.ready()` in `index.html`. It checks `state`, then POSTs the authorization `code` plus the PKCE verifier to the token endpoint and receives the **access token** (and the patient ID). It returns a `client` that adds `Authorization: Bearer <token>` to every FHIR request. |

| **OpenID Connect (OIDC)** | When supported and granted, the `openid fhirUser` scopes can result in an **id_token**: a signed statement of *who signed in* (`fhirUser`, for example `Patient/123`). The access token says *what the app may read*; the id_token says *who the user is*. The app never displays either token. |
| **PKCE** | Before redirecting, fhirclient makes a random **code verifier**, keeps it in `sessionStorage`, and sends only its hash (the **code challenge**, S256). At the token step it sends the verifier. If someone stole the authorization code from the URL, they could not exchange it without the verifier. This matters because a public browser app has no client secret. |
| **What fhirclient does vs. my code** | fhirclient does discovery, PKCE, `state`, the redirect, the code-for-token exchange, storing the token and adding `Authorization: Bearer …` to requests. My code chooses the server, client ID, scopes and redirect URI (`launch.html`), and decides which FHIR requests to make and how to show the results (`index.html`). |

The flow: `launch.html` → redirect to sandbox login (authorization endpoint) → patient picks a test patient and approves → redirect back to `index.html?code=…` → `ready()` exchanges the code for an access token → the app requests Patient, Observation, Condition, etc. with that token.

## Requirement 4: Accurate and understandable information

- Results are shown newest first with their date, so old values are not mistaken for current ones.
- High/Low flags appear **only** when the record itself contains an interpretation (H/L) or a compatible-unit reference range. The app never invents normal ranges.
- Missing information is handled in three different ways (`fillList()` and `showLatestResults()` in `index.html`):
  - **Request failed:** "Could not load allergies (…). This does not mean you have none."
  - **Nothing found:** "None recorded in this record". For allergies the app adds: *"This does not confirm 'no known allergies'. Tell your care team about any allergies you have."*
  - **More data than loaded:** "Showing the first 50 … The record has more that this app does not load yet."
- Fields that are missing say so (for example "Date not recorded", "birth date not recorded").
- **Incomplete data, a concrete example:** a `MedicationRequest` records that a medicine was *prescribed*. It does not confirm the patient is taking it, and it leaves out medicines from other clinics or bought over the counter. The Medications card says this in a highlighted note, and the count is labelled "Medicines with active prescriptions", not "medicines you take".
- **Outdated data, a concrete example:** for "Mr. Bret Abdul Hayes", 28 of 29 latest results were last measured more than a year ago. Each one gets an "Over a year old" tag, and a note above the table says how many, so an old cholesterol value is not read as today's.
- In the shared IPS, an empty section has an `emptyReason` that says whether it was empty or could not be retrieved.

## Requirement 5: Responsible development

- **Synthetic data:** the only data source is the SMART Health IT sandbox, which contains synthetic (Synthea-generated) patients. The app shows a notice saying so.
- **Secret protection:** the app is a public client with **no client secret**. Nothing secret is stored in the repository. The access token is held only in the browser tab's `sessionStorage` by fhirclient, is never displayed (the Connection details panel shows settings and scopes, not the token), and is cleared by **Sign out**. Screenshots and the demo video show no tokens.
- **Limitations:**
  - Requests the first page with _count=50 (no paging yet); included Medication resources can add entries, and the server can choose its page size.
  - Some sandbox test patients have very thin records (for example the login-list entry "Bret Abdul Hayes" has medications only). The app correctly shows "None recorded in this record" for those sections.
  - Sandbox results usually have no reference ranges, so High/Low flags rarely appear.
  - Read-only: the patient cannot correct or add information.
  - Works only with the SMART Health IT R4 sandbox configured in `launch.html`.
  - The health link uses the **public SHL demo server** (`api.vaxx.link`). Anyone with the valid link and embedded key may be able to access it; changing selection or signing out clears the displayed link but does not revoke earlier links. Protected hosting, server-enforced expiry, passcodes and revocation remain production improvements. Sharing is restricted to the configured synthetic R4 sandbox.
  - Not medical advice and not a complete medical record.

## Requirement 6: "Kill the Clipboard" feature

- **What it shares:** an IPS-style FHIR document built from the patient's Patient, Condition, AllergyIntolerance, MedicationRequest, Immunization and Observation resources.
- **How it works** (`createHealthLink()` in `index.html` and `VisitDocument.build()` in `document.js`):
  1. **Retrieve:** the app reads the patient's data from the sandbox (Requirement 2).
  2. **Assemble:** it builds an IPS-style `Bundle` of type `document` with an identifier, timestamp, Composition first, Patient and Device author, and selected clinical entries. Document-local UUID references resolve within the document; linked Medication resources are included when available. The document includes selected clinical fields and basic demographics, not source Patient identifiers, contact details or addresses. Partial sections include a warning. Local structural checks run before encryption; full FHIR/IPS profile validation remains pending.
  3. **Encrypt:** it encrypts the bundle in the browser with a random 256-bit key (JWE, A256GCM).
  4. **Upload:** it uploads only the encrypted file to the SHL demo server.
  5. **Share:** it creates a `shlink:/` SMART Health Link containing the manifest URL and the key. The viewer URL is rendered as a QR code with error correction level M and an Open in receiving viewer link. The viewer is intended to retrieve and decrypt the summary.
- **How it reduces repeated data entry:** instead of rewriting problems, allergies, medications and vaccines on an intake form, the patient shows the QR code and the clinic opens the same information.
- **Current implementation:** select one or more clinical sections (none selected by default), preview the loaded entries, create an encrypted link and QR, and open the receiving viewer. Intentionally excluded sections are marked `withheld`; failed/empty searches are marked unavailable with explanatory text. Changing any selection clears the displayed QR/link and invalidates in-flight generation locally. Previously issued links are not revoked.
- **Reviewer demo:** select Medications and Allergies, leave Results unchecked, preview, create the link, then open it in the receiving viewer. Confirm Results are withheld and selected entries are displayed. Change a checkbox to demonstrate that the previous QR disappears. Use synthetic data only.
- **Planned:** full FHIR/IPS profile validation; server-enforced expiry, passcodes and revocation, protected hosting, pagination, clinical review and production testing. The app is not a validated clinical IPS implementation.
- **Local tests:** run `node tests/document.test.cjs` for the document structure, privacy boundaries, references and exclusion behavior. The optional mocked UI smoke test (`node tests/ui.test.cjs`) requires Node, Playwright and a working Chromium binary (set CHROMIUM_PATH to its path). Neither replaces an actual sandbox sign-in and recipient-viewer test. See the [FHIR R4 Bundle specification](https://hl7.org/fhir/R4/bundle.html) and [SMART Health Links specification](https://hl7.org/fhir/uv/smart-health-cards-and-links/links-specification.html).


---

## Files

| File | Purpose |
| --- | --- |
| `launch.html` | Standalone patient launch. Calls `FHIR.oauth2.authorize()`. |
| `index.html` | Redirect target. Calls `FHIR.oauth2.ready()`, loads the data, shows the visit-prep view and creates the SMART Health Link. |
| `launch/launch.html` | Optional: pick a patient from the full SMART patient browser, then sign in. |
| `style.css` | Page design and responsive presentation. |
| `insights.js` | Record-at-a-glance counts, trends, visit checklist and explicit sharing selection. No extra FHIR requests. |
| `document.js` | Minimal IPS-style FHIR document construction, internal references, and structural checks. |
| `tests/` | Offline document tests and an optional mocked browser smoke test. |
| `health.html` | Static hosting check. |
| `prompts/` | Course prompt used in Week 9. |

Built from the HL7 Break the Code starter app ([samoanGuy7/Smart-App](https://github.com/samoanGuy7/Smart-App)), with AI assistance. Hosted on GitHub Pages.
