# Hisaab Didi · हिसाब दीदी

A Hindi-first voice ledger for a domestic worker and an employer. Try the [investor demo](https://asce-911.github.io/hisaab-didi/) in Chrome. The Hindi and Hinglish interfaces use the same account data. All sample exercises run in a separate local ledger.

## Run

```sh
docker compose up --build
```

Open [localhost on port 3000](http://localhost:3000). The React and Tailwind build includes its fonts and serves from Nginx. Startup requires no API keys or environment file.

## A two-minute walkthrough

1. Open **नमूना खाता** and say **इस महीने का हिसाब**. The balance comes from the agreed salary, confirmed leaves and confirmed advances.
2. Say **ठीक है**, switch to **मैं मैडम हूँ**, then say **ठीक है** again. The employer can now demonstrate the simulated payment.
3. Say **नहीं, ये गलत है** and give the date of an advance. Open the disputed entry, listen to its available recording, and choose **आपत्ति सुलझाएँ**. Both roles must agree to keep or void it.
4. Use **डेमो चलाएँ** for scripted speech, including low-confidence and noisy input. **मेरा खाता खोलें** opens a separate book. Choose the employer role to propose pay and leave terms, then switch roles to confirm them.

The calculation uses a 30-day salary basis. Confirmed leave above the allowance costs one thirtieth of the monthly pay per day. Workdays in the readout are the days credited under that convention. Pending and disputed items must be resolved before month-end approval. Extra work records a note.

## Voice, storage and scope

Speech recognition starts in hi-IN. Two failed attempts enable tap controls and the next recognition uses en-IN. Hindi speech synthesis runs at rate 0.9 when a compatible voice is available. Use HTTPS or localhost for microphone access. The browser may process speech through its own remote service.

Each role chooses whether to keep recordings. Local recordings can be replayed and erased from the privacy controls. Existing accounts retain their localStorage key. A failed write leaves the previous account intact. Local data belongs to the browser profile and origin. Clearing site data removes it.

The demo simulates both people on one device. Their role selections are self-asserted. Independent identities, cross-device delivery, account recovery, telephony, WhatsApp and payment processing would require additional services before using it as a shared payroll system.

## Development and verification

With Node 22 or later:

```sh
npm ci
npm test
npm run build
npm run dev
```

Run `node browser-check.mjs` in a second terminal against the running app. On Linux, install the browser first with `npx playwright install --with-deps chromium`. On Windows the suite uses installed Chrome. An optional URL argument targets a different build.

CI runs the ledger tests, launches Docker Compose, checks port 3000, and exercises the served site in Chromium before publishing the tested bundle. Browser coverage includes both languages, sample isolation, pay setup, approvals, objections, storage errors, accessibility scans, mobile widths, simulated recognition and recorder playback. Device-specific recognition accuracy requires testing with speakers on real phones.
