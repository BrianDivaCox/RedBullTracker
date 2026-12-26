/**
 * Red Bull Master Tracker - Backend Web API & Auto-Append Engine
 * Project: RedBullTracker v5.2.3
 * Spreadsheet: 1Ey-jAHm0tR8ejP9fCSjQ0PAWtcfGTpMCWkFGdjSoi8c
 */

const TARGET_SPREADSHEET_ID = "1Ey-jAHm0tR8ejP9fCSjQ0PAWtcfGTpMCWkFGdjSoi8c";

function sanitizeSheetCell_(val) {
  if (val === null || val === undefined) return "";
  const str = String(val);
  if (/^[=+\-@\t\r]/.test(str)) {
    return "'" + str;
  }
  return str;
}

/**
 * Constant-time string comparison to prevent timing side-channels.
 */
function timingSafeEqual_(a, b) {
  const strA = String(a || "");
  const strB = String(b || "");
  if (strA.length !== strB.length || strA.length === 0) return false;
  let diff = 0;
  for (let i = 0; i < strA.length; i++) {
    diff |= strA.charCodeAt(i) ^ strB.charCodeAt(i);
  }
  return diff === 0;
}

/**
 * Fail-closed admin authentication gate for all mutating POST actions.
 * Accepts EITHER:
 *  1. Script Property `ADMIN_API_SECRET` matching `body.adminSecret` / `body.apiSecret`
 *  2. Verified Google OAuth ID token (`body.idToken`) via oauth2.googleapis.com/tokeninfo
 *     with `email_verified === true` and email in Script Property `ADMIN_EMAILS`
 *     (or matching the deploying spreadsheet owner email).
 */
function requireAdmin_(e, body) {
  const props = PropertiesService.getScriptProperties();
  const params = (e && e.parameter) ? e.parameter : {};

  // 1. Shared server-side secret check (for GitHub Actions / admin CLI scripts)
  const expectedSecret = String(props.getProperty("ADMIN_API_SECRET") || "").trim();
  const providedSecret = String(
    body.adminSecret || body.apiSecret || params.adminSecret || params.apiSecret || ""
  ).trim();

  if (expectedSecret.length >= 16 && providedSecret.length > 0) {
    if (timingSafeEqual_(providedSecret, expectedSecret)) {
      return { ok: true, method: "secret" };
    }
    return { ok: false, error: "Unauthorized: invalid admin secret." };
  }

  // 2. Google OAuth ID token verification
  const idToken = String(body.idToken || params.idToken || "").trim();
  if (idToken.length > 0) {
    try {
      const tokenResp = UrlFetchApp.fetch(
        "https://oauth2.googleapis.com/tokeninfo?id_token=" + encodeURIComponent(idToken),
        { muteHttpExceptions: true }
      );
      if (tokenResp.getResponseCode() !== 200) {
        return { ok: false, error: "Unauthorized: invalid Google OAuth ID token." };
      }

      const info = JSON.parse(tokenResp.getContentText() || "{}");
      const verified = info.email_verified === true || String(info.email_verified).toLowerCase() === "true";
      const tokenEmail = String(info.email || "").trim().toLowerCase();
      const expSeconds = Number(info.exp || 0);

      if (!verified || !tokenEmail) {
        return { ok: false, error: "Unauthorized: unverified Google account." };
      }
      if (expSeconds > 0 && expSeconds * 1000 <= Date.now()) {
        return { ok: false, error: "Unauthorized: expired Google OAuth ID token." };
      }

      const expectedAud = String(props.getProperty("GOOGLE_OAUTH_CLIENT_ID") || "").trim();
      const tokenAud = String(info.aud || "").trim();
      if (!expectedAud || tokenAud !== expectedAud) {
        return { ok: false, error: "Unauthorized: Google OAuth client audience mismatch or unconfigured." };
      }

      const allowedEmails = new Set();
      const rawEmails = String(
        props.getProperty("ADMIN_EMAILS") || props.getProperty("ADMIN_EMAIL") || ""
      );
      rawEmails.split(",").forEach(function (em) {
        const cleaned = em.trim().toLowerCase();
        if (cleaned) allowedEmails.add(cleaned);
      });

      try {
        const ownerEmail = String(Session.getEffectiveUser().getEmail() || "").trim().toLowerCase();
        if (ownerEmail) allowedEmails.add(ownerEmail);
      } catch (ignore) {
        // Effective user email may be unavailable in some contexts; rely on ADMIN_EMAILS.
      }

      if (allowedEmails.size > 0 && allowedEmails.has(tokenEmail)) {
        return { ok: true, method: "oauth", email: tokenEmail };
      }
      return { ok: false, error: "Forbidden: Google account is not an authorized admin." };
    } catch (err) {
      return { ok: false, error: "Unauthorized: OAuth token verification failed." };
    }
  }

  // Fail closed when neither valid secret nor valid OAuth ID token is provided
  return {
    ok: false,
    error: "Unauthorized: valid Google OAuth ID token or ADMIN_API_SECRET required."
  };
}

