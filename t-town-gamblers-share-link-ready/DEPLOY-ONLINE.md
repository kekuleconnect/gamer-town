# Put T-Town Gamblers online and share one link

The `http://localhost:3000` address only works on the computer running the server. To let friends join from different countries, this folder has to run on a public Node.js host.

The simplest recommended setup is Replit. Render is also included as a more traditional hosting option.

## What you need

- A GitHub account
- A Render account
- This folder uploaded to a GitHub repository

## Step 1: Put the code on GitHub

1. Go to GitHub.
2. Click **New repository**.
3. Name it something like `t-town-gamblers`.
4. Choose **Private** or **Public**.
5. Upload all files from this folder into the repository.
6. Make sure these files are at the top level of the repository:
   - `package.json`
   - `server.js`
   - `render.yaml`
   - `public/`
   - `src/`

## Step 2: Deploy on Render

1. Go to Render.
2. Click **New +**.
3. Choose **Web Service**.
4. Connect your GitHub account.
5. Select the `t-town-gamblers` repository.
6. Render should detect the app from `render.yaml`.
7. Use these settings if Render asks:
   - Runtime: **Node**
   - Build command: `npm install`
   - Start command: `npm start`
8. Click **Deploy Web Service**.

When it finishes, Render gives you a public URL like:

```text
https://t-town-gamblers.onrender.com
```

That is the link you can share with everyone.

## How to play once deployed

1. Open the Render URL.
2. Create a room.
3. Click **Copy invite link**.
4. Send that invite link to your friends.
5. Everyone joins, enters their name, and plays.

## Important free-hosting note

On Render's free web-service plan, the app may sleep after a period of inactivity. When someone opens the link again, it can take around a minute to wake up. Also, because this prototype stores rooms in memory, an active room can reset if the server restarts or sleeps. For a casual friend game, create the room shortly before playing.

For a more serious version later, the next upgrade is adding a database so rooms and scores survive restarts.
