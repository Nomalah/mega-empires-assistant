# Mega Empires Assistant

Helps run a game of Mega Empires with up to 30 players. The projector shows the A.S.T., census, cities, turn and phase. With 12 or more players, cities are counted separately for each trade block. Players follow along on their phones, get a notification when the game needs them, and confirm when they're done.

This is an unofficial fan project. Trading and civilization advances stay on the table; the app doesn't track who owns what.

## How a game runs

1. On the projector computer, open `/host`, log in and choose the sets you're using. The projector view opens in a second tab with the game code. Drag that tab to the projector and press **F** for full screen. If your browser blocks the tab, use **Open projector**.
2. Players open your address on their phones and enter the code and their name. They wait in the waiting room.
3. Once everyone is there, press **Everyone's here**. The app counts the players and puts the empires from the rulebook's setup in play. The rest of the map goes dark.
4. Players tap a free empire on the map. The projector fills in each one with its color and its player's name.
5. Press **Start**. Each phase ends when everyone has confirmed. The host can remind people, go on without them, or go back a step. The host view also corrects any number, answers for someone whose phone has died, or hands an empire to a different person. Players who have finished the phase go dark on the projector.

A few phases work differently:

- **Tax Collection** confirms itself for players without cities. Someone who can't pay taps **I have a tax revolt**. Once everyone has paid, the app works out who takes over the cities, and only asks for tokens in stock to break a tie.
- **Trade Cards** has two steps. First the cards are dealt from the dealer page (**Deal cards** in the host view), which shows who is next and which stacks they get. Each trade block can have its own dealer, on their own phone. Then players buy extra cards one at a time, in the same order. Each trade block has its own line.
- **Trade** runs on a timer. The host sets its length in the setup, and can add time, take time off or end it early. When the time is up, the projector and the host view ring a bell. Browsers only allow that sound after someone has clicked on the page once.
- **Calamities:** in phase 8, players enter the calamities in their hand. Nobody else sees them, and the app discards at random down to the limit. In phase 9 it goes through them in the rulebook's order, finds the beneficiary, lets victims choose other players, and tells everyone involved what happens to them. A game master can change the beneficiary, add a forgotten calamity or skip one. To keep calamities off the app, turn this off in the setup.
- **A.S.T.** markers move by themselves, based on the cities players entered. The app only asks a player when entering a new age depends on their civilization advances.

While nobody has a city, the app goes from City Construction straight to the A.S.T. You can turn that off in the setup.

For some player counts there's no published setup. All the empires in your sets are then open, and the host clicks the ones to leave out on the map.

The **Rules** button on every phone and in the host view opens a short summary of the phase, with every civilization advance that changes something in it.

The host can call a **Break**. All clocks stop, and phones get a notification when it's over. The host view also shows how long phases and turns take, and when the game can end at that pace. The projector shows new ages and major calamities large for a few seconds, which you can turn off. When the game ends, it shows a recap with charts and awards.

## Several game masters

Any number of game masters can log in at `/host` with the same password and their own name, on a computer or a phone, and open the same game. They all have the same controls, and if two of them press the same button at once, it only counts once.

Players have a **Get help** button. It alerts every game master, also with a notification for those who turned that on. The first one to press **I'm going** takes it, and the player sees who is coming.

## Try it without a server

The [trial version](https://nomalah.github.io/mega-empires-assistant/) on GitHub Pages runs a whole game inside one browser, with simulated players in the other seats. It has no server, so other people can't join, there are no notifications or host password, and a game stays in the browser that started it.

GitHub Actions publishes it to the `gh-pages` branch after the tests pass on `main`. Build it yourself with `npm run build:pages`.

## Run it with Docker

```sh
cp .env.example .env   # then fill in both values
docker compose up -d --build
```

The app listens on `127.0.0.1:8080`. Point your reverse proxy at it. Notifications and installing the app need **HTTPS**, and live updates need **WebSockets**. Caddy does both with:

```
mega.example.com {
    reverse_proxy localhost:8080
}
```

With nginx, the location also needs:

```
proxy_http_version 1.1;
proxy_set_header Upgrade $http_upgrade;
proxy_set_header Connection "upgrade";
proxy_set_header Host $host;
proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
```

If your proxy runs in its own container, put both on one Docker network and use `mega-empires:8080`.

Games and notification keys are kept in the `data` volume, so restarts don't lose a game. Deleting the volume also turns off everyone's notifications until they rejoin.

## Notifications

- **Android:** tap **Turn on notifications** after joining.
- **iPhone and iPad:** add the site to the Home Screen first and open it from there. Safari only allows notifications for installed apps (iOS 16.4 or later).

Notifications can arrive late or be silenced by a phone's settings. The page itself also updates live while it's open.

## Lost connections and new phones

Phones and the projector reconnect by themselves, also after the server restarts, and nothing is lost while they're away. Someone who comes back on another phone enters the same name and taps **That's me**. The host then lets them in from the host view, and the old phone is signed out.

## Where the rules data lives

- **Setups and trade blocks:** `shared/setups.ts`. The alternative setups in the Silk Road rulebook aren't included. To play one, choose the empires on the host's map.
- **Calamities, in the order they're resolved:** `shared/calamities.ts`.
- **Rules summaries and civilization advances:** `shared/cheatsheet.ts`.
- **A.S.T. rows and age requirements:** `shared/data.ts`.
- **Borders on the map:** `web/src/regions.ts`. They only affect the picture.

## Graphics

All artwork is in `web/public/graphics`. To use your own, replace the files and keep their names. The outlines of the empires in `web/src/regions.ts` are drawn for a map 1920 units wide and 1141 high, so a new `map.webp` needs the same layout.

## Development

Needs Node 22.18 or later.

```sh
npm install
npm run build
HOST_PASSWORD=dev PUBLIC_URL=https://localhost npm start   # http://localhost:8080
npm run dev                                                # live-reloading front end, uses the server above
npm test
```

The tests also play 10 games with random sets, player counts, empires, rules and mishaps, such as phones that drop out. Each one is named after its seed, so you can repeat it with `SEED=123 GAMES=1 npm test`. GitHub Actions runs 40 of them on every push, and builds and starts the Docker image.

## Credits

Mega Empires and its artwork, including everything in `web/public/graphics`, belong to their publisher and artists. The artwork comes from the rulebooks and [mega-empires.com](https://mega-empires.com). The A.S.T. order and empire colors were checked against [Megatracker](https://github.com/torontomegaempires/megatracker).
