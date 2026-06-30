'use strict';

const path = require('path');
const http = require('http');
const crypto = require('crypto');
const express = require('express');
const { Server } = require('socket.io');
const game = require('./src/game');

const PORT = process.env.PORT || 3000;
const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const MAX_LOGS = 80;
const ROOM_IDLE_MS = 12 * 60 * 60 * 1000;

const app = express();
const httpServer = http.createServer(app);
const io = new Server(httpServer, {
  cors: {
    origin: true,
    credentials: false
  }
});

app.get('/healthz', (req, res) => {
  res.json({ ok: true, rooms: rooms.size, uptimeSeconds: Math.round(process.uptime()) });
});


app.get('/health', (_req, res) => {
  res.status(200).send('ok');
});

app.use(express.static(path.join(__dirname, 'public')));

const rooms = new Map();

function randomString(length, alphabet = ROOM_CODE_ALPHABET) {
  const bytes = crypto.randomBytes(length);
  let result = '';
  for (let i = 0; i < length; i += 1) {
    result += alphabet[bytes[i] % alphabet.length];
  }
  return result;
}

function createRoomCode() {
  let code;
  do {
    code = randomString(5);
  } while (rooms.has(code));
  return code;
}

function createToken() {
  return crypto.randomBytes(18).toString('base64url');
}

function sanitizeName(name) {
  const cleaned = String(name || '').trim().replace(/\s+/g, ' ');
  if (!cleaned) return 'Player';
  return cleaned.slice(0, 24);
}

function sanitizeMessage(message) {
  return String(message || '').trim().slice(0, 240);
}

function defaultSettings(settings = {}) {
  const playerLimit = game.normalizeInteger(settings.playerLimit, 10, { min: 2, max: 10 });
  const cardsPerPlayer = game.normalizeInteger(settings.cardsPerPlayer, 5, { min: 1, max: Math.floor(52 / playerLimit) });
  const totalDeals = game.normalizeInteger(settings.totalDeals, 10, { min: 1, max: 50 });

  return {
    playerLimit,
    cardsPerPlayer,
    totalDeals
  };
}

function createRoom(hostName, settings) {
  const room = {
    code: createRoomCode(),
    createdAt: Date.now(),
    updatedAt: Date.now(),
    hostToken: null,
    settings: defaultSettings(settings),
    phase: 'lobby',
    players: [],
    dealNumber: 0,
    powerSuit: null,
    leaderSeat: null,
    currentTurnSeat: null,
    trickNumber: 0,
    trickCards: [],
    lastTrick: null,
    kittyCount: 0,
    logs: []
  };
  rooms.set(room.code, room);
  const player = addPlayerToRoom(room, hostName);
  room.hostToken = player.token;
  addLog(room, `${player.name} created the room.`);
  return { room, player };
}

function nextSeat(room) {
  const occupied = new Set(room.players.map((player) => player.seat));
  for (let seat = 1; seat <= room.settings.playerLimit; seat += 1) {
    if (!occupied.has(seat)) return seat;
  }
  return null;
}

function addPlayerToRoom(room, name) {
  const seat = nextSeat(room);
  if (!seat) {
    throw new Error('This room is full.');
  }

  const player = {
    token: createToken(),
    socketId: null,
    name: sanitizeName(name),
    seat,
    connected: true,
    active: false,
    hand: [],
    bid: null,
    won: 0,
    dealScore: 0,
    totalScore: 0
  };
  room.players.push(player);
  room.updatedAt = Date.now();
  return player;
}

function findRoom(code) {
  if (!code) return null;
  return rooms.get(String(code).trim().toUpperCase()) || null;
}

function findPlayer(room, token) {
  if (!room || !token) return null;
  return room.players.find((player) => player.token === token) || null;
}

function getActivePlayers(room) {
  return room.players
    .filter((player) => player.active)
    .sort((a, b) => a.seat - b.seat);
}

function getCurrentPlayer(room) {
  return getActivePlayers(room).find((player) => player.seat === room.currentTurnSeat) || null;
}

function getPlayerBySeat(room, seat) {
  return room.players.find((player) => player.seat === seat) || null;
}

function isHost(room, token) {
  return Boolean(room && token && room.hostToken === token);
}

function nextActiveSeatAfter(room, seat) {
  const activePlayers = getActivePlayers(room);
  const currentIndex = activePlayers.findIndex((player) => player.seat === seat);
  if (currentIndex === -1) return activePlayers[0]?.seat ?? null;
  const nextPlayer = activePlayers[(currentIndex + 1) % activePlayers.length];
  return nextPlayer ? nextPlayer.seat : null;
}

