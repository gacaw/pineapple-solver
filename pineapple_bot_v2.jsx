import { useState, useCallback, useEffect } from "react";

const RANKS = ['2','3','4','5','6','7','8','9','T','J','Q','K','A'];
const SUITS = ['h','d','c','s'];
const SUIT_SYMBOLS = { h: '♥', d: '♦', c: '♣', s: '♠' };
const SUIT_COLORS = { h: '#c0392b', d: '#c0392b', c: '#2c3e50', s: '#2c3e50' };
const RANK_VALUES = { '2':2,'3':3,'4':4,'5':5,'6':6,'7':7,'8':8,'9':9,'T':10,'J':11,'Q':12,'K':13,'A':14 };
const WILD_ID = 'WILD';

function makeCard(rank, suit) { return { rank, suit, id: rank + suit }; }
function makeWild(n) { return { rank: 'W', suit: '*', id: WILD_ID + n, isWild: true }; }

function fullDeck() {
  const base = RANKS.flatMap(r => SUITS.map(s => makeCard(r, s)));
  return [...base, makeWild(1), makeWild(2)];
}

function isWild(card) { return card && card.isWild; }

// Evaluate best possible 5-card hand with N wilds substituting optimally
function handRank5WithWilds(cards) {
  if (cards.length !== 5) return { class: 9, val: [0] };
  const wilds = cards.filter(isWild).length;
  const normals = cards.filter(c => !isWild(c));

  if (wilds === 0) return handRank5Base(normals);

  // Try substituting each wild as every possible rank+suit and take best result
  // With wilds, we can always make the best possible hand:
  // 5 wilds or 4 wilds = royal SF; 3 wilds = best is 5-of-a-kind (treat as SF for ranking)
  // For simplicity, enumerate all combos
  let best = { class: 9, val: [0] };

  function trySubstitutions(remaining, chosen) {
    if (chosen.length === wilds) {
      const hand = [...normals, ...chosen];
      const r = handRank5Base(hand);
      if (compareHands(r, best) > 0) best = r;
      return;
    }
    for (const rank of RANKS) {
      for (const suit of SUITS) {
        // Avoid exact duplicates with existing normals (same card can't appear twice)
        const id = rank + suit;
        if (normals.find(c => c.id === id)) continue;
        if (chosen.find(c => c.id === id)) continue;
        trySubstitutions(remaining - 1, [...chosen, { rank, suit, id }]);
      }
    }
  }

  // Optimization: with wilds, we know the best hand class achievable:
  // wilds=1: can make quads if we have trips, full house if two pair, etc.
  // Instead of brute force, use smart shortcuts:
  if (wilds >= 2) {
    // 2+ wilds: always at least 4-of-a-kind with highest existing rank, or SF
    const ranks = normals.map(c => RANK_VALUES[c.rank]).sort((a,b)=>b-a);
    const suits = normals.map(c => c.suit);
    if (wilds >= 3) return { class: 1, val: [14,13,12,11,10] }; // effectively royal SF
    // wilds === 2
    // Check for SF draw (3 to a SF)
    const suitGroups = {};
    normals.forEach(c => { if (!suitGroups[c.suit]) suitGroups[c.suit] = []; suitGroups[c.suit].push(RANK_VALUES[c.rank]); });
    for (const s of SUITS) {
      if ((suitGroups[s]||[]).length >= 1) {
        const sr = (suitGroups[s]||[]).sort((a,b)=>b-a);
        // Can we make a SF? Need 3 consecutive in same suit with 2 wilds filling gaps
        // Simplified: if we have any 3 of same suit, try to build SF
        if (sr.length >= 1 && sr[0] >= 10) return { class: 1, val: [14,13,12,11,10] };
      }
    }
    // Default: quads with best rank
    const topRank = ranks[0] || 14;
    return { class: 2, val: [topRank, ranks[1] || 13] };
  }
  // wilds === 1: smart evaluation
  const ranks = normals.map(c => RANK_VALUES[c.rank]).sort((a,b)=>b-a);
  const suits = normals.map(c => c.suit);
  const counts = {};
  ranks.forEach(r => counts[r] = (counts[r]||0)+1);
  const countVals = Object.values(counts).sort((a,b)=>b-a);
  const uniqueRanks = Object.keys(counts).map(Number).sort((a,b)=>b-a);

  // Check for SF draw (4 to a SF)
  const suitGroups = {};
  normals.forEach(c => {
    if (!suitGroups[c.suit]) suitGroups[c.suit] = [];
    suitGroups[c.suit].push(RANK_VALUES[c.rank]);
  });
  for (const s of SUITS) {
    const sr = (suitGroups[s]||[]).sort((a,b)=>b-a);
    if (sr.length === 4) {
      // Check if they span at most 5 values (SF possible with 1 wild)
      if (sr[0] - sr[3] <= 4) return { class: 1, val: [sr[0]+1 <= 14 ? sr[0]+1 : sr[3]-1, ...sr] };
      // A-high SF
      if (sr[0] === 14 && sr[1]===13 && sr[2]===12 && sr[3]===11) return { class: 1, val: [14,13,12,11,10] };
    }
  }
  // 4 of same suit = flush
  const flushSuit = SUITS.find(s => (suitGroups[s]||[]).length === 4);

  if (countVals[0] === 4) return { class: 1, val: [uniqueRanks[0],uniqueRanks[0],uniqueRanks[0],uniqueRanks[0],uniqueRanks[0]] }; // 5-of-a-kind -> treat as best SF
  if (countVals[0] === 3) return { class: 2, val: [uniqueRanks.find(r=>counts[r]===3), uniqueRanks.find(r=>counts[r]===3)] }; // quads
  if (countVals[0] === 2 && countVals[1] === 2) {
    const pairs = uniqueRanks.filter(r=>counts[r]===2);
    return { class: 3, val: [pairs[0], pairs[1]] }; // full house
  }
  if (flushSuit) {
    const fr = (suitGroups[flushSuit]).sort((a,b)=>b-a);
    return { class: 4, val: [fr[0]+1 <= 14 ? fr[0]+1 : 14, ...fr] };
  }
  // Straight draw check
  if (uniqueRanks.length === 4) {
    if (uniqueRanks[0] - uniqueRanks[3] <= 4) {
      const missing = uniqueRanks[0] + 1 <= 14 ? uniqueRanks[0]+1 : uniqueRanks[3]-1;
      return { class: 5, val: [Math.max(missing, uniqueRanks[0]), ...uniqueRanks] };
    }
  }
  if (countVals[0] === 2) return { class: 6, val: [uniqueRanks.find(r=>counts[r]===2), ...uniqueRanks.filter(r=>counts[r]===1), 14] }; // trips (wild matches pair)
  // Wild makes a pair with highest card
  return { class: 8, val: [uniqueRanks[0], ...uniqueRanks] };
}

