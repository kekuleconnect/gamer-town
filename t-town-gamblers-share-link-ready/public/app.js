/* global io */
'use strict';

const socket = io();
let state = null;
let toastTimer = null;

const els = {
  toast: document.getElementById('toast'),
  homeScreen: document.getElementById('homeScreen'),
  roomScreen: document.getElementById('roomScreen'),
  createForm: document.getElementById('createForm'),
  joinForm: document.getElementById('joinForm'),
  createName: document.getElementById('createName'),
  joinName: document.getElementById('joinName'),
  roomCode: document.getElementById('roomCode'),
  playerLimit: document.getElementById('playerLimit'),
  cardsPerPlayer: document.getElementById('cardsPerPlayer'),
  totalDeals: document.getElementById('totalDeals'),
  roomTitle: document.getElementById('roomTitle'),
  roomSubtitle: document.getElementById('roomSubtitle'),
  copyLinkBtn: document.getElementById('copyLinkBtn'),
  leaveBtn: document.getElementById('leaveBtn'),
  statusPanel: document.getElementById('statusPanel'),
  controlPanel: document.getElementById('controlPanel'),
  tablePanel: document.getElementById('tablePanel'),
  handPanel: document.getElementById('handPanel'),
  playersPanel: document.getElementById('playersPanel'),
  logPanel: document.getElementById('logPanel'),
  chatForm: document.getElementById('chatForm'),
  chatInput: document.getElementById('chatInput')
};

function getSavedSeat() {
  try {
    return JSON.parse(localStorage.getItem('ttownSeat') || 'null');
  } catch {
    return null;
  }
}

function saveSeat(roomCode, playerToken) {
  localStorage.setItem('ttownSeat', JSON.stringify({ roomCode, playerToken }));
}

function clearSavedSeat() {
  localStorage.removeItem('ttownSeat');
}

function html(strings, ...values) {
  return strings.reduce((output, string, index) => output + string + (values[index] ?? ''), '');
}

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

function phaseLabel(phase) {
  const labels = {
    lobby: 'Lobby',
    bidding: 'Bidding',
    playing: 'Playing',
    dealOver: 'Deal over',
    matchOver: 'Match over'
  };
  return labels[phase] || phase;
}

function showToast(message, type = 'info') {
  window.clearTimeout(toastTimer);
  els.toast.textContent = message;
  els.toast.className = `toast ${type}`;
  toastTimer = window.setTimeout(() => {
    els.toast.classList.add('hidden');
  }, 3600);
}

function roomPayload(extra = {}) {
  const saved = getSavedSeat() || {};
  return {
    roomCode: state?.roomCode || saved.roomCode,
    playerToken: state?.you?.token || saved.playerToken,
    ...extra
  };
}

function emitRoom(eventName, extra = {}) {
  socket.emit(eventName, roomPayload(extra));
}

function getInviteLink() {
  const url = new URL(window.location.href);
  url.searchParams.set('room', state.roomCode);
  return url.toString();
}

function formatTime(isoTime) {
  try {
    return new Intl.DateTimeFormat(undefined, {
      hour: 'numeric',
      minute: '2-digit'
    }).format(new Date(isoTime));
  } catch {
    return '';
  }
}

function cardMarkup(card, extraClass = '') {
  if (!card) return '';
  return `<div class="card-face ${card.color} ${extraClass}" title="${escapeHtml(card.label)}">${escapeHtml(card.label)}</div>`;
}

function render() {
  if (!state) return;

  els.homeScreen.classList.add('hidden');
  els.roomScreen.classList.remove('hidden');
  els.roomTitle.textContent = `Room ${state.roomCode}`;
  els.roomSubtitle.textContent = `${phaseLabel(state.phase)} · You are ${state.you?.name || 'a player'} in seat ${state.you?.seat || '—'}`;

  renderStatus();
  renderControls();
  renderTable();
  renderHand();
  renderPlayers();
  renderLogs();
}

