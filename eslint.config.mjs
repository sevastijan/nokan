import { dirname } from "path";
import { fileURLToPath } from "url";
import { FlatCompat } from "@eslint/eslintrc";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const compat = new FlatCompat({
  baseDirectory: __dirname,
});

const eslintConfig = [
  ...compat.extends("next/core-web-vitals", "next/typescript"),
  {
    // node:test suites: loose fixtures and a `useTestDatabase()` helper that is not a React hook
    files: ["tests/**/*.ts"],
    rules: {
      "@typescript-eslint/no-explicit-any": "off",
      "react-hooks/rules-of-hooks": "off",
    },
  },
  {
    // Design system guard (NG-71): screens use design tokens only, so slate/gray
    // classes and text below 12px are rejected in src/app. Primitives in
    // src/components (avatar initials, nav glyphs) may size glyphs on their own.
    files: ["src/app/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-syntax": [
        "error",
        {
          selector: "Literal[value=/\\b(slate|gray)-[0-9]/], TemplateElement[value.raw=/\\b(slate|gray)-[0-9]/]",
          message: "Use design tokens (bg-bg-*, text-fg*, border-border*) instead of slate/gray classes.",
        },
        {
          selector: "Literal[value=/text-\\[([0-9]|1[01])px\\]/], TemplateElement[value.raw=/text-\\[([0-9]|1[01])px\\]/]",
          message: "Nothing below 12px: use text-caption.",
        },
      ],
    },
  },
];

export default eslintConfig;