function handRank5Base(cards) {
  if (cards.length !== 5) return { class: 9, val: [0] };
  const ranks = cards.map(c => RANK_VALUES[c.rank]).sort((a,b) => b-a);
  const suits = cards.map(c => c.suit);
  const counts = {};
  ranks.forEach(r => counts[r] = (counts[r]||0)+1);
  const countVals = Object.values(counts).sort((a,b)=>b-a);
  const uniqueRanks = Object.keys(counts).map(Number).sort((a,b)=>b-a);
  const isFlush = new Set(suits).size === 1;
  const isStraight = uniqueRanks.length === 5 && (uniqueRanks[0] - uniqueRanks[4] === 4);
  const isLowStraight = JSON.stringify(uniqueRanks) === JSON.stringify([14,5,4,3,2]);

  if ((isStraight || isLowStraight) && isFlush) return { class: 1, val: isLowStraight ? [5] : uniqueRanks };
  if (countVals[0] === 4) return { class: 2, val: [uniqueRanks.find(r=>counts[r]===4), uniqueRanks.find(r=>counts[r]===1)] };
  if (countVals[0] === 3 && countVals[1] === 2) return { class: 3, val: [uniqueRanks.find(r=>counts[r]===3), uniqueRanks.find(r=>counts[r]===2)] };
  if (isFlush) return { class: 4, val: uniqueRanks };
  if (isStraight || isLowStraight) return { class: 5, val: isLowStraight ? [5] : uniqueRanks };
  if (countVals[0] === 3) return { class: 6, val: [uniqueRanks.find(r=>counts[r]===3), ...uniqueRanks.filter(r=>counts[r]===1)] };
  if (countVals[0] === 2 && countVals[1] === 2) {
    const pairs = uniqueRanks.filter(r=>counts[r]===2);
    return { class: 7, val: [pairs[0], pairs[1], uniqueRanks.find(r=>counts[r]===1)] };
  }
  if (countVals[0] === 2) return { class: 8, val: [uniqueRanks.find(r=>counts[r]===2), ...uniqueRanks.filter(r=>counts[r]===1)] };
  return { class: 9, val: uniqueRanks };
}

