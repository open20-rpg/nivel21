// Conventional Commits (https://www.conventionalcommits.org): feat → Nuevo, perf → Mejora, fix → Corrección in the release notes.
export default {
  extends: ["@commitlint/config-conventional"],
  rules: { "subject-case": [0], "body-max-line-length": [0] },
};