function getTargetSheet_() {
  let ss;
  try {
    ss = SpreadsheetApp.openById(TARGET_SPREADSHEET_ID);
  } catch (err) {
    ss = SpreadsheetApp.getActiveSpreadsheet();
  }

  if (!ss) {
    throw new Error("Could not access target spreadsheet.");
  }

  const allSheets = ss.getSheets();
  let sheet = null;

  for (let i = 0; i < allSheets.length; i++) {
    const nameLower = allSheets[i].getName().toLowerCase();
    if (allSheets[i].getSheetId() === 30390711 || nameLower.includes("red bull") || nameLower.includes("flavor")) {
      sheet = allSheets[i];
      break;
    }
  }
  if (!sheet && allSheets.length > 0) {
    sheet = allSheets[0];
  }
  if (!sheet) {
    throw new Error("No worksheet found in target spreadsheet.");
  }
  return sheet;
}

function detectColumns_(data) {
  let headerRowIndex = 0;
  for (let r = 0; r < Math.min(10, data.length); r++) {
    const rowStr = data[r].map(function (c) { return String(c).toLowerCase(); }).join(" ");
    if (
      rowStr.includes("flavor") || rowStr.includes("name") || rowStr.includes("had") ||
      rowStr.includes("tried") || rowStr.includes("edition") || rowStr.includes("status") ||
      rowStr.includes("sugar")
    ) {
      headerRowIndex = r;
      break;
    }
  }

  const headers = data[headerRowIndex].map(function (h) { return String(h).trim().toLowerCase(); });

  let nameIdx = headers.findIndex(function (h) {
    return h.includes("name") || h.includes("flavor") || h.includes("title") || h.includes("variant") || h.includes("edition");
  });
  let checkIdx = headers.findIndex(function (h) {
    return h.includes("check") || h.includes("had") || h.includes("tried") || h.includes("tasted") || h.includes("status") || h.includes("done") || h.includes("drink");
  });
  let sfIdx = headers.findIndex(function (h) {
    return h.includes("sugar") || h.includes("sf") || h.includes("zero");
  });
  let discIdx = headers.findIndex(function (h) {
    return h.includes("discontinued") || h.includes("vault") || h.includes("retired") || h.includes("active");
  });
  let seasonIdx = headers.findIndex(function (h) {
    return h.includes("season") || h.includes("limited");
  });
  let countryIdx = headers.findIndex(function (h) {
    return h.includes("country") || h.includes("region") || h.includes("intl") || h.includes("exclusive") || h.includes("japan");
  });

  if (nameIdx === -1) {
    const sampleRow = data[headerRowIndex + 1] || [];
    for (let c = 0; c < sampleRow.length; c++) {
      if (typeof sampleRow[c] === "string" && sampleRow[c].length > 3) {
        nameIdx = c;
        break;
      }
    }
    if (nameIdx === -1) nameIdx = 0;
  }

  if (checkIdx === -1) {
    const sampleRow = data[headerRowIndex + 1] || [];
    for (let c = 0; c < sampleRow.length; c++) {
      const sample = sampleRow[c];
      if (typeof sample === "boolean" || sample === "TRUE" || sample === "FALSE" || sample === 1 || sample === 0) {
        checkIdx = c;
        break;
      }
    }
  }

  return {
    headerRowIndex: headerRowIndex,
    headers: headers,
    nameIdx: nameIdx,
    checkIdx: checkIdx,
    sfIdx: sfIdx,
    discIdx: discIdx,
    seasonIdx: seasonIdx,
    countryIdx: countryIdx
  };
}