function addLog(room, message) {
  const entry = {
    id: `${Date.now()}-${crypto.randomInt(100000)}`,
    time: new Date().toISOString(),
    message
  };
  room.logs.push(entry);
  if (room.logs.length > MAX_LOGS) {
    room.logs.splice(0, room.logs.length - MAX_LOGS);
  }
  room.updatedAt = Date.now();
}

function publicCard(card) {
  if (!card) return null;
  const suit = game.SUIT_BY_ID[card.suit];
  return {
    id: card.id,
    rank: card.rank,
    suit: card.suit,
    symbol: suit?.symbol || '?',
    color: suit?.color || 'black',
    label: game.cardLabel(card)
  };
}

function bidDisplayFor(room, viewer, player) {
  if (!player.active) return null;

  if (room.phase === 'bidding') {
    if (viewer && viewer.token === player.token) return player.bid;
    return player.bid === null ? null : 'locked';
  }

  return player.bid;
}

function getClientState(room, viewerToken) {
  const viewer = findPlayer(room, viewerToken);
  const activePlayers = getActivePlayers(room);
  const currentPlayer = getCurrentPlayer(room);

  const viewerLegalCards = viewer && viewer.active && room.phase === 'playing' && viewer.seat === room.currentTurnSeat
    ? game.legalCards(viewer.hand, room.trickCards).map((card) => card.id)
    : [];

  const currentPlayerHasDisconnected = currentPlayer ? !currentPlayer.connected : false;

  return {
    roomCode: room.code,
    phase: room.phase,
    settings: room.settings,
    dealNumber: room.dealNumber,
    powerSuit: room.powerSuit ? {
      id: room.powerSuit,
      ...game.SUIT_BY_ID[room.powerSuit],
      description: game.describeSuit(room.powerSuit)
    } : null,
    leaderSeat: room.leaderSeat,
    currentTurnSeat: room.currentTurnSeat,
    currentTurnName: currentPlayer?.name || null,
    trickNumber: room.trickNumber,
    kittyCount: room.kittyCount,
    playerCount: room.players.length,
    activePlayerCount: activePlayers.length,
    hostSeat: getPlayerBySeat(room, findPlayer(room, room.hostToken)?.seat)?.seat ?? null,
    you: viewer ? {
      token: viewer.token,
      name: viewer.name,
      seat: viewer.seat,
      isHost: isHost(room, viewer.token),
      active: viewer.active,
      bid: viewer.bid,
      won: viewer.won,
      dealScore: viewer.dealScore,
      totalScore: viewer.totalScore
    } : null,
    players: room.players
      .slice()
      .sort((a, b) => a.seat - b.seat)
      .map((player) => ({
        name: player.name,
        seat: player.seat,
        connected: player.connected,
        active: player.active,
        isHost: player.token === room.hostToken,
        isYou: viewer ? viewer.token === player.token : false,
        handCount: player.active ? player.hand.length : 0,
        bid: bidDisplayFor(room, viewer, player),
        bidSubmitted: player.bid !== null,
        won: player.won,
        dealScore: player.dealScore,
        totalScore: player.totalScore
      })),
    hand: viewer ? game.sortHand(viewer.hand).map(publicCard) : [],
    legalCardIds: viewerLegalCards,
    trickCards: room.trickCards.map((played) => ({
      seat: played.seat,
      playerName: played.playerName,
      card: publicCard(played.card)
    })),
    lastTrick: room.lastTrick ? {
      trickNumber: room.lastTrick.trickNumber,
      winnerSeat: room.lastTrick.winnerSeat,
      winnerName: room.lastTrick.winnerName,
      winningCard: publicCard(room.lastTrick.winningCard),
      reason: room.lastTrick.reason,
      cards: room.lastTrick.cards.map((played) => ({
        seat: played.seat,
        playerName: played.playerName,
        card: publicCard(played.card)
      }))
    } : null,
    logs: room.logs.slice(-30),
    canStartDeal: viewer && isHost(room, viewer.token) && ['lobby', 'dealOver'].includes(room.phase),
    canResetMatch: viewer && isHost(room, viewer.token),
    canAutoPlayCurrentTurn: viewer && isHost(room, viewer.token) && room.phase === 'playing' && currentPlayerHasDisconnected
  };
}

function broadcastRoom(room) {
  for (const [, socket] of io.sockets.sockets) {
    if (socket.data.roomCode === room.code && socket.data.playerToken) {
      socket.emit('state', getClientState(room, socket.data.playerToken));
    }
  }
}

