/**
 * Polling sheet guard
 * ------------------------------------------------------------
 * Google Sheets can't stop editors from cutting, pasting or dragging the Men / Women
 * cells, and doing that breaks the Total formulas (#REF!), moves the cumulative check
 * and moves the unlocked area. Every minute this puts back, on each Gram Panchayat tab:
 *   - the Total and Poll % formulas, and the Panchayat Total row
 *   - the cumulative entry check (slot >= previous slot) on the Men / Women cells
 *   - the unlocked Men / Women cells of the sheet protection
 * and colours red any Men / Women entry that is lower than an earlier slot or isn't a
 * number (so moved figures are easy to spot), yellow otherwise.
 *
 * Tabs are recognised by "PS No" in A3; slots by their "AM/PM" labels in row 3, so the
 * Mandal Summary and any extra tabs are left alone.
 * The account running it must be an editor of each tab's protection.
 *
 * Run installGuard() once; it stops itself after GUARD_UNTIL.
 */

var GUARD_UNTIL = Date.UTC(2026, 10, 29, 8, 30);   // 29 Nov 2026, 2:00 PM IST
var ENTRY_BG = '#fff2cc', FLAG_BG = '#f4cccc';
var CHECK_MSG = 'Enter cumulative data. This number cannot be less than the previous time slot.';

function installGuard() {
  removeGuard();
  ScriptApp.newTrigger('guard').timeBased().everyMinutes(1).create();
  guard();
}

function removeGuard() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'guard') ScriptApp.deleteTrigger(t);
  });
}

function guard() {
  if (Date.now() > GUARD_UNTIL) { removeGuard(); return; }
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) return;
  try {
    var props = PropertiesService.getScriptProperties();
    var ss = SpreadsheetApp.openById(props.getProperty('SHEET_ID'));
    var repaired = [], flagged = [], errors = [];
    ss.getSheets().forEach(function (sh) {
      try {
        var r = guardTab_(sh);
        if (r.fixes.length) repaired.push(sh.getName() + ': ' + r.fixes.join(', '));
        if (r.flagged) flagged.push(sh.getName() + ' ' + r.flagged);
      } catch (e) {
        errors.push(sh.getName() + ': ' + e.message);
      }
    });
    if (repaired.length) {
      SpreadsheetApp.flush();
      CacheService.getScriptCache().remove('feed');   // dashboard feed picks up the fix at once
    }
    var msg = new Date().toISOString() +
      (repaired.length ? ' | repaired ' + repaired.join('; ') : ' | ok') +
      (flagged.length ? ' | red entries: ' + flagged.join(', ') : '') +
      (errors.length ? ' | errors: ' + errors.join('; ') : '');
    props.setProperty('GUARD_LAST', msg.slice(0, 9000));
    if (repaired.length || errors.length) Logger.log(msg);
  } finally {
    lock.releaseLock();
  }
}