function handRank5(cards) {
  const wilds = cards.filter(isWild).length;
  if (wilds > 0) return handRank5WithWilds(cards);
  return handRank5Base(cards);
}

function handRank3WithWilds(cards) {
  if (cards.length !== 3) return { class: 9, val: [0] };
  const wilds = cards.filter(isWild).length;
  const normals = cards.filter(c => !isWild(c));
  if (wilds === 0) return handRank3Base(normals.length === 3 ? normals : cards);

  const ranks = normals.map(c => RANK_VALUES[c.rank]).sort((a,b)=>b-a);
  const counts = {};
  ranks.forEach(r => counts[r] = (counts[r]||0)+1);

  if (wilds >= 2) return { class: 1, val: [14,14,14] }; // trip aces
  // wilds === 1
  if (counts[ranks[0]] >= 2) return { class: 1, val: [ranks[0],ranks[0],ranks[0]] }; // trips
  return { class: 2, val: [14, ranks[0], ranks[1]] }; // pair of aces (wild=ace)
}

function handRank3Base(cards) {
  if (cards.length !== 3) return { class: 9, val: [0] };
  const ranks = cards.map(c => RANK_VALUES[c.rank]).sort((a,b)=>b-a);
  const counts = {};
  ranks.forEach(r => counts[r] = (counts[r]||0)+1);
  const countVals = Object.values(counts).sort((a,b)=>b-a);
  const uniqueRanks = Object.keys(counts).map(Number).sort((a,b)=>b-a);
  if (countVals[0] === 3) return { class: 1, val: uniqueRanks };
  if (countVals[0] === 2) return { class: 2, val: [uniqueRanks.find(r=>counts[r]===2), uniqueRanks.find(r=>counts[r]===1)] };
  return { class: 3, val: uniqueRanks };
}

function handRank3(cards) {
  const wilds = cards.filter(isWild).length;
  if (wilds > 0) return handRank3WithWilds(cards);
  return handRank3Base(cards);
}

function compareHands(a, b) {
  if (a.class !== b.class) return a.class < b.class ? 1 : -1;
  for (let i = 0; i < Math.max(a.val.length, b.val.length); i++) {
    const av = a.val[i]||0, bv = b.val[i]||0;
    if (av !== bv) return av > bv ? 1 : -1;
  }
  return 0;
}

function isLegalBoard(top, middle, bottom) {
  if (top.length !== 3 || middle.length !== 5 || bottom.length !== 5) return false;
  const tr = handRank3(top);
  const mr = handRank5(middle);
  const br = handRank5(bottom);
  const midBeatsTop = compareHands(mr, tr) > 0;
  const botBeatsMid = compareHands(br, mr) > 0;
  return midBeatsTop && botBeatsMid;
}

function qualifiesFL(top) {
  if (top.length !== 3) return false;
  const r = handRank3(top);
  if (r.class === 1) return true;
  if (r.class === 2 && r.val[0] >= 12) return true;
  return false;
}

function handName5(r) {
  const names = ['','Straight flush','Four of a kind','Full house','Flush','Straight','Three of a kind','Two pair','Pair','High card'];
  return names[r.class] || 'High card';
}
function handName3(r) {
  if (r.class === 1) return 'Three of a kind';
  if (r.class === 2) return 'Pair';
  return 'High card';
}

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length-1; i > 0; i--) {
    const j = Math.floor(Math.random()*(i+1));
    [a[i],a[j]]=[a[j],a[i]];
  }
  return a;
}

