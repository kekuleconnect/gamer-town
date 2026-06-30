# T-Town Gamblers

A private real-time browser version of the T-Town Gamblers card game.

## Fastest way to share with friends

Use **Replit**:

1. Open `replit.com/import`.
2. Choose `ZIP`.
3. Upload this ZIP.
4. Click **Run**.
5. Click **Publish**.
6. Share the published `.replit.app` link.
7. Inside the app, create a room and click **Copy invite link** so friends join the same room.

See `SHARE_THIS_APP.md` for the full step-by-step.

## Game features

- Create room / join room by code.
- Invite link with `?room=ROOMCODE`.
- Private hands.
- Random power suit every deal.
- Bidding phase.
- Must-follow-suit rule enforcement.
- Power-suit trick winner logic.
- Automatic scoring.
- 0 bid + 0 tricks = 0 points.
- Chat/table log.
- Host reset and disconnected-player auto-play.

## Local run

```bash
npm install
npm start
```

Then open:

```text
http://localhost:3000
```

## Tests

```bash
npm test
```

## Deployment notes

The app uses Node.js, Express, and Socket.IO. It needs a host that can run a Node web server. Static hosts like GitHub Pages will not work for the live multiplayer version.

Rooms are stored in memory in this prototype. A server restart clears active games. A database can be added later for persistence.