function renderStatus() {
  const power = state.powerSuit ? `${state.powerSuit.label} ${state.powerSuit.symbol}` : 'Not chosen';
  const dealText = state.dealNumber ? `${state.dealNumber} / ${state.settings.totalDeals}` : `0 / ${state.settings.totalDeals}`;
  const currentTurn = state.currentTurnName ? `${state.currentTurnName} · Seat ${state.currentTurnSeat}` : '—';
  const leader = state.leaderSeat ? `Seat ${state.leaderSeat}` : '—';

  const playerNotice = state.playerCount < state.settings.playerLimit
    ? `<div class="notice">This room is set for ${state.settings.playerLimit} players. ${state.playerCount} have joined. You can still test with fewer players.</div>`
    : '';

  els.statusPanel.innerHTML = html`
    <h2>Game status</h2>
    <div class="status-grid">
      <div class="stat"><span>Phase</span><b>${escapeHtml(phaseLabel(state.phase))}</b></div>
      <div class="stat"><span>Deal</span><b>${escapeHtml(dealText)}</b></div>
      <div class="stat"><span>Power suit</span><b>${escapeHtml(power)}</b></div>
      <div class="stat"><span>Current turn</span><b>${escapeHtml(currentTurn)}</b></div>
      <div class="stat"><span>Trick</span><b>${state.trickNumber || '—'}</b></div>
      <div class="stat"><span>First leader</span><b>${escapeHtml(leader)}</b></div>
      <div class="stat"><span>Unused cards</span><b>${state.kittyCount ?? 0}</b></div>
      <div class="stat"><span>Players</span><b>${state.playerCount} / ${state.settings.playerLimit}</b></div>
    </div>
    ${playerNotice}
  `;
}

function renderControls() {
  const you = state.you;
  const pieces = ['<h2>Actions</h2>'];

  if (state.phase === 'lobby') {
    if (you?.isHost) {
      pieces.push(`<p class="muted">Start a deal when everyone is in. For the real T-Town game, use 10 players.</p>`);
      pieces.push(`<button class="primary" id="startDealBtn" type="button">Start deal</button>`);
    } else {
      pieces.push(`<p class="muted">Waiting for the host to start the deal.</p>`);
    }
  }

  if (state.phase === 'bidding') {
    if (you?.active) {
      if (you.bid === null) {
        pieces.push(`<p>Choose how many tricks you think you will win this deal.</p>`);
        pieces.push(`<div class="bid-row">${Array.from({ length: state.settings.cardsPerPlayer + 1 }, (_, bid) => `<button class="bid-btn" data-bid="${bid}" type="button">${bid}</button>`).join('')}</div>`);
      } else {
        pieces.push(`<p>Your bid is locked at <b>${you.bid}</b>. Waiting for everyone else.</p>`);
      }
    } else {
      pieces.push(`<p class="muted">You are not active in this deal.</p>`);
    }
  }

  if (state.phase === 'playing') {
    if (you?.seat === state.currentTurnSeat) {
      pieces.push(`<p><b>Your turn.</b> Click a highlighted card in your hand.</p>`);
    } else {
      pieces.push(`<p>Waiting for <b>${escapeHtml(state.currentTurnName || 'the current player')}</b>.</p>`);
    }

    if (state.canAutoPlayCurrentTurn) {
      pieces.push(`<div class="notice danger-notice">The current player is disconnected. Host can auto-play their first legal card.</div>`);
      pieces.push(`<button id="autoPlayBtn" type="button">Auto-play disconnected player</button>`);
    }
  }

  if (state.phase === 'dealOver') {
    pieces.push(renderScoreboard('Deal results'));
    if (you?.isHost) {
      pieces.push(`<button class="primary" id="startDealBtn" type="button">Start next deal</button>`);
    } else {
      pieces.push(`<p class="muted">Waiting for the host to start the next deal.</p>`);
    }
  }

  if (state.phase === 'matchOver') {
    pieces.push(renderScoreboard('Final results'));
    if (you?.isHost) {
      pieces.push(`<button class="primary" id="resetMatchBtn" type="button">Reset match</button>`);
    }
  }

  if (you?.isHost && state.phase !== 'matchOver') {
    pieces.push(`<button id="resetMatchBtn" type="button" class="ghost">Reset match</button>`);
  }

  els.controlPanel.innerHTML = pieces.join('');

  document.querySelectorAll('.bid-btn').forEach((button) => {
    button.addEventListener('click', () => emitRoom('submitBid', { bid: Number(button.dataset.bid) }));
  });

  document.getElementById('startDealBtn')?.addEventListener('click', () => emitRoom('startDeal'));
  document.getElementById('autoPlayBtn')?.addEventListener('click', () => emitRoom('autoPlayCurrentTurn'));
  document.getElementById('resetMatchBtn')?.addEventListener('click', () => {
    if (window.confirm('Reset the match and all scores?')) {
      emitRoom('resetMatch');
    }
  });
}

