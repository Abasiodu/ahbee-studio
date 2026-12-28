import { defineHandler } from "nitro";
import { createError, readFormData } from "nitro/h3";
import { requireVerifiedWalletAdmin } from "../../../../utils/wallet-security";

const bucket = "wallet-withdrawal-receipts";
const maxBytes = 5 * 1024 * 1024;

function validImage(bytes: Buffer, type: string) {
  if (type === "image/png") return bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  if (type === "image/jpeg") return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  return type === "image/webp" && bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP";
}

export default defineHandler(async (event) => {
  const { db } = await requireVerifiedWalletAdmin(event);
  const form = await readFormData(event);
  const withdrawalId = form.get("withdrawalId");
  const receipt = form.get("receipt");
  if (typeof withdrawalId !== "string" || !/^[0-9a-f-]{36}$/i.test(withdrawalId) || !receipt || typeof receipt === "string" || typeof receipt.arrayBuffer !== "function") {
    throw createError({ statusCode: 400, statusMessage: "Choose a valid withdrawal and receipt image." });
  }
  if (receipt.size < 1 || receipt.size > maxBytes || !["image/png", "image/jpeg", "image/webp"].includes(receipt.type)) {
    throw createError({ statusCode: 400, statusMessage: "Receipt must be PNG, JPG or WEBP and no larger than 5 MB." });
  }
  const { data: withdrawal, error: lookupError } = await db.from("wallet_withdrawals").select("id,status").eq("id", withdrawalId).maybeSingle();
  if (lookupError) throw createError({ statusCode: 503, statusMessage: "Could not verify this withdrawal." });
  if (!withdrawal || withdrawal.status !== "approved") throw createError({ statusCode: 409, statusMessage: "A receipt can only be attached to an approved unpaid withdrawal." });
  const bytes = Buffer.from(await receipt.arrayBuffer());
  if (!validImage(bytes, receipt.type)) throw createError({ statusCode: 400, statusMessage: "The uploaded file does not match its image type." });
  const path = `${withdrawalId}/receipt`;
  const { error: uploadError } = await db.storage.from(bucket).upload(path, bytes, { contentType: receipt.type, upsert: true, cacheControl: "0" });
  if (uploadError) throw createError({ statusCode: 502, statusMessage: "The private receipt could not be stored." });
  return { receiptPath: path };
});
