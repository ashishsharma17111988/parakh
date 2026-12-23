import js from "@eslint/js";

const common = {
  ecmaVersion: 2023,
  sourceType: "module",
};

export default [
  { ignores: ["dist/**", "node_modules/**", "test-results/**", "playwright-report/**"] },
  js.configs.recommended,
  {
    files: ["src/**/*.js"],
    languageOptions: {
      ...common,
      globals: { chrome: "readonly", document: "readonly", window: "readonly", console: "readonly", URL: "readonly" },
    },
    rules: { eqeqeq: "error", "no-var": "error", "prefer-const": "error" },
  },
  {
    files: ["tests/**/*.js", "scripts/**/*.mjs", "*.config.js"],
    languageOptions: {
      ...common,
      globals: { process: "readonly", console: "readonly", document: "readonly", URL: "readonly", structuredClone: "readonly", setTimeout: "readonly" },
    },
    rules: { eqeqeq: "error", "no-var": "error", "prefer-const": "error" },
  },
];
