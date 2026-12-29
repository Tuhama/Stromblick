import { describe, expect, it } from "vitest";
import { resolveEnvironment } from "./environment";

const SIGNED_IN = "111111111111";
const OTHER = "222222222222";

describe("resolveEnvironment", () => {
  it("needs no account, so synth works without AWS credentials", () => {
    expect(resolveEnvironment({})).toEqual({ region: "eu-central-1" });
  });

  it("uses the signed-in account, always in Frankfurt", () => {
    expect(resolveEnvironment({ CDK_DEFAULT_ACCOUNT: SIGNED_IN })).toEqual({
      account: SIGNED_IN,
      region: "eu-central-1",
    });
  });

  it("accepts the expected account", () => {
    const env = resolveEnvironment({
      CDK_DEFAULT_ACCOUNT: SIGNED_IN,
      STROMBLICK_AWS_ACCOUNT: SIGNED_IN,
    });
    expect(env.account).toBe(SIGNED_IN);
  });

  it("refuses another account than the expected one", () => {
    expect(() =>
      resolveEnvironment({ CDK_DEFAULT_ACCOUNT: OTHER, STROMBLICK_AWS_ACCOUNT: SIGNED_IN }),
    ).toThrow(/STROMBLICK_AWS_ACCOUNT/);
  });

  it("treats an empty variable as unset", () => {
    expect(resolveEnvironment({ CDK_DEFAULT_ACCOUNT: "", STROMBLICK_AWS_ACCOUNT: "" })).toEqual({
      region: "eu-central-1",
    });
  });
});