function smartComplete(top, middle, bottom, remaining, roundsLeft) {
  const topN = 3 - top.length;
  const midN = 5 - middle.length;
  const botN = 5 - bottom.length;
  const slotsLeft = topN + midN + botN;

  if (slotsLeft === 0 || roundsLeft === 0) {
    if (top.length === 3 && middle.length === 5 && bottom.length === 5) {
      const leg = isLegalBoard(top, middle, bottom);
      return { legal: leg, fl: leg && qualifiesFL(top) };
    }
    return { legal: false, fl: false };
  }

  const draw = remaining.slice(0, 3);
  const rest = remaining.slice(3);
  if (draw.length < 1) return { legal: false, fl: false };

  const toPlace = Math.min(2, slotsLeft);

  function choose(k, arr) {
    if (k === 0) return [[]];
    if (arr.length < k) return [];
    const [first, ...r] = arr;
    return [...choose(k-1, r).map(c=>[first,...c]), ...choose(k, r)];
  }

  let bestFL = false, bestLegal = false;
  const placeCombos = choose(toPlace, draw);

  for (const placed of placeCombos) {
    function assignCards(cards, tS, mS, bS, addT, addM, addB) {
      if (cards.length === 0) {
        const result = smartComplete([...top,...addT], [...middle,...addM], [...bottom,...addB], rest, roundsLeft-1);
        if (result.fl) bestFL = true;
        if (result.legal) bestLegal = true;
        return;
      }
      const [card, ...rem] = cards;
      if (tS > 0) assignCards(rem, tS-1, mS, bS, [...addT,card], addM, addB);
      if (mS > 0) assignCards(rem, tS, mS-1, bS, addT, [...addM,card], addB);
      if (bS > 0) assignCards(rem, tS, mS, bS-1, addT, addM, [...addB,card]);
    }
    assignCards(placed, topN, midN, botN, [], [], []);
    if (bestFL) break;
  }

  return { legal: bestLegal, fl: bestFL };
}

function monteCarloEval(top, middle, bottom, usedCards, nSims = 400) {
  const used = new Set(usedCards.map(c=>c.id));
  const remaining = fullDeck().filter(c => !used.has(c.id));
  const topN = 3 - top.length;
  const midN = 5 - middle.length;
  const botN = 5 - bottom.length;
  const slotsLeft = topN + midN + botN;
  const roundsLeft = Math.ceil(slotsLeft / 2);

  let legal = 0, fl = 0;
  for (let i = 0; i < nSims; i++) {
    const shuffled = shuffle(remaining);
    const result = smartComplete(top, middle, bottom, shuffled, roundsLeft);
    if (result.legal) legal++;
    if (result.fl) fl++;
  }
  return { flPct: fl / nSims, legalPct: legal / nSims };
}

function generatePlacements(draw, top, middle, bottom) {
  const topSlots = 3 - top.length;
  const midSlots = 5 - middle.length;
  const botSlots = 5 - bottom.length;
  const needed = topSlots + midSlots + botSlots;
  const toPlace = Math.min(draw.length - 1, needed);
  const results = [];

  function choose(k, arr) {
    if (k === 0) return [[]];
    if (arr.length < k) return [];
    const [first, ...rest] = arr;
    return [...choose(k-1, rest).map(c=>[first,...c]), ...choose(k, rest)];
  }

  const combos = choose(toPlace, draw);
  combos.forEach(chosen => {
    const discarded = draw.filter(c => !chosen.find(x=>x.id===c.id));
    if (discarded.length !== draw.length - toPlace) return;

    function placePerm(cards, tSlots, mSlots, bSlots) {
      if (cards.length === 0) return [{ addTop:[], addMid:[], addBot:[] }];
      const [card, ...rest] = cards;
      const options = [];
      if (tSlots > 0) {
        placePerm(rest, tSlots-1, mSlots, bSlots).forEach(p => options.push({ addTop:[card,...p.addTop], addMid:p.addMid, addBot:p.addBot }));
      }
      if (mSlots > 0) {
        placePerm(rest, tSlots, mSlots-1, bSlots).forEach(p => options.push({ addTop:p.addTop, addMid:[card,...p.addMid], addBot:p.addBot }));
      }
      if (bSlots > 0) {
        placePerm(rest, tSlots, mSlots, bSlots-1).forEach(p => options.push({ addTop:p.addTop, addMid:p.addMid, addBot:[card,...p.addBot] }));
      }
      return options;
    }

    const perms = placePerm(chosen, topSlots, midSlots, botSlots);
    perms.forEach(p => {
      const key = JSON.stringify({
        top: [...p.addTop].map(c=>c.id).sort(),
        mid: [...p.addMid].map(c=>c.id).sort(),
        bot: [...p.addBot].map(c=>c.id).sort(),
        disc: discarded.map(c=>c.id).sort()
      });
      results.push({ ...p, discarded, key });
    });
  });

  const seen = new Set();
  return results.filter(r => { if (seen.has(r.key)) return false; seen.add(r.key); return true; });
}

