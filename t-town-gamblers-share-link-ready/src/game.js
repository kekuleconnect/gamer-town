'use strict';

const SUITS = [
  { id: 'hearts', label: 'Hearts', symbol: '♥', short: 'H', color: 'red' },
  { id: 'diamonds', label: 'Diamonds', symbol: '♦', short: 'D', color: 'red' },
  { id: 'clubs', label: 'Clubs', symbol: '♣', short: 'C', color: 'black' },
  { id: 'spades', label: 'Spades', symbol: '♠', short: 'S', color: 'black' }
];

const SUIT_BY_ID = Object.fromEntries(SUITS.map((suit) => [suit.id, suit]));
const SUIT_ORDER = Object.fromEntries(SUITS.map((suit, index) => [suit.id, index]));

const RANKS = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
const RANK_VALUE = Object.fromEntries(RANKS.map((rank, index) => [rank, index + 2]));

function assertKnownSuit(suitId) {
  if (!SUIT_BY_ID[suitId]) {
    throw new Error(`Unknown suit: ${suitId}`);
  }
}

function createDeck() {
  const deck = [];
  for (const suit of SUITS) {
    for (const rank of RANKS) {
      deck.push({
        id: `${rank}${suit.short}`,
        rank,
        suit: suit.id
      });
    }
  }
  return deck;
}

function shuffle(deck, rng = Math.random) {
  const shuffled = [...deck];
  for (let i = shuffled.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled;
}

function chooseRandomSuit(rng = Math.random) {
  return SUITS[Math.floor(rng() * SUITS.length)].id;
}

function sortHand(hand) {
  return [...hand].sort((a, b) => {
    const suitDiff = SUIT_ORDER[a.suit] - SUIT_ORDER[b.suit];
    if (suitDiff !== 0) return suitDiff;
    return RANK_VALUE[a.rank] - RANK_VALUE[b.rank];
  });
}

function cardLabel(card) {
  if (!card) return '';
  const suit = SUIT_BY_ID[card.suit];
  return `${card.rank}${suit ? suit.symbol : '?'}`;
}

function describeSuit(suitId) {
  const suit = SUIT_BY_ID[suitId];
  return suit ? `${suit.label} ${suit.symbol}` : suitId;
}

function dealHands(deck, players, cardsPerPlayer) {
  if (!Number.isInteger(cardsPerPlayer) || cardsPerPlayer < 1) {
    throw new Error('cardsPerPlayer must be a positive integer');
  }

  const cardsNeeded = players.length * cardsPerPlayer;
  if (deck.length < cardsNeeded) {
    throw new Error(`Not enough cards: need ${cardsNeeded}, have ${deck.length}`);
  }

  const handsByToken = new Map();
  for (const player of players) {
    handsByToken.set(player.token, []);
  }

  let cursor = 0;
  for (let cardIndex = 0; cardIndex < cardsPerPlayer; cardIndex += 1) {
    for (const player of players) {
      handsByToken.get(player.token).push(deck[cursor]);
      cursor += 1;
    }
  }

  for (const [token, hand] of handsByToken.entries()) {
    handsByToken.set(token, sortHand(hand));
  }

  return {
    handsByToken,
    kitty: deck.slice(cursor)
  };
}

function getLeadSuit(trickCards) {
  if (!trickCards || trickCards.length === 0) return null;
  return trickCards[0].card.suit;
}

function hasSuit(hand, suitId) {
  return hand.some((card) => card.suit === suitId);
}

function canPlayCard(hand, trickCards, card) {
  if (!card) return false;
  if (!Array.isArray(hand) || !hand.some((candidate) => candidate.id === card.id)) return false;
  if (!Array.isArray(trickCards) || trickCards.length === 0) return true;

  const leadSuit = getLeadSuit(trickCards);
  if (!leadSuit) return true;

  if (hasSuit(hand, leadSuit)) {
    return card.suit === leadSuit;
  }
  return true;
}

function legalCards(hand, trickCards) {
  return hand.filter((card) => canPlayCard(hand, trickCards, card));
}

function highestByRank(playedCards) {
  return playedCards.reduce((best, current) => {
    if (!best) return current;
    return RANK_VALUE[current.card.rank] > RANK_VALUE[best.card.rank] ? current : best;
  }, null);
}

function resolveTrick(trickCards, powerSuit) {
  if (!Array.isArray(trickCards) || trickCards.length === 0) {
    throw new Error('Cannot resolve an empty trick');
  }
  assertKnownSuit(powerSuit);

  const leadSuit = getLeadSuit(trickCards);
  const powerCards = trickCards.filter((played) => played.card.suit === powerSuit);

  if (powerCards.length > 0) {
    const winner = highestByRank(powerCards);
    return {
      winnerSeat: winner.seat,
      winnerName: winner.playerName,
      winningCard: winner.card,
      leadSuit,
      usedPowerSuit: true,
      reason: `${cardLabel(winner.card)} wins because ${describeSuit(powerSuit)} is the power suit.`
    };
  }

  const leadSuitCards = trickCards.filter((played) => played.card.suit === leadSuit);
  const winner = highestByRank(leadSuitCards);
  return {
    winnerSeat: winner.seat,
    winnerName: winner.playerName,
    winningCard: winner.card,
    leadSuit,
    usedPowerSuit: false,
    reason: `${cardLabel(winner.card)} wins as the highest ${describeSuit(leadSuit)} card.`
  };
}

function calculateScore(bid, won) {
  if (!Number.isInteger(bid) || bid < 0) {
    throw new Error('Bid must be a non-negative integer');
  }
  if (!Number.isInteger(won) || won < 0) {
    throw new Error('Tricks won must be a non-negative integer');
  }

  // Shiv's correction: bid 0 + win 0 scores exactly 0.
  if (bid === 0) {
    return won === 0 ? 0 : -10;
  }

  if (won < bid) {
    return -(bid * 10);
  }

  if (won === bid) {
    return bid * 10;
  }

  if (won >= bid * 2) {
    return -(bid * 10);
  }

  return bid * 10 + (won - bid);
}

function normalizeInteger(value, fallback, { min = Number.MIN_SAFE_INTEGER, max = Number.MAX_SAFE_INTEGER } = {}) {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isInteger(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

module.exports = {
  SUITS,
  SUIT_BY_ID,
  RANKS,
  RANK_VALUE,
  createDeck,
  shuffle,
  chooseRandomSuit,
  sortHand,
  cardLabel,
  describeSuit,
  dealHands,
  getLeadSuit,
  canPlayCard,
  legalCards,
  resolveTrick,
  calculateScore,
  normalizeInteger
};