function renderScoreboard(title) {
  const rows = [...state.players]
    .sort((a, b) => b.totalScore - a.totalScore || a.seat - b.seat)
    .map((player) => html`
      <tr>
        <td>${player.seat}</td>
        <td>${escapeHtml(player.name)} ${player.isYou ? '<span class="badge">you</span>' : ''}</td>
        <td>${player.active ? escapeHtml(displayBid(player.bid)) : '—'}</td>
        <td>${player.active ? player.won : '—'}</td>
        <td>${player.active ? signed(player.dealScore) : '—'}</td>
        <td><b>${signed(player.totalScore)}</b></td>
      </tr>
    `).join('');

  return html`
    <div class="scoreboard">
      <h3>${escapeHtml(title)}</h3>
      <table class="players-table">
        <thead><tr><th>Seat</th><th>Player</th><th>Bid</th><th>Won</th><th>Deal</th><th>Total</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
    </div>
  `;
}

function signed(value) {
  if (typeof value !== 'number') return value;
  return value > 0 ? `+${value}` : String(value);
}

function displayBid(value) {
  if (value === 'locked') return '✓';
  if (value === null || value === undefined) return '—';
  return value;
}

function renderTable() {
  const currentCards = state.trickCards.length
    ? state.trickCards.map((played) => html`
        <div class="played-card">
          <div class="player-label">Seat ${played.seat}<br>${escapeHtml(played.playerName)}</div>
          ${cardMarkup(played.card)}
        </div>
      `).join('')
    : `<div class="empty-table">No cards on the table yet for this trick.</div>`;

  const lastTrick = state.lastTrick ? html`
    <hr />
    <h3>Last trick: ${state.lastTrick.winnerName} won with ${state.lastTrick.winningCard.label}</h3>
    <p class="muted">${escapeHtml(state.lastTrick.reason)}</p>
    <div class="last-cards">
      ${state.lastTrick.cards.map((played) => html`
        <div class="played-card">
          <div class="player-label">${escapeHtml(played.playerName)}</div>
          ${cardMarkup(played.card)}
        </div>
      `).join('')}
    </div>
  ` : '';

  els.tablePanel.innerHTML = html`
    <h2>Table</h2>
    <p class="muted">Power suit: <b>${state.powerSuit ? `${state.powerSuit.label} ${state.powerSuit.symbol}` : 'not chosen'}</b></p>
    <div class="table-cards">${currentCards}</div>
    ${lastTrick}
  `;
}

function renderHand() {
  const you = state.you;
  const isYourTurn = state.phase === 'playing' && you?.seat === state.currentTurnSeat;
  const legalSet = new Set(state.legalCardIds || []);

  if (!you?.active && state.phase !== 'lobby') {
    els.handPanel.innerHTML = `<h2>Your hand</h2><p class="muted">You are not active in this deal.</p>`;
    return;
  }

  if (!state.hand || state.hand.length === 0) {
    els.handPanel.innerHTML = `<h2>Your hand</h2><p class="muted">No cards in your hand.</p>`;
    return;
  }

  const cards = state.hand.map((card) => {
    const legal = isYourTurn && legalSet.has(card.id);
    const className = [card.color, legal ? 'legal' : '', isYourTurn && !legal ? 'illegal' : ''].filter(Boolean).join(' ');
    return `<button class="card-button ${className}" data-card-id="${card.id}" type="button" ${legal ? '' : 'disabled'}>${escapeHtml(card.label)}</button>`;
  }).join('');

  const followNotice = isYourTurn && legalSet.size < state.hand.length
    ? `<p class="notice">You have the lead suit, so only the highlighted cards are legal.</p>`
    : '';

  els.handPanel.innerHTML = html`
    <h2>Your hand</h2>
    <div class="hand">${cards}</div>
    ${followNotice}
  `;

  document.querySelectorAll('.card-button.legal').forEach((button) => {
    button.addEventListener('click', () => emitRoom('playCard', { cardId: button.dataset.cardId }));
  });
}

