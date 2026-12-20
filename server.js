const express = require('express');
const fetch = require('node-fetch');
const path = require('path');
const fs = require('fs');

const app = express();
const PORT = process.env.PORT || 3000;
const API_KEY = process.env.API_SPORTS_KEY;

app.use(express.static('public'));
app.use(express.json());

// ── CACHE ────────────────────────────────────────────────────────────────────
let cache = {};
let cacheTime = {};
const CACHE_DURATION = 3 * 60 * 60 * 1000;
const SEASON = 2026;

const TEAM_IDS = {
  wales: 391, scarlets: 397, ospreys: 394,
  cardiff: 611, dragons: 396,
  'wales-u20': 453, 'wales-women': 459
};

const LEAGUE_IDS = { sixNations: 51, urc: 76, autumnNationals: 133 };

async function fetchAPI(endpoint) {
  const now = Date.now();
  if (cache[endpoint] && now - cacheTime[endpoint] < CACHE_DURATION) return cache[endpoint];
  try {
    const res = await fetch(`https://v1.rugby.api-sports.io/${endpoint}`, {
      headers: { 'x-apisports-key': API_KEY }
    });
    // Read the raw text so we can fix old team names before anything is stored or sent.
    // API-Sports still calls the region "Cardiff Blues"; the club is now "Cardiff Rugby".
    const raw = await res.text();
    const data = JSON.parse(raw.replace(/Cardiff Blues/g, 'Cardiff Rugby'));
    cache[endpoint] = data;
    cacheTime[endpoint] = now;
    return data;
  } catch (err) {
    console.error('API error:', err);
    return null;
  }
}

// ── EXISTING ROUTES ───────────────────────────────────────────────────────────
app.get('/api/clear-cache', (req, res) => { cache = {}; cacheTime = {}; res.json({ message: 'Cache cleared' }); });

app.get('/api/fixtures', async (req, res) => {
  try {
    const teamId = req.query.team || TEAM_IDS.wales;
    const data = await fetchAPI(`games?team=${teamId}&season=${SEASON}`);
    res.json(data || { response: [] });
  } catch { res.json({ response: [] }); }
});

// URC table is kept by hand: the data provider returns an old Pro14 table.
// Update asOf, nextRound and the rows after each round (rows are in league order).
const URC_TABLE = {
  asOf: 'Round 7 (19 December 2026)',
  nextRound: '2026-12-26T15:00:00Z', // first kick-off of the next round
  rows: [ // team, played, won, drawn, lost, points difference, points
    ['Leinster',7,5,0,2,131,28], ['Stormers',7,5,0,2,93,27], ['Bulls',7,5,0,2,108,26], ['Edinburgh',7,5,0,2,30,26],
    ['Glasgow Warriors',7,4,2,1,11,25], ['Sharks',7,5,0,2,38,24], ['Connacht',7,4,0,3,-39,20], ['Cardiff Rugby',7,4,0,3,7,19],
    ['Munster',7,3,1,3,11,19], ['Ulster',7,2,2,3,7,19], ['Benetton',7,2,2,3,15,17], ['Dragons',7,2,1,4,-7,15],
    ['Lions',7,3,0,4,-88,14], ['Ospreys',7,2,0,5,-109,11], ['Scarlets',7,1,0,6,-77,10], ['Zebre',7,0,0,7,-131,3]
  ]
};
app.get('/api/standings', (req, res) => {
  res.json({
    asOf: URC_TABLE.asOf,
    nextRound: URC_TABLE.nextRound,
    response: [URC_TABLE.rows.map(([name, played, w, d, l, diff, points], i) => ({
      position: i + 1, team: { name },
      games: { played, win: { total: w }, draw: { total: d }, lose: { total: l } },
      diff, points
    }))]
  });
});

app.get('/api/sixnations', async (req, res) => {
  try {
    const data = await fetchAPI(`standings?league=${LEAGUE_IDS.sixNations}&season=${SEASON}`);
    res.json(data || { response: [] });
  } catch { res.json({ response: [] }); }
});

app.get('/api/wales-fixtures', async (req, res) => {
  try {
    const data = await fetchAPI(`games?team=${TEAM_IDS.wales}&season=${SEASON}`);
    res.json(data || { response: [] });
  } catch { res.json({ response: [] }); }
});

