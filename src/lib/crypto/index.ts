export * from "./hybrid-kem";
export * from "./hybrid-sig";

export const ALGO_SUITES = {
  "hybrid-kem-x25519-mlkem768": {
    label: "X25519 + ML-KEM-768",
    type: "kem" as const,
    classicalBits: 128,
    pqcBits: 192,
    nistLevel: 3,
    publicKeyBytes: 32 + 1184,
    ciphertextBytes: 32 + 1088,
  },
  "hybrid-sig-ed25519-mldsa65": {
    label: "Ed25519 + ML-DSA-65",
    type: "sig" as const,
    classicalBits: 128,
    pqcBits: 128,
    nistLevel: 3,
    publicKeyBytes: 32 + 1952,
    signatureBytes: 64 + 3309,
  },
} as const;

export type AlgoSuiteId = keyof typeof ALGO_SUITES;
