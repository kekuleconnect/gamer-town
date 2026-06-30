# T-Town Gamblers — Share Link Setup

This version is ready to publish online. The easiest path is Replit because it can import a ZIP and then publish the app to a public `.replit.app` URL.

## Option A: Replit, easiest

1. Go to `replit.com/import`.
2. Choose `ZIP`.
3. Upload this ZIP file.
4. After import, press **Run**. The app should open in Replit's preview.
5. Press **Publish** in the top-right.
6. Choose a public domain such as `t-town-gamblers.replit.app`.
7. After it publishes, open the `.replit.app` URL.
8. Create a room, then click **Copy invite link**.
9. Send that invite link to your friends. They will still enter their names before joining.

## Option B: Render, more stable for longer games

Render requires a GitHub/GitLab/Bitbucket repository.

1. Create a GitHub repository.
2. Upload all files from this folder to the repository.
3. Go to Render.
4. Create a new **Web Service** from that repository.
5. Use:
   - Build command: `npm install`
   - Start command: `npm start`
   - Health check path: `/health`
6. Deploy.
7. Open the public `onrender.com` URL.
8. Create a room, click **Copy invite link**, and send it to your friends.

## Important limitation

This prototype stores rooms in server memory. That means rooms work while the server is running, but a server restart clears active rooms and scores. For regular play, that is okay. Later, this can be upgraded with a database so rooms survive restarts.

## Local testing on Mac

`http://localhost:3000` only works on your own Mac and only after the server is running.

Run locally with:

```bash
npm install
npm start
```

Then open:

```text
http://localhost:3000
```
