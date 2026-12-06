"use client";

import { useEffect, useState } from "react";
import { isAxiosError } from "axios";
import { Dialog, DialogActions, DialogContent, DialogTitle } from "@mui/material";
import { Download, Trash2 } from "lucide-react";
import toast from "react-hot-toast";
import {
  deleteBiltiesByChallan,
  getChallanDeletionSummary,
  type ChallanDeletionSummary,
} from "@/services/bilty.service";

interface Props {
  challanId: number;
  exporting: boolean;
  onExport: () => void;
  onClose: () => void;
  onDeleted: () => void;
}

const currency = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" });

function message(error: unknown, fallback: string) {
  return isAxiosError(error) ? error.response?.data?.message || fallback : fallback;
}

export default function ChallanDeleteModal({ challanId, exporting, onExport, onClose, onDeleted }: Props) {
  const [summary, setSummary] = useState<ChallanDeletionSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [deleting, setDeleting] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const request = new AbortController();
    getChallanDeletionSummary(challanId, request.signal)
      .then(setSummary)
      .catch((failure) => {
        if (!request.signal.aborted) setError(message(failure, "Could not load challan details."));
      })
      .finally(() => {
        if (!request.signal.aborted) setLoading(false);
      });
    return () => request.abort();
  }, [challanId, revision]);

  async function confirmDeletion() {
    if (!summary || !confirmed || deleting || exporting) return;
    setDeleting(true);
    try {
      const result = await deleteBiltiesByChallan(challanId, summary.confirmation);
      toast.success(`Deleted ${result.deletedBilties} bilties and ${result.deletedCashReceipts} cash receipts.`);
      onDeleted();
    } catch (failure) {
      const details = message(failure, "Could not delete this challan.");
      toast.error(details);
      setConfirmed(false);
      if (isAxiosError(failure) && failure.response?.status === 409) {
        setSummary(null);
        setError("");
        setLoading(true);
        setRevision((value) => value + 1);
      }
    } finally {
      setDeleting(false);
    }
  }

  return (
    <Dialog open fullWidth maxWidth="sm" aria-labelledby="challan-delete-title"
      onClose={deleting ? undefined : onClose}>
      <DialogTitle id="challan-delete-title">Permanently delete challan</DialogTitle>
      <DialogContent dividers>
        {loading && <p role="status">Loading challan details…</p>}
        {error && <p role="alert" className="text-red-700">{error}</p>}
        {summary && (
          <div className="space-y-4 text-sm">
            <dl className="grid grid-cols-[1fr_auto] gap-2">
              <dt>Challan number</dt><dd className="font-semibold">{summary.challanNumber}</dd>
              <dt>Total bilties</dt><dd>{summary.biltyCount}</dd>
              <dt>Linked cash receipts</dt><dd>{summary.receiptCount}</dd>
              <dt>Total receipt amount</dt><dd>{currency.format(Number(summary.totalReceiptAmount))}</dd>
              <dt>Total paid amount</dt><dd>{currency.format(Number(summary.totalPaidAmount))}</dd>
            </dl>
            <p className="rounded-lg bg-red-50 p-3 text-red-900">
              This permanently deletes the challan, its bilties, linked cash receipts and OCR records.
              Ledger totals will reflect the removal of those records. Export a copy before confirming.
            </p>
            <label className="flex items-start gap-2">
              <input type="checkbox" className="mt-0.5" checked={confirmed} disabled={deleting}
                onChange={(event) => setConfirmed(event.target.checked)} />
              I confirm permanent deletion of this challan and its linked records.
            </label>
          </div>
        )}
      </DialogContent>
      <DialogActions className="flex-wrap gap-2">
        <button type="button" onClick={onClose} disabled={deleting}
          className="rounded-lg border px-3 py-2 text-sm disabled:opacity-50">Cancel</button>
        <button type="button" onClick={onExport} disabled={exporting || deleting}
          className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-2 text-sm text-white disabled:opacity-50">
          <Download size={16} /> {exporting ? "Exporting…" : "Export Before Delete"}
        </button>
        <button type="button" onClick={confirmDeletion} disabled={!summary || !confirmed || deleting || exporting}
          className="inline-flex items-center gap-1 rounded-lg bg-red-700 px-3 py-2 text-sm text-white disabled:opacity-50">
          <Trash2 size={16} /> {deleting ? "Deleting…" : "Delete Permanently"}
        </button>
      </DialogActions>
    </Dialog>
  );
}