function inferSugarFree_(flavorName) {
  const lower = String(flavorName || "").toLowerCase();
  return lower.includes("sugar free") || lower.includes("sugarfree") || lower.includes("zero");
}

function inferSeasonal_(flavorName) {
  const lower = String(flavorName || "").toLowerCase();
  return (
    lower.includes("spring") || lower.includes("summer") || lower.includes("winter") ||
    lower.includes("ice edition") || lower.includes("iced edition")
  );
}

function jsonResponse_(payload) {
  return ContentService.createTextOutput(JSON.stringify(payload))
    .setMimeType(ContentService.MimeType.JSON);
}

function doGet(e) {
  try {
    const sheet = getTargetSheet_();
    const data = sheet.getDataRange().getValues();
    if (!data || data.length === 0) {
      return jsonResponse_({
        status: "ok",
        sheetName: sheet.getName(),
        total: 0,
        hadCount: 0,
        remainingCount: 0,
        flavors: []
      });
    }

    const cols = detectColumns_(data);
    const flavors = [];
    let idCounter = 1;

    for (let i = cols.headerRowIndex + 1; i < data.length; i++) {
      const row = data[i];
      const flavorName = String(row[cols.nameIdx] || "").trim();
      const lowerName = flavorName.toLowerCase();
      if (!flavorName || lowerName === "total" || lowerName === "summary" || lowerName.startsWith("total ")) continue;

      let isChecked = false;
      if (cols.checkIdx !== -1) {
        const val = row[cols.checkIdx];
        const sVal = String(val).trim().toLowerCase();
        isChecked = (val === true || sVal === "true" || sVal === "yes" || val === 1 || sVal === "x" || sVal === "✓");
      }

      let isSf = false;
      if (cols.sfIdx !== -1) {
        const val = row[cols.sfIdx];
        const sVal = String(val).trim().toLowerCase();
        isSf = (val === true || sVal === "true" || sVal === "yes" || inferSugarFree_(flavorName));
      } else {
        isSf = inferSugarFree_(flavorName);
      }

      let isDisc = false;
      if (cols.discIdx !== -1) {
        const val = String(row[cols.discIdx]).toLowerCase().trim();
        if (cols.headers[cols.discIdx] && cols.headers[cols.discIdx].includes("active")) {
          isDisc = (val === "false" || val === "no" || val === "discontinued" || val === "retired");
        } else {
          isDisc = (val === "true" || val === "yes" || val === "discontinued" || val === "retired");
        }
      }

      let isSeason = false;
      if (cols.seasonIdx !== -1) {
        const val = row[cols.seasonIdx];
        const sVal = String(val).trim().toLowerCase();
        isSeason = (val === true || sVal === "true" || sVal === "yes");
      } else {
        isSeason = inferSeasonal_(flavorName);
      }

      const country = cols.countryIdx !== -1 ? String(row[cols.countryIdx] || "").trim() : "";

      flavors.push({
        id: idCounter++,
        name: flavorName,
        checked: isChecked,
        sf: isSf,
        discontinued: isDisc,
        seasonal: isSeason,
        country: country
      });
    }

    return jsonResponse_({
      status: "ok",
      sheetName: sheet.getName(),
      total: flavors.length,
      hadCount: flavors.filter(function (f) { return f.checked; }).length,
      remainingCount: flavors.filter(function (f) { return !f.checked; }).length,
      flavors: flavors
    });

  } catch (err) {
    return jsonResponse_({
      status: "error",
      message: err.toString()
    });
  }
}

