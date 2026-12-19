// backend/eslint.config.js
//
// The backend's own ESLint config. Before this file existed, `eslint` here
// walked up to the frontend's eslint.config.js: browser globals, React rules,
// and a typescript-eslint that needs ESLint 9 while the backend had 8, so every
// .ts file crashed the linter and every .js file got no rules at all.
//
// The rule that earns this file its keep is no-floating-promises: a promise
// nobody awaits or catches. On a wallet write or a settlement step that is a
// silent lost update, and on Express 4 an unawaited rejection hangs the
// request. It needs type information, so it runs on the TypeScript under src/
// (the files tsconfig.json covers). Deliberate fire-and-forget calls say so
// with `void`, which the rule accepts.

import js from "@eslint/js";
import globals from "globals";
import tseslint from "typescript-eslint";

const UNUSED_VARS = {
  ignoreRestSiblings: true,
  argsIgnorePattern: "^_",
  varsIgnorePattern: "^_",
  caughtErrors: "none",
};

export default tseslint.config(
  { ignores: ["dist/**", "node_modules/**", "data/**", "fixtures/**"] },
  {
    files: ["**/*.{js,mjs,ts}"],
    extends: [js.configs.recommended],
    languageOptions: {
      ecmaVersion: 2023,
      sourceType: "module",
      globals: globals.node,
    },
    rules: {
      // `const { secret, ...rest } = row` is how a field is kept out of a
      // response here, and `_name` marks a value that is unused on purpose.
      "no-unused-vars": ["error", UNUSED_VARS],
    },
  },
  {
    files: ["**/*.ts"],
    extends: [...tseslint.configs.recommended],
    rules: {
      "@typescript-eslint/no-unused-vars": ["error", UNUSED_VARS],
      // Warned, not refused: the Story Builder payloads and the school document
      // are typed `any` until their shapes are written down (with zod, in the
      // Express 5 step). The warnings are that to-do list.
      "@typescript-eslint/no-explicit-any": "warn",
    },
  },
  {
    files: ["src/**/*.ts"],
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      "@typescript-eslint/no-floating-promises": [
        "error",
        {
          // node:test's test() returns a promise the runner itself tracks;
          // awaiting it in a test file would serialise nothing and mean nothing.
          allowForKnownSafeCalls: [
            { from: "package", name: ["test", "describe", "it", "suite"], package: "node:test" },
          ],
        },
      ],
    },
  },
);