function guardTab_(sh) {
  var out = { fixes: [], flagged: 0 };
  var lastRow = sh.getLastRow(), lastCol = sh.getLastColumn();
  if (lastRow < 6 || lastCol < 8) return out;
  var vals = sh.getRange(1, 1, lastRow, lastCol).getValues();
  var head = vals[2];
  if (String(head[0]).trim() !== 'PS No') return out;

  var blocks = [];                                   // 0-based column of each slot's Men cell
  for (var c = 4; c + 3 < head.length; c += 4) {
    if (!/\b(AM|PM)\b/i.test(String(head[c] || ''))) break;
    blocks.push(c);
  }
  if (!blocks.length) return out;
  var t = -1;
  for (var r = 4; r < vals.length; r++) if (/total/i.test(String(vals[r][0]))) { t = r; break; }
  if (t < 5) return out;
  var first = 5, last = t, tot = t + 1;              // 1-based rows: stations first..last, total row tot
  var n = last - first + 1;
  var width = blocks[blocks.length - 1] + 4;

  // 1. Total, Poll % and Panchayat Total formulas
  var fr = sh.getRange(1, 1, tot, width).getFormulas();
  var bad = 0;
  function want(r1, c0, f) {
    if (fr[r1 - 1][c0] !== f) { sh.getRange(r1, c0 + 1).setFormula(f); bad++; }
  }
  want(tot, 2, '=SUM(C' + first + ':C' + last + ')');
  blocks.forEach(function (b) {
    var M = col_(b), W = col_(b + 1), T = col_(b + 2);
    for (var r = first; r <= last; r++) {
      want(r, b + 2, '=' + M + r + '+' + W + r);
      want(r, b + 3, '=IF($C' + r + '=0,0,' + T + r + '/$C' + r + ')');
    }
    [b, b + 1, b + 2].forEach(function (k) { want(tot, k, '=SUM(' + col_(k) + first + ':' + col_(k) + last + ')'); });
    want(tot, b + 3, '=IF($C' + tot + '=0,0,' + T + tot + '/$C' + tot + ')');
  });
  if (bad) out.fixes.push(bad + ' formulas');

  // 2. cumulative entry check on the Men / Women cells (none on the first slot)
  var dvs = sh.getRange(first, 5, n, width - 4).getDataValidations();
  blocks.forEach(function (b, k) {
    var ok = true;
    for (var i = 0; i < n && ok; i++) for (var s = 0; s < 2 && ok; s++) {
      var dv = dvs[i][b + s - 4];
      if (!k) { if (dv) ok = false; continue; }
      if (!dv || dv.getCriteriaType() !== SpreadsheetApp.DataValidationCriteria.CUSTOM_FORMULA) { ok = false; continue; }
      var m = String(dv.getCriteriaValues()[0]).match(/^=OR\(([A-Z]+)(\d+)="",\1\2>=N\(([A-Z]+)\2\)\)$/);
      if (!m) { ok = false; continue; }
      var ci = colIdx_(m[1]), pi = colIdx_(m[3]);
      if ((ci !== b && ci !== b + 1) || pi !== ci - 4) ok = false;
    }
    if (!ok) {
      var rg = sh.getRange(first, b + 1, n, 2);
      if (!k) rg.clearDataValidations();
      else rg.setDataValidation(SpreadsheetApp.newDataValidation()
        .requireFormulaSatisfied('=OR(' + col_(b) + first + '="",' + col_(b) + first + '>=N(' + col_(b - 4) + first + '))')
        .setAllowInvalid(false).setHelpText(CHECK_MSG).build());
      out.fixes.push('entry check ' + head[b]);
    }
  });

  // 3. unlocked area = the Men / Women cells of every slot
  var prot = sh.getProtections(SpreadsheetApp.ProtectionType.SHEET)[0];
  if (prot) {
    var a1 = blocks.map(function (b) { return col_(b) + first + ':' + col_(b + 1) + last; });
    var have = prot.getUnprotectedRanges().map(function (g) { return g.getA1Notation(); });
    var same = have.length === a1.length && a1.every(function (x) { return have.indexOf(x) >= 0; });
    if (!same) {
      prot.setUnprotectedRanges(a1.map(function (x) { return sh.getRange(x); }));
      out.fixes.push('unlocked cells');
    }
  }

  // 4. colour entries: red if lower than an earlier slot or not a number, yellow otherwise
  var bgR = sh.getRange(first, 5, n, width - 4);
  var bgs = bgR.getBackgrounds(), changed = false;
  for (var i = 0; i < n; i++) {
    var row = vals[first - 1 + i];
    for (var s = 0; s < 2; s++) {
      var maxPrev = null;
      for (var k = 0; k < blocks.length; k++) {
        var b = blocks[k], v = row[b + s], red = false;
        if (v !== '' && v !== null) {
          if (typeof v !== 'number') red = true;
          else {
            if (maxPrev !== null && v < maxPrev) red = true;
            maxPrev = maxPrev === null ? v : Math.max(maxPrev, v);
          }
        }
        if (red) out.flagged++;
        var w = red ? FLAG_BG : ENTRY_BG, ci = b + s - 4;
        if (String(bgs[i][ci]).toLowerCase() !== w) { bgs[i][ci] = w; changed = true; }
      }
    }
  }
  if (changed) bgR.setBackgrounds(bgs);
  return out;
}

function col_(i) {                                   // 0-based index -> letters
  var s = ''; i++;
  while (i > 0) { var m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); }
  return s;
}

function colIdx_(s) {                                // letters -> 0-based index
  var n = 0;
  for (var i = 0; i < s.length; i++) n = n * 26 + (s.charCodeAt(i) - 64);
  return n - 1;
}