app.get('/api/team-fixtures', async (req, res) => {
  try {
    const team = req.query.team;
    const teamId = TEAM_IDS[team];
    if (!teamId) return res.json({ response: [] });
    const data = await fetchAPI(`games?team=${teamId}&season=${SEASON}`);
    res.json(data || { response: [] });
  } catch { res.json({ response: [] }); }
});

app.get('/api/search-team', async (req, res) => {
  try {
    const name = req.query.name || 'Wales';
    const data = await fetchAPI(`teams?search=${encodeURIComponent(name)}`);
    res.json(data || { response: [] });
  } catch { res.json({ response: [] }); }
});

app.get('/api/search-league', async (req, res) => {
  try {
    const name = req.query.name || 'Six Nations';
    const data = await fetchAPI(`leagues?search=${encodeURIComponent(name)}`);
    res.json(data || { response: [] });
  } catch { res.json({ response: [] }); }
});

app.get('/api/debug-wales', async (req, res) => {
  try {
    const data = await fetchAPI(`games?team=${TEAM_IDS.wales}&season=${SEASON}`);
    const first = data?.response?.[0];
    res.json({
      teamIdUsed: TEAM_IDS.wales,
      totalGames: data?.response?.length || 0,
      errors: data?.errors,
      firstGame: first ? {
        home: first.teams?.home?.name,
        away: first.teams?.away?.name,
        league: first.league?.name,
        date: first.date
      } : null
    });
  } catch (err) { res.json({ error: err.message }); }
});

// ── STARS OF THE WEEK ─────────────────────────────────────────────────────────
// Default stars — update via POST /api/admin/stars with secret key
// REPLACE the starsOfWeek variable in server.js with this block
// (lines starting with "let starsOfWeek = {" through to the closing "};")

let starsOfWeek = {
  updatedDate: '2026-05-04',
  stars: [
    {
      team: 'Wales',
      teamKey: 'wales',
      playerName: 'Tomos Williams',
      position: 'Scrum-half',
      why: 'Captaining Gloucester this season and named in the Wales squad for the Nations Championship, Williams has been in outstanding form — his Lions tour try-scoring exploits and consistent Premiership performances make him the standout Welsh player of the moment.',
      stats: 'Wales Nations Champ. squad | Gloucester captain | Lions tourist 2025',
      rating: 9
    },
    {
      team: 'Scarlets',
      teamKey: 'scarlets',
      playerName: 'Gareth Davies',
      position: 'Scrum-half',
      why: 'The veteran Scarlets scrum-half continues to pull the strings for the region, providing crucial experience as the Scarlets battle to end the season strongly ahead of a crucial URC run-in.',
      stats: 'URC regular season | 60+ Wales caps | Scarlets vice-captain',
      rating: 8
    },
    {
      team: 'Ospreys',
      teamKey: 'ospreys',
      playerName: 'Morgan Morris',
      position: 'Number 8',
      why: 'A powerhouse display in the Welsh derby at Cardiff Arms Park on 24 April. Morris carried hard all night and was central to the Ospreys\'s strong second-half fightback that nearly stole a dramatic result.',
      stats: 'Welsh derby | Strong carry game | Key in Ospreys fightback',
      rating: 8
    },
    {
      team: 'Cardiff Rugby',
      teamKey: 'cardiff',
      playerName: 'Dan Thomas',
      position: 'Openside Flanker',
      why: 'Player of the Match in Cardiff\'s thrilling 24–21 Welsh derby win over Ospreys on 24 April. Thomas was outstanding at the breakdown and led from the front in a vital win that moved Cardiff to 4th in the URC — within touching distance of history.',
      stats: 'Player of the Match | Welsh derby win | Cardiff 4th in URC',
      rating: 9
    },
    {
      team: 'Dragons',
      teamKey: 'dragons',
      playerName: 'Aneurin Owen',
      position: 'Centre',
      why: 'The Dragons hero in their brave Challenge Cup semi-final against Montpellier on 3 May. Owen scored twice including a 73rd-minute try that almost pulled off a stunning upset, leaving Montpellier clinging on at the end in a 18–12 defeat.',
      stats: '2 tries vs Montpellier | Challenge Cup semi-final | Nearly stole it',
      rating: 9
    },
    {
      team: 'World Rugby',
      teamKey: 'world',
      playerName: 'Antoine Dupont',
      position: 'Scrum-half',
      why: 'The world\'s best player continues to dazzle for Toulouse as they chase another Top 14 title. Dupont is already building excitement ahead of France\'s Nations Championship campaign where he will be Wales\'s biggest threat in 2026.',
      stats: 'World #1 ranked player | Toulouse Top 14 title race | Nations Champ. threat',
      rating: 10
    }
  ]
};

