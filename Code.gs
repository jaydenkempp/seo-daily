/**
 * SEO Daily — team leaderboard backend (v3.1: live + test boards, private player IDs, score checks, leave).
 * Paste this whole file into Extensions → Apps Script in your Google Sheet, save, then
 * Deploy → Manage deployments → ✏️ edit → Version: New version → Deploy.
 * (First time only: Deploy → New deployment → Web app, Execute as: Me, Who has access: Anyone.)
 *
 * Reset everyone's progress on the LIVE quiz:  run resetLeaderboard
 * Reset the TEST copy (/seo-daily/test/):       run resetTestLeaderboard
 *
 * Security model: each player's `id` is a random secret that only their own browser knows. The
 * leaderboard never sends ids out; it sends `pub`, a one-way hash of the id, so pages can spot
 * "you" without being able to write as anyone else. Updates are also sanity-checked: XP can't
 * grow faster than one full daily quiz (130 XP) per day, and new players are rate-limited.
 */
const HEADERS = ['id', 'name', 'xp', 'streak', 'bestStreak', 'lastDaily', 'recent', 'updated', 'level', 'leave'];
const DAILY_MAX = 130;        // most XP anyone can earn from one daily quiz (7 x 10 + 3 x 20)
const LEVELS = ['intern', 'junior', 'mid', 'senior'];
const MAX_ROWS = 500;         // players per board
const NEW_PER_HOUR = 30;      // new players allowed per board per hour (stops the sheet being flooded)

function board_(b) { return b === 'test' ? 'test' : ''; }
function sheetName_(b) { return b === 'test' ? 'Test scores' : 'Scores'; }
function seasonKey_(b) { return b === 'test' ? 'season_test' : 'season'; }

function sheet_(b) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(sheetName_(b));
  if (!sh) {
    sh = ss.insertSheet(sheetName_(b));
    sh.setFrozenRows(1);
  }
  // keep the header row up to date (older sheets were missing newer columns such as `level`)
  const head = sh.getRange(1, 1, 1, HEADERS.length);
  if (head.getDisplayValues()[0].join('|') !== HEADERS.join('|')) head.setValues([HEADERS]).setFontWeight('bold');
  return sh;
}

function season_(b) {
  return PropertiesService.getScriptProperties().getProperty(seasonKey_(b)) || '';
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function num_(v, max) {
  const n = Number(v);
  return isFinite(n) && n >= 0 ? Math.min(Math.round(n), max) : 0;
}

function recent_(v) {
  const out = {};
  if (v && typeof v === 'object') {
    Object.keys(v).slice(0, 31).forEach(function (k) {
      if (/^\d{4}-\d{2}-\d{2}$/.test(k)) out[k] = num_(v[k], DAILY_MAX);
    });
  }
  return out;
}

/** Public, one-way stand-in for a player's secret id (first 16 hex chars of SHA-256). */
function pub_(id) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, id, Utilities.Charset.UTF_8)
    .map(function (x) { return ('0' + (x & 255).toString(16)).slice(-2); }).join('').slice(0, 16);
}

/** Whole days from date key a to date key b (YYYY-MM-DD); negative if b is earlier. */
function days_(a, b) {
  const p = function (k) { const x = k.split('-').map(Number); return Date.UTC(x[0], x[1] - 1, x[2]); };
  return Math.round((p(b) - p(a)) / 864e5);
}
function dayKey_(d) { return Utilities.formatDate(d, 'UTC', 'yyyy-MM-dd'); }
function isDay_(s) { return /^\d{4}-\d{2}-\d{2}$/.test(s); }

function doGet(e) {
  const b = board_(e && e.parameter && e.parameter.board);
  const values = sheet_(b).getDataRange().getDisplayValues().slice(1);
  const rows = values.filter(function (r) { return r[0]; }).map(function (r) {
    let recent = {};
    try { recent = recent_(JSON.parse(r[6] || '{}')); } catch (err) {}
    return {
      pub: pub_(r[0]), name: r[1], xp: num_(r[2], 1e7), streak: num_(r[3], 5000),
      bestStreak: num_(r[4], 5000), lastDaily: r[5], recent: recent,
      level: LEVELS.indexOf(r[8]) > -1 ? r[8] : '',
      leave: isDay_(String(r[9] || '')) ? r[9] : ''   // date the player went on leave (streak frozen), or ''
    };
  });
  return json_({ board: b, season: season_(b), rows: rows });
}

