/**
 * Job Auto-Apply — Google Apps Script
 * =====================================================
 * HOW TO USE:
 * 1. Open your Google Sheet
 * 2. Click Extensions → Apps Script
 * 3. DELETE all existing code in the editor
 * 4. PASTE this entire file
 * 5. Click Save (Ctrl+S)
 * 6. Click "Deploy" → "Manage deployments" → update your existing deployment
 *    (or create a new one: Deploy → New deployment → Web app → Anyone → Deploy)
 * 7. Copy the new web app URL → update your GOOGLE_SCRIPT_URL secret on GitHub
 * 8. Back in the editor, run setupAllSheets() ONCE:
 *    - Click the function dropdown (top bar) → select "setupAllSheets"
 *    - Click the ▶ Run button
 *    - This adds dropdowns + color coding to BOTH sheets instantly
 * =====================================================
 */

// ── Sheet names ──────────────────────────────────────
const SHEET_CAREER  = 'Company Portal';
const SHEET_LINKEDIN = 'LinkedIn Jobs';
const SHEET_HIRING  = 'Hiring Post';

// ── Column positions (1-based) ───────────────────────
// Job sheets:  A=Date  B=JobID  C=Title  D=Company  E=Location  F=Score  G=Keywords  H=Applied  I=URL
const JOB_STATUS_COL = 8;   // Column H
const JOB_ID_COL     = 2;   // Column B

// Hiring post sheet:  A=Date  B=Name  C=Location  D=Preview  E=URL  F=MessageSent  G=PostID
const POST_MSG_COL   = 6;   // Column F
const POST_ID_COL    = 7;   // Column G

const JOB_HEADERS  = ['Date Found','Job ID','Title','Company','Location','Score','Keywords','Applied','Job URL'];
const POST_HEADERS = ['Date Found','Poster Name','Location','Post Preview','Post URL','Message Sent','Post ID'];

const STATUS_OPTIONS = ['New', 'Applied', 'Skip', 'Interview', 'Pending Review', 'Selected'];