app.get('/api/stars', (req, res) => {
  res.json(starsOfWeek);
});

// Admin updates stay switched off unless ADMIN_SECRET is set on Railway. Never add a fallback value.
const isAdmin = secret => Boolean(process.env.ADMIN_SECRET) && secret === process.env.ADMIN_SECRET;

app.post('/api/admin/stars', (req, res) => {
  const { secret, stars, updatedDate } = req.body;
  if (!isAdmin(secret)) {
    return res.status(403).json({ error: 'Unauthorised' });
  }
  if (stars) starsOfWeek.stars = stars;
  if (updatedDate) starsOfWeek.updatedDate = updatedDate;
  else starsOfWeek.updatedDate = new Date().toISOString().split('T')[0];
  res.json({ success: true, updated: starsOfWeek.updatedDate });
});

// ── NEW SIGNINGS 2026-27 ──────────────────────────────────────────────────────
// Update via POST /api/admin/signings with secret key
let newSignings = {
  updatedDate: '2026-12-03',
  regions: {
    ospreys: [
      { name: 'Liam Wright', position: 'Back-row', from: 'Queensland Reds', note: 'Former Wallabies captain' },
      { name: 'Lalakai Foketi', position: 'Centre', from: 'Chiefs', note: 'Australia international centre' },
      { name: 'Lawson Creighton', position: 'Fly-half', from: 'NSW Waratahs', note: 'Australia U20 international' },
      { name: 'Marika Koroibete', position: 'Wing', from: 'Panasonic Wild Knights (Japan)', note: '63-cap Wallaby, 2x John Eales Medal' }
    ],
    scarlets: [
      { name: 'Gareth Anscombe', position: 'Fly-half', from: 'Bayonne', note: 'Wales international' },
      { name: 'Cullen Grace', position: 'Back-row/Lock', from: 'Crusaders', note: 'One-cap All Black, out injured after knee surgery' },
      { name: 'Corey Domachowski', position: 'Prop', from: 'Cardiff Rugby', note: 'Wales international' },
      { name: 'Alex Groves', position: 'Lock', from: 'Stormers', note: '6ft 9in lock' },
      { name: 'Tom Allen', position: 'Lock', from: 'Hurricanes', note: '6ft 6in lock' }
    ],
    cardiff: [
      { name: 'Scott Sio', position: 'Prop', from: 'Exeter Chiefs', note: 'Former Australia international' },
      { name: 'Semisi Paea', position: 'Back-row', from: 'Moana Pasifika', note: 'Tonga international' },
      { name: 'Le Roux Malan', position: 'Centre', from: 'Sharks', note: 'Namibia international' }
    ],
    dragons: [
      { name: 'Ereatara Enari', position: 'Scrum-half', from: 'Hurricanes', note: 'Samoa international, 57 Super Rugby caps' },
      { name: 'Anzelo Tuitavuki', position: 'Wing', from: 'Colomiers', note: 'Tonga international' },
      { name: 'Terrell Peita', position: 'Back-row', from: 'Blues', note: 'New Zealand back-rower' }
    ]
  }
};

app.get('/api/signings', (req, res) => {
  res.json(newSignings);
});

app.post('/api/admin/signings', (req, res) => {
  const { secret, regions, updatedDate } = req.body;
  if (!isAdmin(secret)) {
    return res.status(403).json({ error: 'Unauthorised' });
  }
  if (regions) newSignings.regions = regions;
  if (updatedDate) newSignings.updatedDate = updatedDate;
  else newSignings.updatedDate = new Date().toISOString().split('T')[0];
  res.json({ success: true, updated: newSignings.updatedDate });
});

