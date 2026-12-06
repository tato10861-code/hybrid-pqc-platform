import { z } from "zod";

export const CreateKeySchema = z.object({
  key_type: z.enum(["kem", "sig"]),
  algo_suite: z.enum(["hybrid-kem-x25519-mlkem768", "hybrid-sig-ed25519-mldsa65"]),
  ttl_days: z.number().min(1).max(3650).optional(),
  metadata: z.record(z.string().max(128), z.string().max(256)).refine(
    (value) => Object.keys(value).length <= 32,
    "metadata cannot contain more than 32 entries",
  ).optional(),
}).superRefine((value, ctx) => {
  const expectedType = value.algo_suite.startsWith("hybrid-kem-") ? "kem" : "sig";
  if (value.key_type !== expectedType) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["key_type"],
      message: `key_type must be ${expectedType} for ${value.algo_suite}`,
    });
  }
});

export type CreateKeyRequest = z.infer<typeof CreateKeySchema>;
