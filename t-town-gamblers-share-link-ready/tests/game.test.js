'use strict';

const assert = require('assert');
const game = require('../src/game');

function card(rank, suit) {
  const short = game.SUIT_BY_ID[suit].short;
  return { id: `${rank}${short}`, rank, suit };
}

function played(seat, playerName, rank, suit) {
  return { seat, playerName, card: card(rank, suit) };
}

(function scoringTests() {
  assert.strictEqual(game.calculateScore(0, 0), 0, 'zero bid and zero wins should score zero');
  assert.strictEqual(game.calculateScore(0, 1), -10, 'zero bid and any win should lose 10');
  assert.strictEqual(game.calculateScore(1, 1), 10);
  assert.strictEqual(game.calculateScore(1, 2), -10, 'double a bid of one loses');
  assert.strictEqual(game.calculateScore(2, 1), -20, 'under-bid result loses bid times 10');
  assert.strictEqual(game.calculateScore(2, 2), 20);
  assert.strictEqual(game.calculateScore(2, 3), 21);
  assert.strictEqual(game.calculateScore(2, 4), -20);
  assert.strictEqual(game.calculateScore(3, 5), 32);
  assert.strictEqual(game.calculateScore(3, 6), -30);
})();

(function legalCardTests() {
  const hand = [card('2', 'hearts'), card('K', 'spades'), card('7', 'clubs')];
  const trick = [played(1, 'Lead', 'Q', 'spades')];
  assert.strictEqual(game.canPlayCard(hand, trick, hand[1]), true, 'must be able to follow suit');
  assert.strictEqual(game.canPlayCard(hand, trick, hand[0]), false, 'cannot play off-suit when holding lead suit');

  const noSpades = [card('2', 'hearts'), card('7', 'clubs')];
  assert.strictEqual(game.canPlayCard(noSpades, trick, noSpades[0]), true, 'can play any card without lead suit');
})();

(function trickResolutionTests() {
  let trick = [
    played(1, 'A', 'K', 'spades'),
    played(2, 'B', 'A', 'spades'),
    played(3, 'C', '9', 'spades')
  ];
  let result = game.resolveTrick(trick, 'hearts');
  assert.strictEqual(result.winnerSeat, 2, 'highest lead suit wins when no power cards are played');

  trick = [
    played(1, 'A', 'K', 'spades'),
    played(2, 'B', 'A', 'spades'),
    played(3, 'C', '2', 'hearts')
  ];
  result = game.resolveTrick(trick, 'hearts');
  assert.strictEqual(result.winnerSeat, 3, 'even low power suit card beats lead suit');

  trick = [
    played(1, 'A', 'K', 'spades'),
    played(2, 'B', '2', 'hearts'),
    played(3, 'C', 'J', 'hearts')
  ];
  result = game.resolveTrick(trick, 'hearts');
  assert.strictEqual(result.winnerSeat, 3, 'highest power suit card wins when multiple power cards are played');
})();

(function dealingTests() {
  const players = Array.from({ length: 10 }, (_, index) => ({ token: `p${index}` }));
  const deck = game.createDeck();
  const { handsByToken, kitty } = game.dealHands(deck, players, 5);
  assert.strictEqual(handsByToken.size, 10);
  assert.strictEqual(kitty.length, 2, '10 players × 5 cards leaves 2 unused cards');
  for (const hand of handsByToken.values()) {
    assert.strictEqual(hand.length, 5);
  }
})();

console.log('All game tests passed.');