function sendState(socket) {
  const room = findRoom(socket.data.roomCode);
  if (room && socket.data.playerToken) {
    socket.emit('state', getClientState(room, socket.data.playerToken));
  }
}

function emitError(socket, message) {
  socket.emit('toast', { type: 'error', message });
}

function attachSocketToPlayer(socket, room, player) {
  if (player.socketId && player.socketId !== socket.id) {
    const oldSocket = io.sockets.sockets.get(player.socketId);
    if (oldSocket) {
      oldSocket.data.roomCode = null;
      oldSocket.data.playerToken = null;
      oldSocket.emit('toast', { type: 'info', message: 'This seat was opened in another tab or device.' });
    }
  }

  player.socketId = socket.id;
  player.connected = true;
  socket.data.roomCode = room.code;
  socket.data.playerToken = player.token;
  socket.join(room.code);
}

function startDeal(room, actorToken) {
  if (!isHost(room, actorToken)) {
    throw new Error('Only the host can start a deal.');
  }

  if (!['lobby', 'dealOver'].includes(room.phase)) {
    throw new Error('A deal is already in progress.');
  }

  const participants = room.players
    .filter((player) => player.connected)
    .sort((a, b) => a.seat - b.seat)
    .slice(0, room.settings.playerLimit);

  if (participants.length < 2) {
    throw new Error('At least 2 connected players are needed to start. For the real game, use 10 players.');
  }

  if (room.dealNumber >= room.settings.totalDeals && room.phase !== 'lobby') {
    throw new Error('The match is complete. Reset the match to play again.');
  }

  const deck = game.shuffle(game.createDeck());
  const { handsByToken, kitty } = game.dealHands(deck, participants, room.settings.cardsPerPlayer);

  for (const player of room.players) {
    player.active = participants.some((participant) => participant.token === player.token);
    player.hand = player.active ? handsByToken.get(player.token) : [];
    player.bid = null;
    player.won = 0;
    player.dealScore = 0;
  }

  room.dealNumber += 1;
  room.powerSuit = game.chooseRandomSuit();
  const firstLeader = participants[Math.floor(Math.random() * participants.length)];
  room.leaderSeat = firstLeader.seat;
  room.currentTurnSeat = null;
  room.trickNumber = 1;
  room.trickCards = [];
  room.lastTrick = null;
  room.kittyCount = kitty.length;
  room.phase = 'bidding';

  addLog(room, `Deal ${room.dealNumber} started. Power suit is ${game.describeSuit(room.powerSuit)}.`);
  addLog(room, `${firstLeader.name} will lead the first trick after bidding.`);
}

function maybeStartPlayAfterBids(room) {
  const activePlayers = getActivePlayers(room);
  if (activePlayers.length > 0 && activePlayers.every((player) => player.bid !== null)) {
    room.phase = 'playing';
    room.currentTurnSeat = room.leaderSeat;
    room.trickCards = [];
    const leader = getPlayerBySeat(room, room.leaderSeat);
    addLog(room, `All bids are in. ${leader?.name || 'The leader'} starts Trick ${room.trickNumber}.`);
  }
}

function submitBid(room, playerToken, bidValue) {
  if (room.phase !== 'bidding') {
    throw new Error('Bidding is not open right now.');
  }

  const player = findPlayer(room, playerToken);
  if (!player || !player.active) {
    throw new Error('You are not active in this deal.');
  }

  const bid = Number.parseInt(bidValue, 10);
  if (!Number.isInteger(bid) || bid < 0 || bid > room.settings.cardsPerPlayer) {
    throw new Error(`Bid must be a number between 0 and ${room.settings.cardsPerPlayer}.`);
  }

  if (player.bid !== null) {
    throw new Error('Your bid is already locked for this deal.');
  }

  player.bid = bid;
  addLog(room, `${player.name} locked in a bid.`);
  maybeStartPlayAfterBids(room);
}

function scoreDeal(room) {
  for (const player of getActivePlayers(room)) {
    const score = game.calculateScore(player.bid, player.won);
    player.dealScore = score;
    player.totalScore += score;
  }
}

