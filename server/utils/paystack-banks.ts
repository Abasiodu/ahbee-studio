import { createError } from "nitro/h3";
import { paystackFetch } from "./paystack";

export async function listNigerianBanks() {
  const banks: any[] = [];
  for (let page = 1; page <= 25; page++) {
    const response = await paystackFetch(`/bank?country=nigeria&currency=NGN&perPage=100&page=${page}`);
    const current = Array.isArray(response.data) ? response.data : [];
    banks.push(...current);
    const meta = response.meta;
    if (!current.length || !meta || page * Number(meta.perPage || 100) >= Number(meta.total || 0)) break;
  }
  return banks.filter((bank) => bank.active === true && typeof bank.code === "string" && typeof bank.name === "string");
}

export async function resolveNigerianAccount(accountNumber: string, bankCode: string) {
  const banks = await listNigerianBanks();
  const bank = banks.find((item) => String(item.code) === bankCode);
  if (!bank) throw createError({ statusCode: 422, statusMessage: "That bank is not currently supported by Paystack for Nigerian payouts." });
  const response = await paystackFetch(`/bank/resolve?account_number=${encodeURIComponent(accountNumber)}&bank_code=${encodeURIComponent(bankCode)}`);
  const accountName = typeof response.data?.account_name === "string" ? response.data.account_name.trim() : "";
  const resolvedNumber = String(response.data?.account_number || "");
  if (!accountName || resolvedNumber !== accountNumber) throw createError({ statusCode: 422, statusMessage: "Paystack could not verify that account number and bank combination." });
  return { bank: { code: String(bank.code), name: String(bank.name) }, accountName };
}
