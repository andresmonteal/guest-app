# Estadía · Armenia

Standalone registration for one host team. No tracker integration, external scripts, document scans, CSV exports or Vecindapp automation.

## Local demo

From the repository root, run `python3 -m venv .venv`, `.venv/bin/pip install -r api/requirements.txt`, then `.venv/bin/python local.py` and visit http://127.0.0.1:8080/. In another terminal use `cat .local-host` and enter the generated key. Keep it private. Local mode binds to loopback. Use synthetic data only. Local SQLite (guest.db) and the key are ignored by Git. Stop the server before removing .local-host to rotate it. Refreshing the host page requires signing in again.

Choose **Nueva reserva**. Pick dates only. Check-in is 15:00 and checkout is 11:00 in America/Bogota. Previously saved times are retained. Use / for the host dashboard and /booking for every guest. **Copiar mensaje** copies the Spanish invitation with its link and code while the code is visible. Send it privately. The code alone grants access. New codes have 16 random characters grouped in fours. Case, spaces and hyphens are optional. Older links redirect in the browser to /booking and previously issued 24-character codes remain case sensitive. Only the hashed code is stored. The server clears the code hash when the guest count is reached and rejects all codes at checkout. **Revocar** disables access immediately. **Nuevo código de registro** replaces the code for the same URL while spaces remain. Old full bookings also reject their original codes. The local URL works on this computer only.

The lead can add the whole group or return to add missing people. First submission sets purpose and plate. Document type plus uppercased number ignoring whitespace identifies a guest within one booking. Retries preserve the original record. Regular registration and individual correction codes never display saved guest details. Required fields block incomplete records. Blank slots show all missing fields. **Actualizar** reloads the host view.

Copy each row manually into Turista / Huésped. Order is unit, window, names, first surname, optional second surname, birth date, document type, number, email, international phone, residence country and city, departure country and city, purpose and optional plate. Only tick **Turista aprobado** after confirming approval. Particular is independent.

## Reopening a booking

- **Ampliar grupo** sets a higher total (up to 50) and issues a fresh code. The first submission’s trip purpose and plate stay unchanged.
- **Corregir reserva** grants access to the entire group. Verify the lead privately before sharing. Anyone holding the code can read and edit the submitted personal details until the first save, revocation, 30 minutes or checkout, whichever comes first. Previously viewed information cannot be recalled. Increase the maximum in this dialog to allow extra guests. The expected count increases only for actual additions. Existing rows cannot be removed. Edited guests need tourist review again. Unchanged guests keep their approvals. Trip purpose and plate can also be corrected. Older guest entries can be left unchanged or completed individually.
- **Pedir corrección** issues a one-use code for the selected person. Send it only to that guest. The original record stays intact until a valid replacement is received. The replacement returns to pending in Vecindapp. Particular is retained only for an unchanged document type and number.
- Only one code works per booking at a time. If correcting a partial group, issue another registration code afterwards to fill remaining places. Refresh before approving corrected records.
- Closing access blocks guest operations. The static page remains public. Malformed codes are rejected before a document lookup. Well-formed requests can still consume API and database quota. Each worker allows 12 guest requests per source and 60 total per rolling minute across open and submit. This is a best-effort throttle. Proxy headers, scaling and worker restarts can affect it. It is not a distributed or edge limit. No CAPTCHA is enabled. Keep the Firestore hash field indexed. Lookup uses a single-field equality query and rejects ambiguous matches.

Guests under 18 on arrival show a notice in both views. The app does not verify parental authorization or submit to SIRE. The trip purposes are descriptive choices, not official reporting codes.

## Deletion

Sign in, choose **Revisar → Eliminar reserva** and confirm. This removes the entire SQLite row or Firestore document including guests, authorizations and code hash. Backups, copied text and records in external systems have separate retention.

## Tests

With local.py running on port 8080, run in a second terminal with modern Python and OpenSSL.

```sh
python3 -m venv .venv
.venv/bin/pip install -r api/requirements.txt playwright
.venv/bin/playwright install chromium
.venv/bin/python -m unittest -v test_api test_firestore
.venv/bin/python smoke.py
```

API tests call the Functions handler with simulated platform principals and in-memory SQLite. Browser smoke uses a synthetic booking and deletes it on success. Test dates assume execution before March 2035.

## Before deployment

- Use a dedicated Azure Static Web App with web as static root, no frontend build and api as the managed Python Functions source. Use a supported Python runtime with OpenSSL. Never publish the repo root, local server, keys or database.
- Enable Microsoft Entra login at /.auth/login/aad and grant the custom host role only to trusted hosts. All hosts share all bookings. Keep the API accessible to anonymous guests. The function trusts the platform-injected x-ms-client-principal header only behind SWA. Never expose this handler directly. Verify spoofed headers are stripped and anonymous and ordinary signed-in users cannot access host operations.
- Use the dedicated Firebase project's default Firestore database. Check the Rules tab against firestore.rules. The API creates bookings automatically. Server access uses IAM. Grant a dedicated guest-api service account Cloud Datastore User in this isolated project. This role covers all documents in the project.
- For managed Functions store the service account JSON as FIRESTORE_SERVICE_ACCOUNT_JSON in Azure Static Web Apps backend environment variables only. Keep keys outside the repository, restrict access and rotate regularly. Do not use a Firebase Admin or project owner key. Avoid preview deployments with production secrets.
- Test real identity propagation, Firestore reads, conditional updates, conflicts and deletion in isolation before accepting guests. Review retention, backups, privacy notice, rate limits and access controls. Keep body/header capture and sensitive diagnostics off. The MVP loads all bookings for host review and is intended for small volumes.
