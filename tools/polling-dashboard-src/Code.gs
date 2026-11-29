/**
 * Live Polling Dashboard: read-only feed
 * ------------------------------------------------------------
 * Reads the hourly polling sheet (one tab per Gram Panchayat, plus "Mandal Summary")
 * and returns the Men / Women figures of every polling station as JSON for
 * tools/polling-dashboard/ on raghuslogiclab.com.
 *
 * It never writes to the sheet. The sheet ID lives in Script properties (SHEET_ID),
 * not in this file, so the public website never shows the sheet's link.
 *
 * Deploy: Deploy -> New deployment -> Web app -> Execute as: Me, Who has access: Anyone.
 * Put the /exec URL in FEED_URL in tools/polling-dashboard/index.html.
 */

var SUMMARY_TAB = 'Mandal Summary';
var CACHE_SECONDS = 20;   // many viewers share one sheet read every 20 seconds

function doGet(e) {
  // Private dashboard: when ACCESS_KEY is set in Script properties, the page must send it as ?key=
  var need = PropertiesService.getScriptProperties().getProperty('ACCESS_KEY');
  if (need && !(e && e.parameter && e.parameter.key === need)) return json_({ ok: false, error: 'locked' });
  var cache = CacheService.getScriptCache();
  var out = cache.get('feed');
  if (!out) {
    try {
      out = JSON.stringify(buildFeed_());
    } catch (err) {
      return json_({ ok: false, error: String((err && err.message) || err) });
    }
    try { cache.put('feed', out, CACHE_SECONDS); } catch (e) { /* feed larger than cache limit: serve uncached */ }
  }
  return ContentService.createTextOutput(out).setMimeType(ContentService.MimeType.JSON);
}

function buildFeed_() {
  var id = PropertiesService.getScriptProperties().getProperty('SHEET_ID');
  if (!id) throw new Error('SHEET_ID is not set in Script properties');
  var ss = SpreadsheetApp.openById(id);
  var slots = null;
  var gps = [];

  ss.getSheets().forEach(function (sh) {
    if (sh.getName() === SUMMARY_TAB || sh.isSheetHidden()) return;
    var lastRow = sh.getLastRow(), lastCol = sh.getLastColumn();
    if (lastRow < 5 || lastCol < 8) return;
    var vals = sh.getRange(1, 1, lastRow, lastCol).getValues();
    var head = vals[2];                                   // row 3: PS No | Ward No | Voters | Polling Station | slot labels...
    if (String(head[0]).trim() !== 'PS No') return;

    var cols = [], labels = [];
    for (var c = 4; c < head.length; c += 4) {            // each slot block: Men | Women | Total | Poll %
      var lab = String(head[c] || '').trim();
      if (!/\b(AM|PM)\b/i.test(lab)) break;
      cols.push(c); labels.push(lab);
    }
    if (!slots) slots = labels;

    var stations = [];
    for (var r = 4; r < vals.length; r++) {               // data from row 5 down to the "Panchayat Total" row
      var row = vals[r];
      if (/total/i.test(String(row[0]))) break;
      if (row[0] === '' && row[3] === '') continue;
      stations.push({
        ps: row[0],
        ward: String(row[1]),
        voters: Number(row[2]) || 0,
        place: String(row[3]),
        men: cols.map(function (k) { return num_(row[k]); }),
        women: cols.map(function (k) { return num_(row[k + 1]); })
      });
    }
    gps.push({ name: sh.getName(), stations: stations });
  });

  return {
    ok: true,
    title: ss.getName(),
    slots: slots || [],
    gps: gps,
    updated: new Date().toISOString()
  };
}

function num_(v) {
  if (v === '' || v === null) return null;
  var n = Number(v);
  return isNaN(n) ? null : n;
}

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

/** Run once from the editor: checks the sheet connection and shows the totals in the log. */
function selfTest() {
  var f = buildFeed_();
  var n = 0, voters = 0;
  f.gps.forEach(function (g) { g.stations.forEach(function (s) { n++; voters += s.voters; }); });
  Logger.log('%s: %s GPs, %s stations, %s voters, slots: %s', f.title, f.gps.length, n, voters, f.slots.join(' | '));
}
