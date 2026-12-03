# Goldstash (藏金) — a gold jewelry log for iPhone

Goldstash is an iPhone app for keeping track of gold jewelry. Each piece gets a card with photos, weight, what you paid, the gold price on the day you bought it, the making charge and the shop, and the app shows roughly what everything would fetch at today's buy-back reference price.

[Website](https://sonaorbit.app/goldstash/) · [Help](https://sonaorbit.app/goldstash/support/) · [Privacy](https://sonaorbit.app/goldstash/privacy/)

## Features

- **One card per piece**: photos, weight, purity, purchase date, total paid, gold price that day, making charge, shop, whose it is, occasion, note.
- **Fill in two of three**: total, gold price and making charge work each other out.
- **Valued at the buy-back price**, with a break-even gold price per piece and for everything together.
- **Gifts counted separately**, plus records for pieces sold, given away or traded in.
- **Grams, troy ounces, or the 3.75 g unit** (qian, don, chỉ) per piece. No account; data stays on the iPhone.
- Gold prices are reference prices, updated once a day. Not investment advice.

## About this repository

- Source of the Goldstash website, live at https://sonaorbit.app/goldstash/
- Home, help and privacy pages in 10 languages (English at the root; `zh-Hant/`, `zh-Hans/`, `ja/`, `ko/`, `es/`, `de/`, `fr/`, `pt-BR/`, `vi/`), plain static HTML and CSS.
- `prices.json` is the daily reference price file the app reads; it is updated by a scheduled workflow.
- Made by Sona Orbit. Issues and pull requests are closed; please use "Report a problem" in the app.