function doPost(e) {
  let d;
  try { d = JSON.parse(e.postData.contents); } catch (err) { return json_({ ok: false, error: 'bad json' }); }
  const b = board_(d.board);
  const id = String(d.id || '');
  const name = String(d.name || '').replace(/\s+/g, ' ').trim().slice(0, 30);
  if (!/^[a-f0-9]{16,40}$/.test(id) || !name) return json_({ ok: false, error: 'bad player' });
  const season = season_(b);
  if (String(d.season || '') !== season) return json_({ ok: false, error: 'old season' });

  const today = dayKey_(new Date());
  const lastDaily = isDay_(String(d.lastDaily || '')) ? String(d.lastDaily) : '';
  if (lastDaily && days_(today, lastDaily) > 1) return json_({ ok: false, error: 'future date' });   // allow +1 for time zones
  const xp = num_(d.xp, 1e7), streak = num_(d.streak, 5000), best = num_(d.bestStreak, 5000);
  if (streak > best) return json_({ ok: false, error: 'bad streak' });
  const seasonDay = isDay_(season.slice(0, 10)) ? season.slice(0, 10) : '';
  const seasonDays = seasonDay ? Math.max(1, days_(seasonDay, today) + 2) : 0;   // days playable this season (+1 for time zones)
  if (seasonDays && best > seasonDays) return json_({ ok: false, error: 'bad streak' });

  const row = [id, name, xp, streak, best, lastDaily, JSON.stringify(recent_(d.recent)), new Date().toISOString(),
               LEVELS.indexOf(String(d.level || '')) > -1 ? String(d.level) : '',
               isDay_(String(d.leave || '')) && days_(today, String(d.leave)) <= 1 ? String(d.leave) : ''];

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const sh = sheet_(b);
    const n = sh.getLastRow() - 1;
    const data = n > 0 ? sh.getRange(2, 1, n, HEADERS.length).getDisplayValues() : [];
    let r = -1;
    for (let i = 0; i < data.length; i++) { if (data[i][0] === id) { r = i; break; } }

    if (r === -1) {
      // new player: board size, sign-up rate and a sensible starting score
      if (data.length >= MAX_ROWS) return json_({ ok: false, error: 'full' });
      const cache = CacheService.getScriptCache(), key = 'new_' + (b || 'live');
      const count = Number(cache.get(key) || 0);
      if (count >= NEW_PER_HOUR) return json_({ ok: false, error: 'busy' });
      cache.put(key, String(count + 1), 3600);
      if (seasonDays && xp > DAILY_MAX * seasonDays) return json_({ ok: false, error: 'xp too high' });
      r = data.length;
    } else {
      // existing player: XP can grow by at most one full daily per day since their last daily
      const old = data[r];
      const oldXp = num_(old[2], 1e7);
      if (xp > oldXp) {
        const from = isDay_(old[5]) ? old[5] : (isDay_(String(old[7]).slice(0, 10)) ? String(old[7]).slice(0, 10) : today);
        const to = lastDaily || today;
        const allowed = DAILY_MAX * Math.max(1, days_(from, to));
        if (xp - oldXp > allowed) return json_({ ok: false, error: 'xp too high' });
      }
    }
    const range = sh.getRange(r + 2, 1, 1, row.length);
    range.setNumberFormat('@');   // keep everything as plain text (no date or formula parsing)
    range.setValues([row]);
  } finally {
    lock.releaseLock();
  }
  return json_({ ok: true });
}

function reset_(b) {
  PropertiesService.getScriptProperties().setProperty(seasonKey_(b), new Date().toISOString());
  const sh = sheet_(b);
  if (sh.getLastRow() > 1) sh.deleteRows(2, sh.getLastRow() - 1);
}

/** LIVE quiz: wipe the leaderboard and everyone's progress (applies when each person next opens the quiz). */
function resetLeaderboard() { reset_(''); }

/** TEST copy only: wipe the test leaderboard and test progress. */
function resetTestLeaderboard() { reset_('test'); }