// ── GET: return all existing job_ids (used by scraper to skip duplicates) ────
// Called at the start of each GitHub Actions scrape run
function doGet(e) {
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const ids = [];
    const skippedCompanies = {};  // { companyName: skipCount }

    [SHEET_CAREER, SHEET_LINKEDIN].forEach(name => {
      const sheet = ss.getSheetByName(name);
      if (!sheet || sheet.getLastRow() < 2) return;
      const numRows = sheet.getLastRow() - 1;
      // Get job_id (col B), company (col D), and status (col H) in one read
      const jobIds   = sheet.getRange(2, JOB_ID_COL, numRows, 1).getValues();
      const companies = sheet.getRange(2, 4, numRows, 1).getValues();       // Column D = Company
      const statuses  = sheet.getRange(2, JOB_STATUS_COL, numRows, 1).getValues();

      for (var i = 0; i < numRows; i++) {
        if (jobIds[i][0]) ids.push(String(jobIds[i][0]));
        var status = String(statuses[i][0] || '').toLowerCase().trim();
        var company = String(companies[i][0] || '').trim();
        if (status === 'skip' && company) {
          skippedCompanies[company] = (skippedCompanies[company] || 0) + 1;
        }
      }
    });

    return ContentService
      .createTextOutput(JSON.stringify({
        job_ids: ids,
        skipped_companies: Object.keys(skippedCompanies)
      }))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService
      .createTextOutput(JSON.stringify({ job_ids: [], skipped_companies: [], error: err.message }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}

// ── Main entry point ─────────────────────────────────
function doPost(e) {
  try {
    const data = JSON.parse(e.postData.contents);
    const ss = SpreadsheetApp.getActiveSpreadsheet();

    if (data.action === 'updateStatus')
      return updateJobStatus(ss, data.job_id, data.status);

    if (data.action === 'updateHiringPostStatus')
      return updateHiringPostStatus(ss, data.post_id, data.message_sent);

    if (data.jobs && data.jobs.length > 0)
      return addJobs(ss, data.jobs, data.source || 'career');

    if (data.hiringPosts && data.hiringPosts.length > 0)
      return addHiringPosts(ss, data.hiringPosts);

    return jsonResponse({ success: true });
  } catch (err) {
    return jsonResponse({ success: false, error: err.message });
  }
}

// ── Add new jobs ─────────────────────────────────────
function addJobs(ss, jobs, source) {
  const sheetName = (source === 'career') ? SHEET_CAREER : SHEET_LINKEDIN;
  const sheet = getOrCreateSheet(ss, sheetName, JOB_HEADERS);

  // Build duplicate set
  const existingIds = new Set();
  const lastRow = sheet.getLastRow();
  if (lastRow > 1) {
    sheet.getRange(2, JOB_ID_COL, lastRow - 1, 1).getValues()
      .forEach(r => existingIds.add(r[0]));
  }

  let added = 0, skipped = 0;
  jobs.forEach(job => {
    if (existingIds.has(job.job_id)) { skipped++; return; }
    sheet.appendRow([
      job.date_found  || new Date().toISOString().split('T')[0],
      job.job_id      || '',
      job.title       || '',
      job.company     || '',
      job.location    || '',
      job.score       || 0,
      job.matched_keywords || '',
      job.status      || 'New',
      job.job_url     || ''
    ]);
    existingIds.add(job.job_id);
    added++;
  });

  // Re-apply dropdown and color coding to cover newly added rows
  if (added > 0) {
    applyStatusDropdown(sheet);
    applyStatusColors(sheet);
  }

  return jsonResponse({ success: true, added, skipped });
}

// ── Update job status ─────────────────────────────────
function updateJobStatus(ss, jobId, status) {
  for (const name of [SHEET_CAREER, SHEET_LINKEDIN]) {
    const sheet = ss.getSheetByName(name);
    if (!sheet) continue;
    const lastRow = sheet.getLastRow();
    if (lastRow < 2) continue;
    const ids = sheet.getRange(2, JOB_ID_COL, lastRow - 1, 1).getValues();
    for (let i = 0; i < ids.length; i++) {
      if (ids[i][0] === jobId) {
        sheet.getRange(i + 2, JOB_STATUS_COL).setValue(status);
        return jsonResponse({ success: true, updated: true });
      }
    }
  }
  return jsonResponse({ success: true, updated: false });
}

// ── Add hiring posts ──────────────────────────────────
function addHiringPosts(ss, posts) {
  const sheet = getOrCreateSheet(ss, SHEET_HIRING, POST_HEADERS);
  const existingIds = new Set();
  const lastRow = sheet.getLastRow();
  if (lastRow > 1) {
    sheet.getRange(2, POST_ID_COL, lastRow - 1, 1).getValues()
      .forEach(r => existingIds.add(r[0]));
  }
  let added = 0, skipped = 0;
  posts.forEach(post => {
    if (existingIds.has(post.post_id)) { skipped++; return; }
    sheet.appendRow([
      (post.date_found || new Date().toISOString()).split('T')[0],
      post.poster_name    || '',
      post.location       || '',
      post.post_preview   || '',
      post.post_url       || '',
      post.message_sent   || 'No',
      post.post_id        || ''
    ]);
    existingIds.add(post.post_id);
    added++;
  });
  return jsonResponse({ success: true, added, skipped });
}

// ── Update hiring post status ─────────────────────────
function updateHiringPostStatus(ss, postId, messageSent) {
  const sheet = ss.getSheetByName(SHEET_HIRING);
  if (!sheet) return jsonResponse({ success: false, updated: false });
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return jsonResponse({ success: true, updated: false });
  const ids = sheet.getRange(2, POST_ID_COL, lastRow - 1, 1).getValues();
  for (let i = 0; i < ids.length; i++) {
    if (ids[i][0] === postId) {
      sheet.getRange(i + 2, POST_MSG_COL).setValue(messageSent);
      return jsonResponse({ success: true, updated: true });
    }
  }
  return jsonResponse({ success: true, updated: false });
}

// ── Sheet setup helpers ───────────────────────────────
function getOrCreateSheet(ss, name, headers) {
  let sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
    const headerRange = sheet.getRange(1, 1, 1, headers.length);
    headerRange.setValues([headers])
               .setFontWeight('bold')
               .setBackground('#4a86e8')
               .setFontColor('#ffffff');
    sheet.setFrozenRows(1);
    if (name !== SHEET_HIRING) {
      applyStatusDropdown(sheet);
      applyStatusColors(sheet);
    }
  }
  return sheet;
}

function applyStatusDropdown(sheet) {
  const maxRows = 2000;
  const range = sheet.getRange(2, JOB_STATUS_COL, maxRows, 1);
  const rule = SpreadsheetApp.newDataValidation()
    .requireValueInList(STATUS_OPTIONS, true)  // true = show dropdown arrow
    .setAllowInvalid(true)                      // allow scraper to write "new" freely
    .setHelpText('New = just scraped | Applied = you applied | Skip = not interested | Interview = got interview | Pending Review = review later | Selected = got offer')
    .build();
  range.setDataValidation(rule);
}

function applyStatusColors(sheet) {
  const maxRows = 2000;
  const range = sheet.getRange(2, JOB_STATUS_COL, maxRows, 1);

  const rules = [
    // New → blue
    SpreadsheetApp.newConditionalFormatRule()
      .whenTextEqualTo('New')
      .setBackground('#c9daf8').setFontColor('#1155cc')
      .setRanges([range]).build(),

    // Applied → green
    SpreadsheetApp.newConditionalFormatRule()
      .whenTextEqualTo('Applied')
      .setBackground('#b6d7a8').setFontColor('#274e13')
      .setRanges([range]).build(),

    // Skip → gray
    SpreadsheetApp.newConditionalFormatRule()
      .whenTextEqualTo('Skip')
      .setBackground('#efefef').setFontColor('#666666')
      .setRanges([range]).build(),

    // Interview → yellow
    SpreadsheetApp.newConditionalFormatRule()
      .whenTextEqualTo('Interview')
      .setBackground('#fff2cc').setFontColor('#7f6000')
      .setRanges([range]).build(),

    // Pending Review → orange/salmon
    SpreadsheetApp.newConditionalFormatRule()
      .whenTextEqualTo('Pending Review')
      .setBackground('#fce5cd').setFontColor('#b45f06')
      .setRanges([range]).build(),

    // Selected → lavender/purple
    SpreadsheetApp.newConditionalFormatRule()
      .whenTextEqualTo('Selected')
      .setBackground('#d9d2e9').setFontColor('#4a235a')
      .setRanges([range]).build(),
  ];
  sheet.setConditionalFormatRules(rules);
}

// ── Run this ONCE manually to set up existing sheets ──
// Select "setupAllSheets" in the function dropdown → click ▶ Run
function setupAllSheets() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();

  [SHEET_CAREER, SHEET_LINKEDIN].forEach(name => {
    let sheet = ss.getSheetByName(name);
    if (!sheet) {
      getOrCreateSheet(ss, name, JOB_HEADERS);
    } else {
      // Rename the header cell from "Status" → "Applied"
      sheet.getRange(1, JOB_STATUS_COL).setValue('Applied');
      applyStatusDropdown(sheet);
      applyStatusColors(sheet);
    }
    SpreadsheetApp.flush();
  });

  if (!ss.getSheetByName(SHEET_HIRING)) {
    getOrCreateSheet(ss, SHEET_HIRING, POST_HEADERS);
  }

  SpreadsheetApp.getUi().alert(
    '✅ Done!\n\n' +
    'Dropdowns added to:\n' +
    '  • Company Portal → Applied column\n' +
    '  • LinkedIn Jobs → Applied column\n\n' +
    'Color coding:\n' +
    '  🔵 New  🟢 Applied  ⚫ Skip  🟡 Interview  🟠 Pending Review  🟣 Selected'
  );
}

