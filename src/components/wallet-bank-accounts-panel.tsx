import { useState } from "react";
import { Banknote, Check, ChevronsUpDown, LoaderCircle, Trash2 } from "lucide-react";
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

  return <Card className="min-w-0 rounded-2xl border-border bg-card text-card-foreground">
    <CardHeader><div><p className="text-[11px] font-bold uppercase tracking-[0.18em] text-primary">Verified destinations</p><h2 className="mt-1 text-xl font-bold tracking-tight text-foreground">Bank accounts</h2><p className="mt-1 text-sm text-muted-foreground">Paystack verifies each account holder before it can be saved.</p></div></CardHeader>
    <CardContent className="space-y-4">
      {recipients.length > 0 && <div className="space-y-2">{recipients.map((recipient) => <div key={recipient.id} className="flex min-w-0 items-center justify-between gap-3 rounded-xl border border-border bg-background p-3"><div className="flex min-w-0 items-center gap-3"><span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary"><Banknote className="size-4" /></span><div className="min-w-0"><p className="truncate text-sm font-semibold text-foreground">{recipient.account_name}</p><p className="text-xs text-muted-foreground">{recipient.bank_name} ···· {recipient.account_last4}</p></div></div><Button variant="ghost" size="icon" aria-label={`Remove ${recipient.bank_name} account ending ${recipient.account_last4}`} className="shrink-0 rounded-lg text-rose-600 hover:bg-rose-50 hover:text-rose-700 dark:text-rose-300 dark:hover:bg-rose-950/60 dark:hover:text-rose-200" disabled={busy || working || pin.length !== 4} onClick={() => void removeAccount(recipient.id)}><Trash2 className="size-4" /></Button></div>)}</div>}
      <div className="space-y-3 rounded-xl border border-border bg-muted p-3 text-foreground sm:p-4">
        <p className="text-sm font-semibold text-foreground">Add Bank Account</p>
        <div className="space-y-2"><Label htmlFor="bank-choice" className="text-foreground">Bank</Label><Popover open={bankPickerOpen} onOpenChange={setBankPickerOpen}><PopoverTrigger asChild><Button id="bank-choice" type="button" variant="outline" role="combobox" aria-expanded={bankPickerOpen} className="h-10 w-full justify-between rounded-xl border-input bg-background text-left text-foreground hover:bg-accent hover:text-accent-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"><span className="min-w-0 truncate">{selectedBank?.name || "Search supported Nigerian banks"}</span><ChevronsUpDown className="ml-2 size-4 shrink-0 opacity-70" /></Button></PopoverTrigger><PopoverContent align="start" className="w-[var(--radix-popover-trigger-width)] max-w-[calc(100vw-2rem)] overflow-hidden rounded-xl border-border bg-popover p-0 text-popover-foreground shadow-xl"><Command className="bg-popover text-popover-foreground"><CommandInput placeholder="Search banks…" className="text-foreground placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring" /><CommandList><CommandEmpty className="text-muted-foreground">No supported bank found.</CommandEmpty><CommandGroup className="text-foreground">{banks.map((bank) => <CommandItem key={bank.code} value={`${bank.name} ${bank.code}`} className="rounded-lg text-foreground data-[selected=true]:bg-accent data-[selected=true]:text-accent-foreground" onSelect={() => { setBankCode(bank.code); clearVerification(); setBankPickerOpen(false); }}><Check className={`mr-2 size-4 shrink-0 ${bank.code === bankCode ? "opacity-100" : "opacity-0"}`} />{bank.name}</CommandItem>)}</CommandGroup></CommandList></Command></PopoverContent></Popover></div>
        <div className="space-y-2"><Label htmlFor="account-number" className="text-foreground">10-digit account number</Label><Input id="account-number" inputMode="numeric" autoComplete="off" maxLength={10} value={accountNumber} onChange={(event) => { setAccountNumber(event.target.value.replace(/\D/g, "").slice(0, 10)); clearVerification(); }} className="w-full rounded-xl border-input bg-background text-foreground placeholder:text-muted-foreground focus-visible:ring-ring autofill:shadow-[inset_0_0_0_1000px_hsl(var(--background))] autofill:[-webkit-text-fill-color:hsl(var(--foreground))]" /></div>
        {verifiedName && <div className="rounded-xl border border-primary/30 bg-primary/10 p-3"><p className="text-xs font-semibold uppercase tracking-wide text-primary">Paystack-verified account holder</p><p className="mt-1 break-words text-sm font-bold text-foreground">{verifiedName}</p><label className="mt-3 flex cursor-pointer items-start gap-2 text-xs leading-5 text-foreground"><input type="checkbox" checked={nameConfirmed} onChange={(event) => setNameConfirmed(event.target.checked)} className="mt-0.5 size-4 shrink-0 accent-orange-500" />I confirm this is the account holder I intend to pay.</label></div>}
        <div className="space-y-2"><Label htmlFor="bank-add-pin" className="text-foreground">Wallet PIN</Label><Input id="bank-add-pin" type="password" inputMode="numeric" autoComplete="one-time-code" maxLength={4} value={pin} onChange={(event) => setPin(event.target.value.replace(/\D/g, "").slice(0, 4))} placeholder="4-digit PIN" className="w-full rounded-xl border-input bg-background text-foreground placeholder:text-muted-foreground focus-visible:ring-ring autofill:shadow-[inset_0_0_0_1000px_hsl(var(--background))] autofill:[-webkit-text-fill-color:hsl(var(--foreground))]" /></div>
        {error && <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}
        {!verifiedName ? <Button className="w-full rounded-xl border-input bg-background text-foreground hover:bg-accent hover:text-accent-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2" variant="outline" disabled={busy || working || !bankCode || accountNumber.length !== 10 || pin.length !== 4} onClick={() => void verifyAccount()}>{working ? <><LoaderCircle className="mr-2 size-4 animate-spin" />Checking account…</> : "Verify account with Paystack"}</Button> : <Button className="w-full rounded-xl bg-orange-500 text-[#17243b] hover:bg-orange-400 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2" disabled={busy || working || !nameConfirmed || pin.length !== 4} onClick={() => void saveAccount()}>{working ? <><LoaderCircle className="mr-2 size-4 animate-spin" />Saving account…</> : "Confirm name & save account"}</Button>}
      </div>
    </CardContent>
  </Card>;
}