function finishTrickIfComplete(room) {
  const activePlayers = getActivePlayers(room);
  if (room.trickCards.length !== activePlayers.length) return;

  const result = game.resolveTrick(room.trickCards, room.powerSuit);
  const winner = getPlayerBySeat(room, result.winnerSeat);
  if (winner) {
    winner.won += 1;
  }

  room.lastTrick = {
    trickNumber: room.trickNumber,
    winnerSeat: result.winnerSeat,
    winnerName: result.winnerName,
    winningCard: result.winningCard,
    reason: result.reason,
    cards: room.trickCards.slice()
  };

  addLog(room, `${result.winnerName} won Trick ${room.trickNumber} with ${game.cardLabel(result.winningCard)}.`);

  const handsEmpty = activePlayers.every((player) => player.hand.length === 0);
  if (handsEmpty || room.trickNumber >= room.settings.cardsPerPlayer) {
    scoreDeal(room);
    room.phase = room.dealNumber >= room.settings.totalDeals ? 'matchOver' : 'dealOver';
    room.currentTurnSeat = null;
    room.trickCards = [];
    addLog(room, `Deal ${room.dealNumber} ended. Scores updated.`);
    if (room.phase === 'matchOver') {
      addLog(room, 'The match is complete.');
    }
    return;
  }

  room.trickNumber += 1;
  room.leaderSeat = result.winnerSeat;
  room.currentTurnSeat = result.winnerSeat;
  room.trickCards = [];
  addLog(room, `${result.winnerName} leads Trick ${room.trickNumber}.`);
}

function playCard(room, playerToken, cardId) {
  if (room.phase !== 'playing') {
    throw new Error('Cards cannot be played right now.');
  }

  const player = findPlayer(room, playerToken);
  if (!player || !player.active) {
    throw new Error('You are not active in this deal.');
  }

  if (player.seat !== room.currentTurnSeat) {
    throw new Error('It is not your turn.');
  }

  const cardIndex = player.hand.findIndex((card) => card.id === cardId);
  if (cardIndex === -1) {
    throw new Error('That card is not in your hand.');
  }

  const card = player.hand[cardIndex];
  if (!game.canPlayCard(player.hand, room.trickCards, card)) {
    const leadSuit = game.getLeadSuit(room.trickCards);
    throw new Error(`You must follow ${game.describeSuit(leadSuit)} because you have that suit.`);
  }

  player.hand.splice(cardIndex, 1);
  room.trickCards.push({
    seat: player.seat,
    playerName: player.name,
    card
  });

  addLog(room, `${player.name} played ${game.cardLabel(card)}.`);

  if (room.trickCards.length < getActivePlayers(room).length) {
    room.currentTurnSeat = nextActiveSeatAfter(room, player.seat);
  }

  finishTrickIfComplete(room);
}

function autoPlayCurrentTurn(room, actorToken) {
  if (!isHost(room, actorToken)) {
    throw new Error('Only the host can auto-play a disconnected player.');
  }

  if (room.phase !== 'playing') {
    throw new Error('No card can be auto-played right now.');
  }

  const currentPlayer = getCurrentPlayer(room);
  if (!currentPlayer) {
    throw new Error('There is no current player.');
  }

  if (currentPlayer.connected) {
    throw new Error('The current player is connected. Auto-play is only for disconnected players.');
  }

  const legal = game.legalCards(currentPlayer.hand, room.trickCards);
  if (legal.length === 0) {
    throw new Error('No legal card was found for the disconnected player.');
  }

  addLog(room, `Host auto-played for disconnected player ${currentPlayer.name}.`);
  playCard(room, currentPlayer.token, legal[0].id);
}

function resetMatch(room, actorToken) {
  if (!isHost(room, actorToken)) {
    throw new Error('Only the host can reset the match.');
  }

  for (const player of room.players) {
    player.active = false;
    player.hand = [];
    player.bid = null;
    player.won = 0;
    player.dealScore = 0;
    player.totalScore = 0;
  }

  room.phase = 'lobby';
  room.dealNumber = 0;
  room.powerSuit = null;
  room.leaderSeat = null;
  room.currentTurnSeat = null;
  room.trickNumber = 0;
  room.trickCards = [];
  room.lastTrick = null;
  room.kittyCount = 0;
  addLog(room, 'The host reset the match.');
}

function handleRoomAction(socket, payload, action) {
  try {
    const room = findRoom(payload?.roomCode);
    if (!room) throw new Error('Room not found.');

    const token = payload?.playerToken || socket.data.playerToken;
    const player = findPlayer(room, token);
    if (!player) throw new Error('Player not found in this room.');

    action(room, player, token);
    broadcastRoom(room);
  } catch (error) {
    emitError(socket, error.message || 'Something went wrong.');
  }
}

