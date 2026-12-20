// Ludo Neon Arena - pure game logic (browser + Node test dono ke liye)
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.LudoLogic = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // Rang (Farhan ke pastel): 0 Mauve Pink, 1 Matcha Green, 2 Butter Yellow, 3 Lavender
  var COLORS = [
    { key: 'pink',   name: 'Mauve Pink',   icon: '🌸', hex: '#c97b9c', offset: 0  },
    { key: 'green',  name: 'Matcha Green', icon: '🍀', hex: '#7fa653', offset: 13 },
    { key: 'yellow', name: 'Butter Yellow',icon: '🦋', hex: '#dfb84a', offset: 26 },
    { key: 'cyan',   name: 'Lavender',     icon: '🪻', hex: '#9b7ed9', offset: 39 }
  ];

  // 52 cells ka main track, 15x15 board par (x, y)
  var TRACK = [
    [1,6],[2,6],[3,6],[4,6],[5,6],[6,5],[6,4],[6,3],[6,2],[6,1],[6,0],[7,0],[8,0],
    [8,1],[8,2],[8,3],[8,4],[8,5],[9,6],[10,6],[11,6],[12,6],[13,6],[14,6],[14,7],[14,8],
    [13,8],[12,8],[11,8],[10,8],[9,8],[8,9],[8,10],[8,11],[8,12],[8,13],[8,14],[7,14],[6,14],
    [6,13],[6,12],[6,11],[6,10],[6,9],[5,8],[4,8],[3,8],[2,8],[1,8],[0,8],[0,7],[0,6]
  ];

  // Har rang ki home gali (pos 51..55) aur finish cell (pos 56)
  var HOME = [
    [[1,7],[2,7],[3,7],[4,7],[5,7],[6,7]],
    [[7,1],[7,2],[7,3],[7,4],[7,5],[7,6]],
    [[13,7],[12,7],[11,7],[10,7],[9,7],[8,7]],
    [[7,13],[7,12],[7,11],[7,10],[7,9],[7,8]]
  ];

  // Base (yard) mein gotiyon ki jagah
  var BASE = [
    [[1.5,1.5],[3.5,1.5],[1.5,3.5],[3.5,3.5]],
    [[10.5,1.5],[12.5,1.5],[10.5,3.5],[12.5,3.5]],
    [[10.5,10.5],[12.5,10.5],[10.5,12.5],[12.5,12.5]],
    [[1.5,10.5],[3.5,10.5],[1.5,12.5],[3.5,12.5]]
  ];

  // Safe cells (absolute track index): 4 starts + 4 stars
  var SAFE = { 0:1, 8:1, 13:1, 21:1, 26:1, 34:1, 39:1, 47:1 };
  var FINISH = 56;

  function absIndex(colorIdx, pos) {
    return (COLORS[colorIdx].offset + pos) % 52;
  }

  // Token ki board position (x, y). pos: -1 base, 0..50 track, 51..55 home, 56 finish
  function tokenXY(colorIdx, tokenIdx, pos) {
    if (pos < 0) return BASE[colorIdx][tokenIdx];
    if (pos <= 50) return TRACK[absIndex(colorIdx, pos)];
    return HOME[colorIdx][pos - 51];
  }

  function newGame(playerDefs, options) {
    var perPlayer = (options && options.tokensPerPlayer) || 4; // Quick mode = 2
    return {
      tokensPerPlayer: perPlayer,
      quick: perPlayer === 2,
      team: !!(options && options.team),
      winningTeam: null,
      rule: (options && options.rule) || 'normal', // normal | master | arrow
      capturesBy: playerDefs.map(function(){ return 0; }),
      shields: playerDefs.map(function(){ return false; }),
      players: playerDefs.map(function (d, i) {
        return {
          id: d.id || ('p' + i),
          color: d.color,
          name: d.name,
          type: d.type, // 'human' | 'ai' | 'remote'
          tokens: Array(perPlayer).fill(-1)
        };
      }),
      turn: 0,
      dice: null,
      phase: 'roll', // 'roll' | 'move' | 'over'
      winner: null,
      sixStreak: 0,
      message: '',
      version: 0
    };
  }

  function teamOf(state, idx) { return state.team ? idx % 2 : idx; }
  function playerFinished(p) { return p.tokens.every(function (x) { return x === FINISH; }); }
  function advanceTurn(state) {
    var n = state.players.length;
    for (var i = 1; i <= n; i++) {
      var cand = (state.turn + i) % n;
      if (!state.team || !playerFinished(state.players[cand])) { state.turn = cand; return; }
    }
  }

  function legalMoves(state, playerIdx, dice) {
    var p = state.players[playerIdx], moves = [];
    for (var t = 0; t < p.tokens.length; t++) {
      var pos = p.tokens[t];
      if (pos === FINISH) continue;
      if (pos < 0) { if (dice === 6) moves.push(t); }
      else if (pos + dice <= FINISH) {
        // Master mode: pehle aik goti marna lazmi, phir hi home gali mein ghuso
        if (state.rule === 'master' && pos + dice > 50 && !(state.capturesBy && state.capturesBy[playerIdx] > 0)) continue;
        moves.push(t);
      }
    }
    return moves;
  }

  // Dice roll. Return: {dice, moves, forfeit, noMove}
  function rollDice(state, forced) {
    var dice = forced || (1 + Math.floor(Math.random() * 6));
    state.dice = dice;
    if (dice === 6) state.sixStreak++; else state.sixStreak = 0;
    if (state.sixStreak >= 3) {
      state.sixStreak = 0;
      state.phase = 'roll';
      state.dice = null;
      advanceTurn(state);
      state.version++;
      return { dice: dice, moves: [], forfeit: true, noMove: false };
    }
    var moves = legalMoves(state, state.turn, dice);
    if (moves.length === 0) {
      state.phase = 'roll';
      state.dice = null;
      advanceTurn(state);
      state.version++;
      return { dice: dice, moves: [], forfeit: false, noMove: true };
    }
    state.phase = 'move';
    state.version++;
    return { dice: dice, moves: moves, forfeit: false, noMove: false };
  }

  // Goti chalao. Return {captured:[{player,token}], extraTurn, finished, won, from, to}
  function applyMove(state, tokenIdx) {
    var p = state.players[state.turn];
    var dice = state.dice;
    var from = p.tokens[tokenIdx];
    var to = from < 0 ? 0 : from + dice;
    p.tokens[tokenIdx] = to;

    var captured = [];
    var arrowJump = false;
    if (state.rule === 'arrow' && to >= 0 && to <= 44) {
      var absNow = absIndex(p.color, to);
      if ([4,17,30,43].indexOf(absNow) >= 0) { to += 6; p.tokens[tokenIdx] = to; arrowJump = true; }
    }
    var shieldUsed = false;
    if (to >= 0 && to <= 50) {
      var abs = absIndex(p.color, to);
      if (!SAFE[abs]) {
        state.players.forEach(function (op, oi) {
          if (oi === state.turn) return;
          if (state.team && teamOf(state, oi) === teamOf(state, state.turn)) return;
          op.tokens.forEach(function (opos, ot) {
            if (opos >= 0 && opos <= 50 && absIndex(op.color, opos) === abs) {
              if (state.shields && state.shields[oi]) { state.shields[oi] = false; shieldUsed = true; return; }
              op.tokens[ot] = -1;
              captured.push({ player: oi, token: ot });
            }
          });
        });
      }
    }

    if (captured.length && state.capturesBy) state.capturesBy[state.turn] += captured.length;
    var finishedToken = (to === FINISH);
    var won;
    if (state.team) {
      var myTeam = teamOf(state, state.turn);
      won = state.players.every(function (pl, idx) {
        return teamOf(state, idx) !== myTeam || playerFinished(pl);
      });
      if (won) state.winningTeam = myTeam;
    } else {
      won = playerFinished(p);
    }
    var extraTurn = !won && (dice === 6 || captured.length > 0 || finishedToken);

    state.dice = null;
    state.phase = won ? 'over' : 'roll';
    if (won) state.winner = state.turn;
    else if (!extraTurn || (state.team && playerFinished(p))) {
      advanceTurn(state);
      state.sixStreak = 0;
    }
    state.version++;
    return { captured: captured, extraTurn: extraTurn, finished: finishedToken, won: won, from: from, to: to, arrowJump: arrowJump, shieldUsed: shieldUsed };
  }

  // Computer ki chaal: capture/finish/base/safe ko tarjeeh
  function aiChoose(state, moves) {
    var p = state.players[state.turn], dice = state.dice;
    var best = moves[0], bestScore = -Infinity;
    moves.forEach(function (t) {
      var pos = p.tokens[t];
      var to = pos < 0 ? 0 : pos + dice;
      var score = Math.random() * 2 + to * 0.1;
      if (pos < 0) score += 30;                 // goti bahar nikalo
      if (to === FINISH) score += 60;           // ghar pohnchao
      if (to >= 51) score += 18;                // home gali = safe
      if (to >= 0 && to <= 50) {
        var abs = absIndex(p.color, to);
        if (SAFE[abs]) score += 15;
        state.players.forEach(function (op, oi) {
          if (oi === state.turn) return;
          if (state.team && teamOf(state, oi) === teamOf(state, state.turn)) return;
          op.tokens.forEach(function (opos) {
            if (opos >= 0 && opos <= 50 && absIndex(op.color, opos) === abs && !SAFE[abs]) score += 50;
          });
        });
        // Khatra: peeche dushman 1-6 cells par ho to wahan se hato
        if (pos >= 0 && pos <= 50 && !SAFE[absIndex(p.color, pos)]) {
          var myAbs = absIndex(p.color, pos);
          state.players.forEach(function (op, oi) {
            if (oi === state.turn) return;
            op.tokens.forEach(function (opos) {
              if (opos >= 0 && opos <= 50) {
                var d = (myAbs - absIndex(op.color, opos) + 52) % 52;
                if (d >= 1 && d <= 6) score += 12;
              }
            });
          });
        }
      }
      if (score > bestScore) { bestScore = score; best = t; }
    });
    return best;
  }


  /* ---------- v3.2: League / Profile ID / Shop catalogs (pure, testable) ---------- */
  var LEAGUES = [
    { id:'bronze',  name:'Bronze',  icon:'🥉', min:0 },
    { id:'silver',  name:'Silver',  icon:'🥈', min:100 },
    { id:'gold',    name:'Gold',    icon:'🥇', min:300 },
    { id:'diamond', name:'Diamond', icon:'💎', min:700 },
    { id:'legend',  name:'Legend',  icon:'👑', min:1500 }
  ];
  function leagueFor(points) {
    points = Math.max(0, Math.floor(points || 0));
    var idx = 0;
    for (var i = 0; i < LEAGUES.length; i++) if (points >= LEAGUES[i].min) idx = i;
    var tier = LEAGUES[idx], next = LEAGUES[idx + 1] || null;
    var progress = next ? Math.min(100, Math.floor((points - tier.min) / (next.min - tier.min) * 100)) : 100;
    return { tier: tier, index: idx, next: next, points: points, progress: progress,
             pointsToNext: next ? next.min - points : 0 };
  }
  function leaguePointsForResult(won) { return won ? 30 : 8; }
  function seasonKey(date) {
    var d = date ? new Date(date) : new Date();
    var m = d.getMonth() + 1;
    return d.getFullYear() + '-' + (m < 10 ? '0' : '') + m;
  }
  // Naya mahina = naya season: league tier barkarar, points tier ke floor par wapas
  function rolloverSeason(profile, date) {
    var cur = seasonKey(date);
    if (!profile.leagueSeason) { profile.leagueSeason = cur; return false; }
    if (profile.leagueSeason === cur) return false;
    profile.leaguePoints = leagueFor(profile.leaguePoints || 0).tier.min;
    profile.leagueSeason = cur;
    return true;
  }
  function winRate(wins, games) {
    if (!games || games < 1) return 0;
    return Math.round(Math.min(wins, games) / games * 100);
  }
  function makeProfileId(rand) {
    var r = (rand || Math.random)();
    var n = Math.floor(Math.abs(r) * 100000000) % 100000000;
    var s = String(n);
    while (s.length < 8) s = '0' + s;
    return 'LA-' + s;
  }
  var TOKEN_SKINS = [
    { id:'classic', name:'Classic Goti', desc:'Asli saaf goti', price:0, icon:'', swatch:'linear-gradient(145deg,#ff2e63,#c2185b)' },
    { id:'star', name:'Star Goti', desc:'Chamakta sitara goti par', price:600, icon:'⭐', swatch:'linear-gradient(145deg,#ffd600,#ff8f00)' },
    { id:'crown', name:'Crown Goti', desc:'Badshah wala taaj', price:700, icon:'👑', swatch:'linear-gradient(145deg,#ffe082,#ffb300)' },
    { id:'fire', name:'Fire Goti', desc:'Aag wali goti', price:800, icon:'🔥', swatch:'linear-gradient(145deg,#ff9100,#d50000)' },
    { id:'gem', name:'Diamond Goti', desc:'Heera chamke goti par', price:900, icon:'💎', swatch:'linear-gradient(145deg,#81d4fa,#0277bd)' },
    { id:'lion', name:'Sher Goti', desc:'Sher ki shaan', price:1000, icon:'🦁', swatch:'linear-gradient(145deg,#ffb74d,#e65100)' }
  ];
  var CHAT_BUBBLES = [
    { id:'classic', name:'Classic Bubble', desc:'Asli neela bubble', price:0, icon:'💬', swatch:'linear-gradient(145deg,#bbdefb,#64b5f6)' },
    { id:'gold', name:'Gold Bubble', desc:'Sunehra chat bubble', price:500, icon:'💬', swatch:'linear-gradient(145deg,#ffe082,#ffb300)' },
    { id:'pink', name:'Pink Bubble', desc:'Gulabi chat bubble', price:500, icon:'💬', swatch:'linear-gradient(145deg,#f8bbd0,#ec407a)' },
    { id:'mint', name:'Mint Bubble', desc:'Hara taza bubble', price:600, icon:'💬', swatch:'linear-gradient(145deg,#b9f6ca,#00c853)' },
    { id:'royal', name:'Royal Bubble', desc:'Shahi jamni bubble', price:800, icon:'💬', swatch:'linear-gradient(145deg,#d1c4e9,#5e35b1)' },
    { id:'night', name:'Night Bubble', desc:'Kaala stylish bubble', price:900, icon:'💬', swatch:'linear-gradient(145deg,#455a64,#102027)' }
  ];
  // Shop khareed ka pure hisaab: owned ho to muft equip, coins kam hon to mana
  function shopPurchase(coins, owned, item) {
    owned = (owned || []).slice();
    if (owned.indexOf(item.id) >= 0) return { ok:true, bought:false, coins:coins, owned:owned };
    if (coins < item.price) return { ok:false, bought:false, coins:coins, owned:owned };
    owned.push(item.id);
    return { ok:true, bought:true, coins:coins - item.price, owned:owned };
  }

  return {
    COLORS: COLORS, TRACK: TRACK, HOME: HOME, BASE: BASE, SAFE: SAFE, FINISH: FINISH,
    absIndex: absIndex, tokenXY: tokenXY, newGame: newGame,
    legalMoves: legalMoves, rollDice: rollDice, applyMove: applyMove, aiChoose: aiChoose,
    LEAGUES: LEAGUES, leagueFor: leagueFor, leaguePointsForResult: leaguePointsForResult,
    seasonKey: seasonKey, rolloverSeason: rolloverSeason, winRate: winRate,
    makeProfileId: makeProfileId, TOKEN_SKINS: TOKEN_SKINS, CHAT_BUBBLES: CHAT_BUBBLES,
    shopPurchase: shopPurchase
  };
});
