# PQC Forge overview video: narration script

Length: about 100 seconds. Voice: calm, confident, plain English. Pace: about 150 words per minute.

The current video has no voiceover. Record this script (or have a professional narrator record it), then send the audio file and I will mux it into the video. The captions file is generated from the same text.

| Scene | Start | Narration |
|---|---|---|
| 1. title | 00:00 | PQC Forge is an enterprise platform for hybrid post-quantum cryptography. Here is how it works, and why it matters now. |
| 2. threat | 00:07 | Adversaries can record encrypted traffic today and decrypt it later, once a cryptographically relevant quantum computer exists. Data with long-term value is already at risk. |
| 3. standards | 00:16 | PQC Forge combines the NIST standards ML-KEM-768 for key exchange and ML-DSA-65 for signatures with the proven classical algorithms X25519 and Ed25519. The hybrid design stays secure while either family remains unbroken. |
| 4. product | 00:26 | The platform gives developers and security teams a single API for key exchange, signing, and key lifecycle management. |
| 5. arch | 00:34 | Every request is authenticated to a tenant, rate-limited, and audited. Private keys are sealed with AES-256-GCM before they reach the database. |
| 6. lifecycle | 00:44 | Keys move through a managed lifecycle. Rotation issues the replacement before demoting the old key, and revocation blocks private-key access immediately. |
| 7. controls | 00:53 | Security is designed in. Private keys are sealed at rest, API keys are stored only as keyed digests, and private material is never returned by the API. Every record is tenant-scoped, and production fails closed when a required secret is missing. |
| 8. api | 01:03 | Integration is a few REST calls. Here, a signature verifies, and a tampered message is rejected. |
| 9. evidence | 01:13 | Engineering quality is measured continuously. Unit, database, and post-quantum test suites, static analysis, container scanning, and software bills of materials all run in CI on every change. |
| 10. roadmap | 01:22 | We are transparent about where we are. The core platform is built and tested. Next: an independent security review, hardened production key management, and a clear path to third-party validation. We make no certification claims until they are earned. |
| 11. close | 01:32 | Explore the platform, the code, and the documentation today. |
