import { useState } from "react";
import { Banknote, Check, ChevronsUpDown, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

type Bank = { code: string; name: string };
type Recipient = { id: string; bank_code: string; bank_name: string; account_name: string; account_last4: string; created_at: string };
type WalletRequest = (path: string, body?: Record<string, unknown>, method?: string) => Promise<any>;

export function WalletBankAccountsPanel({ banks, recipients, busy, request, onSaved, onRemoved }: {
  banks: Bank[];
  recipients: Recipient[];
  busy: boolean;
  request: WalletRequest;
  onSaved: (recipient: Recipient) => void;
  onRemoved: (id: string) => void;
}) {
  const [bankCode, setBankCode] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [pin, setPin] = useState("");
  const [verifiedName, setVerifiedName] = useState("");
  const [nameConfirmed, setNameConfirmed] = useState(false);
  const [bankPickerOpen, setBankPickerOpen] = useState(false);
  const [error, setError] = useState("");
  const [working, setWorking] = useState(false);
  const selectedBank = banks.find((bank) => bank.code === bankCode);

  const clearVerification = () => {
    setVerifiedName("");
    setNameConfirmed(false);
  };

  const verifyAccount = async () => {
    setWorking(true);
    setError("");
    clearVerification();
    try {
      const result = await request("/api/wallet/banks/resolve", { accountNumber, bankCode, pin });
      setVerifiedName(result.accountName);
    } catch (verifyError) {
      setError(verifyError instanceof Error ? verifyError.message : "Paystack could not verify this account.");
    } finally {
      setWorking(false);
    }
  };

  const saveAccount = async () => {
    setWorking(true);
    setError("");
    try {
      const result = await request("/api/wallet/banks", { accountNumber, bankCode, confirmedAccountName: verifiedName, pin });
      onSaved(result.recipient);
      setAccountNumber("");
      setPin("");
      clearVerification();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Could not save this verified account.");
    } finally {
      setWorking(false);
    }
  };

  const removeAccount = async (id: string) => {
    setWorking(true);
    setError("");
    try {
      await request(`/api/wallet/banks/${id}`, { pin }, "DELETE");
      onRemoved(id);
      setPin("");
    } catch (removeError) {
      setError(removeError instanceof Error ? removeError.message : "Could not remove this account.");
    } finally {
      setWorking(false);
    }
  };

  return <Card className="rounded-2xl border-slate-200/80">
    <CardHeader><div><p className="text-[11px] font-bold uppercase tracking-[0.18em] text-orange-600">Verified destinations</p><h2 className="mt-1 text-xl font-bold tracking-tight text-slate-900">Bank accounts</h2><p className="mt-1 text-sm text-slate-600">Paystack verifies each account holder before it can be saved.</p></div></CardHeader>
    <CardContent className="space-y-4">
      {recipients.length > 0 && <div className="space-y-2">{recipients.map((recipient) => <div key={recipient.id} className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 p-3"><div className="flex min-w-0 items-center gap-3"><span className="grid size-10 shrink-0 place-items-center rounded-xl bg-sky-50 text-sky-700"><Banknote className="size-4" /></span><div className="min-w-0"><p className="truncate text-sm font-semibold">{recipient.account_name}</p><p className="text-xs text-slate-500">{recipient.bank_name} ···· {recipient.account_last4}</p></div></div><Button variant="ghost" size="icon" aria-label={`Remove ${recipient.bank_name} account ending ${recipient.account_last4}`} className="shrink-0 rounded-lg text-rose-600 hover:bg-rose-50" disabled={busy || working || pin.length !== 4} onClick={() => void removeAccount(recipient.id)}><Trash2 className="size-4" /></Button></div>)}</div>}
      <div className="space-y-3 rounded-xl bg-slate-50 p-4">
        <p className="text-sm font-semibold text-slate-900">Add Bank Account</p>
        <div className="space-y-2"><Label htmlFor="bank-choice">Bank</Label><Popover open={bankPickerOpen} onOpenChange={setBankPickerOpen}><PopoverTrigger asChild><Button id="bank-choice" type="button" variant="outline" role="combobox" aria-expanded={bankPickerOpen} className="h-10 w-full justify-between rounded-xl bg-white font-normal">{selectedBank?.name || "Search supported Nigerian banks"}<ChevronsUpDown className="ml-2 size-4 shrink-0 opacity-50" /></Button></PopoverTrigger><PopoverContent align="start" className="w-[var(--radix-popover-trigger-width)] p-0"><Command><CommandInput placeholder="Search banks…" /><CommandList><CommandEmpty>No supported bank found.</CommandEmpty><CommandGroup>{banks.map((bank) => <CommandItem key={bank.code} value={`${bank.name} ${bank.code}`} onSelect={() => { setBankCode(bank.code); clearVerification(); setBankPickerOpen(false); }}><Check className={`mr-2 size-4 ${bank.code === bankCode ? "opacity-100" : "opacity-0"}`} />{bank.name}</CommandItem>)}</CommandGroup></CommandList></Command></PopoverContent></Popover></div>
        <div className="space-y-2"><Label htmlFor="account-number">10-digit account number</Label><Input id="account-number" inputMode="numeric" autoComplete="off" maxLength={10} value={accountNumber} onChange={(event) => { setAccountNumber(event.target.value.replace(/\D/g, "").slice(0, 10)); clearVerification(); }} className="rounded-xl bg-white" /></div>
        {verifiedName && <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3"><p className="text-xs font-semibold uppercase tracking-wide text-emerald-800">Paystack-verified account holder</p><p className="mt-1 text-sm font-bold text-emerald-950">{verifiedName}</p><label className="mt-3 flex cursor-pointer items-start gap-2 text-xs text-emerald-900"><input type="checkbox" checked={nameConfirmed} onChange={(event) => setNameConfirmed(event.target.checked)} className="mt-0.5 accent-emerald-600" />I confirm this is the account holder I intend to pay.</label></div>}
        <div className="space-y-2"><Label htmlFor="bank-add-pin">Wallet PIN</Label><Input id="bank-add-pin" type="password" inputMode="numeric" autoComplete="one-time-code" maxLength={4} value={pin} onChange={(event) => setPin(event.target.value.replace(/\D/g, "").slice(0, 4))} placeholder="4-digit PIN" className="rounded-xl bg-white" /></div>
        {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
        {!verifiedName ? <Button className="w-full rounded-xl" variant="outline" disabled={busy || working || !bankCode || accountNumber.length !== 10 || pin.length !== 4} onClick={() => void verifyAccount()}>Verify account with Paystack</Button> : <Button className="w-full rounded-xl bg-orange-500 text-white hover:bg-orange-600" disabled={busy || working || !nameConfirmed || pin.length !== 4} onClick={() => void saveAccount()}>Confirm name &amp; save account</Button>}
      </div>
    </CardContent>
  </Card>;
}
