# Israel (football coach), bot in preparation

Status: waiting for the questionnaire answers (`bot-form/coach/`). Nothing is built or deployed yet.

Package: מזכירה, agreed price 690 per month (not in `package/PACKAGE.md`, partner to confirm with Ariel).

## Cloudflare
- D1 database name: `israel-bot`
- D1 database_id: `04d42710-98c5-409a-bd65-f40f7ba3bf4b` (not a secret)
- Empty. Tables come from the migrations once the bot exists.

## Plan
1. Questionnaire answers arrive on WhatsApp (053-377-6774).
2. Copy `bots/david` into this folder, replace apartments and bookings with: what he offers, ages, prices he may say, trial training, hand-off to him.
3. Keep `DRAFT` on, run `npm test` and `npm run check`.
4. Connect the number (Dualhook). Test mode first (answers only to us), then live for everyone after his approval.

## Not built yet
Everything above. Rescheduling by the customer and lead tagging are not built in the david bot either, so we do not promise them.
