import js from "@eslint/js";

const common = {
  ecmaVersion: 2023,
  sourceType: "module",
};

export default [
  { ignores: ["dist/**", "src/vendor/**", "node_modules/**", "test-results/**", "playwright-report/**"] },
  js.configs.recommended,
  {
    files: ["src/**/*.js"],
    languageOptions: {
      ...common,
      globals: { URLSearchParams: "readonly", OffscreenCanvas: "readonly", createImageBitmap: "readonly", fetch: "readonly", navigator: "readonly", chrome: "readonly", document: "readonly", window: "readonly", console: "readonly", confirm: "readonly", URL: "readonly", location: "readonly", setTimeout: "readonly", clearTimeout: "readonly", AbortController: "readonly", AbortSignal: "readonly", setInterval: "readonly", clearInterval: "readonly", File: "readonly", TextEncoder: "readonly", crypto: "readonly", atob: "readonly", btoa: "readonly", Blob: "readonly", TextDecoder: "readonly", DecompressionStream: "readonly" },
    },
    rules: { eqeqeq: "error", "no-var": "error", "prefer-const": "error" },
  },
  {
    files: ["tests/**/*.js", "scripts/**/*.mjs", "*.config.js"],
    languageOptions: {
      ...common,
      globals: { process: "readonly", chrome: "readonly", console: "readonly", document: "readonly", URL: "readonly", structuredClone: "readonly", setTimeout: "readonly", clearTimeout: "readonly", AbortController: "readonly", fetch: "readonly", File: "readonly", Blob: "readonly", Buffer: "readonly", TextEncoder: "readonly", TextDecoder: "readonly" },
    },
    rules: { eqeqeq: "error", "no-var": "error", "prefer-const": "error" },
  },
];