function renderPlayers() {
  const rows = state.players.map((player) => html`
    <tr>
      <td>${player.seat}</td>
      <td>
        <div class="name-cell">
          <span>${escapeHtml(player.name)}</span>
          ${player.isYou ? '<span class="badge">you</span>' : ''}
          ${player.isHost ? '<span class="badge">host</span>' : ''}
        </div>
      </td>
      <td><span class="pill ${player.connected ? 'connected' : 'disconnected'}">${player.connected ? 'online' : 'offline'}</span></td>
      <td>${displayBid(player.bid)}</td>
      <td>${player.won}</td>
      <td>${player.handCount}</td>
      <td><b>${signed(player.totalScore)}</b></td>
    </tr>
  `).join('');

  els.playersPanel.innerHTML = html`
    <h2>Players</h2>
    <table class="players-table">
      <thead><tr><th>#</th><th>Name</th><th>Status</th><th>Bid</th><th>Won</th><th>Cards</th><th>Total</th></tr></thead>
      <tbody>${rows || '<tr><td colspan="7">No players yet.</td></tr>'}</tbody>
    </table>
  `;
}

function renderLogs() {
  if (!state.logs || state.logs.length === 0) {
    els.logPanel.innerHTML = `<div class="log-entry">No log entries yet.</div>`;
    return;
  }

  els.logPanel.innerHTML = state.logs.map((entry) => html`
    <div class="log-entry">
      <span class="log-time">${escapeHtml(formatTime(entry.time))}</span>
      ${escapeHtml(entry.message)}
    </div>
  `).join('');
}

els.createForm.addEventListener('submit', (event) => {
  event.preventDefault();
  socket.emit('createRoom', {
    name: els.createName.value,
    settings: {
      playerLimit: Number(els.playerLimit.value),
      cardsPerPlayer: Number(els.cardsPerPlayer.value),
      totalDeals: Number(els.totalDeals.value)
    }
  });
});

els.joinForm.addEventListener('submit', (event) => {
  event.preventDefault();
  const saved = getSavedSeat();
  const roomCode = els.roomCode.value.trim().toUpperCase();
  socket.emit('joinRoom', {
    name: els.joinName.value,
    roomCode,
    playerToken: saved?.roomCode === roomCode ? saved.playerToken : null
  });
});

els.copyLinkBtn.addEventListener('click', async () => {
  if (!state) return;
  const link = getInviteLink();
  try {
    await navigator.clipboard.writeText(link);
    showToast('Invite link copied.', 'success');
  } catch {
    window.prompt('Copy this invite link:', link);
  }
});

els.leaveBtn.addEventListener('click', () => {
  emitRoom('leaveRoom');
  clearSavedSeat();
  state = null;
  els.roomScreen.classList.add('hidden');
  els.homeScreen.classList.remove('hidden');
});

els.chatForm.addEventListener('submit', (event) => {
  event.preventDefault();
  const message = els.chatInput.value.trim();
  if (!message) return;
  emitRoom('sendChat', { message });
  els.chatInput.value = '';
});

socket.on('connect', () => {
  const params = new URLSearchParams(window.location.search);
  const roomFromUrl = params.get('room');
  if (roomFromUrl) {
    els.roomCode.value = roomFromUrl.trim().toUpperCase();
  }

  const saved = getSavedSeat();
  if (saved?.roomCode && saved?.playerToken) {
    socket.emit('rejoin', saved);
  }
});

socket.on('joined', ({ roomCode, playerToken }) => {
  saveSeat(roomCode, playerToken);
  showToast(`Joined room ${roomCode}.`, 'success');
});

socket.on('rejoinFailed', ({ message }) => {
  clearSavedSeat();
  showToast(message || 'Could not rejoin. Please join again.', 'error');
  els.roomScreen.classList.add('hidden');
  els.homeScreen.classList.remove('hidden');
});

socket.on('state', (nextState) => {
  state = nextState;
  render();
});

socket.on('toast', ({ type, message }) => {
  showToast(message, type || 'info');
});

socket.on('disconnect', () => {
  showToast('Disconnected from the server. Trying to reconnect…', 'error');
});