// ── QUIZ ──────────────────────────────────────────────────────────────────────
const quizQuestions = [
  { q: "How many times has Wales won the Six Nations Grand Slam?", options: ["9", "11", "12", "8"], answer: 1, fact: "Wales have won 12 Grand Slams, more than any other nation." },
  { q: "Who is Wales' all-time leading try scorer?", options: ["Shane Williams", "Gareth Thomas", "George North", "Gerald Davies"], answer: 0, fact: "Shane Williams scored 58 tries for Wales between 2000 and 2011." },
  { q: "What year did Wales win their first Rugby World Cup?", options: ["1987", "1999", "2003", "Wales have never won it"], answer: 3, fact: "Wales have never won the Rugby World Cup. Their best finish was third place in 1987." },
  { q: "Which Welsh stadium is known as 'The Home of Welsh Rugby'?", options: ["Cardiff Arms Park", "Principality Stadium", "Rodney Parade", "Parc y Scarlets"], answer: 1, fact: "The Principality Stadium in Cardiff holds 74,500 fans and has a retractable roof." },
  { q: "What does 'Cymru am Byth' mean?", options: ["Wales Forever", "Come on Wales", "Land of Song", "Red Dragons"], answer: 0, fact: "'Cymru am Byth' translates as 'Wales Forever' — a proud Welsh motto." },
  { q: "Who scored the famous try for Wales against Scotland in the 1971 Grand Slam?", options: ["Barry John", "Gareth Edwards", "JPR Williams", "Phil Bennett"], answer: 1, fact: "Gareth Edwards scored what many consider the greatest try ever scored at Cardiff Arms Park." },
  { q: "How many players are on a rugby union team?", options: ["13", "14", "15", "16"], answer: 2, fact: "Rugby union is played with 15 players per side — 8 forwards and 7 backs." },
  { q: "What is the name of the Welsh national rugby anthem?", options: ["Land of My Fathers", "Men of Harlech", "Bread of Heaven", "Calon Lân"], answer: 0, fact: "'Hen Wlad Fy Nhadau' (Land of My Fathers) was the first national anthem ever sung at a rugby match in 1905." },
  { q: "Which club does Alun Wyn Jones play for?", options: ["Cardiff Rugby", "Scarlets", "Ospreys", "Dragons"], answer: 2, fact: "Alun Wyn Jones is an Ospreys legend and Wales' most capped player of all time." },
  { q: "What colour are Wales' home jerseys?", options: ["Dark Red", "Scarlet Red", "Crimson", "Blood Red"], answer: 1, fact: "Wales play in scarlet red — one of the most iconic kits in world rugby." },
  { q: "In what year did Wales last win the Rugby World Cup quarter-final?", options: ["2019", "2015", "2011", "2023"], answer: 0, fact: "Wales reached the semi-finals in 2019, losing to South Africa who went on to win the tournament." },
  { q: "What is a 'Garryowen' in rugby?", options: ["A high up-and-under kick", "A scrum penalty move", "A lineout play", "A chip and chase"], answer: 0, fact: "A Garryowen is a high kick intended to put pressure on the opposition under the ball — named after the Irish club." },
  { q: "How many points is a try worth in rugby union?", options: ["3", "4", "5", "6"], answer: 2, fact: "A try is worth 5 points. A successful conversion kick adds 2 more points." },
  { q: "Which nation has won the most Rugby World Cups?", options: ["New Zealand", "South Africa", "Australia", "England"], answer: 0, fact: "New Zealand have won the Rugby World Cup three times — in 1987, 2011 and 2015." },
  { q: "What is the URC?", options: ["Union Rugby Championship", "United Rugby Championship", "Ulster Rugby Council", "Universal Rugby Cup"], answer: 1, fact: "The United Rugby Championship features 16 teams from Ireland, Wales, Scotland, Italy and South Africa." }
];

