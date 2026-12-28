import js from "@eslint/js";

const common = {
  ecmaVersion: 2023,
  sourceType: "module",
};

const rules = {
  eqeqeq: "error",
  "no-var": "error",
  "prefer-const": "error",
  // Never run text as code.
  "no-eval": "error",
  "no-implied-eval": "error",
  "no-new-func": "error",
  // Likely bugs.
  "array-callback-return": "error",
  "default-case-last": "error",
  "no-param-reassign": "error",
  "no-self-compare": "error",
  "no-shadow": "error",
  "no-throw-literal": "error",
  "prefer-promise-reject-errors": "error",
  // Simpler code.
  complexity: ["error", 20],
  "max-depth": ["error", 4],
  "max-params": ["error", 4],
  "no-else-return": "error",
  "no-unneeded-ternary": "error",
  "no-useless-return": "error",
  "object-shorthand": "error",
  "prefer-template": "error",
};

export default [
  {
    ignores: ["coverage/**", "dist/**", "src/vendor/**", "node_modules/**", "test-results/**", "playwright-report/**"],
  },
  js.configs.recommended,
  {
    files: ["src/**/*.js"],
    languageOptions: {
      ...common,
      globals: {
        URLSearchParams: "readonly",
        OffscreenCanvas: "readonly",
        createImageBitmap: "readonly",
        fetch: "readonly",
        navigator: "readonly",
        chrome: "readonly",
        document: "readonly",
        window: "readonly",
        console: "readonly",
        confirm: "readonly",
        URL: "readonly",
        location: "readonly",
        setTimeout: "readonly",
        clearTimeout: "readonly",
        AbortController: "readonly",
        AbortSignal: "readonly",
        setInterval: "readonly",
        clearInterval: "readonly",
        File: "readonly",
        DataTransfer: "readonly",
        TextEncoder: "readonly",
        crypto: "readonly",
        atob: "readonly",
        btoa: "readonly",
        Blob: "readonly",
        TextDecoder: "readonly",
        DecompressionStream: "readonly",
        Event: "readonly",
        CSS: "readonly",
        MutationObserver: "readonly",
      },
    },
    rules,
  },
  {
    files: ["tests/**/*.js", "scripts/**/*.mjs", "*.config.js"],
    languageOptions: {
      ...common,
      globals: {
        process: "readonly",
        chrome: "readonly",
        console: "readonly",
        document: "readonly",
        window: "readonly",
        URL: "readonly",
        structuredClone: "readonly",
        setTimeout: "readonly",
        clearTimeout: "readonly",
        AbortController: "readonly",
        fetch: "readonly",
        File: "readonly",
        Blob: "readonly",
        Buffer: "readonly",
        TextEncoder: "readonly",
        TextDecoder: "readonly",
      },
    },
    rules,
  },
];
