// Google Apps Script: connects the outreach tracker to the website.
//
// In the Google Sheet: Extensions > Apps Script, paste this file, then
// Deploy > New deployment > Web app, "Execute as: Me", "Who has access:
// Anyone". The address it gives you is OUTREACH_SHEET_URL. "Anyone"
// only means the website can call it: without the secret it answers
// nothing. Set the secret in Project Settings > Script properties, as
// SECRET, and keep it out of this file.
//
// It reads People, Emails, Email templates and Settings, and adds rows
// to Log. It never changes anything else.

function doPost(e) {
  try {
    var body = JSON.parse(e.postData.contents);
    var secret = PropertiesService.getScriptProperties().getProperty('SECRET');
    if (!secret || body.secret !== secret) return reply({ ok: false, error: 'wrong secret' });
    if (body.action === 'read') return reply(read());
    if (body.action === 'log') return reply(log(body.rows || []));
    return reply({ ok: false, error: 'unknown action' });
  } catch (err) {
    return reply({ ok: false, error: String(err && err.message || err) });
  }
}

function reply(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

// Rows of a tab as objects, keyed by its header row.
function table(name) {
  var rows = SpreadsheetApp.getActive().getSheetByName(name).getDataRange().getDisplayValues();
  var head = rows.shift();
  return rows.map(function (r) {
    var o = {};
    head.forEach(function (h, i) { if (h) o[h] = r[i]; });
    return o;
  });
}

function read() {
  var settings = SpreadsheetApp.getActive().getSheetByName('Settings').getRange('B3:B5').getDisplayValues();
  return {
    ok: true,
    people: table('People').filter(function (p) { return p.ID; }).map(function (p) {
      return {
        id: p.ID, priority: p.Priority, state: p.State, group: p.Group, who: p.Who, office: p['Office or listing'],
        area: p.Area, email: p.Email, ask: p['What to ask'], status: p.Status, notes: p.Notes
      };
    }),
    templates: table('Email templates').filter(function (t) { return t.Template && t.Subject; }).map(function (t) {
      return { name: t.Template, use: t['Use it for'], subject: t.Subject, message: t.Message };
    }),
    picks: table('Emails').filter(function (x) { return x.ID; }).map(function (x) {
      return { id: x.ID, template: x.Template, detail: x['Sites or stations to name'] };
    }),
    settings: { mw: settings[0][0], phone: settings[2][0] }
  };
}

function log(rows) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var ss = SpreadsheetApp.getActive();
    var sheet = ss.getSheetByName('Log');
    var team = ss.getSheetByName('Settings').getRange('A9:A20').getDisplayValues().map(function (r) { return r[0]; });
    var ids = sheet.getRange('B1:B').getDisplayValues();
    var last = ids.length;
    while (last > 1 && !ids[last - 1][0]) last--;
    // Each row carries its website number, so a repeated call adds nothing twice.
    var notes = sheet.getRange(1, 7, last, 1).getDisplayValues().map(function (r) { return r[0]; }).join('\n');
    var fresh = rows.filter(function (r) { return notes.indexOf('(website ' + r.id + ')') === -1; });
    if (last + fresh.length > sheet.getMaxRows()) sheet.insertRowsAfter(sheet.getMaxRows(), fresh.length + 200);
    fresh.forEach(function (r) {
      last++;
      var known = team.indexOf(r.done_by) !== -1;
      var day = Utilities.formatDate(new Date(r.happened_at), 'Asia/Kolkata', 'yyyy-MM-dd').split('-').map(Number);
      // Column C fills itself in. "Done by" only accepts names from Settings.
      sheet.getRange(last, 1, 1, 2).setValues([[new Date(day[0], day[1] - 1, day[2]), r.contact_id]]);
      sheet.getRange(last, 4, 1, 4).setValues([['Email', known ? r.done_by : '', r.outcome,
        String(r.note).replace(/^[=+\-@]+/, '') + (known || !r.done_by ? '' : ', from ' + r.done_by) + ' (website ' + r.id + ')']]);
    });
    SpreadsheetApp.flush();
    return { ok: true, added: fresh.length };
  } finally {
    lock.releaseLock();
  }
}
