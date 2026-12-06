import { createHash } from "node:crypto";
import { Prisma } from "@prisma/client";
import ExcelJS from "exceljs";
import prisma from "../config/prisma.js";

const adminRoles = new Set(["ADMIN", "SUPER_ADMIN"]);

function fail(statusCode, message) {
  throw Object.assign(new Error(message), { statusCode });
}

async function getChallan(db, rawId, userId, adminRequired) {
  const id = Number(rawId);
  if (!Number.isInteger(id) || id < 1 || id > 2147483647) {
    fail(400, "Invalid challan ID.");
  }

  const user = await db.user.findUnique({
    where: { id: userId },
    select: {
      isActive: true,
      role: { select: { name: true, isActive: true } },
      branch: { select: { companyId: true } },
    },
  });
  if (!user?.isActive || !user.role.isActive || (adminRequired && !adminRoles.has(user.role.name))) {
    fail(403, adminRequired ? "Administrator access is required." : "Access denied.");
  }

  const challan = await db.vehicleChallan.findFirst({
    where: { id, branch: { companyId: user.branch.companyId } },
    select: {
      id: true,
      challanNumber: true,
      challanDate: true,
      vehicleNumber: true,
      vehicle: { select: { vehicleNumber: true } },
      updatedAt: true,
    },
  });
  if (!challan) fail(404, "Challan not found.");

  return { ...challan, vehicleNumber: challan.vehicleNumber || challan.vehicle?.vehicleNumber || "" };
}

async function getDeleteSummary(db, rawId, userId) {
  const challan = await getChallan(db, rawId, userId, true);
  const bilties = await db.bilty.findMany({
    where: { challanId: challan.id },
    select: { id: true, updatedAt: true },
    orderBy: { id: "asc" },
  });
  const receipts = await db.cashReceipt.findMany({
    where: { bilty: { challanId: challan.id } },
    select: { id: true, updatedAt: true, totalAmount: true, paidAmount: true },
    orderBy: { id: "asc" },
  });

  const confirmation = createHash("sha256")
    .update(JSON.stringify([challan.id, userId, challan.updatedAt, bilties, receipts]))
    .digest("hex");
  return {
    id: challan.id,
    challanNumber: challan.challanNumber,
    vehicleNumber: challan.vehicleNumber,
    biltyCount: bilties.length,
    receiptCount: receipts.length,
    totalReceiptAmount: sum(receipts, "totalAmount").toFixed(2),
    totalPaidAmount: sum(receipts, "paidAmount").toFixed(2),
    confirmation,
  };
}

export function getChallanDeletionSummary(id, userId) {
  return prisma.$transaction((db) => getDeleteSummary(db, id, userId), {
    isolationLevel: "RepeatableRead",
  });
}

export async function deleteBiltiesByChallan(id, userId, confirmation) {
  if (typeof confirmation !== "string" || !/^[a-f0-9]{64}$/.test(confirmation)) {
    fail(400, "Review the deletion details and confirm permanent deletion.");
  }
  try {
    return await prisma.$transaction(async (db) => {
      const summary = await getDeleteSummary(db, id, userId);
      if (summary.confirmation !== confirmation) {
        fail(409, "Challan records changed. Review the updated counts and confirm again.");
      }

      const where = { challanId: summary.id };
      const receipts = await db.cashReceipt.deleteMany({ where: { bilty: where } });
      const bilties = await db.bilty.deleteMany({ where });
      if (receipts.count !== summary.receiptCount || bilties.count !== summary.biltyCount) {
        fail(409, "Challan records changed. Review the updated counts and confirm again.");
      }
      await db.oCRBiltyPreview.deleteMany({ where });
      await db.oCRImport.deleteMany({ where });
      await db.vehicleChallan.delete({ where: { id: summary.id } });
      return { deletedBilties: bilties.count, deletedCashReceipts: receipts.count };
    }, { isolationLevel: "Serializable" });
  } catch (error) {
    if (["P2003", "P2025", "P2034"].includes(error.code)) {
      fail(409, "Deletion could not be completed. Refresh the details and try again.");
    }
    throw error;
  }
}

const sum = (rows, key) => rows.reduce(
  (total, row) => total.plus(row[key] ?? 0),
  new Prisma.Decimal(0)
);
const number = (value) => value == null ? null : Number(value);
const moneyFormat = "#,##0.00";
const dateFormat = "dd-mmm-yyyy";

function worksheet(workbook, title, columns, rows, totals) {
  const sheet = workbook.addWorksheet(title, { views: [{ state: "frozen", ySplit: 1 }] });
  sheet.columns = columns.map(([header, key, width, numFmt]) => ({
    header, key, width, style: numFmt ? { numFmt } : undefined,
  }));
  sheet.addRows(rows);
  sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: columns.length } };
  const header = sheet.getRow(1);
  header.font = { bold: true, color: { argb: "FFFFFFFF" } };
  header.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1D4ED8" } };
  const totalRow = sheet.addRow(totals);
  totalRow.font = { bold: true };
}

