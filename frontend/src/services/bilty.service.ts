import { isAxiosError } from "axios";
import api from "@/lib/axios";
import {
  Bilty,
  BiltyListResponse,
  BiltyResponse,
} from "@/types/bilty";

/**
 * Get All Bilties
 */
export const getBilties = async (
  page = 1,
  search = "",
  limit = 10,
  biltyType = "PAKKA"
): Promise<BiltyListResponse> => {
  const { data } = await api.get("/bilties", {
    params: {
      page,
      limit,
      search,
      biltyType,
    },
  });

  return data;
};

/**
 * Get Bilty By Id
 */
export const getBiltyById = async (
  id: number | string
): Promise<BiltyResponse> => {
  const { data } = await api.get(`/bilties/${id}`);

  return data;
};

/**
 * Create Bilty
 */
export const createBilty = async (
  payload: Partial<Bilty>
): Promise<BiltyResponse> => {
  const { data } = await api.post("/bilties", payload);

  return data;
};

/**
 * Update Bilty
 */
export const updateBilty = async (
  id: number | string,
  payload: Partial<Bilty>
): Promise<BiltyResponse> => {
  const { data } = await api.put(`/bilties/${id}`, payload);

  return data;
};

/**
 * Delete Bilty
 */
export const deleteBilty = async (
  id: number | string
) => {
  const { data } = await api.delete(`/bilties/${id}`);

  return data;
};

export type ChallanDeletionSummary = {
  id: number;
  challanNumber: string;
  vehicleNumber: string;
  biltyCount: number;
  receiptCount: number;
  totalReceiptAmount: string;
  totalPaidAmount: string;
  confirmation: string;
};

export async function getChallanDeletionSummary(challanId: number, signal?: AbortSignal) {
  const { data } = await api.get<{ data: ChallanDeletionSummary }>(
    `/bilties/challan/${challanId}/deletion-summary`, { signal }
  );
  return data.data;
}

export async function deleteBiltiesByChallan(challanId: number, confirmation: string) {
  const { data } = await api.delete<{ data: { deletedBilties: number; deletedCashReceipts: number } }>(
    `/bilties/challan/${challanId}`, { data: { confirmation } }
  );
  return data.data;
}

export async function downloadChallanBilties(challanId: number) {
  try {
    const { data, headers } = await api.get<Blob>(
      `/bilties/challan/${challanId}/export`, { responseType: "blob" }
    );
    const filename = /filename="([^"]+)"/i.exec(headers["content-disposition"] ?? "")?.[1]
      ?? `challan-${challanId}.xlsx`;
    const url = URL.createObjectURL(data);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch (error) {
    if (isAxiosError(error) && error.response?.data instanceof Blob) {
      const payload = await error.response.data.text();
      let message: string | undefined;
      try {
        message = JSON.parse(payload).message;
      } catch {
        // The server may return an HTML error instead of a JSON response.
      }
      if (message) throw new Error(message);
    }
    throw new Error("Could not export this challan.");
  }
}

export const markBiltyDelivered = async (id: number): Promise<BiltyResponse> => {
  const { data } = await api.patch(`/bilties/${id}/status`, { status: "DELIVERED" });
  return data;
};
