# 📊 Gatus Uptime Status Page

> **Современная, безопасная и высокопроизводительная панель контроля работоспособности сервисов.** Панель интегрирована с системой мониторинга **Gatus** и оптимизирована для работы в условиях высокой нагрузки за счет прямого чтения и агрегации исторических данных из базы данных SQLite.

---

## 🔒 Архитектура и безопасность (Security & Performance)

Проект спроектирован с учетом жестких требований к производительности и безопасности данных:

```mermaid
flowchart TD
    Client[🌐 Клиентский Браузер] <-->|HTTPS / API Запросы| Proxy[🚀 Express Proxy Server]
    Proxy <-->|Localhost API / Port 8080| Gatus[⚙️ Gatus Engine]
    Proxy -->|Read-only Connection| SQLite[(🗄️ Gatus SQLite DB)]
    Gatus -->|Write Operations| SQLite
```

1. **Изоляция Gatus**: Интерфейс Gatus и его служебный API (`/api/v1/endpoints/statuses`) полностью закрыты от прямого внешнего доступа. Все запросы к ним совершает бэкенд локально по адресу `http://127.0.0.1:8080`.
2. **Прямая SQLite-агрегация**: История проверок больше не запрашивается через REST API Gatus, что предотвращает передачу избыточных сырых данных на клиент. Бэкенд считывает и агрегирует историю напрямую из базы данных SQLite Gatus (`better-sqlite3`), используя быстрые индексированные SQL-запросы.
3. **Безопасность транзакций (WAL-режим)**: Подключение к SQLite открывается строго в режиме **read-only** (`readonly: true, fileMustExist: true`) с прагмой `busy_timeout = 5000`. Соединение открывается исключительно на время выполнения транзакции и гарантированно освобождается, предотвращая блокировку файлов базы данных.
4. **Выравнивание таймзон**: Агрегация получасовых интервалов (за последние 24 часа) и ежедневных отчетов (за последние 60 дней) выполняется на уровне СУБД с приведением времени UTC к локальной таймзоне сервера через SQLite-модификатор `'localtime'`.
5. **Защита от DOS и ботов**: Бэкенд оснащен механизмами защиты от спама: лимитирование запросов (rate-limiting), ограничение объема входящих POST-запросов и скрытое поле (Honeypot) в форме отправки жалоб.

---

## 🚀 Быстрый старт

### Системные требования
* **Node.js**: Версия `18.0.0` или выше.
* **Сборочные инструменты (для Linux)**: Поскольку модуль базы данных `better-sqlite3` является нативным дополнением C++, перед установкой зависимостей в системе должны быть установлены компиляторы.

> [!NOTE]
> **Установка сборочных пакетов в Linux (Debian/Ubuntu):**
> ```bash
> sudo apt update
> sudo apt install -y build-essential python3
> ```

### 1. Установка проекта
Склонируйте репозиторий и установите все зависимости:
```bash
npm install
```

### 2. Настройка конфигурации (`.env`)
Создайте файл `.env` в корневом каталоге проекта на основе шаблона `.env.example`:
```env
# Порт, на котором будет запущен веб-сервер панели
PORT=2443

# Локальный URL API Gatus (используется для получения текущего статуса/пинга)
GATUS_API_URL=http://127.0.0.1:8080

# Путь к SQLite-базе данных Gatus
GATUS_DB_PATH=/opt/gatus/data/data.db

# Секретный токен авторизации администратора для автоматического создания инцидентов через POST-запросы
ADMIN_TOKEN=qfmUOZA8fYPzeut0hy57qYQUyIshVQoz!

# Хэш пароля администратора (bcryptjs хэш для авторизации в /admin)
ADMIN_PASSWORD_HASH=$2b$10$Ql5Sti7zlLb77bz4E4hlQum93nDnIC01upIOmHB7auib8UdZnyLQe

# Секретный ключ подписи сессий JWT
SESSION_SECRET=yi40u7dne11qe73f1eytpyxwnqjxpr7n
```

### 3. Запуск приложения

**Режим разработки (с автоперезапуском при изменении файлов):**
```bash
npm run dev
```

**Режим Production:**
```bash
npm start
```

