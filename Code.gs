/**
 * cEDH Match Tracker — Google Apps Script receiver
 *
 * Deploy as a Web App:
 * Execute as: Me
 * Who has access: Anyone (or Anyone with Google account, depending on your needs)
 *
 * Keep Match_Log as a raw ingestion table. Put pivots/formulas on separate tabs.
 */
const SHEET_NAME = 'Match_Log';
const SYSTEM_HEADERS = ['match_id', 'timestamp_iso', 'schema_version'];

function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(15000);
    const body = (e && e.postData && e.postData.contents) ? JSON.parse(e.postData.contents) : {};
    const action = body.action || 'append';
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    let sheet = ss.getSheetByName(SHEET_NAME);
    if (!sheet) sheet = ss.insertSheet(SHEET_NAME);

    if (action === 'delete') {
      const id = String(body.match_id || '').trim();
      if (!id) return json_({ok:false, error:'match_id is required'});
      const lastRow = sheet.getLastRow();
      const lastCol = Math.max(sheet.getLastColumn(), 1);
      if (lastRow < 2) return json_({ok:true, deleted:false, reason:'No data rows'});
      const headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(String);
      const idCol = headers.indexOf('match_id') + 1;
      if (!idCol) return json_({ok:false, error:'match_id header not found'});
      const values = sheet.getRange(2, idCol, lastRow - 1, 1).getDisplayValues();
      for (let i = values.length - 1; i >= 0; i--) {
        if (values[i][0] === id) {
          sheet.deleteRow(i + 2);
          return json_({ok:true, deleted:true, match_id:id});
        }
      }
      return json_({ok:true, deleted:false, reason:'match_id not found', match_id:id});
    }

    const record = body.payload || body;
    if (!record || typeof record !== 'object' || Array.isArray(record)) {
      return json_({ok:false, error:'Payload must be an object'});
    }
    if (!record.match_id) return json_({ok:false, error:'match_id is required'});
    record.timestamp_iso = record.timestamp_iso || new Date().toISOString();
    record.schema_version = record.schema_version || '1.0.0';

    // Initialize headers if sheet is new/empty.
    let lastCol = sheet.getLastColumn();
    let headers = lastCol ? sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(String) : [];
    headers = headers.filter((h, i) => h || i < headers.length);
    if (!headers.length || headers.every(h => !h)) {
      headers = SYSTEM_HEADERS.slice();
      sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    }

    // Dynamic header-driven schema: append only previously unseen keys.
    const incomingKeys = Object.keys(record);
    const newKeys = incomingKeys.filter(k => !headers.includes(k));
    if (newKeys.length) {
      const startCol = headers.length + 1;
      sheet.getRange(1, startCol, 1, newKeys.length).setValues([newKeys]);
      headers = headers.concat(newKeys);
    }

    // Idempotency guard prevents duplicate append when a queued request is retried.
    const idCol = headers.indexOf('match_id') + 1;
    const dataLastRow = sheet.getLastRow();
    if (idCol && dataLastRow >= 2) {
      const existing = sheet.getRange(2, idCol, dataLastRow - 1, 1).getDisplayValues().flat();
      if (existing.includes(String(record.match_id))) {
        return json_({ok:true, duplicate:true, match_id:record.match_id});
      }
    }

    const row = headers.map(h => Object.prototype.hasOwnProperty.call(record, h) ? record[h] : '');
    sheet.appendRow(row);
    sheet.setFrozenRows(1);
    return json_({ok:true, appended:true, match_id:record.match_id, columns:headers.length});
  } catch (err) {
    return json_({ok:false, error:String(err && err.message ? err.message : err)});
  } finally {
    try { lock.releaseLock(); } catch (_) {}
  }
}

function doGet(e) {
  const params = (e && e.parameter) ? e.parameter : {};
  const action = String(params.action || 'status').toLowerCase();
  let result;

  if (action === 'read') {
    try {
      const ss = SpreadsheetApp.getActiveSpreadsheet();
      const sheet = ss.getSheetByName(SHEET_NAME);

      if (!sheet || sheet.getLastRow() < 2 || sheet.getLastColumn() < 1) {
        result = {ok:true, sheet:SHEET_NAME, count:0, data:[]};
      } else {
        const values = sheet.getDataRange().getDisplayValues();
        const headers = values.shift().map(h => String(h).trim());

        const data = values
          .filter(row => row.some(value => value !== ''))
          .map(row => {
            const record = {};
            headers.forEach((header, index) => {
              if (header) record[header] = row[index] == null ? '' : row[index];
            });
            return record;
          })
          .filter(record => record.match_id || record.commander_played || record.outcome);

        result = {ok:true, sheet:SHEET_NAME, count:data.length, data:data};
      }
    } catch (err) {
      result = {ok:false, error:String(err && err.message ? err.message : err)};
    }
  } else {
    result = {
      ok:true,
      service:'cEDH Match Tracker receiver',
      sheet:SHEET_NAME
    };
  }

  // JSONP allows the static website to read the sheet across origins.
  // Only simple JavaScript callback identifiers are accepted.
  const callback = String(params.callback || '');
  if (callback && /^[A-Za-z_$][0-9A-Za-z_$]{0,80}$/.test(callback)) {
    return ContentService
      .createTextOutput(callback + '(' + JSON.stringify(result) + ');')
      .setMimeType(ContentService.MimeType.JAVASCRIPT);
  }

  return json_(result);
}

function json_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}