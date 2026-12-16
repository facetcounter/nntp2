import prettier from "eslint-config-prettier";
import jsxA11y from "eslint-plugin-jsx-a11y";
import reactHooks from "eslint-plugin-react-hooks";
import { defineConfig, globalIgnores } from "eslint/config";
import tseslint from "typescript-eslint";

export default defineConfig(
  // me/, connections/, ghosts/ and members/ hold content, which is other people's and is signed.
  globalIgnores(["me/", "connections/", "ghosts/", "members/", "site/dist/"]),
  { linterOptions: { reportUnusedDisableDirectives: "error" } },
  {
    files: ["**/*.{ts,tsx}"],
    extends: [tseslint.configs.recommendedTypeChecked],
    languageOptions: { parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname } },
    rules: {
      // The runner waits for each test, so the promise `test` returns is not lost.
      "@typescript-eslint/no-floating-promises": [
        "error",
        { allowForKnownSafeCalls: [{ from: "package", name: "test", package: "node:test" }] },
      ],
    },
  },
  {
    files: ["app/web/**/*.{ts,tsx}", "site/**/*.{ts,tsx}"],
    extends: [reactHooks.configs.flat.recommended, jsxA11y.flatConfigs.recommended],
    rules: {
      // A warning does not fail the check, and a missing dependency is a bug.
      "react-hooks/exhaustive-deps": "error",
      "no-restricted-syntax": [
        "error",
        {
          selector: ":matches(ClassDeclaration, ClassExpression)[superClass.name=/^(Pure)?Component$/]",
          message: "Write every component as a function.",
        },
        {
          selector: ":matches(ClassDeclaration, ClassExpression)[superClass.property.name=/^(Pure)?Component$/]",
          message: "Write every component as a function.",
        },
        {
          selector: "JSXAttribute[name.name='dangerouslySetInnerHTML']",
          message: "Posts are written by other people. Never put their text in the page as HTML.",
        },
        {
          selector: "Property[key.name='dangerouslySetInnerHTML']",
          message: "Posts are written by other people. Never put their text in the page as HTML.",
        },
      ],
    },
  },
  prettier,
);
