# Mega Empires Assistant

Helps run a game of Mega Empires with up to 30 players. The projector shows the A.S.T., census, cities, turn and phase. Players follow along on their phones, get a notification when the game needs them, and confirm when they're done.

This is an unofficial fan project. Trading, calamities and civilization advances stay on the table; the app doesn't track them.

## How a game runs

1. On the projector computer, open `/host`, log in and choose the sets you're using. You get a game code.
2. Players open your address on their phones and enter the code and their name. They wait in the waiting room.
3. Once everyone is there, press **Everyone's here**. The app counts the players and puts the empires from the rulebook's setup in play. The rest of the map goes dark.
4. Players tap a free empire on the map. The projector fills in each one with its color and its player's name.
5. Press **Start**. Each phase ends when everyone has confirmed. The host can remind people, go on without them, or go back a phase. **Manage players** lets the host correct any number, answer for someone without a phone, or hand an empire to a different person.

For some player counts there's no published setup. All the empires in your sets are then open, and the host clicks the ones to leave out on the map.

The host can log in on several devices at once, such as the projector and their own phone.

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

Phones and the projector reconnect by themselves, also after the server restarts, and nothing is lost while they're away. Someone who comes back on another phone enters the same name and taps **That's me**. The host then lets them in from the projector, and the old phone is signed out.

## Check these against your copy of the game

- **Far East rows on the expert A.S.T.** These use the usual age lengths, because no source showed them. On the basic A.S.T., one space each for Song and Srivijaya is also assumed. Both are in `trackOf` in `shared/data.ts`.
- **Borders of Mongol, Heian and Sulawesi.** No published setup map shows them, so they're estimated in `web/src/regions.ts`. They only affect the picture.
- **The setup for 21 players with every set.** The published map cuts off one name, taken to be Srivijaya. Setups are in `shared/setups.ts`.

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
