# Hisaab Didi

Hisaab Didi is a mobile-first, voice-led prototype for Sunita and her employer to agree on pay terms, log work and advances, and approve a monthly settlement. The two roles share one browser for the demo. It uses React, Tailwind, Web Speech, MediaRecorder and localStorage.

## Start with Docker

```sh
docker compose up --build
```

Open [http://localhost:3000](http://localhost:3000). The container serves the built app on port 3000. Startup needs no API keys, environment variables or `.env` file.

## Develop locally

```sh
npm ci
npm run dev
npm test
npm run build
```

## Try the prototype

Use Chrome on localhost or HTTPS for live voice. Press the mic, grant permission and say “Aaj nahi aayi”, “Paanch sau advance diya” or “Is mahine ka hisaab”. Switch roles to hear and approve a pending entry. The transcript and recognition confidence are available in **Voice debug**. If voice is unavailable, use the quick-action buttons or **Demo mode**.

- **Setup** — In Demo mode, choose **Madam banein**, **Tankhwa tay karein**, **Haan bolein**, **Didi banein**, and **Haan bolein**.
- **Settlement** — Start with the three sample entries. Pick **Mahine ka hisaab** and **Theek hai bolein**, switch roles, then pick **Theek hai bolein** again. The payment button simulates UPI without moving money.
- **Dispute** — After asking for the monthly hisaab, choose **Vivaad uthayein** and **12 tareekh bolein**. The other entries keep their statuses. Real mic entries can replay the original audio. Seed entries and scripted phrases have no audio recording.
- **Noise fallback** — Choose **Shor wala demo** twice. Choose **Kam confidence** to test the repeat-back at 0.65.

Ledger entries and available recordings are stored under this site's origin on the device. The browser may use its own remote speech recognition service, and speech synthesis depends on the voices available on the device. Demo mode processes the same intents without recording or sending audio. The browser prototype simulates both roles locally and has no phone, WhatsApp or payment integration.
