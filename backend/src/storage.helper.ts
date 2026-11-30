import { Storage, login } from "@swiftbaseio/admin-sdk";

export async function getStorage(): Promise<Storage> {
  const bucket = process.env.SWIFTBASE_STORAGE_BUCKET || "swiftbase-cms-storage";

  // Ensure service credentials are authenticated if configured
  const serviceId = (process.env.SWIFTBASE_SERVICE_ID || "").trim();
  const serviceKey = (process.env.SWIFTBASE_SERVICE_KEY || "").trim();
  if (serviceId && serviceKey) {
    try {
      await login(serviceId, serviceKey);
    } catch (err: any) {
      console.error("[Storage] Service login attempt failed:", err?.message || err);
    }
  }

  const endpoint = `${(process.env.SWIFTBASE_BASE_URL || process.env.SWIFTBASE_URL || process.env.SWIFTBASE_API_URL || "https://api.swiftbase.io").replace(/\/$/, "")}/storage`;
  return new Storage({ bucket, endpoint });
}
