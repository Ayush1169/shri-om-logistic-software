import assert from "node:assert/strict";
import { test } from "node:test";
import { parseManifest } from "../src/services/parser.service.js";

test("Pakka reads packages before a space-separated SDR prefix without changing the GR number", () => {
  const { rows } = parseManifest([
    "288 1 04/08/26 DRYFIGS KORBA DEMO CUSTOMER AB 24 - SDR 932197 - - -",
    "40 2 04/08/26 ARMY GOODS KORBA DEMO CUSTOMER INTERNATIONAL 1 - SDR 948755 - - -",
  ].join("\n"), "PAKKA");

  assert.deepEqual(rows.map(({ lrNo, packages }) => [lrNo, packages]), [
    ["932197", 24],
    ["948755", 1],
  ]);
  assert.equal(rows[1].consignee, "DEMO CUSTOMER INTERNATIONAL");
  assert.equal(rows[1].pMarka, null);
});

test("Pakka reads packages when the goods and destination columns are joined", () => {
  const { rows: [row] } = parseManifest(
    "300 1 04/08/26 ELECTRIC GOODSKORBA DEMO CUSTOMER SHIV 6 - KMT16- 946770 -", "PAKKA"
  );

  assert.equal(row.lrNo, "KMT16-946770");
  assert.equal(row.goods, "ELECTRIC GOODS");
  assert.equal(row.packages, 6);
});

test("Pakka leaves missing packages blank instead of using a numeric marka or SDR GR number", () => {
  const { rows: [row] } = parseManifest(
    "288 1 04/08/26 DRYFIGS KORBA DEMO CUSTOMER 0801 - - SDR 932197 -", "PAKKA"
  );

  assert.equal(row.lrNo, "932197");
  assert.equal(row.pMarka, "0801");
  assert.equal(row.packages, null);
});
