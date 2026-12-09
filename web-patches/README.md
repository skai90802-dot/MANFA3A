# Pending website changes (NOT tested, NOT deployed)

Written while the Macaly Cloud action limit was reached.

- `src/components/chat.tsx`: new file, copy to the same path in Macaly.
- `patches.json`: exact text replacements for `convex/app.ts`, `src/routes/index.tsx`, `src/routes/privacy.tsx`. Apply them with Macaly `edit_file`.
- `convex/schema.ts` and `convex/app.ts` (messages, sendMessage, generateUploadUrl) are already in Macaly, untested.

After applying: run `.sandbox/check-errors --strict`, preview, then publish.
