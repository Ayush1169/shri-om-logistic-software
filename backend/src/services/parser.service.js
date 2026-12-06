export function parseManifest(text, biltyType = "PAKKA") {
  const header = parseHeader(text);

  const rows = extractRows(text)
    .map(cleanRow)
    .map(tokenizeRow)
    .map((tokens) => parseRow(tokens, biltyType))
    .filter((row) => row.lrNo);

  console.log("=================================");
  console.log("BILTY TYPE:", biltyType);
  console.log("FINAL PARSED BILTY COUNT:", rows.length);
  console.log("=================================");

  return {
    header,
    rows,
  };
}

/* =========================================================
   HEADER
========================================================= */

function parseHeader(text) {
  const challanMatch = text.match(
    /Challan\s*No\.?\s*[:\-]+\s*(\d+)/i
  );

  const vehicleMatch = text.match(
    /\b[A-Z]{2}\d{2}[A-Z]{1,3}-?\d{4}\b/i
  );

  const dateMatch = text.match(
    /\b\d{2}[\/-]\d{2}[\/-]\d{2,4}\b/
  );

  return {
    challanNumber: challanMatch
      ? challanMatch[1]
      : null,

    vehicleNumber: vehicleMatch
      ? vehicleMatch[0]
          .replace(/-/g, "")
          .toUpperCase()
      : null,

    challanDate: dateMatch
      ? dateMatch[0].replace(/-/g, "/")
      : null,
  };
}

/* =========================================================
   ROW EXTRACTION
========================================================= */

function extractRows(text) {
  const lines = text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

  const rows = [];

  let currentRow = null;

  for (const line of lines) {

    /*
     * KACHHA + PAKKA
     *
     * Actual Kachha:
     *
     * 70.00 1 19/08/26 ...
     *
     * Actual Pakka:
     *
     * 20 1 21/08/26 ...
     *
     * Dono ko support karenge.
     */

    const rowStart =
      /^(?:\d+(?:\.\d+)?)\s+\d+\s+\d{2}[\/-]\d{2}[\/-]\d{2,4}\b/.test(
        line
      );

    if (rowStart) {

      if (currentRow) {
        rows.push(currentRow);
      }

      currentRow = line;

      continue;
    }

    /*
     * Kachha PDF mein LR number kabhi
     * next line par aa sakta hai.
     *
     * Example:
     *
     * MYR- 405191 -
     */

    const lrContinuation =
      /^[A-Z0-9]+-\s*\d{4,}\s*-?$/.test(line) ||
      /^\d{4,}\s*-?$/.test(line);

    if (currentRow && lrContinuation) {
      currentRow += " " + line;
    }
  }

  if (currentRow) {
    rows.push(currentRow);
  }

  console.log("========== EXTRACTED ROWS ==========");
  console.log("TOTAL EXTRACTED ROWS:", rows.length);

  rows.forEach((row, index) => {
    console.log(`${index + 1}:`, row);
  });

  console.log("====================================");

  return rows;
}

/* =========================================================
   CLEAN
========================================================= */