export async function exportChallanBilties(id, userId) {
  const { challan, bilties, receipts } = await prisma.$transaction(async (db) => {
    const challan = await getChallan(db, id, userId, false);
    const bilties = await db.bilty.findMany({
      where: { challanId: challan.id },
      include: {
        consignor: { select: { customerName: true } },
        consignee: { select: { customerName: true } },
        branch: { select: { branchName: true } },
        vehicle: { select: { vehicleNumber: true } },
      },
      orderBy: [{ bookingDate: "asc" }, { id: "asc" }],
    });
    const receipts = await db.cashReceipt.findMany({
      where: { bilty: { challanId: challan.id } },
      include: {
        bilty: { select: { biltyNumber: true } },
        consignee: { select: { customerName: true } },
        branch: { select: { branchName: true } },
        createdBy: { select: { fullName: true } },
      },
      orderBy: [{ receiptDate: "asc" }, { id: "asc" }],
    });
    return { challan, bilties, receipts };
  }, { isolationLevel: "RepeatableRead" });

  const workbook = new ExcelJS.Workbook();
  const biltyAmounts = ["actualWeight", "chargeableWeight", "freight", "gst", "hamali",
    "loadingCharges", "unloadingCharges", "insuranceCharges", "totalAmount"];
  worksheet(workbook, "Bilties", [
    ["Challan Number", "challanNumber", 24, "@"], ["Vehicle Number", "vehicleNumber", 19, "@"],
    ["Bilty / GR Number", "biltyNumber", 22, "@"], ["Booking Date", "bookingDate", 17, dateFormat],
    ["Consignor", "consignorName", 30], ["Consignee", "consigneeName", 30],
    ["Destination / Delivery Address", "deliveryAddress", 35], ["Packages", "packageCount", 13, "#,##0"],
    ["Actual Weight (kg)", "actualWeight", 20, moneyFormat],
    ["Chargeable Weight (kg)", "chargeableWeight", 25, moneyFormat],
    ["Private Marka", "pMarka", 19, "@"], ["Freight", "freight", 15, moneyFormat],
    ["Payment Type", "paymentType", 17], ["Status", "status", 17],
    ["Bilty Type", "biltyType", 14], ["Branch", "branchName", 23],
    ["Pickup Address", "pickupAddress", 32], ["Goods", "goodsDescription", 30],
    ["GST", "gst", 13, moneyFormat], ["Hamali", "hamali", 13, moneyFormat],
    ["Loading Charges", "loadingCharges", 18, moneyFormat],
    ["Unloading Charges", "unloadingCharges", 21, moneyFormat],
    ["Insurance", "insuranceCharges", 15, moneyFormat],
    ["Bilty Total", "totalAmount", 16, moneyFormat], ["E-Way Bill", "eWayBillNumber", 19, "@"],
    ["Remarks", "remarks", 30],
  ], bilties.map((bilty) => ({
    ...bilty,
    ...Object.fromEntries(biltyAmounts.map((key) => [key, number(bilty[key])])),
    challanNumber: String(challan.challanNumber),
    vehicleNumber: challan.vehicleNumber || bilty.vehicle?.vehicleNumber || "",
    biltyNumber: String(bilty.biltyNumber),
    pMarka: bilty.pMarka == null ? null : String(bilty.pMarka),
    consignorName: bilty.consignor?.customerName,
    consigneeName: bilty.consigneeName || bilty.consignee?.customerName,
    branchName: bilty.branch?.branchName,
  })), {
    challanNumber: "Totals",
    ...Object.fromEntries(["packageCount", ...biltyAmounts].map((key) => [key, number(sum(bilties, key))])),
  });

  const receiptAmounts = ["freight", "stationCharges", "unloadingCharges", "godownCharges",
    "refund", "totalAmount", "paidAmount"];
  worksheet(workbook, "Cash Receipts", [
    ["Challan Number", "challanNumber", 24, "@"], ["Receipt Number", "receiptNumber", 21, "@"],
    ["Bilty / GR Number", "biltyNumber", 22, "@"], ["Receipt Date", "receiptDate", 17, dateFormat],
    ["Consignee", "consigneeName", 30], ["Branch", "branchName", 23], ["Issued By", "issuedBy", 25],
    ["From", "fromLocation", 25], ["Packages", "packageCount", 13, "#,##0"],
    ["Freight", "freight", 15, moneyFormat], ["Station Charges", "stationCharges", 19, moneyFormat],
    ["Unloading Charges", "unloadingCharges", 21, moneyFormat],
    ["Godown Charges", "godownCharges", 19, moneyFormat], ["Refund", "refund", 15, moneyFormat],
    ["Receipt Total", "totalAmount", 17, moneyFormat], ["Paid Amount", "paidAmount", 17, moneyFormat],
    ["Remarks", "remarks", 30],
  ], receipts.map((receipt) => ({
    ...receipt,
    ...Object.fromEntries(receiptAmounts.map((key) => [key, number(receipt[key])])),
    challanNumber: String(challan.challanNumber),
    receiptNumber: String(receipt.receiptNumber),
    biltyNumber: String(receipt.bilty.biltyNumber),
    consigneeName: receipt.consigneeName || receipt.consignee?.customerName,
    branchName: receipt.branch?.branchName,
    issuedBy: receipt.createdBy?.fullName,
  })), {
    challanNumber: "Totals",
    ...Object.fromEntries(receiptAmounts.map((key) => [key, number(sum(receipts, key))])),
  });

  const vehicleNumber = challan.vehicleNumber || bilties.find((bilty) => bilty.vehicle?.vehicleNumber)?.vehicle.vehicleNumber;
  const filename = `${challan.challanNumber}_${vehicleNumber || "vehicle-unassigned"}`
    .replace(/[^a-zA-Z0-9._-]/g, "_") + ".xlsx";
  return { filename, buffer: await workbook.xlsx.writeBuffer() };
}