После старта веб-интерфейс будет доступен по адресу: [http://127.0.0.1:2443](http://127.0.0.1:2443)

---

## ⚙️ Гибкая настройка интерфейса (`config.json`)

Панель автоматически инициализирует конфигурационный файл в каталоге `data/config.json`. Вы можете кастомизировать внешний вид и логику приложения без перезапуска сервера:

```json
{
  "title": "Uptime Status",
  "refreshInterval": 30,
  "defaultView": "d",
  "showReportBtn": true,
  "footerText": "© 2026 Uptime Status. Все права защищены.",
  "monitorMap": [
    { "pattern": "DE", "name": "Германия", "code": "de" },
    { "pattern": "FL", "name": "Финляндия", "code": "fi" },
    { "pattern": "NL", "name": "Нидерланды", "code": "nl" },
    { "pattern": "SW", "name": "Швеция", "code": "se" }
  ]
}
```

### Параметры конфигурации:
* **`title`**: Название панели, отображаемое на главной странице, в админ-панели и во вкладках браузера.
* **`refreshInterval`**: Интервал автоматического обновления данных (в секундах).
* **`defaultView`**: Режим отображения по умолчанию при первой загрузке: `"d"` (за 24 часа) или `"m"` (за 60 дней).
* **`showReportBtn`**: Показывать или скрывать кнопку "Сообщить о сбое" (`true` / `false`).
* **`footerText`**: Текст копирайта внизу страницы.
* **`monitorMap`**: Список сопоставлений паттернов имени Gatus (например, `DE 443`) с красивыми локализованными именами и флагами стран (ISO-код с сервиса [FlagCDN](https://flagcdn.com)).

---

## 🛠️ Развертывание в продакшене (Production Deployment)

### 1. Настройка службы Systemd
Для обеспечения непрерывной работы приложения настройте системную службу. Создайте файл `/etc/systemd/system/uptime-status.service`:

```ini
[Unit]
Description=Gatus Uptime Status Page Proxy
After=network.target

[Service]
Type=simple
User=node
WorkingDirectory=/var/www/uptime-status
EnvironmentFile=/var/www/uptime-status/.env
ExecStart=/usr/bin/node server.js
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
```

Активируйте и запустите службу:
```bash
sudo systemctl daemon-reload
sudo systemctl enable uptime-status
sudo systemctl start uptime-status
```

### 2. Настройка обратного прокси-сервера (Nginx)
Рекомендуется закрыть прямой доступ к Node.js-серверу извне и проксировать его через Nginx:

```nginx
server {
    listen 80;
    server_name status.yourdomain.com;
    return 301 https://$host$request_uri;
}

server {
    listen 443 ssl http2;
    server_name status.yourdomain.com;

    ssl_certificate /etc/letsencrypt/live/status.yourdomain.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/status.yourdomain.com/privkey.pem;

    location / {
        proxy_pass http://127.0.0.1:2443;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_cache_bypass $http_upgrade;
    }
}
```

---

## 💎 Панель администратора (`/admin`)

Панель администрирования доступна по пути `/admin` и предназначена для публикации официальных инцидентов (оповещений о технических работах или авариях) и обработки обращений пользователей.

### Функции безопасности:
* **Double Submit Cookie (CSRF)**: Все POST/PUT/DELETE запросы в панель проверяются на наличие валидного токена сессии в заголовке `X-CSRF-Token` и куках.
* **Защищенные сессии**: Для аутентификации используются JWT сессионные куки со временем жизни 12 часов с атрибутами `HttpOnly`, `SameSite=Strict`.
* **Защита от брутфорса**: Роут входа защищен лимитом в 5 попыток авторизации за 15 минут.
* **Генерация нового хэша пароля**:
  Хэш пароля создается в формате bcryptjs. Сгенерируйте его из консоли:
  ```bash
  node -e "const bcrypt = require('bcryptjs'); console.log(bcrypt.hashSync('ваш_пароль', 10));"
  ```
  Полученный хэш запишите в поле `ADMIN_PASSWORD_HASH` в файле `.env`.

---

## 📊 Структура хранения данных в SQLite Gatus

Для корректной работы бэкенд взаимодействует со следующими таблицами в базе данных Gatus:

* **`endpoints`**: Содержит список отслеживаемых узлов (id, ключ, название, группа).
* **`endpoint_results`**: Журнал результатов каждого опроса (успешность, временная метка в UTC-формате).
* **`endpoint_uptimes`**: Почасовые агрегированные данные о проверках (всего проверок, успешных проверок, unix-время начала часа).