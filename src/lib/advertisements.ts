import { supabase } from "@/lib/supabase";
import type { AdItem } from "@/components/ad-card";
import type { AdContacts } from "@/lib/ad-contacts";

export type AdKind = "product" | "service" | "brand" | "business" | "event" | "offer";
export type AdStatus = "active" | "paused" | "draft";

export interface Advertisement extends AdItem {
  media_url?: string | null;
  media_type?: "image" | "video";
  user_id: string;
  status: AdStatus;
  created_at: string;
  updated_at: string;
}

export const AD_KINDS: Array<{ value: AdKind; label: string }> = [
  { value: "product", label: "Product" },
  { value: "service", label: "Service" },
  { value: "brand", label: "Brand" },
  { value: "business", label: "Business" },
  { value: "event", label: "Event" },
  { value: "offer", label: "Offer" },
];

export async function listMyAds(userId: string): Promise<Advertisement[]> {
  const { data, error } = await supabase
    .from("advertisements")
    .select("*")
    .eq("user_id", userId)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data || []) as Advertisement[];
}

export async function listActiveAds(limit = 12): Promise<AdItem[]> {
  const { data, error } = await supabase
    .from("advertisements")
    .select(
      "id, title, kind, description, image_url, media_url, media_type, link_url, price_label, category, whatsapp_url, instagram_url, facebook_url, tiktok_url, x_url, email, phone"
    )
    .eq("status", "active")
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data || []) as AdItem[];
}

export async function createAd(input: {
  userId: string;
  title: string;
  kind: AdKind;
  description?: string | null;
  imageUrl?: string | null;
  mediaUrl?: string | null;
  mediaType?: "image" | "video";
  linkUrl?: string | null;
  priceLabel?: string | null;
  category?: string | null;
  status: AdStatus;
  contacts?: AdContacts;
}): Promise<Advertisement> {
  const { data, error } = await supabase
    .from("advertisements")
    .insert({
      user_id: input.userId,
      title: input.title.trim(),
      kind: input.kind,
      description: input.description?.trim() || null,
      image_url: input.imageUrl?.trim() || null,
      media_url: input.mediaUrl?.trim() || null,
      media_type: input.mediaType || "image",
      link_url: input.linkUrl?.trim() || null,
      price_label: input.priceLabel?.trim() || null,
      category: input.category?.trim() || null,
      status: input.status,
      whatsapp_url: input.contacts?.whatsapp_url || null,
      instagram_url: input.contacts?.instagram_url || null,
      facebook_url: input.contacts?.facebook_url || null,
      tiktok_url: input.contacts?.tiktok_url || null,
      x_url: input.contacts?.x_url || null,
      email: input.contacts?.email || null,
      phone: input.contacts?.phone || null,
    })
    .select()
    .single();
  if (error) throw error;
  return data as Advertisement;
}

export async function updateAdStatus(id: string, status: AdStatus): Promise<void> {
  const { error } = await supabase
    .from("advertisements")
    .update({ status, updated_at: new Date().toISOString() })
    .eq("id", id);
  if (error) throw error;
}

export async function deleteAd(id: string): Promise<void> {
  const { error } = await supabase.from("advertisements").delete().eq("id", id);
  if (error) throw error;
}
