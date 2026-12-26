---
name: cloudroom-translate
description: "Translate Cloudroom's new interface strings into Russian and publish the plugin. Use when the user asks to finish or fix the Russian translation of Cloudroom («допереведи Cloudroom»)."
---

# Finish the Russian translation of Cloudroom

1. Work in a clone of https://github.com/iwedoon/cloudroom-i18n (run `gh auth login` first if you will push), never in the plugin's installed folder. Pull, then `npm ci --ignore-scripts`.
2. Follow `CLOUDROOM.md`, section «Как доперевести»: `collect`, translate, `check`, `merge`, `npm run dict`, tests, build.
3. Translate by `tools/cloudroom/PROMPT.md`. Up to about 300 lines do it yourself; more goes to child threads on a Sonnet model at low effort, at most 3 at once, each with its own file numbers.
4. A test of `src/` that fails after `merge` and names a half-translated text means a template is too broad: remove it from `dict/ru/patterns.json` and add its shape to `tools/cloudroom/skip.json`.
5. Raise `version` in `package.json`, commit. Ask the user before pushing the commit and its tag `vX.Y.Z`; then `room-cli plugin update i18n`, which the user approves in the app.