// Rotate quiz — different set of 8 questions each week
app.get('/api/quiz', (req, res) => {
  const week = Math.floor(Date.now() / (7 * 24 * 60 * 60 * 1000));
  const seed = week % quizQuestions.length;
  const rotated = [...quizQuestions.slice(seed), ...quizQuestions.slice(0, seed)];
  const weeklySet = rotated.slice(0, 8);
  res.json({ week, questions: weeklySet });
});

// ── SCORE PREDICTOR ───────────────────────────────────────────────────────────
let predictions = [];

app.get('/api/predictions', (req, res) => {
  const matchId = req.query.matchId;
  if (matchId) {
    const matchPreds = predictions.filter(p => p.matchId === matchId);
    // Aggregate
    const total = matchPreds.length;
    const walesWins = matchPreds.filter(p => p.walesScore > p.oppScore).length;
    const draws = matchPreds.filter(p => p.walesScore === p.oppScore).length;
    const oppWins = matchPreds.filter(p => p.walesScore < p.oppScore).length;
    const avgWales = total ? Math.round(matchPreds.reduce((s, p) => s + p.walesScore, 0) / total) : 0;
    const avgOpp = total ? Math.round(matchPreds.reduce((s, p) => s + p.oppScore, 0) / total) : 0;
    return res.json({ total, walesWins, draws, oppWins, avgWales, avgOpp, predictions: matchPreds.slice(-20) });
  }
  res.json({ predictions: predictions.slice(-50) });
});

app.post('/api/predictions', (req, res) => {
  const { matchId, matchLabel, walesScore, oppScore, name } = req.body;
  if (!matchId || walesScore === undefined || oppScore === undefined) {
    return res.status(400).json({ error: 'Missing fields' });
  }
  const pred = {
    id: Date.now(),
    matchId, matchLabel,
    walesScore: parseInt(walesScore),
    oppScore: parseInt(oppScore),
    name: name || 'Anonymous Fan',
    date: new Date().toISOString()
  };
  predictions.push(pred);
  // Keep last 500 predictions
  if (predictions.length > 500) predictions = predictions.slice(-500);
  res.json({ success: true, pred });
});

// ── NEWS FEED (BBC Sport Rugby RSS) ───────────────────────────────────────────
let newsCache = null;
let newsCacheTime = 0;
const NEWS_CACHE = 30 * 60 * 1000; // 30 mins

