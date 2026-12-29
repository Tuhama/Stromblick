import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // The first synth loads and checks all of the CDK: about 4 seconds on a PC, and Vitest stops a
    // test after 5.
    testTimeout: 30_000,
  },
});