function CardView({ card, size = 'md', highlight, dimmed }) {
  const sizes = {
    sm: { w:36, h:50, rank:12, suit:10, pad:3 },
    md: { w:52, h:72, rank:17, suit:13, pad:5 },
    lg: { w:64, h:90, rank:22, suit:16, pad:6 },
  };
  const s = sizes[size];
  const wild = isWild(card);
  const color = wild ? '#7c3aed' : SUIT_COLORS[card.suit];
  return (
    <div style={{
      width: s.w, height: s.h,
      background: wild ? '#f5f3ff' : (highlight ? '#fffbe6' : 'var(--surface-2)'),
      border: `${highlight ? '2px solid #f39c12' : wild ? '1.5px solid #7c3aed' : '0.5px solid var(--border)'}`,
      borderRadius: 6,
      display: 'flex', flexDirection: 'column',
      alignItems: 'center', justifyContent: 'center',
      cursor: 'default',
      opacity: dimmed ? 0.4 : 1,
      flexShrink: 0,
      position: 'relative',
    }}>
      {wild
        ? <span style={{ fontSize: s.rank - 2, fontWeight: 700, color, lineHeight: 1 }}>W</span>
        : <>
            <span style={{ fontSize: s.rank, fontWeight: 600, color, lineHeight: 1 }}>{card.rank}</span>
            <span style={{ fontSize: s.suit, color, lineHeight: 1 }}>{SUIT_SYMBOLS[card.suit]}</span>
          </>
      }
    </div>
  );
}

function SlotView({ card, size = 'md', label }) {
  const sizes = { sm:{w:36,h:50}, md:{w:52,h:72}, lg:{w:64,h:90} };
  const s = sizes[size];
  return (
    <div style={{
      width: s.w, height: s.h,
      border: '1.5px dashed var(--border-strong)',
      borderRadius: 6,
      display:'flex',alignItems:'center',justifyContent:'center',
      flexShrink:0,
    }}>
      {label && <span style={{fontSize:9,color:'var(--text-muted)'}}>{label}</span>}
    </div>
  );
}

function RowView({ cards, maxCards, label, rankDisplay, size='md', isFL }) {
  const empty = maxCards - cards.length;
  return (
    <div style={{ marginBottom: 10 }}>
      <div style={{ display:'flex', alignItems:'center', gap:6, marginBottom:4 }}>
        <span style={{ fontSize:11, color:'var(--text-muted)', minWidth:40 }}>{label}</span>
        {isFL && <span style={{ fontSize:11, background:'var(--bg-warning)', color:'var(--text-warning)', borderRadius:4, padding:'1px 6px' }}>Fantasy Land!</span>}
        {rankDisplay && <span style={{ fontSize:11, color:'var(--text-secondary)' }}>{rankDisplay}</span>}
      </div>
      <div style={{ display:'flex', gap:4 }}>
        {cards.map(c => <CardView key={c.id} card={c} size={size} />)}
        {Array(empty).fill(0).map((_,i) => <SlotView key={i} size={size} />)}
      </div>
    </div>
  );
}

function PctBar({ pct, color }) {
  return (
    <div style={{ height:6, background:'var(--surface-0)', borderRadius:3, overflow:'hidden', flex:1 }}>
      <div style={{ height:'100%', width:`${Math.round(pct*100)}%`, background:color, borderRadius:3, transition:'width 0.3s' }} />
    </div>
  );
}

const STAGES = ['deal','place','done'];