// ── Run this to directly delete Status column and add Applied column ──
function fixStatusColumn() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();

  [SHEET_CAREER, SHEET_LINKEDIN].forEach(name => {
    const sheet = ss.getSheetByName(name);
    if (!sheet) return;

    const lastCol = sheet.getLastColumn();
    const headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];

    // If "Applied" already exists, just ensure dropdown + colors and move on
    if (headers.indexOf('Applied') !== -1) {
      const appliedCol = headers.indexOf('Applied') + 1;
      const range2 = sheet.getRange(2, appliedCol, 2000, 1);
      const rule2 = SpreadsheetApp.newDataValidation().requireValueInList(STATUS_OPTIONS, true).setAllowInvalid(true).build();
      range2.setDataValidation(rule2);
      SpreadsheetApp.flush();
      return;
    }

    // Find "Status" column wherever it is
    const statusIdx = headers.indexOf('Status');

    if (statusIdx !== -1) {
      // Rename Status → Applied directly, no insert needed
      sheet.getRange(1, statusIdx + 1).setValue('Applied')
        .setFontWeight('bold')
        .setBackground('#4a86e8')
        .setFontColor('#ffffff');
      const range2 = sheet.getRange(2, statusIdx + 1, 2000, 1);
      const rule2 = SpreadsheetApp.newDataValidation().requireValueInList(STATUS_OPTIONS, true).setAllowInvalid(true).build();
      range2.setDataValidation(rule2);
      SpreadsheetApp.flush();
      return;
    }

    // No Status or Applied column found — insert a new Applied column after Keywords
    const keywordsIdx = headers.indexOf('Keywords');
    const insertAfter = keywordsIdx !== -1 ? keywordsIdx + 2 : sheet.getLastColumn() + 1;

    // Insert new "Applied" column
    sheet.insertColumnBefore(insertAfter);
    sheet.getRange(1, insertAfter).setValue('Applied')
      .setFontWeight('bold')
      .setBackground('#4a86e8')
      .setFontColor('#ffffff');

    // Apply dropdown and colors to new column
    const maxRows = 2000;
    const range = sheet.getRange(2, insertAfter, maxRows, 1);
    const rule = SpreadsheetApp.newDataValidation()
      .requireValueInList(STATUS_OPTIONS, true)
      .setAllowInvalid(true)
      .build();
    range.setDataValidation(rule);

    const rules = [
      SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo('New').setBackground('#c9daf8').setFontColor('#1155cc').setRanges([range]).build(),
      SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo('Applied').setBackground('#b6d7a8').setFontColor('#274e13').setRanges([range]).build(),
      SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo('Skip').setBackground('#efefef').setFontColor('#666666').setRanges([range]).build(),
      SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo('Interview').setBackground('#fff2cc').setFontColor('#7f6000').setRanges([range]).build(),
      SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo('Pending Review').setBackground('#fce5cd').setFontColor('#b45f06').setRanges([range]).build(),
      SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo('Selected').setBackground('#d9d2e9').setFontColor('#4a235a').setRanges([range]).build(),
    ];
    sheet.setConditionalFormatRules(rules);

    SpreadsheetApp.flush();
  });

  SpreadsheetApp.getUi().alert('✅ Done! Status column deleted and Applied column added to both sheets.');
}

