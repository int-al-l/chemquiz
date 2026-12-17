# ChemQuiz v2 на микрокомпьютере

Рабочий каталог `~/chemquiz-v2` принадлежит пользователю, который запускает Docker Compose и пользовательский systemd. Это отдельный проект Compose. Публичный Tailscale Funnel на порту 10000 направляет трафик в nginx на `127.0.0.1:18418`. Приложение хранит SQLite и загруженные файлы в `data/`. Только контейнер Funnel получает сокет Tailscale.

## Установка на существующий сервер

1. Скопируйте содержимое этой папки в `~/chemquiz-v2/deploy/`. Обновляйте эти файлы вручную после проверки. Автоматически из GitHub берутся исходники приложения и тесты. Скрипты из загруженной ревизии на хосте не запускаются.
2. Сохраните текущие настройки и базу. В `~/chemquiz-v2` создайте `.env` по `deploy/env.example` с правами 600. Нужны DNS-имя Tailscale без порта, UID и GID владельца данных и идентификатор публичного клиента Odan с PKCE. Зарегистрируйте в Odan адрес `https://<имя-хоста>:10000/auth/callback`. Секрет для этого типа клиента не нужен.
3. Проверьте доступность образов из `deploy/compose.yaml` и Dockerfile. Для `chemquiz-funnel:manual` используется `docker build -t chemquiz-funnel:manual -f deploy/Dockerfile.funnel deploy`. Пометьте текущий образ приложения тегом `chemquiz-v2:live` и запишите полный SHA его коммита в `REVISION`.
4. Установите `deploy/compose.yaml` в рабочий каталог. В `deploy/nginx.conf.template` замените `__QUIZ_HOST__` именем хоста и сохраните как `nginx.conf` с правами 644. Проверьте `docker compose config --quiet`. Для запуска остановленной версии используйте `docker compose up -d --wait`.
5. Нужны Git, Bash, flock, timeout, curl, Python 3 с SQLite, Docker с BuildKit и Compose v2. Для работы без открытой сессии у пользователя должен быть включён linger.

```sh
cd ~/chemquiz-v2
chmod +x deploy/update.sh
mkdir -p ~/.config/systemd/user
cp deploy/chemquiz-v2-deploy.{service,timer} ~/.config/systemd/user/
systemctl --user daemon-reload
systemctl --user enable --now chemquiz-v2-deploy.timer
```

## Ошибки входа

Приложение пишет события `sso_error` даже при выключенном общем журнале запросов. Поля `stage` и `reason` показывают этап и причину сбоя. Время указано в UTC. Коды входа, cookie и токены в этих записях отсутствуют.

```sh
cd ~/chemquiz-v2
docker compose logs --no-color --no-log-prefix app | grep '"event":"sso_error"'
grep -H '"event":"sso_error"' backups/deploy-*/sso-errors.jsonl
```

При штатном обновлении `deploy/update.sh` сохраняет эти события рядом с копией базы до замены контейнера. Срок хранения совпадает со сроком хранения копии.

## Обновление и проверка

Таймер проверяет последнюю ревизию `v2` примерно раз в минуту после завершения предыдущей проверки. Несколько быстрых пушей могут попасть в одну сборку. Сборка, тесты и пробный запуск проходят до остановки сайта. Если к приложению подключены игроки, обновление откладывается. Во время замены приложения и nginx возможен краткий перерыв. Перед миграцией сохраняется копия SQLite. Хранятся десять последних копий успешных обновлений и копии неудачных попыток.

```sh
cd ~/chemquiz-v2
cat REVISION
docker compose ps
systemctl --user list-timers chemquiz-v2-deploy.timer
journalctl --user -u chemquiz-v2-deploy.service -n 40
systemctl --user start chemquiz-v2-deploy.service
```

При ошибке запуска или проверки Odan скрипт восстанавливает предыдущий образ и базу. Для ручной остановки обновлений используйте `systemctl --user stop chemquiz-v2-deploy.timer` и дождитесь завершения текущего задания. Предыдущий образ остаётся под тегом `chemquiz-v2:previous`. Перед ручным восстановлением остановите приложение и сохраните актуальную базу вместе с файлами WAL и SHM. Восстановление старого снимка отменяет изменения пользователей после него.

Чтобы выключить сайт, после завершения задания выполните `docker compose down`. После перезагрузки хоста контейнеры запускаются вручную. Пока Funnel остановлен, таймер сайт не поднимает.

## Проверка опубликованной версии

После деплоя сравните ответ `GET /revision.txt` с SHA ветки `v2` в GitHub.
При подготовке исходников `git archive` подставляет SHA коммита по правилу
из `.gitattributes`, а Vite копирует файл в корень сайта. При обычной
локальной сборке из рабочей копии в файле остаётся шаблон.
