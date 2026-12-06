import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  combineHybridKemSharedSecrets,
  HYBRID_KEM_COMBINER_LABEL,
} from "../../src/lib/crypto/hybrid-kem.ts";

type CombinerVector = {
  label: string;
  inputs: Record<"ss_x25519" | "ss_mlkem" | "ek_x25519" | "ek_mlkem", string>;
  expected: { expected_output: string };
};

const vector = JSON.parse(
  readFileSync(join(process.cwd(), "test-vectors/hybrid-kem-combiner-v1.json"), "utf8"),
) as CombinerVector;

const hex = (value: string) => new Uint8Array(Buffer.from(value, "hex"));


test("hybrid KEM combiner matches the shared v1 vector", () => {
  assert.equal(HYBRID_KEM_COMBINER_LABEL, vector.label);
  const result = combineHybridKemSharedSecrets(
    hex(vector.inputs.ss_x25519),
    hex(vector.inputs.ss_mlkem),
    hex(vector.inputs.ek_x25519),
    hex(vector.inputs.ek_mlkem),
  );
  assert.equal(Buffer.from(result).toString("hex"), vector.expected.expected_output);
});

test("hybrid KEM combiner rejects malformed component lengths", () => {
  assert.throws(
    () => combineHybridKemSharedSecrets(new Uint8Array(31), hex(vector.inputs.ss_mlkem), hex(vector.inputs.ek_x25519), hex(vector.inputs.ek_mlkem)),
    /Malformed X25519 shared secret/,
  );
  assert.throws(
    () => combineHybridKemSharedSecrets(hex(vector.inputs.ss_x25519), hex(vector.inputs.ss_mlkem), hex(vector.inputs.ek_x25519), new Uint8Array(1183)),
    /Malformed ML-KEM recipient public key/,
  );
});
