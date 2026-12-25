import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowUp, ImagePlus, Pencil, Plus, Save, Trash2, X } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { normalizeWhatsAppUrl } from "@/lib/ad-contacts";
import type { Advertisement, AdStatus } from "@/lib/advertisements";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useToast } from "@/components/ui/use-toast";

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
type Draft = Pick<Advertisement, "title" | "description" | "image_url" | "link_url" | "whatsapp_url" | "status" | "display_order" | "starts_at" | "expires_at">;
const EMPTY: Draft = { title: "", description: "", image_url: "", link_url: "", whatsapp_url: "", status: "active", display_order: 0, starts_at: null, expires_at: null };

function localDateTime(value: string | null) {
  if (!value) return "";
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

function dateTimeValue(value: string) {
  return value ? new Date(value).toISOString() : null;
}

function isValidDestination(value: string) {
  if (!value) return true;
  if (value.startsWith("/") && !value.startsWith("//")) return true;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && Boolean(url.hostname) && !url.username && !url.password;
  } catch {
    return false;
  }
}

export function AdminAdvertisementManager({ userId }: { userId: string }) {
  const { toast } = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const [ads, setAds] = useState<Advertisement[]>([]);
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase.from("advertisements").select("*").order("display_order", { ascending: true }).order("created_at", { ascending: false });
    if (error) toast({ title: "Could not load advertisements", description: error.message, variant: "destructive" });
    else setAds((data || []) as Advertisement[]);
    setLoading(false);
  }, [toast]);

  useEffect(() => { void load(); }, [load]);

  const reset = () => { setEditingId(null); setDraft(EMPTY); };

  const edit = (ad: Advertisement) => {
    setEditingId(ad.id);
    setDraft({ title: ad.title, description: ad.description || "", image_url: ad.image_url || "", link_url: ad.link_url || "", whatsapp_url: ad.whatsapp_url || "", status: ad.status, display_order: ad.display_order || 0, starts_at: localDateTime(ad.starts_at), expires_at: localDateTime(ad.expires_at) });
  };

  const uploadImage = async (file?: File) => {
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > MAX_IMAGE_BYTES) {
      toast({ title: "Choose a JPG, PNG, or WebP image up to 5 MB", variant: "destructive" });
      return;
    }
    const extension = file.name.split(".").pop()?.toLowerCase().replace(/[^a-z0-9]/g, "") || "jpg";
    const path = `${userId}/dashboard-ad-${crypto.randomUUID()}.${extension}`;
    const { error } = await supabase.storage.from("advertisement-media").upload(path, file, { cacheControl: "3600", upsert: false });
    if (error) {
      toast({ title: "Image upload failed", description: error.message, variant: "destructive" });
      return;
    }
    const { data } = supabase.storage.from("advertisement-media").getPublicUrl(path);
    setDraft((current) => ({ ...current, image_url: data.publicUrl }));
  };

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!draft.title.trim()) return;
    const linkUrl = draft.link_url?.trim() || "";
    if (!isValidDestination(linkUrl)) {
      toast({ title: "Enter a valid https:// destination or internal path beginning with /", variant: "destructive" });
      return;
    }
    const whatsappInput = draft.whatsapp_url?.trim() || "";
    const whatsappUrl = normalizeWhatsAppUrl(whatsappInput);
    if (whatsappInput && (!whatsappUrl || !/^https:\/\/wa\.me\/\d{7,15}$/.test(whatsappUrl))) {
      toast({ title: "Enter a valid WhatsApp phone number with its country code", description: "For example: +234 803 123 4567", variant: "destructive" });
      return;
    }
    const start = dateTimeValue(draft.starts_at || "");
    const expiry = dateTimeValue(draft.expires_at || "");
    if (start && expiry && new Date(expiry) <= new Date(start)) {
      toast({ title: "Expiry must be after the start date", variant: "destructive" });
      return;
    }
    setSaving(true);
    const values = { title: draft.title.trim(), description: draft.description?.trim() || null, image_url: draft.image_url?.trim() || null, link_url: linkUrl || null, whatsapp_url: whatsappUrl, status: draft.status, display_order: Number(draft.display_order) || 0, starts_at: start, expires_at: expiry, updated_at: new Date().toISOString() };
    const query = editingId && editingId !== "new"
      ? supabase.from("advertisements").update(values).eq("id", editingId)
      : supabase.from("advertisements").insert({ ...values, user_id: userId, kind: "brand" });
    const { error } = await query;
    setSaving(false);
    if (error) {
      toast({ title: "Could not save advertisement", description: error.message, variant: "destructive" });
      return;
    }
    toast({ title: editingId && editingId !== "new" ? "Advertisement updated" : "Advertisement created" });
    reset();
    await load();
  };

  const toggleStatus = async (ad: Advertisement) => {
    const status: AdStatus = ad.status === "active" ? "paused" : "active";
    const { error } = await supabase.from("advertisements").update({ status, updated_at: new Date().toISOString() }).eq("id", ad.id);
    if (error) toast({ title: "Could not change advertisement status", description: error.message, variant: "destructive" });
    else await load();
  };

  const remove = async (ad: Advertisement) => {
    if (!window.confirm(`Delete “${ad.title}”?`)) return;
    const { error } = await supabase.from("advertisements").delete().eq("id", ad.id);
    if (error) toast({ title: "Could not delete advertisement", description: error.message, variant: "destructive" });
    else {
      if (editingId === ad.id) reset();
      await load();
    }
  };

  const move = async (ad: Advertisement, direction: -1 | 1) => {
    const ordered = [...ads];
    const from = ordered.findIndex((item) => item.id === ad.id);
    const to = from + direction;
    if (from < 0 || to < 0 || to >= ordered.length) return;
    const reordered = [...ordered];
    const [selected] = reordered.splice(from, 1);
    reordered.splice(to, 0, selected);
    const results = await Promise.all(reordered.map((item, order) => supabase.from("advertisements").update({ display_order: order, updated_at: new Date().toISOString() }).eq("id", item.id)));
    const error = results.find((result) => result.error)?.error;
    if (error) toast({ title: "Could not reorder advertisements", description: error.message, variant: "destructive" });
    else await load();
  };

  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-3">
        <div><CardTitle>Dashboard advertisements</CardTitle><CardDescription>Manage promotions shown in the dashboard carousel.</CardDescription></div>
        {!editingId && <Button size="sm" onClick={() => { setDraft({ ...EMPTY, display_order: ads.reduce((highest, ad) => Math.max(highest, ad.display_order), -1) + 1 }); setEditingId("new"); }}><Plus className="mr-1 size-4" /> Add ad</Button>}
      </CardHeader>
      <CardContent className="space-y-4">
        {editingId && <form onSubmit={save} className="space-y-3 rounded-xl border border-orange-500/20 bg-orange-500/[0.03] p-4">
          <h3 className="font-semibold">{editingId === "new" ? "New advertisement" : "Edit advertisement"}</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5 sm:col-span-2"><Label htmlFor="dashboard-ad-title">Headline</Label><Input id="dashboard-ad-title" value={draft.title} maxLength={120} required onChange={(event) => setDraft({ ...draft, title: event.target.value })} /></div>
            <div className="space-y-1.5 sm:col-span-2"><Label htmlFor="dashboard-ad-description">Short description</Label><Textarea id="dashboard-ad-description" value={draft.description || ""} maxLength={500} rows={3} onChange={(event) => setDraft({ ...draft, description: event.target.value })} /></div>
            <div className="space-y-1.5 sm:col-span-2"><Label>Image</Label><div className="flex flex-wrap gap-2"><Button type="button" variant="outline" onClick={() => fileRef.current?.click()}><ImagePlus className="mr-2 size-4" /> Upload image</Button><Input aria-label="Image URL" value={draft.image_url || ""} placeholder="Or paste an image URL" onChange={(event) => setDraft({ ...draft, image_url: event.target.value })} /></div><input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(event) => { void uploadImage(event.target.files?.[0]); event.currentTarget.value = ""; }} />{draft.image_url && <div className="mt-2 flex max-h-36 justify-center overflow-hidden rounded-lg bg-muted/20"><img src={draft.image_url} alt="Advertisement preview" className="max-h-36 max-w-full object-contain" /></div>}</div>
            <div className="space-y-1.5 sm:col-span-2"><Label htmlFor="dashboard-ad-link">Website or landing-page URL (optional)</Label><Input id="dashboard-ad-link" type="text" inputMode="url" placeholder="https://example.com or /pricing" value={draft.link_url || ""} onChange={(event) => setDraft({ ...draft, link_url: event.target.value })} /></div>
            <div className="space-y-1.5 sm:col-span-2"><Label htmlFor="dashboard-ad-whatsapp">Advertiser WhatsApp number (optional)</Label><Input id="dashboard-ad-whatsapp" type="tel" inputMode="tel" autoComplete="tel" placeholder="+234 803 123 4567" value={draft.whatsapp_url || ""} onChange={(event) => setDraft({ ...draft, whatsapp_url: event.target.value })} /><p className="text-xs text-muted-foreground">Include the country code; saved links are formatted as wa.me links.</p></div>
            <div className="space-y-1.5"><Label htmlFor="dashboard-ad-order">Display order</Label><Input id="dashboard-ad-order" type="number" step="1" value={draft.display_order} onChange={(event) => setDraft({ ...draft, display_order: Number(event.target.value) })} /></div>
            <div className="space-y-1.5"><Label>Status</Label><select className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={draft.status} onChange={(event) => setDraft({ ...draft, status: event.target.value as AdStatus })}><option value="active">Active</option><option value="paused">Paused</option><option value="draft">Draft</option></select></div>
            <div className="space-y-1.5"><Label htmlFor="dashboard-ad-start">Start date (optional)</Label><Input id="dashboard-ad-start" type="datetime-local" value={draft.starts_at || ""} onChange={(event) => setDraft({ ...draft, starts_at: event.target.value })} /></div>
            <div className="space-y-1.5"><Label htmlFor="dashboard-ad-expiry">Expiry date (optional)</Label><Input id="dashboard-ad-expiry" type="datetime-local" value={draft.expires_at || ""} onChange={(event) => setDraft({ ...draft, expires_at: event.target.value })} /></div>
          </div>
          <div className="flex flex-wrap gap-2"><Button type="submit" disabled={saving}><Save className="mr-2 size-4" />{saving ? "Saving…" : "Save ad"}</Button><Button type="button" variant="ghost" onClick={reset}><X className="mr-2 size-4" />Cancel</Button></div>
        </form>}
        {loading ? <p className="py-4 text-sm text-muted-foreground">Loading advertisements…</p> : ads.length === 0 ? <p className="rounded-lg border border-dashed p-5 text-center text-sm text-muted-foreground">No advertisements have been added.</p> : <div className="space-y-2">{ads.map((ad, index) => <div key={ad.id} className="flex flex-wrap items-center gap-3 rounded-xl border p-3">
          {ad.image_url ? <img src={ad.image_url} alt="" className="size-14 shrink-0 rounded-lg bg-muted/20 object-contain" /> : <div className="size-14 shrink-0 rounded-lg bg-orange-500/10" />}
          <div className="min-w-0 flex-1"><p className="truncate font-medium">{ad.title}</p><p className="text-xs text-muted-foreground">Order {ad.display_order} · {ad.starts_at ? `Starts ${new Date(ad.starts_at).toLocaleString()}` : "No start date"}{ad.expires_at ? ` · Expires ${new Date(ad.expires_at).toLocaleString()}` : ""}</p></div>
          <Badge variant={ad.status === "active" ? "default" : "secondary"}>{ad.status}</Badge>
          <div className="flex flex-wrap gap-1"><Button size="icon" variant="ghost" aria-label={`Move ${ad.title} up`} disabled={index === 0} onClick={() => void move(ad, -1)}><ArrowUp className="size-4" /></Button><Button size="icon" variant="ghost" aria-label={`Move ${ad.title} down`} disabled={index === ads.length - 1} onClick={() => void move(ad, 1)}><ArrowDown className="size-4" /></Button><Button size="icon" variant="ghost" aria-label={`Edit ${ad.title}`} onClick={() => edit(ad)}><Pencil className="size-4" /></Button><Button size="sm" variant="outline" onClick={() => void toggleStatus(ad)}>{ad.status === "active" ? "Pause" : "Activate"}</Button><Button size="icon" variant="ghost" aria-label={`Delete ${ad.title}`} className="text-destructive" onClick={() => void remove(ad)}><Trash2 className="size-4" /></Button></div>
        </div>)}</div>}
      </CardContent>
    </Card>
  );
}