io.on('connection', (socket) => {
  socket.on('createRoom', (payload = {}) => {
    try {
      const { room, player } = createRoom(payload.name, payload.settings);
      attachSocketToPlayer(socket, room, player);
      socket.emit('joined', { roomCode: room.code, playerToken: player.token });
      broadcastRoom(room);
    } catch (error) {
      emitError(socket, error.message || 'Could not create room.');
    }
  });

  socket.on('joinRoom', (payload = {}) => {
    try {
      const room = findRoom(payload.roomCode);
      if (!room) throw new Error('Room not found. Check the room code.');

      let player = null;
      if (payload.playerToken) {
        player = findPlayer(room, payload.playerToken);
      }

      if (player) {
        player.name = sanitizeName(payload.name || player.name);
        addLog(room, `${player.name} reconnected.`);
      } else {
        if (room.phase !== 'lobby') {
          throw new Error('This match has already started. Ask the host to reset the match before new players join.');
        }
        player = addPlayerToRoom(room, payload.name);
        addLog(room, `${player.name} joined seat ${player.seat}.`);
      }

      attachSocketToPlayer(socket, room, player);
      socket.emit('joined', { roomCode: room.code, playerToken: player.token });
      broadcastRoom(room);
    } catch (error) {
      emitError(socket, error.message || 'Could not join room.');
    }
  });

  socket.on('rejoin', (payload = {}) => {
    try {
      const room = findRoom(payload.roomCode);
      if (!room) throw new Error('Room not found.');
      const player = findPlayer(room, payload.playerToken);
      if (!player) throw new Error('Saved seat not found. Please join again.');
      attachSocketToPlayer(socket, room, player);
      addLog(room, `${player.name} reconnected.`);
      socket.emit('joined', { roomCode: room.code, playerToken: player.token });
      broadcastRoom(room);
    } catch (error) {
      socket.emit('rejoinFailed', { message: error.message || 'Could not rejoin.' });
    }
  });

  socket.on('startDeal', (payload = {}) => {
    handleRoomAction(socket, payload, (room, player, token) => {
      startDeal(room, token);
    });
  });

  socket.on('submitBid', (payload = {}) => {
    handleRoomAction(socket, payload, (room, player, token) => {
      submitBid(room, token, payload.bid);
    });
  });

  socket.on('playCard', (payload = {}) => {
    handleRoomAction(socket, payload, (room, player, token) => {
      playCard(room, token, payload.cardId);
    });
  });

  socket.on('autoPlayCurrentTurn', (payload = {}) => {
    handleRoomAction(socket, payload, (room, player, token) => {
      autoPlayCurrentTurn(room, token);
    });
  });

  socket.on('resetMatch', (payload = {}) => {
    handleRoomAction(socket, payload, (room, player, token) => {
      resetMatch(room, token);
    });
  });

  socket.on('sendChat', (payload = {}) => {
    handleRoomAction(socket, payload, (room, player) => {
      const message = sanitizeMessage(payload.message);
      if (!message) return;
      addLog(room, `${player.name}: ${message}`);
    });
  });

  socket.on('leaveRoom', (payload = {}) => {
    try {
      const room = findRoom(payload.roomCode || socket.data.roomCode);
      if (!room) return;
      const player = findPlayer(room, payload.playerToken || socket.data.playerToken);
      if (!player) return;

      const leavingName = player.name;
      const leavingWasHost = player.token === room.hostToken;

      socket.leave(room.code);
      socket.data.roomCode = null;
      socket.data.playerToken = null;

      if (room.phase === 'lobby') {
        room.players = room.players.filter((candidate) => candidate.token !== player.token);
        if (room.players.length === 0) {
          rooms.delete(room.code);
          return;
        }
        if (leavingWasHost) {
          room.hostToken = room.players.find((candidate) => candidate.connected)?.token || room.players[0].token;
        }
      } else {
        player.connected = false;
        player.socketId = null;
      }

      addLog(room, `${leavingName} left the room.`);
      broadcastRoom(room);
    } catch (error) {
      emitError(socket, error.message || 'Could not leave room.');
    }
  });

  socket.on('disconnect', () => {
    const room = findRoom(socket.data.roomCode);
    const player = findPlayer(room, socket.data.playerToken);
    if (!room || !player) return;

    if (player.socketId === socket.id) {
      player.connected = false;
      player.socketId = null;
      addLog(room, `${player.name} disconnected.`);
      broadcastRoom(room);
    }
  });
});

setInterval(() => {
  const now = Date.now();
  for (const [code, room] of rooms.entries()) {
    const hasConnectedPlayers = room.players.some((player) => player.connected);
    if (!hasConnectedPlayers && now - room.updatedAt > ROOM_IDLE_MS) {
      rooms.delete(code);
    }
  }
}, 30 * 60 * 1000).unref();

httpServer.listen(PORT, () => {
  console.log(`T-Town Gamblers server running at http://localhost:${PORT}`);
});