function doPost(e) {
  try {
    let body = {};
    if (e && e.postData && e.postData.contents) {
      try {
        body = JSON.parse(e.postData.contents);
      } catch (err) {
        body = e.parameter || {};
      }
    } else if (e && e.parameter) {
      body = e.parameter;
    }

    // Enforce fail-closed admin authentication on ALL mutating actions
    const auth = requireAdmin_(e, body);
    if (!auth.ok) {
      return jsonResponse_({
        status: "error",
        code: 401,
        message: auth.error
      });
    }

    const action = String(body.action || "addFlavor").trim();

    if (action === "resetMasterCatalog") {
      const sheet = getTargetSheet_();
      const data = sheet.getDataRange().getValues();
      const cols = detectColumns_(data);

      const flavorsToAdd = Array.isArray(body.flavors) ? body.flavors : [];
      if (flavorsToAdd.length === 0) {
        return jsonResponse_({
          status: "error",
          message: "Refused empty resetMasterCatalog payload."
        });
      }

      const lastRow = sheet.getLastRow();
      if (lastRow > cols.headerRowIndex + 1) {
        sheet.getRange(cols.headerRowIndex + 2, 1, lastRow - (cols.headerRowIndex + 1), sheet.getLastColumn()).clearContent();
      }

      const rowsToAdd = [];
      for (let i = 0; i < flavorsToAdd.length; i++) {
        const item = flavorsToAdd[i];
        const name = String(item.name || "").trim();
        if (!name) continue;

        const newRow = new Array(cols.headers.length).fill("");
        newRow[cols.nameIdx] = sanitizeSheetCell_(name);
        if (cols.checkIdx !== -1) newRow[cols.checkIdx] = !!item.checked;
        if (cols.sfIdx !== -1) newRow[cols.sfIdx] = item.sf !== undefined ? !!item.sf : inferSugarFree_(name);
        if (cols.discIdx !== -1) {
          if (cols.headers[cols.discIdx].includes("active")) {
            newRow[cols.discIdx] = item.discontinued ? false : true;
          } else {
            newRow[cols.discIdx] = !!item.discontinued;
          }
        }
        if (cols.seasonIdx !== -1) newRow[cols.seasonIdx] = item.seasonal !== undefined ? !!item.seasonal : inferSeasonal_(name);
        if (cols.countryIdx !== -1 && item.country) newRow[cols.countryIdx] = sanitizeSheetCell_(String(item.country).trim());

        rowsToAdd.push(newRow);
      }

      if (rowsToAdd.length > 0) {
        sheet.getRange(cols.headerRowIndex + 2, 1, rowsToAdd.length, cols.headers.length).setValues(rowsToAdd);
      }

      return jsonResponse_({
        status: "ok",
        action: "resetMasterCatalog",
        total: rowsToAdd.length,
        hadCount: flavorsToAdd.filter(function (f) { return !!f.checked; }).length
      });
    }

    if (action === "addFlavor" || action === "batchAdd") {
      const sheet = getTargetSheet_();
      const data = sheet.getDataRange().getValues();
      const cols = detectColumns_(data);

      const existingNames = new Set();
      for (let i = cols.headerRowIndex + 1; i < data.length; i++) {
        const n = String(data[i][cols.nameIdx] || "").trim().toLowerCase();
        if (n) existingNames.add(n);
      }

      const itemsToAdd = Array.isArray(body.flavors) ? body.flavors : [body];
      const added = [];

      for (let i = 0; i < itemsToAdd.length; i++) {
        const item = itemsToAdd[i] || {};
        const name = String(item.name || item.flavorName || "").trim();
        const lowerName = name.toLowerCase();
        if (!name || existingNames.has(lowerName)) continue;

        const isSf = item.sf !== undefined ? !!item.sf : inferSugarFree_(name);
        const isSeasonal = item.seasonal !== undefined ? !!item.seasonal : inferSeasonal_(name);

        const newRow = new Array(cols.headers.length).fill("");
        newRow[cols.nameIdx] = sanitizeSheetCell_(name);
        if (cols.checkIdx !== -1) newRow[cols.checkIdx] = !!item.checked;
        if (cols.sfIdx !== -1) newRow[cols.sfIdx] = isSf;
        if (cols.discIdx !== -1) {
          if (cols.headers[cols.discIdx].includes("active")) {
            newRow[cols.discIdx] = item.discontinued ? false : true;
          } else {
            newRow[cols.discIdx] = !!item.discontinued;
          }
        }
        if (cols.seasonIdx !== -1) newRow[cols.seasonIdx] = isSeasonal;
        if (cols.countryIdx !== -1 && item.country) newRow[cols.countryIdx] = sanitizeSheetCell_(String(item.country).trim());

        sheet.appendRow(newRow);
        existingNames.add(lowerName);
        added.push({ name: name, sf: isSf, seasonal: isSeasonal });
      }

      return jsonResponse_({
        status: "ok",
        addedCount: added.length,
        added: added.map(function (a) { return a.name; }),
        addedItems: added
      });
    }

    return jsonResponse_({
      status: "error",
      message: "Unknown action"
    });

  } catch (err) {
    return jsonResponse_({
      status: "error",
      message: err.toString()
    });
  }
}
