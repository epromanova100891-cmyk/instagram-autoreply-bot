# Автоответчик Instagram

Бесплатная веб-панель автоответов для профессионального аккаунта Instagram. Работает через официальный **Instagram API with Instagram Login** и вебхуки Meta.

Отвечает на:

- сообщения, реакции, кнопки и вложения в Direct
- репосты Reels в Direct и комментарии к Reels/постам (личный ответ через `recipient.comment_id` и публичный ответ)
- ответы, реакции и упоминания в Stories

Публичный ответ на комментарий и вступительная фраза для Stories и сообщений с Reels задаются списком: одна фраза на строку. Бот выбирает одну случайно. Личный ответ на комментарий и ответы в Direct остаются полным текстом гайда.

Пока `INSTAGRAM_ACCESS_TOKEN` не задан, приложение работает в режиме симулятора: правила, проверка и журнал доступны, живые сообщения в Instagram не уходят.

## Запуск

```bash
npm install
cp .env.example .env.local
# заполните ADMIN_PASSWORD и META_WEBHOOK_VERIFY_TOKEN
npm run dev
```

Откройте `http://localhost:3000`. Админка закрыта паролем `ADMIN_PASSWORD`. Эндпоинты `/api/webhook` и `/api/health` остаются публичными, чтобы Meta могла достучаться до вебхука.

## Секреты

| Переменная | Зачем |
| --- | --- |
| `ADMIN_PASSWORD` | Вход в панель. Пока не задан, админка закрыта. |
| `META_WEBHOOK_VERIFY_TOKEN` | Проверка вебхука Meta (`GET /api/webhook`). |
| `INSTAGRAM_ACCESS_TOKEN` | Instagram User access token. Без него включён симулятор. |
| `META_APP_SECRET` | Необязательно. Проверка `X-Hub-Signature-256`. |

## Вебхук

- `GET /api/webhook` — рукопожатие Meta (`hub.mode=subscribe`)
- `POST /api/webhook` — входящие события Direct, комментариев и Stories

Ответы отправляются на `POST https://graph.instagram.com/{version}/me/messages`.

Подробная инструкция на русском — во вкладке «Подключение Meta» в панели.

## Railway

Образ собирается из `Dockerfile`.

- Сборка: `npm ci && npm run build`
- Запуск: `npm start` — слушает `0.0.0.0` и порт `PORT`, иначе `3000`
- Проверка: `GET /api/health`
- Вебхук: `https://<домен>/api/webhook`
- Вход в панель: `ADMIN_PASSWORD`

Смонтируйте том Railway в `/data` и задайте `DATABASE_PATH=/data/bot.db`. В этом каталоге лежат база и файлы WAL.
