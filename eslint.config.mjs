import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    "src/components/originkit/**",   // vendored third-party, kept as-is
    "_e2e/**",                        // E2E test scripts (CommonJS, not app code)
    ".agents/**",                     // agent skills & external test harness scripts
    ".claude/**",                     // agent skills mirrors
    ".reticle/**",                    // temporary testing runs
  ]),
]);

export default eslintConfig;
