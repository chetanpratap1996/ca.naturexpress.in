import { createClient } from "@supabase/supabase-js";

const BUCKET = "client-documents";

function getServiceStorageClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) return null;
  return createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export function isSupabaseStorageConfigured(): boolean {
  return Boolean(
    (process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL) &&
      process.env.SUPABASE_SERVICE_ROLE_KEY
  );
}

export async function uploadToClientDocumentsBucket(
  storagePath: string,
  buffer: Buffer,
  contentType = "application/pdf"
): Promise<boolean> {
  const client = getServiceStorageClient();
  if (!client) return false;
  try {
    const { error } = await client.storage.from(BUCKET).upload(storagePath, buffer, {
      contentType,
      upsert: true,
    });
    if (error) {
      console.warn("[SUPABASE_STORAGE_UPLOAD_ERR]", error.message);
      return false;
    }
    return true;
  } catch (err: any) {
    console.warn("[SUPABASE_STORAGE_UPLOAD_ERR]", err?.message || err);
    return false;
  }
}

export async function downloadFromClientDocumentsBucket(
  storagePath: string
): Promise<Buffer | null> {
  const client = getServiceStorageClient();
  if (!client) return null;
  try {
    const { data, error } = await client.storage.from(BUCKET).download(storagePath);
    if (error || !data) return null;
    const ab = await data.arrayBuffer();
    return Buffer.from(ab);
  } catch {
    return null;
  }
}
