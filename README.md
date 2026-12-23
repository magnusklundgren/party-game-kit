# Party Game Kit

The parts every party game needs, so the next one starts at the fun part: a lobby, a TV screen, a phone client and a host remote. You write the rules and the screens of one game. The kit handles people, phones, time and restarts.

Guests scan a QR code on the TV and play in their browser. There is nothing to install and no accounts. The interface is in English or Danish.

![The TV during a question. It shows who has guessed and how much time is left.](docs/tv.png)

<p>
  <img src="docs/phone.png" width="300" alt="A guest's phone after sending a guess">
  <img src="docs/host.png" width="300" alt="The host remote, with the answer and the list of players">
</p>

## Try it

Needs Node 22.18 or newer.

```sh
npm install
npm run demo          # 12 invented guests join and play by themselves
```

It prints three links. Open the TV link on a big screen and the host link in another window, then start the game. Open the guest link on your phone to play against them. `npm run demo -- 60` gives a crowd.

## What the kit takes care of

I had built four party games before this, and each solved the same problems again. These rules come from what went wrong:

| Problem at a party | What the kit does |
|---|---|
| A phone locks its screen or loses the network | The phone holds a secret id, and the player keeps their place and points |
| Someone's battery dies | The host releases the name, and they carry on from another phone |
| The server restarts in the middle of a question | The party is saved after every change, and the clock starts again with at least 10 seconds left |
| The host double-taps "Next" | Every tap says which step it was meant for, and late ones are ignored |
| A curious guest opens the developer tools | Each device gets only its own view, so the answer isn't there to find |
| A game has a bug | The failed action is undone, and the party goes on |

## Add a game

A game is two files in `games/<name>/`:

1. **`rules.ts`** runs on the server and implements `GameRules` from [`kit/contract.ts`](kit/contract.ts): what happens on start, on a tap, on a host button and when time runs out, and what the TV, a phone and the host may see. It has no sockets or timers, so it's easy to test.
2. **`views.tsx`** draws those views for the phone, the TV and, if you like, the host. The kit draws the clock and the host's buttons.

Add them to `games/rules.ts` and `games/views.ts`. In `views.tsx`, import only *types* from `rules.ts`. Anything else ends up on the guests' phones, answers included.

[`games/closest`](games/closest) is a complete example: guess a number, closest wins.

**Not included:** teams, fair buzzers, sound and photos. They differ too much between games, so they belong in the game until two games need the same thing.

## Run a party

```sh
npm run build
PARTY_NAME="Midsummer party" PARTY_LANG=da npm start
```

| Setting | Default | |
|---|---|---|
| `PUBLIC_URL` | this computer's network address | Where the QR code points |
| `PARTY_NAME`, `PARTY_LANG` | `Party Game Kit`, `en` | |
| `GUESTS_FILE` | none | A JSON list of names, like `["Anna", "Bo"]`. Guests then tap their name instead of typing it |
| `HOST_TOKEN` | made on first start | The secret in the host link |
| `DATA_DIR`, `PORT` | `data`, `3000` | |

To start a new party, stop the server and delete `data/party.json`.

With Docker, copy `.env.example` to `.env`, fill it in, and run `docker compose up -d --build`. The host link is in `docker compose logs party`. Add `--profile tunnel` to go through a Cloudflare tunnel.

**Before you put it on the internet:** anyone with the address can join and watch the TV page, and a guest list is visible to them. Only the host link is protected.

## Tests

```sh
npm test && npm run typecheck
```

The tests cover the kit with a toy game, real socket connections with 60 phones, and the demo game with its screens.