app.get('/api/news', async (req, res) => {
  try {
    const now = Date.now();
    if (newsCache && now - newsCacheTime < NEWS_CACHE) {
      return res.json(newsCache);
    }
    const rssFeed = await fetch('https://feeds.bbci.co.uk/sport/rugby-union/rss.xml', {
      headers: { 'User-Agent': 'WelshDragonRugby/1.0' }
    });
    const xml = await rssFeed.text();
    // Parse RSS items
    const items = [];
    const itemRegex = /<item>([\s\S]*?)<\/item>/g;
    let match;
    while ((match = itemRegex.exec(xml)) !== null && items.length < 10) {
      const item = match[1];
      const title = (item.match(/<title><!\[CDATA\[(.*?)\]\]><\/title>/) || item.match(/<title>(.*?)<\/title>/))?.[1] || '';
      const link = (item.match(/<link>(.*?)<\/link>/) || [])[1] || '';
      const desc = (item.match(/<description><!\[CDATA\[(.*?)\]\]><\/description>/) || item.match(/<description>(.*?)<\/description>/))?.[1] || '';
      const pubDate = (item.match(/<pubDate>(.*?)<\/pubDate>/) || [])[1] || '';
      if (title) items.push({ title, link, desc, pubDate });
    }
    newsCache = { source: 'BBC Sport Rugby', items, fetched: new Date().toISOString() };
    newsCacheTime = now;
    res.json(newsCache);
  } catch (err) {
    console.error('News feed error:', err);
    // Fallback static news if RSS fails
    res.json({
      source: 'BBC Sport Rugby',
      items: [
        { title: 'Latest rugby news on BBC Sport', link: 'https://www.bbc.co.uk/sport/rugby-union', desc: 'Our live news feed is temporarily unavailable. Visit BBC Sport for the latest rugby union headlines.', pubDate: new Date().toUTCString() }
      ],
      fetched: new Date().toISOString()
    });
  }
});
// ── WALES SQUAD (hardcoded — API-Sports rugby does not carry national team player data) ──
app.get('/api/wales-squad', (req, res) => {
  const squad = {
    updatedDate: '2026-05-09',
    season: '2025/26',
    coach: 'Steve Tandy',
    captain: 'Dewi Lake',
    response: [
      { player: { name: 'Rhys Carré',            position: 'Prop',       age: 28, height: '1.91m', caps: 22 } },
      { player: { name: 'Nicky Smith',            position: 'Prop',       age: 32, height: '1.83m', caps: 46 } },
      { player: { name: 'Tomas Francis',          position: 'Prop',       age: 34, height: '1.85m', caps: 65 } },
      { player: { name: 'Keiron Assiratti',       position: 'Prop',       age: 28, height: '1.88m', caps: 14 } },
      { player: { name: 'Gareth Thomas',          position: 'Prop',       age: 32, height: '1.88m', caps: 8  } },
      { player: { name: 'Archie Griffin',         position: 'Prop',       age: 24, height: '1.90m', caps: 9  } },
      { player: { name: 'Chris Coleman',          position: 'Prop',       age: 27, height: '1.89m', caps: 3  } },
      { player: { name: 'Dewi Lake',              position: 'Hooker',     age: 27, height: '1.85m', caps: 32 } },
      { player: { name: 'Ryan Elias',             position: 'Hooker',     age: 31, height: '1.88m', caps: 28 } },
      { player: { name: 'Liam Belcher',           position: 'Hooker',     age: 30, height: '1.77m', caps: 7  } },
      { player: { name: 'Brodie Coghlan',         position: 'Hooker',     age: 25, height: '1.83m', caps: 2  } },
      { player: { name: 'Adam Beard',             position: 'Lock',       age: 30, height: '2.03m', caps: 48 } },
      { player: { name: 'Dafydd Jenkins',         position: 'Lock',       age: 23, height: '2.01m', caps: 21 } },
      { player: { name: 'Ben Carter',             position: 'Lock',       age: 25, height: '1.98m', caps: 11 } },
      { player: { name: 'Taine Plumtree',         position: 'Lock',       age: 26, height: '1.95m', caps: 14 } },
      { player: { name: 'Rhys Davies',            position: 'Lock',       age: 27, height: '1.97m', caps: 4  } },
      { player: { name: 'James Ratti',            position: 'Lock',       age: 28, height: '1.96m', caps: 5  } },
      { player: { name: 'Jac Morgan',             position: 'Flanker',    age: 26, height: '1.82m', caps: 29 } },
      { player: { name: 'Aaron Wainwright',       position: 'Number 8',   age: 28, height: '1.88m', caps: 52 } },
      { player: { name: 'James Botham',           position: 'Flanker',    age: 28, height: '1.91m', caps: 18 } },
      { player: { name: 'Josh Macleod',           position: 'Flanker',    age: 29, height: '1.89m', caps: 12 } },
      { player: { name: 'Alex Mann',              position: 'Flanker',    age: 24, height: '1.91m', caps: 6  } },
      { player: { name: 'Olly Cracknell',         position: 'Flanker',    age: 31, height: '1.92m', caps: 9  } },
      { player: { name: 'Tomos Williams',         position: 'Scrum-half', age: 30, height: '1.80m', caps: 58 } },
      { player: { name: 'Kieran Hardy',           position: 'Scrum-half', age: 30, height: '1.86m', caps: 22 } },
      { player: { name: 'Reuben Morgan-Williams', position: 'Scrum-half', age: 28, height: '1.80m', caps: 8  } },
      { player: { name: 'Dan Edwards',            position: 'Fly-half',   age: 24, height: '1.80m', caps: 14 } },
      { player: { name: 'Sam Costelow',           position: 'Fly-half',   age: 24, height: '1.83m', caps: 16 } },
      { player: { name: 'Jarrod Evans',           position: 'Fly-half',   age: 28, height: '1.80m', caps: 11 } },
      { player: { name: 'Mason Grady',            position: 'Centre',     age: 23, height: '1.93m', caps: 18 } },
      { player: { name: 'Ben Thomas',             position: 'Centre',     age: 25, height: '1.88m', caps: 12 } },
      { player: { name: 'Joe Roberts',            position: 'Centre',     age: 24, height: '1.93m', caps: 8  } },
      { player: { name: 'Louie Hennessey',        position: 'Centre',     age: 22, height: '1.85m', caps: 0  } },
      { player: { name: 'Louis Rees-Zammit',      position: 'Wing',       age: 24, height: '1.85m', caps: 43 } },
      { player: { name: 'Josh Adams',             position: 'Wing',       age: 29, height: '1.86m', caps: 42 } },
      { player: { name: 'Ellis Mee',              position: 'Wing',       age: 23, height: '1.83m', caps: 7  } },
      { player: { name: 'Gabriel Hamer-Webb',     position: 'Wing',       age: 22, height: '1.87m', caps: 0  } },
      { player: { name: 'Cameron Winnett',        position: 'Full-back',  age: 23, height: '1.83m', caps: 11 } },
      { player: { name: 'Blair Murray',           position: 'Full-back',  age: 24, height: '1.80m', caps: 6  } },
    ]
  };
  res.json(squad);
});
// ── MATCH-DAY EMAIL SIGN-UP (Brevo) ───────────────────────────────────────────
// Needs these Railway variables: BREVO_API_KEY, BREVO_LIST_ID.
// Optional: BREVO_DOI_TEMPLATE_ID (turns on the "confirm your email" step).
// Until the key and list are set, this answers politely and does nothing.
const subscribeHits = {};
function subscribeAllowed(ip) {
  const now = Date.now();
  const hits = (subscribeHits[ip] || []).filter(t => now - t < 60 * 60 * 1000);
  if (hits.length >= 5) { subscribeHits[ip] = hits; return false; }
  hits.push(now);
  subscribeHits[ip] = hits;
  return true;
}

