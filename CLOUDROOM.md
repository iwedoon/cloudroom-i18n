# Русский язык для Cloudroom

Копия плагина [Interface Language](https://github.com/arzner/bb-plugin-i18n)
(MIT, Alexander Arzner и nick8cyber), исправленная под Cloudroom и дополненная
переводом его собственных надписей. Проверено на Cloudroom v221.

## Установка

Репозиторий приватный: на новом компьютере один раз войди в GitHub.

```sh
gh auth login
gh auth setup-git
room-cli plugin install "git:https://github.com/iwedoon/cloudroom-i18n.git@>=1.0.0"
```

Подтверди установку в окне Cloudroom, затем выбери «Русский» в
Settings → Plugins → Interface Language.

Обновить плагин: `room-cli plugin update i18n`.
Удалить: `room-cli plugin remove i18n`.

## Как доперевести после обновления Cloudroom

Попроси агента: «допереведи Cloudroom» (навык `cloudroom-translate`). Вручную:

```sh
git clone https://github.com/iwedoon/cloudroom-i18n.git && cd cloudroom-i18n
npm ci --ignore-scripts
node tools/cloudroom/translate.mjs collect   # непереведённое → work-cloudroom/in
# перевести in/NN.tsv в out/NN.tsv, инструкция: tools/cloudroom/PROMPT.md
node tools/cloudroom/translate.mjs check
node tools/cloudroom/translate.mjs merge     # → dict/ru
npm run dict
npx vitest run src
room-cli plugin build .
```

Затем подними `version` в `package.json`, сделай коммит и тег `vX.Y.Z`,
отправь их, и на каждом компьютере выполни `room-cli plugin update i18n`.

`collect` берёт файлы установленного Cloudroom. Если он их не нашёл, передай
`--dist <…/room-runtime/server/dist>`.

## Что остаётся английским

`tools/cloudroom/skip.json` хранит то, что решено не переводить: обрывки фраз,
промпты агентам, код, а также слишком общие шаблоны. Шаблон «Edit {name}»
подходит и к чужому тексту и переводит его наполовину, поэтому `merge` такие
отсеивает. Чтобы вернуть надпись в работу, удали её из этого файла.

Поправить один перевод: измени его в `dict/ru/src/*.json`, затем `npm run dict`.

## Отличия от оригинала

- `src/version-line.tsx`: в SDK Cloudroom нет `experimental_useExperiment`,
  без правки плагин не собирается; строка с версией в настройках скрыта.
- `src/translate.ts`, `src/translator.ts`: названия тредов узнаются и по
  классу Cloudroom `room-thread-title`, чтобы они не переводились.
- `dict/ru/src/cloudroom*.json`, `dict/ru/patterns.json`: переводы Cloudroom.

Часть тестов в `tools/` и `server.test.ts` на Windows падает и в оригинале
(переносы строк, несобранный better-sqlite3).