// ── Fix swapped Applied / Job URL columns ─────────────
function fixColumnOrder() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();

  [SHEET_CAREER, SHEET_LINKEDIN].forEach(name => {
    const sheet = ss.getSheetByName(name);
    if (!sheet) return;

    const lastRow = sheet.getLastRow();
    const lastCol = sheet.getLastColumn();
    if (lastRow < 2) return;

    const headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
    const appliedIdx = headers.indexOf('Applied'); // 0-based
    const urlIdx     = headers.indexOf('Job URL'); // 0-based

    if (appliedIdx === -1 || urlIdx === -1) return;

    // Fix headers if swapped
    if (appliedIdx > urlIdx) {
      sheet.getRange(1, urlIdx + 1).setValue('Applied')
        .setFontWeight('bold').setBackground('#4a86e8').setFontColor('#ffffff');
      sheet.getRange(1, appliedIdx + 1).setValue('Job URL')
        .setFontWeight('bold').setBackground('#4a86e8').setFontColor('#ffffff');
    }

    // The correct Applied column is whichever is at the lower index
    const correctAppliedCol = Math.min(appliedIdx, urlIdx) + 1; // 1-based
    const correctUrlCol     = Math.max(appliedIdx, urlIdx) + 1; // 1-based

    // Clear validation from BOTH columns before writing — prevents rejection of URL values
    sheet.getRange(2, correctAppliedCol, 2000, 1).setDataValidation(null);
    sheet.getRange(2, correctUrlCol,     2000, 1).setDataValidation(null);
    SpreadsheetApp.flush();

    // Fix row data: if Applied cell has a URL swap it with Job URL cell
    const numRows = lastRow - 1;
    const appliedVals = sheet.getRange(2, correctAppliedCol, numRows, 1).getValues();
    const urlVals     = sheet.getRange(2, correctUrlCol,     numRows, 1).getValues();

    let fixed = 0;
    for (let i = 0; i < numRows; i++) {
      const aVal = String(appliedVals[i][0] || '');
      const uVal = String(urlVals[i][0] || '');
      if (aVal.startsWith('http') && !uVal.startsWith('http')) {
        appliedVals[i][0] = uVal;
        urlVals[i][0]     = aVal;
        fixed++;
      }
    }

    if (fixed > 0) {
      sheet.getRange(2, correctAppliedCol, numRows, 1).setValues(appliedVals);
      sheet.getRange(2, correctUrlCol,     numRows, 1).setValues(urlVals);
    }

    // Re-apply dropdown only to the Applied column
    const range = sheet.getRange(2, correctAppliedCol, 2000, 1);
    const rule = SpreadsheetApp.newDataValidation()
      .requireValueInList(STATUS_OPTIONS, true).setAllowInvalid(true).build();
    range.setDataValidation(rule);

    SpreadsheetApp.flush();
  });

  SpreadsheetApp.getUi().alert('✅ Column order fixed! Applied and Job URL are now correct on both sheets.');
}

// ── Utility ───────────────────────────────────────────
function jsonResponse(data) {
  return ContentService
    .createTextOutput(JSON.stringify(data))
    .setMimeType(ContentService.MimeType.JSON);
}