function cleanRow(row) {
  return row
    .replace(/\t/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/* =========================================================
   TOKENIZE
========================================================= */

function tokenizeRow(row) {
  return row
    .split(" ")
    .filter(Boolean);
}

/* =========================================================
   PARSE ROW
========================================================= */

function parseRow(tokens, biltyType) {

  let weight = null;
  let serialNo = null;
  let biltyDate = null;

  /*
   * KACHHA/PDF FORMAT:
   *
   * 70.00 1 19/08/26
   *
   * weight = 70.00
   * serial = 1
   * date   = 19/08/26
   */

  if (
    tokens.length >= 3 &&
    /^\d+(?:\.\d+)?$/.test(tokens[0]) &&
    /^\d+$/.test(tokens[1]) &&
    /^\d{2}[\/-]\d{2}[\/-]\d{2,4}$/.test(tokens[2])
  ) {
    weight = Number(tokens[0]);
    serialNo = Number(tokens[1]);
    biltyDate = tokens[2];
  }

  if (
    weight === null ||
    serialNo === null ||
    biltyDate === null
  ) {
    console.log("ROW FORMAT NOT RECOGNIZED:", tokens);

    return {
      weight: null,
      serialNo: null,
      biltyDate: null,
      lrNo: null,
      freight: null,
      packages: null,
      goods: null,
      consignee: null,
      marka: null,
      pMarka: null,
      rawTokens: tokens,
    };
  }

  /* =======================================================
     LR NUMBER
  ======================================================= */

  let lrNo = null;
  let lrIndex = -1;
  let lrStartIndex = -1;

  for (let i = 3; i < tokens.length; i++) {
    const token = tokens[i].replace(/[,:]/g, "");
    const next = tokens[i + 1]?.replace(/[,:]/g, "");

    if (/^[A-Z0-9]+-\d{4,}$/i.test(token)) {
      lrNo = token;
      lrIndex = i;
      lrStartIndex = i;
      break;
    }

    if (/^[A-Z0-9]+-$/i.test(token) && /^\d{4,}$/.test(next ?? "")) {
      lrNo = token + next;
      lrIndex = i + 1;
      lrStartIndex = i;
      break;
    }

    // SDR appears as a separate token in Pakka manifests. Keep the existing
    // numeric GR identifier, but use SDR as the boundary for the package column.
    if (biltyType === "PAKKA" && tokens[i - 1] === "-" &&
        /^SDR$/i.test(token) && /^\d{6,}$/.test(next ?? "")) {
      lrNo = next;
      lrIndex = i + 1;
      lrStartIndex = i;
      break;
    }

    // A bare LR is identified by the separator that follows the package column.
    if (/^\d{6,}$/.test(token) && tokens[i - 1] === "-") {
      lrNo = token;
      lrIndex = i;
      lrStartIndex = i;
      break;
    }
  }

  // Keep recognizable legacy rows in the preview even when the package
  // separator is missing. A fallback LR never provides a package boundary.
  if (!lrNo) {
    lrIndex = tokens.findIndex((token, index) => index >= 3 && /^\d{6,}$/.test(token));
    if (lrIndex !== -1) lrNo = tokens[lrIndex];
  }

  /* =======================================================
     DESTINATION
  ======================================================= */

  const destinationIndex = tokens.findIndex((token, index) =>
    index >= 3 && (
      /^KORBA$/i.test(token) ||
      (index < lrStartIndex && /^GOODSKORBA$/i.test(token))
    )
  );

  let goods = null;
  if (destinationIndex !== -1) {
    const goodsTokens = tokens.slice(3, destinationIndex)
      .filter((token) => !/^[A-Z0-9]+-$/i.test(token));

    // PDF text extraction can join the last item word to the destination.
    const mergedDestination = tokens[destinationIndex];
    if (/^GOODSKORBA$/i.test(mergedDestination)) {
      goodsTokens.push(mergedDestination.slice(0, -5));
    }
    goods = goodsTokens.join(" ") || null;
  }

  let packages = null;
  let consignee = null;
  let marka = null;

  if (destinationIndex !== -1 && lrStartIndex > destinationIndex) {
    const columns = tokens.slice(destinationIndex + 1, lrStartIndex);
    // A recognized layout has a dash between the package column and the LR.
    // Never scan later columns for an integer when the package is absent.
    if (columns.pop() === "-") {
      const count = columns.pop();
      if (/^[1-9]\d*$/.test(count ?? "") && Number(count) <= 2147483647) {
        packages = Number(count);
      } else if (count && count !== "-") {
        columns.push(count);
      }

      if (biltyType === "KACHHA") {
        if (columns.length === 1 && columns[0] !== "-") marka = columns[0];
        // A lone number can be a package count or a numeric marka with a
        // missing count. An explicit blank marka ("-") gives a known slot.
        if (columns.length !== 1) packages = null;
      } else if (biltyType === "PAKKA") {
        // This SDR layout can omit P.Marka entirely. Keep the consignee's
        // INTERNATIONAL suffix rather than assigning it to a blank marka.
        const lastColumn = columns.at(-1);
        const hasCompanySuffix = /^SDR$/i.test(tokens[lrStartIndex]) &&
          /^INTERNATIONAL$/i.test(lastColumn ?? "");
        if (columns.length >= 2 && !hasCompanySuffix) {
          const value = columns.pop();
          marka = value === "-" ? null : value;
        }
        consignee = columns.join(" ").trim() || null;
      }
    }
  }

  /* =======================================================
     FREIGHT
  ======================================================= */

  let freight = null;

  /*
   * Kachha challan mein ToPay/cartage
   * ke jagah "-" hai.
   *
   * Isliye null.
   *
   * Pakka mein agar LR ke baad numeric
   * value hai to use freight maanenge.
   */

  if (
    lrIndex !== -1 &&
    lrIndex + 1 < tokens.length
  ) {

    const possibleFreight =
      tokens[lrIndex + 1];

    if (
      /^\d+(?:\.\d+)?$/.test(
        possibleFreight
      )
    ) {
      freight = Number(possibleFreight);
    }
  }

  /* =======================================================
     DEBUG
  ======================================================= */

  console.log("========== PARSED ROW ==========");

  console.log({
  biltyType,
  serialNo,
  biltyDate,
  lrNo,
  goods,
  consignee,
  marka,
  packages,
  weight,
  freight,
});

  console.log("================================");

  return {
  serialNo,
  biltyDate,
  lrNo,
  freight,
  packages,
  weight,
  goods,

  consignee,

  marka,
  pMarka: marka,

  rawTokens: tokens,
};
}