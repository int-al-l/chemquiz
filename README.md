# ChemQuiz

Сайт с карточками: Study (интервальные повторения), Play (квиз для одного) и Multiplayer (игра на большом экране, ответы с телефонов).

## Запуск

Нужен Node.js 22.18 или новее.

```
npm install
npm run build
npm start
```

Сайт откроется на http://localhost:3000. Для разработки: `npm run dev` (страницы обновляются сами). Проверки: `npm test` и `npm run typecheck`.

После новой сборки сервер нужно перезапустить.

## Вход через Odan

Пока `ODAN_ISSUER` не задан, вместо Odan открывается учебная форма: любое имя, без пароля. **Для открытого сайта она не годится:** по имени можно войти в чужой аккаунт. При `NODE_ENV=production` сервер с ней не запустится, если не указать `ALLOW_DEMO_SIGN_IN=1`.

У администраторов Odan нужно попросить доступ по OpenID Connect и сообщить им адрес возврата `https://ВАШ-САЙТ/auth/callback`. Полученные данные задаются переменными:

| Переменная | Что это |
| --- | --- |
| `ODAN_ISSUER` | адрес сервера входа |
| `ODAN_CLIENT_ID`, `ODAN_CLIENT_SECRET` | данные сайта в Odan |
| `ODAN_SCOPE` | по умолчанию `openid profile email` |
| `ODAN_PROFILE_URL` | куда ведёт Edit in Odan |
| `PUBLIC_URL` | адрес сайта, например `https://quiz.example.org` |

Если Odan использует SAML, а не OpenID Connect, меняется только `server/auth.ts`.

## Другие переменные

| Переменная | По умолчанию |
| --- | --- |
| `PORT`, `HOST` | `3000`, `0.0.0.0` |
| `DB_FILE` | `data/chemquiz.db` |
| `UPLOADS_DIR` | `data/uploads` |
| `TRUST_PROXY=1` | выключено; включить за nginx или другим прокси |
| `LOG=1` | выключено |

Резервная копия: файл базы и папка `data/uploads`. Прокси должен пропускать WebSocket по адресу `/ws`. Игры хранятся в памяти одного процесса: при перезапуске сервера они заканчиваются, поэтому запускать несколько копий сервера нельзя.

## Где что лежит

- `server/srs.ts`, `server/study.ts`: расписание повторений, новые карточки на день, числа «осталось сегодня»
- `server/live.ts`: правила Multiplayer и очки
- `shared/level.ts`: опыт и уровни
- `shared/achievements.ts`, `server/achievements.ts`: достижения, которые открывают аватары
- `server/app.ts`: все адреса сервера; `server/auth.ts`: вход
- `shared/quiz.ts`: как составляются вопросы
- `client/src/pages`: страницы; `client/src/ui.tsx`: общие элементы; `client/src/style.css`: цвета и размеры
- `data/decks.json`, `data/img`: стартовые колоды и папки; `data/photos.json`: источник каждого фото

## Перед публикацией

Права на фотографии не проверены. Источники записаны в `data/photos.json`: большая часть из каталога SYNTHWARE, часть с Wikimedia Commons (лицензии CC BY-SA требуют подписи автора, на сайте её пока нет), у остальных источник неизвестен.
