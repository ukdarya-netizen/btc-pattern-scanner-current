---
name: Workspace security dependency pins
description: Why shared Zod is on v4 and why postcss-selector-parser has a workspace override.
---

Use patched Zod 4 in the workspace catalog. The advisory affecting the former Zod 3 version is fixed from 4.6.6 onward, and `drizzle-zod` accepts Zod 4. Generated API schemas use the compatible core schema constructors; workspace typechecking passed after the major-version move.

Keep `postcss-selector-parser` pinned to 6.1.5 while the current Tailwind Typography dependency resolves the vulnerable 6.0.10 release.

**Why:** the advisories have no patched release in the existing Zod 3 line, and the transitive selector parser was below its fixed version.

**How to apply:** keep Zod workspace dependencies on the patched major and retain the parser override until the parent dependency resolves a fixed version itself; re-run `pnpm audit` after dependency updates.
