MIZAN ADS BUILDER — BACKEND
===========================
Ye pura system hai: builder panel + backend server.
Koi package install nahi karna, sirf Node.js chahiye.

APNE COMPUTER PAR CHALANA:
  SECRET_KEY=koi-lambi-secret-key node server.js
  Phir browser me kholo: http://localhost:3000

RENDER PAR LIVE KARNA (tum pehle se Render use karte ho):
  1. Ye folder GitHub par daalo
  2. Render par New Web Service banao, repo chuno
  3. Build command: khaali chhodo
  4. Start command: node server.js
  5. Environment variables me ye daalo:
     SECRET_KEY = koi lambi random key (token encrypt karne ke liye)
     TELEGRAM_BOT_TOKEN = tumhare bot ka token (alert ke liye)
     TELEGRAM_CHAT_ID = tumhari chat id
  6. Deploy dabao — tumhara builder live ho jayega

KYA-KYA KARTA HAI:
  - User pixel ID + API token daalta hai, token encrypted save hota hai
  - Design chunte hi landing page ban jata hai, link mil jata hai
  - Page par Meta Pixel lagta hai (PageView + Lead event)
  - Button click par Conversions API se server event Meta ko jata hai
  - Fake click protection: bot filter, duplicate click rok, India-only option
  - Naya lead aate hi Telegram par alert
  - Stats: /api/stats/PAGE-SLUG par real vs fake click dikhte hain

DHYAN DO:
  - SECRET_KEY kabhi share mat karo, usi se token khulta hai
  - Render free plan par data.json restart par mit sakta hai;
    client badhne par database (Postgres) lagana hoga

WALLET + PAYMENT:
  - User UPI se paisa bhejta hai, panel se top-up request karta hai
  - Tumhe Telegram par alert aata hai
  - Pending requests dekho: /api/admin/pending?key=TUMHARI-ADMIN-KEY
  - Approve karo: POST /api/admin/approve {adminKey, id}
  - Page banne par wallet se PAGE_PRICE (default ₹499) kat jata hai
  - Renew par bhi wallet se katkar 28 din badh jate hain

SUBDOMAIN (har client ka apna link):
  - Apna domain lo, DNS me wildcard record lagao: *.tumharadomain.in
  - BASE_DOMAIN=tumharadomain.in set karo
  - Phir naam.tumharadomain.in khulte hi wahi page khulega

EXTRA ENVIRONMENT VARIABLES:
  ADMIN_KEY = tumhari admin key (approve ke liye)
  PAGE_PRICE = ek page ki keemat (default 499)
  BASE_DOMAIN = tumhara domain (subdomain ke liye)

MINI APP + ADMIN + ANALYTICS:
  - MAIN_BOT_TOKEN = tumhare main bot ka token (mini app login ke liye)
  - BotFather me bot banao, /setmenubutton se app ka URL lagao
  - Webhook lagao: https://api.telegram.org/bot<TOKEN>/setWebhook?url=https://TUMHARA-DOMAIN/telegram/webhook
  - User bot ko /start karega, app khulega, Telegram ID se login ho jayega
  - Bot me /analytics aur /support command bhi chalte hain
  - Admin panel: /admin (admin key se saare users, balance, pages, joins)
  - User analytics: /analytics (asli clicks, asli joins, fake roke gaye)
  - Plans: 7 din trial ₹199, 30 din ₹499, 90 din ₹1199, 1 saal ₹3499
  - SUPPORT_USERNAME = support ka Telegram username

UPDATE LAGANA (live site par):
  1. Nayi ZIP ki files GitHub repo me upload karke purani files replace karo
  2. Render apne aap naya version deploy kar dega (2-3 minute)
  3. Main bot ka webhook ek baar lagao (browser me ye link kholo, apna token aur domain daalkar):
     https://api.telegram.org/bot<MAIN_BOT_TOKEN>/setWebhook?url=https://TUMHARA-DOMAIN/telegram/webhook
  4. Client ke bot ka webhook page bante hi apne aap lag jata hai
  5. Admin panel: /admin — settings me UPI, support, store naam, welcome message badlo
