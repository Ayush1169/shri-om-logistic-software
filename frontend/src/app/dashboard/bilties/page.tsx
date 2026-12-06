"use client";

import { useCallback, useEffect, useState } from "react";
import toast from "react-hot-toast";
import { isAxiosError } from "axios";

import BiltyTable from "@/components/bilty/BiltyTable";
import BiltyToolbar from "@/components/bilty/BiltyToolbar";
import ChallanUploadModal from "@/components/bilty/ChallanUploadModal";
import ChallanDeleteModal from "@/components/bilty/ChallanDeleteModal";
import ChallanPreviewModal from "@/components/bilty/ChallanPreviewModal";

import {
  deleteBilty,
  downloadChallanBilties,
  getBilties,
  markBiltyDelivered,
} from "@/services/bilty.service";

import { BiltyGroup } from "@/types/bilty";

export default function BiltyPage() {
  const [groups, setGroups] =
  useState<BiltyGroup[]>([]);
  const [biltyType, setBiltyType] =
  useState<"PAKKA" | "KACHHA">("PAKKA");
  const [loading, setLoading] = useState(true);
  const [showChallanUploadModal, setShowChallanUploadModal] = useState(false);
  const [previewChallanId, setPreviewChallanId] =
  useState<number | null>(null);

  const [search, setSearch] = useState("");

  const [page, setPage] = useState(1);

  const [totalPages, setTotalPages] =
    useState(1);

  /**
   * Load Data
   */
  const loadBilties = useCallback(async () => {
    try {
      setLoading(true);

      const res = await getBilties(
  page,
  search,
  10,
  biltyType
);

      console.log("BILTY API RESPONSE:", res);

      setGroups(res.groups);
      setTotalPages(res.totalPages);
    } catch (err) {
      console.error(err);

      toast.error(
        "Failed to load bilties"
      );
    } finally {
      setLoading(false);
    }
  }, [page, search, biltyType]);

  const [deliveringId, setDeliveringId] = useState<number | null>(null);

  const handleMarkDelivered = async (id: number, biltyNumber: string) => {
    if (deliveringId !== null || !window.confirm(`Mark bilty ${biltyNumber} as delivered?`)) return;

    setDeliveringId(id);
    try {
      await markBiltyDelivered(id);
      toast.success("Bilty marked as delivered");
      await loadBilties();
    } catch (error) {
      toast.error(isAxiosError(error)
        ? error.response?.data?.message || "Could not mark bilty as delivered"
        : "Could not mark bilty as delivered");
    } finally {
      setDeliveringId(null);
    }
  };

  /**
   * Initial Load
   */
  useEffect(() => {
    loadBilties();
  }, [loadBilties]);

  /**
   * Search
   */
  useEffect(() => {
    const timer = setTimeout(() => {
      setPage(1);
      loadBilties();
    }, 400);

    return () =>
      clearTimeout(timer);
  }, [search]);

  /**
   * Delete
   */
  const handleDelete = async (
    id: number
  ) => {
    const ok = window.confirm(
      "Are you sure you want to delete this Bilty?"
    );

    if (!ok) return;

    try {
      await deleteBilty(id);

      toast.success(
        "Bilty deleted successfully"
      );

      loadBilties();
    } catch (err) {
      console.error(err);

      toast.error(
        "Failed to delete Bilty"
      );
    }
  };

  const [deleteChallanId, setDeleteChallanId] = useState<number | null>(null);
  const [exportingId, setExportingId] = useState<number | null>(null);

  const handleGroupExport = async (challanId: number) => {
    if (exportingId !== null) return;
    setExportingId(challanId);
    try {
      await downloadChallanBilties(challanId);
      toast.success("Challan exported");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not export this challan.");
    } finally {
      setExportingId(null);
    }
  };

  const handleChallanDeleted = () => {
    setDeleteChallanId(null);
    if (groups.length === 1 && page > 1) {
      setPage(page - 1);
    } else {
      void loadBilties();
    }
  };

   return (
  <div className="space-y-6">

    {/* PAKKA / KACHHA */}
    <div className="flex w-fit gap-2 rounded-lg border bg-white p-2">
      <button
        type="button"
        onClick={() => {
          setBiltyType("PAKKA");
          setPage(1);
        }}
        className={`rounded-md px-5 py-2 text-sm font-semibold ${
          biltyType === "PAKKA"
            ? "bg-blue-600 text-white"
            : "text-gray-600 hover:bg-gray-100"
        }`}
      >
        Part1
      </button>

      <button
        type="button"
        onClick={() => {
          setBiltyType("KACHHA");
          setPage(1);
        }}
        className={`rounded-md px-5 py-2 text-sm font-semibold ${
          biltyType === "KACHHA"
            ? "bg-blue-600 text-white"
            : "text-gray-600 hover:bg-gray-100"
        }`}
      >
        part2
      </button>
    </div>

    {/* Toolbar */}
    <BiltyToolbar
      search={search}
      setSearch={setSearch}
      onUploadChallan={() =>
        setShowChallanUploadModal(true)
      }
    />

    {/* baaki tera code */}

   {showChallanUploadModal && (
  <ChallanUploadModal
    biltyType={biltyType}
    onClose={() =>
      setShowChallanUploadModal(false)
    }
    onSuccess={(challanId) => {
      console.log(
        "Uploaded Challan ID:",
        challanId
      );

      // Upload modal close
      setShowChallanUploadModal(false);

      // Preview modal open
      setPreviewChallanId(challanId);
    }}
  />
)}

{previewChallanId !== null && (
  <ChallanPreviewModal
    challanId={previewChallanId}
    onClose={() =>
      setPreviewChallanId(null)
    }
    onSuccess={() => {
      // Preview modal close
      setPreviewChallanId(null);

      // Actual bilties import hone ke baad table refresh
      loadBilties();
    }}
  />
)}

      {/* Table */}
      <BiltyTable
  groups={groups}
  loading={loading}
  onDelete={handleDelete}
  onGroupDelete={setDeleteChallanId}
  onGroupExport={handleGroupExport}
  exportingId={exportingId}
  onMarkDelivered={handleMarkDelivered}
  deliveryPending={deliveringId !== null}
/>

      {deleteChallanId !== null && (
        <ChallanDeleteModal
          key={deleteChallanId}
          challanId={deleteChallanId}
          exporting={exportingId !== null}
          onExport={() => handleGroupExport(deleteChallanId)}
          onClose={() => setDeleteChallanId(null)}
          onDeleted={handleChallanDeleted}
        />
      )}

      {/* Pagination */}
      {!loading && totalPages > 1 && (
        <div className="flex items-center justify-between rounded-lg border bg-white px-6 py-4">

          <button
            disabled={page === 1}
            onClick={() =>
              setPage((prev) => prev - 1)
            }
            className="rounded-lg border px-4 py-2 text-sm font-medium transition hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Previous
          </button>

          <div className="flex items-center gap-2">

            {Array.from(
              { length: totalPages },
              (_, i) => i + 1
            ).map((pageNo) => (
              <button
                key={pageNo}
                onClick={() =>
                  setPage(pageNo)
                }
                className={`h-10 w-10 rounded-lg border text-sm font-medium transition ${
                  page === pageNo
                    ? "bg-blue-600 text-white border-blue-600"
                    : "hover:bg-gray-100"
                }`}
              >
                {pageNo}
              </button>
            ))}

          </div>

          <button
            disabled={page === totalPages}
            onClick={() =>
              setPage((prev) => prev + 1)
            }
            className="rounded-lg border px-4 py-2 text-sm font-medium transition hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Next
          </button>

        </div>
      )}
            {/* Page Info */}
      {!loading && (
        <div className="text-center text-sm text-gray-500">
          Showing page{" "}
          <span className="font-semibold">
            {page}
          </span>{" "}
          of{" "}
          <span className="font-semibold">
            {totalPages}
          </span>
        </div>
      )}

    </div>
  );
}