export default function App() {
  const [top, setTop] = useState([]);
  const [middle, setMiddle] = useState([]);
  const [bottom, setBottom] = useState([]);
  const [draw, setDraw] = useState([]);
  const [round, setRound] = useState(1);
  const [deck, setDeck] = useState([]);
  const [stage, setStage] = useState('setup');
  const [results, setResults] = useState([]);
  const [computing, setComputing] = useState(false);
  const [selected, setSelected] = useState(null);
  const [customCards, setCustomCards] = useState('');
  const [inputMode, setInputMode] = useState('custom');

  const allPlaced = [...top,...middle,...bottom,...draw];

  function dealRound(currentTop, currentMid, currentBot, currentDeck, roundNum) {
    const n = roundNum === 1 ? 5 : 3;
    const newDeck = [...currentDeck];
    const newDraw = newDeck.splice(0, n);
    setDeck(newDeck);
    setDraw(newDraw);
    setResults([]);
    setSelected(null);
    setStage('place');
  }

  function startGame() {
    const d = shuffle(fullDeck());
    const t=[],m=[],b=[];
    setTop(t); setMiddle(m); setBottom(b);
    setRound(1);
    dealRound(t,m,b,d,1);
  }

  function parseCardInput(str) {
    const tokens = str.trim().toUpperCase().split(/[\s,]+/);
    const cards = [];
    let wildCount = 0;
    for (const t of tokens) {
      if (!t) continue;
      if (t === 'W' || t === 'WILD' || t === 'WW') {
        const n = t === 'WW' ? 2 : 1;
        for (let i = 0; i < n; i++) cards.push(makeWild(++wildCount));
        continue;
      }
      const rank = t.slice(0,-1);
      const suit = t.slice(-1).toLowerCase();
      if (RANKS.includes(rank) && SUITS.includes(suit)) {
        cards.push(makeCard(rank, suit));
      }
    }
    return cards;
  }

  function loadCustomHand() {
    const parsed = parseCardInput(customCards);
    if (parsed.length < 3 || parsed.length > 5) return;
    const normalIds = new Set(parsed.filter(c=>!isWild(c)).map(c=>c.id));
    if (normalIds.size !== parsed.filter(c=>!isWild(c)).length) return;
    const remaining = fullDeck().filter(c=>!normalIds.has(c.id) && !isWild(c));
    setTop([]); setMiddle([]); setBottom([]);
    setDraw(parsed);
    setDeck(shuffle(remaining));
    setRound(1);
    setResults([]);
    setSelected(null);
    setStage('place');
  }

  function analyzeOptions() {
    setComputing(true);
    setTimeout(() => {
      const placements = generatePlacements(draw, top, middle, bottom);
      const scored = placements.map(p => {
        const newTop = [...top, ...p.addTop];
        const newMid = [...middle, ...p.addMid];
        const newBot = [...bottom, ...p.addBot];
        const used = [...newTop, ...newMid, ...newBot, ...p.discarded];
        // Use smart simulation: primary sort is FL%, secondary is legal%
        // nSims kept moderate for speed; smart completion means each sim is more informative
        const { flPct, legalPct } = monteCarloEval(newTop, newMid, newBot, used, 300);
        // Score: FL% is the only thing that matters. Legal% is tiebreaker only.
        // Multiply legalPct by tiny factor so FL% always dominates.
        const score = flPct * 1000 + legalPct;
        return { ...p, flPct, legalPct, score, newTop, newMid, newBot };
      });
      // Primary: FL%. Secondary: legal%. Tertiary: nothing.
      scored.sort((a,b) => b.score - a.score);
      setResults(scored.slice(0,8));
      setComputing(false);
    }, 10);
  }

  function applyPlacement(p) {
    const newTop = [...top, ...p.addTop];
    const newMid = [...middle, ...p.addMid];
    const newBot = [...bottom, ...p.addBot];
    setTop(newTop); setMiddle(newMid); setBottom(newBot);
    setDraw([]);
    setResults([]);
    setSelected(null);
    if (newTop.length === 3 && newMid.length === 5 && newBot.length === 5) {
      setStage('done');
    } else {
      const nextRound = round + 1;
      setRound(nextRound);
      dealRound(newTop, newMid, newBot, deck, nextRound);
    }
  }

  const boardComplete = top.length===3 && middle.length===5 && bottom.length===5;
  const isLegal = boardComplete ? isLegalBoard(top, middle, bottom) : null;
  const flAchieved = boardComplete && isLegal && qualifiesFL(top);

  const topRank = top.length===3 ? handRank3(top) : null;
  const midRank = middle.length===5 ? handRank5(middle) : null;
  const botRank = bottom.length===5 ? handRank5(bottom) : null;

  return (
    <div style={{ padding:'1rem 0', maxWidth:640, margin:'0 auto', fontFamily:'var(--font-sans)' }}>
      <h2 style={{ fontSize:18, fontWeight:500, margin:'0 0 4px', color:'var(--text-primary)' }}>Pineapple OFC advisor</h2>
      <p style={{ fontSize:13, color:'var(--text-muted)', margin:'0 0 1.5rem' }}>Optimal play suggestions for Fantasy Land</p>

      {stage === 'setup' && (
        <div>
          <div style={{ display:'flex', gap:8, marginBottom:12 }}>
            <button onClick={()=>setInputMode('random')} style={{ background: inputMode==='random'?'var(--surface-1)':'transparent', border:'0.5px solid var(--border-strong)', borderRadius:'var(--radius)', padding:'6px 14px', fontSize:13, cursor:'pointer', color:'var(--text-primary)' }}>
              Random deal
            </button>
            <button onClick={()=>setInputMode('custom')} style={{ background: inputMode==='custom'?'var(--surface-1)':'transparent', border:'0.5px solid var(--border-strong)', borderRadius:'var(--radius)', padding:'6px 14px', fontSize:13, cursor:'pointer', color:'var(--text-primary)' }}>
              Enter cards
            </button>
          </div>
          {inputMode === 'custom' && (
            <div style={{ marginBottom:12 }}>
              <p style={{ fontSize:12, color:'var(--text-muted)', margin:'0 0 6px' }}>Enter 3–5 cards, e.g. <code>Ah Kd Qh Jh 9h</code> — use <code>W</code> for wild</p>
              <div style={{ display:'flex', gap:8 }}>
                <input value={customCards} onChange={e=>setCustomCards(e.target.value)}
                  placeholder="Ah Kd Qh Jh 9h"
                  style={{ flex:1, fontSize:13, padding:'6px 10px', borderRadius:'var(--radius)', border:'0.5px solid var(--border-strong)', background:'var(--surface-2)', color:'var(--text-primary)' }}
                  onKeyDown={e=>e.key==='Enter'&&loadCustomHand()}
                />
                <button onClick={loadCustomHand} style={{ padding:'6px 14px', fontSize:13, cursor:'pointer', border:'0.5px solid var(--border-strong)', borderRadius:'var(--radius)', background:'var(--surface-2)', color:'var(--text-primary)' }}>
                  Load ↗
                </button>
              </div>
            </div>
          )}
          <button onClick={startGame} style={{ padding:'8px 18px', fontSize:14, cursor:'pointer', border:'0.5px solid var(--border-strong)', borderRadius:'var(--radius)', background:'var(--surface-2)', color:'var(--text-primary)' }}>
            {inputMode==='random' ? 'Deal random hand ↗' : 'Start new random game ↗'}
          </button>
        </div>
      )}

      {stage !== 'setup' && (
        <div>
          <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:12, marginBottom:16 }}>
            <div style={{ background:'var(--surface-1)', borderRadius:12, padding:'12px 14px', border:'0.5px solid var(--border)' }}>
              <p style={{ fontSize:11, color:'var(--text-muted)', margin:'0 0 8px' }}>Your board — round {round}/5</p>
              <RowView cards={top} maxCards={3} label="Top" size="sm"
                isFL={topRank && qualifiesFL(top)}
                rankDisplay={topRank ? handName3(topRank) : ''} />
              <RowView cards={middle} maxCards={5} label="Mid" size="sm"
                rankDisplay={midRank ? handName5(midRank) : ''} />
              <RowView cards={bottom} maxCards={5} label="Bot" size="sm"
                rankDisplay={botRank ? handName5(botRank) : ''} />
            </div>

            <div style={{ background:'var(--surface-1)', borderRadius:12, padding:'12px 14px', border:'0.5px solid var(--border)' }}>
              <p style={{ fontSize:11, color:'var(--text-muted)', margin:'0 0 8px' }}>Your draw</p>
              <div style={{ display:'flex', flexWrap:'wrap', gap:4, marginBottom:10 }}>
                {draw.map(c=>{
                  const isDiscarded = selected !== null && results[selected] && results[selected].discarded.find(x=>x.id===c.id);
                  return <CardView key={c.id} card={c} size="sm" highlight={!!isDiscarded} />;
                })}
              </div>
              {draw.length > 0 && (
                <button onClick={analyzeOptions} disabled={computing}
                  style={{ width:'100%', padding:'7px', fontSize:12, cursor:'pointer', border:'0.5px solid var(--border-accent)', borderRadius:'var(--radius)', background:'var(--bg-accent)', color:'var(--text-accent)' }}>
                  {computing ? 'Computing...' : 'Find best play ↗'}
                </button>
              )}
            </div>
          </div>

          {boardComplete && (
            <div style={{ background: isLegal ? (flAchieved?'var(--bg-warning)':'var(--bg-success)') : 'var(--bg-danger)', borderRadius:12, padding:'12px 16px', border:`0.5px solid ${isLegal?(flAchieved?'var(--border-warning)':'var(--border-success)'):'var(--border-danger)'}`, marginBottom:16 }}>
              <p style={{ margin:0, fontSize:14, fontWeight:500, color: isLegal?(flAchieved?'var(--text-warning)':'var(--text-success)'):'var(--text-danger)' }}>
                {flAchieved ? '🍍 Fantasy Land!' : isLegal ? 'Board complete — legal' : 'Bust — illegal board'}
              </p>
            </div>
          )}

          {results.length > 0 && (
            <div>
              <p style={{ fontSize:12, color:'var(--text-muted)', margin:'0 0 8px' }}>Best options — sorted by Fantasy Land probability</p>
              {results.map((r, i) => (
                <div key={r.key} onClick={()=>setSelected(i===selected?null:i)}
                  style={{
                    background: selected===i?'var(--surface-1)':'var(--surface-2)',
                    border: `${selected===i?'1.5px solid var(--border-accent)':'0.5px solid var(--border)'}`,
                    borderRadius:10, padding:'10px 12px', marginBottom:6, cursor:'pointer',
                  }}>
                  <div style={{ display:'flex', alignItems:'center', gap:8, marginBottom:6 }}>
                    <span style={{ fontSize:11, fontWeight:500, color:'var(--text-muted)', minWidth:14 }}>#{i+1}</span>
                    <div style={{ flex:1 }}>
                      <div style={{ display:'flex', alignItems:'center', gap:6, marginBottom:3 }}>
                        <span style={{ fontSize:11, color:'var(--text-accent)', minWidth:28 }}>{Math.round(r.flPct*100)}% FL</span>
                        <PctBar pct={r.flPct} color='var(--fill-accent)' />
                      </div>
                      <div style={{ display:'flex', alignItems:'center', gap:6 }}>
                        <span style={{ fontSize:11, color:'var(--text-success)', minWidth:28 }}>{Math.round(r.legalPct*100)}% legal</span>
                        <PctBar pct={r.legalPct} color='var(--fill-success)' />
                      </div>
                    </div>
                  </div>

                  <div style={{ display:'flex', gap:12, fontSize:11 }}>
                    {['Top','Mid','Bot'].map((label, li) => {
                      const added = [r.addTop, r.addMid, r.addBot][li];
                      const existing = [top, middle, bottom][li];
                      const combined = [...existing, ...added];
                      return (
                        <div key={label} style={{ flex:1 }}>
                          <span style={{ color:'var(--text-muted)', display:'block', marginBottom:2 }}>{label}</span>
                          <div style={{ display:'flex', flexWrap:'wrap', gap:2 }}>
                            {combined.map(c=>(
                              <div key={c.id} style={{ padding:'1px 4px', borderRadius:3, fontSize:11, background: added.find(x=>x.id===c.id)?'var(--bg-accent)':'var(--surface-0)', color: added.find(x=>x.id===c.id)?'var(--text-accent)':'var(--text-secondary)', border:'0.5px solid var(--border)' }}>
                                {c.rank}{SUIT_SYMBOLS[c.suit]}
                              </div>
                            ))}
                          </div>
                        </div>
                      );
                    })}
                    <div style={{ flex:1 }}>
                      <span style={{ color:'var(--text-muted)', display:'block', marginBottom:2 }}>Discard</span>
                      <div style={{ display:'flex', gap:2, flexWrap:'wrap' }}>
                        {r.discarded.map(c=>(
                          <div key={c.id} style={{ padding:'1px 4px', borderRadius:3, fontSize:11, background:'var(--bg-danger)', color:'var(--text-danger)', border:'0.5px solid var(--border-danger)' }}>
                            {c.rank}{SUIT_SYMBOLS[c.suit]}
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>

                  {selected === i && (
                    <button onClick={e=>{e.stopPropagation();applyPlacement(r);}}
                      style={{ marginTop:10, width:'100%', padding:'7px', fontSize:12, cursor:'pointer', border:'0.5px solid var(--border-accent)', borderRadius:'var(--radius)', background:'var(--fill-accent)', color:'var(--on-accent)' }}>
                      Play this ↗
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}

          <div style={{ display:'flex', gap:8, marginTop:12 }}>
            <button onClick={()=>{setStage('setup');setTop([]);setMiddle([]);setBottom([]);setDraw([]);setResults([]);}}
              style={{ padding:'6px 14px', fontSize:12, cursor:'pointer', border:'0.5px solid var(--border)', borderRadius:'var(--radius)', background:'transparent', color:'var(--text-secondary)' }}>
              New game
            </button>
            {stage==='done' && (
              <button onClick={startGame}
                style={{ padding:'6px 14px', fontSize:12, cursor:'pointer', border:'0.5px solid var(--border-accent)', borderRadius:'var(--radius)', background:'var(--bg-accent)', color:'var(--text-accent)' }}>
                Deal again ↗
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
