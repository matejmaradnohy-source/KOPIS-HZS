# KOPIS – HZS Praha RP
Potřebuje Node.js 24, žádné další balíčky.

Test na vlastním počítači (Linux/macOS): `DEV_LOGIN=1 node server.js`, pak otevřete http://localhost:3000/dev
Windows PowerShell: `$env:DEV_LOGIN=1; node server.js`

## Nasazení
1. Hosting, na kterém trvale běží Node.js a zůstávají soubory (VPS). Před ním HTTPS proxy.
2. DNS: přidejte záznam `kopis.pozarnici.eu` na tento server. Stávající web se nemění.
3. Discord Developer Portal: nová aplikace, redirect `https://kopis.pozarnici.eu/callback`.
4. Zkopírujte `.env.example` na `.env`, vyplňte a spusťte `node --env-file=.env server.js`.
5. Zálohujte soubor `kopis.db`. Po restartu se uživatelé přihlašují znovu.

## API pro GINA
Hlavička `Authorization: Bearer <GINA_TOKEN>`.
`GET /api/gina/state` vrátí otevřené události a vozidla. `POST /api/gina/status` přijme `{"vehicle":"PAA 131","status":2}`.
Token nepatří do veřejného kódu webu v prohlížeči.