app.post('/api/subscribe', async (req, res) => {
  try {
    const body = req.body || {};
    // Hidden "website" box: real people leave it empty, bots fill it in.
    if (body.website) return res.json({ success: true });

    const email = String(body.email || '').trim().toLowerCase();
    if (email.length > 200 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      return res.status(400).json({ error: 'Please enter a valid email address.' });
    }

    const ip = (req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').toString().split(',')[0].trim();
    if (!subscribeAllowed(ip)) {
      return res.status(429).json({ error: 'Too many attempts. Please try again later.' });
    }

    const apiKey = process.env.BREVO_API_KEY;
    const listId = parseInt(process.env.BREVO_LIST_ID, 10);
    if (!apiKey || !listId) {
      return res.status(503).json({ error: 'Sign-up is not switched on yet. Please check back soon.' });
    }

    const attributes = {};
    const interest = String(body.appInterest || '').toLowerCase();
    if (['yes', 'maybe', 'no'].includes(interest)) attributes.APP_INTEREST = interest;
    const source = String(body.source || '').slice(0, 100);
    if (source) attributes.SOURCE = source;

    const headers = { 'api-key': apiKey, 'content-type': 'application/json', accept: 'application/json' };
    const templateId = parseInt(process.env.BREVO_DOI_TEMPLATE_ID, 10);
    let r;
    if (templateId) {
      r = await fetch('https://api.brevo.com/v3/contacts/doubleOptinConfirmation', {
        method: 'POST', headers,
        body: JSON.stringify({
          email, attributes, includeListIds: [listId], templateId,
          redirectionUrl: 'https://welshdragonrugby.co.uk/subscribed.html'
        })
      });
    } else {
      r = await fetch('https://api.brevo.com/v3/contacts', {
        method: 'POST', headers,
        body: JSON.stringify({ email, attributes, listIds: [listId], updateEnabled: true })
      });
    }
    if (r.ok) return res.json({ success: true, confirm: !!templateId });

    const errText = await r.text();
    console.error('Brevo error', r.status, errText.slice(0, 300));
    return res.status(502).json({ error: 'Sorry, something went wrong. Please try again later.' });
  } catch (err) {
    console.error('Subscribe error:', err);
    return res.status(500).json({ error: 'Sorry, something went wrong. Please try again later.' });
  }
});

app.listen(PORT, () => {
  console.log(`Welsh Dragon Rugby running on port ${PORT}`);
});
