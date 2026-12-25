# Mega Empires Assistant

Helps run a game of Mega Empires with up to 30 players. The projector shows the A.S.T., census, cities, turn and phase. Players follow along on their phones, get a notification when the game needs them, and confirm when they're done.

This is an unofficial fan project. Trading, calamities and civilization advances stay on the table; the app doesn't track them.

## How a game runs

1. On the projector computer, open `/host`, log in and choose the sets and empires you're using. You get a game code.
2. Players open your address on their phones, enter the code and their name, and pick an empire from the waiting room.
3. Press **Start**. Empires that nobody picked are left out.
4. Each phase ends when everyone has confirmed. The host can remind people, go on without them, or go back a phase. **Manage players** lets the host correct any number, answer for someone without a phone, or hand an empire to a different person.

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

## Check these against your copy of the game

- **Spaces per age on the A.S.T.** The defaults are placeholders. Change them in setup under **Phases and A.S.T. spaces**.
- **Order of the Far East and Silk Road empires.** Their rulebooks weren't public when this was written, so these 12 come last. Move them in setup, or edit `shared/data.ts`.

## Development

Needs Node 22.18 or later.

```sh
npm install
npm run build
HOST_PASSWORD=dev PUBLIC_URL=https://localhost npm start   # http://localhost:8080
npm run dev                                                # live-reloading front end, uses the server above
npm test
```
