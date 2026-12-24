"use client";

import { useState, useEffect, useRef } from "react";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/lib/supabase";
import {
  listMyAds,
  listActiveAds,
  createAd,
  updateAdStatus,
  deleteAd,
  AD_KINDS,
  type AdKind,
  type AdStatus,
  type Advertisement,
} from "@/lib/advertisements";
import { AdCard, type AdItem } from "@/components/ad-card";
import { normalizeAdContacts } from "@/lib/ad-contacts";
import {
  WhatsAppIcon,
  InstagramIcon,
  FacebookIcon,
  TikTokIcon,
  XIcon,
} from "@/components/brand-icons";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Megaphone,
  Upload,
  Loader2,
  AlertTriangle,
  CheckCircle2,
  Trash2,
  Pause,
  Play,
  ImagePlus,
  Mail,
  Phone,
} from "lucide-react";

const MAX_IMAGE_BYTES = 3 * 1024 * 1024;
const MAX_VIDEO_BYTES = 30 * 1024 * 1024;
const MAX_VIDEO_SECONDS = 60;

const sampleParagraphs = [
  "Sponsored cards appear where they fit the experience.",
  "Promotions are clearly labelled and can be dismissed.",
];

export default function BrandSpotlightPage() {
  const { user } = useAuth();
  const fileRef = useRef<HTMLInputElement>(null);

  const [myAds, setMyAds] = useState<Advertisement[]>([]);
  const [activeAds, setActiveAds] = useState<AdItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [mediaType, setMediaType] = useState<"image" | "video">("image");

  const [title, setTitle] = useState("");
  const [kind, setKind] = useState<AdKind>("product");
  const [description, setDescription] = useState("");
  const [imageUrl, setImageUrl] = useState("");
  const [linkUrl, setLinkUrl] = useState("");
  const [priceLabel, setPriceLabel] = useState("");
  const [category, setCategory] = useState("");
  const [status, setStatus] = useState<AdStatus>("active");

  // Contact details viewers can tap to message or follow the seller.
  const [whatsapp, setWhatsapp] = useState("");
  const [instagram, setInstagram] = useState("");
  const [facebook, setFacebook] = useState("");
  const [tiktok, setTiktok] = useState("");
  const [xHandle, setXHandle] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");

  const load = async () => {
    if (!user) return;
    setLoading(true);
    setError(null);
    try {
      const [mine, active] = await Promise.all([listMyAds(user.id), listActiveAds(12)]);
      setMyAds(mine);
      setActiveAds(active);
    } catch (err: any) {
      setError(err?.message || "Could not load advertisements.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (user) void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  const handleImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !user) return;
    const type = file.type.startsWith("video/") ? "video" : "image";
    const allowed = type === "video" ? ["video/mp4", "video/webm", "video/quicktime"] : ["image/jpeg", "image/png", "image/webp"];
    if (!allowed.includes(file.type)) { setError("Use JPG, PNG or WebP images, or MP4, WebM or MOV videos."); return; }
    if (file.size > (type === "video" ? MAX_VIDEO_BYTES : MAX_IMAGE_BYTES)) { setError(type === "video" ? "Video must be 30 MB or smaller." : "Image must be 3 MB or smaller."); return; }
    if (type === "video") {
      const objectUrl = URL.createObjectURL(file);
      const durationValid = await new Promise<boolean>((resolve) => {
        const video = document.createElement("video");
        video.preload = "metadata";
        video.onloadedmetadata = () => { resolve(Number.isFinite(video.duration) && video.duration <= MAX_VIDEO_SECONDS); URL.revokeObjectURL(objectUrl); };
        video.onerror = () => { resolve(false); URL.revokeObjectURL(objectUrl); };
        video.src = objectUrl;
      });
      if (!durationValid) { setError("Video must be playable and no longer than 60 seconds."); return; }
    }
    setUploadingImage(true);
    setError(null);
    try {
      const ext = file.name.split(".").pop()?.toLowerCase().replace(/[^a-z0-9]/g, "") || (type === "video" ? "mp4" : "jpg");
      const path = `${user.id}/ad-${Date.now()}.${ext}`;
      const { error: uploadError } = await supabase.storage.from("advertisement-media").upload(path, file, { upsert: false, cacheControl: "3600" });
            if (uploadError) throw uploadError;
            const { data } = supabase.storage.from("advertisement-media").getPublicUrl(path);
      setImageUrl(data.publicUrl);
      setMediaType(type);
      setNotice(`${type === "video" ? "Video" : "Image"} uploaded.`);
    } catch (err: any) {
      setError(err?.message || "Could not upload this media.");
    } finally { setUploadingImage(false); }
  };

  const handleCreate = async () => {
    if (!user || !title.trim()) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await createAd({
        userId: user.id,
        title,
        kind,
        description: description || null,
        imageUrl: mediaType === "image" ? imageUrl || null : null,
        mediaUrl: imageUrl || null,
        mediaType,
        linkUrl: linkUrl || null,
        priceLabel: priceLabel || null,
        category: category || null,
        status,
        contacts: normalizeAdContacts({
          whatsapp,
          instagram,
          facebook,
          tiktok,
          x: xHandle,
          email,
          phone,
        }),
      });
      setTitle("");
      setDescription("");
      setImageUrl("");
      setLinkUrl("");
      setPriceLabel("");
      setCategory("");
      setWhatsapp("");
      setInstagram("");
      setFacebook("");
      setTiktok("");
      setXHandle("");
      setEmail("");
      setPhone("");
      setNotice(
        status === "active"
          ? "Your ad is live. It can now appear as a sponsored card between text."
          : "Saved as a draft. Make it active when you are ready."
      );
      await load();
    } catch (err: any) {
      setError(err?.message || "Could not save your ad. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  const toggleStatus = async (ad: Advertisement) => {
    const next: AdStatus = ad.status === "active" ? "paused" : "active";
    try {
      await updateAdStatus(ad.id, next);
      await load();
    } catch (err: any) {
      setError(err?.message || "Could not update the ad.");
    }
  };

  const removeAd = async (ad: Advertisement) => {
    if (!window.confirm(`Delete "${ad.title}"? This cannot be undone.`)) return;
    try {
      await deleteAd(ad.id);
      await load();
    } catch (err: any) {
      setError(err?.message || "Could not delete the ad.");
    }
  };

  const previewContacts = normalizeAdContacts({
    whatsapp,
    instagram,
    facebook,
    tiktok,
    x: xHandle,
    email,
    phone,
  });

  const previewAd: AdItem = {
    id: "preview",
    title: title.trim() || "Your product or service name",
    kind,
    description: description.trim() || "A short, honest line about what you offer and who it helps.",
    image_url: mediaType === "image" ? imageUrl || null : null,
    media_url: imageUrl || null,
    media_type: mediaType,
    link_url: linkUrl || null,
    price_label: priceLabel || null,
    category: category || null,
    ...previewContacts,
  };

  const feedAds = activeAds.length > 0 ? activeAds : [previewAd];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold">
          <Megaphone className="h-6 w-6 text-orange-500" /> Ahbee Advertising
        </h1>
        <p className="text-muted-foreground">Create and manage your sponsored listings.</p>
      </div>

      {error && (
        <div className="flex items-start gap-3 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
          <p className="text-destructive">{error}</p>
        </div>
      )}
      {notice && (
        <div className="flex items-start gap-3 rounded-lg border border-green-500/40 bg-green-500/10 p-3 text-sm">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-green-600" />
          <p>{notice}</p>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-5">
          <Card>
            <CardHeader>
              <CardTitle>Upload something to promote</CardTitle>
              <CardDescription>
                Keep it honest and specific. One clear offer works better than a long pitch.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="ad-title">Title</Label>
                <Input id="ad-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Handmade leather tote bags" />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-2">
                  <Label>Type</Label>
                  <Select value={kind} onValueChange={(v) => setKind(v as AdKind)}>
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="Choose a type" />
                    </SelectTrigger>
                    <SelectContent>
                      {AD_KINDS.map((k) => (
                        <SelectItem key={k.value} value={k.value}>{k.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label>Category (optional)</Label>
                  <Input value={category} onChange={(e) => setCategory(e.target.value)} placeholder="e.g. Fashion" />
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="ad-desc">Short description</Label>
                <Textarea id="ad-desc" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="What is it, who is it for, and why should someone care?" className="min-h-[84px]" />
              </div>

              <div className="space-y-2">
                <Label>Image or video</Label>
                <div className="flex gap-2">
                  <Button type="button" variant="outline" onClick={() => fileRef.current?.click()} disabled={uploadingImage} className="shrink-0">
                    {uploadingImage ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <ImagePlus className="mr-2 h-4 w-4" />}
                    Upload media
                  </Button>
                  <Input value={imageUrl} onChange={(e) => setImageUrl(e.target.value)} placeholder="...or paste a media link" />
                </div>
                <p className="text-xs text-muted-foreground">JPG, PNG, WebP up to 3 MB; MP4, WebM, MOV up to 30 MB and 60 seconds.</p>
                <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,video/mp4,video/webm,video/quicktime" className="hidden" onChange={handleImage} />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-2">
                  <Label htmlFor="ad-link">Link (optional)</Label>
                  <Input id="ad-link" value={linkUrl} onChange={(e) => setLinkUrl(e.target.value)} placeholder="https://yourbusiness.com" />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="ad-price">Price label (optional)</Label>
                  <Input id="ad-price" value={priceLabel} onChange={(e) => setPriceLabel(e.target.value)} placeholder="e.g. From ₦25,000" />
                </div>
              </div>

              <div className="space-y-3 rounded-xl border border-border bg-muted/30 p-3">
                <div>
                  <p className="text-sm font-semibold">How people can reach you (optional)</p>
                  <p className="text-xs text-muted-foreground">
                    Add any of these and viewers will see tappable buttons on your ad to message
                    or follow you. A WhatsApp number or @handle is enough, no full link needed.
                  </p>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="ad-whatsapp" className="flex items-center gap-1.5">
                    <WhatsAppIcon className="h-4 w-4 text-[#25D366]" /> WhatsApp number or chat link
                  </Label>
                  <Input
                    id="ad-whatsapp"
                    value={whatsapp}
                    onChange={(e) => setWhatsapp(e.target.value)}
                    placeholder="e.g. 0803 123 4567 or https://wa.me/234..."
                    inputMode="tel"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-2">
                    <Label htmlFor="ad-instagram" className="flex items-center gap-1.5">
                      <InstagramIcon className="h-4 w-4" /> Instagram
                    </Label>
                    <Input
                      id="ad-instagram"
                      value={instagram}
                      onChange={(e) => setInstagram(e.target.value)}
                      placeholder="@yourhandle"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="ad-facebook" className="flex items-center gap-1.5">
                      <FacebookIcon className="h-4 w-4" /> Facebook
                    </Label>
                    <Input
                      id="ad-facebook"
                      value={facebook}
                      onChange={(e) => setFacebook(e.target.value)}
                      placeholder="Page name or link"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="ad-tiktok" className="flex items-center gap-1.5">
                      <TikTokIcon className="h-4 w-4" /> TikTok
                    </Label>
                    <Input
                      id="ad-tiktok"
                      value={tiktok}
                      onChange={(e) => setTiktok(e.target.value)}
                      placeholder="@yourhandle"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="ad-x" className="flex items-center gap-1.5">
                      <XIcon className="h-4 w-4" /> X (Twitter)
                    </Label>
                    <Input
                      id="ad-x"
                      value={xHandle}
                      onChange={(e) => setXHandle(e.target.value)}
                      placeholder="@yourhandle"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="ad-email" className="flex items-center gap-1.5">
                      <Mail className="h-4 w-4" /> Email
                    </Label>
                    <Input
                      id="ad-email"
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@business.com"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="ad-phone" className="flex items-center gap-1.5">
                      <Phone className="h-4 w-4" /> Phone
                    </Label>
                    <Input
                      id="ad-phone"
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="e.g. 0803 123 4567"
                    />
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <Label>Start as</Label>
                <Select value={status} onValueChange={(v) => setStatus(v as AdStatus)}>
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="active">Active, show it now</SelectItem>
                    <SelectItem value="draft">Draft, save for later</SelectItem>
                    <SelectItem value="paused">Paused</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <Button onClick={handleCreate} disabled={saving || !title.trim()} className="w-full py-3">
                {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Upload className="mr-2 h-4 w-4" />}
                {status === "active" ? "Publish ad" : "Save ad"}
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Your uploads</CardTitle>
              <CardDescription>{myAds.length} ad(s) saved to your account</CardDescription>
            </CardHeader>
            <CardContent>
              {loading ? (
                <div className="flex items-center justify-center py-8">
                  <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                </div>
              ) : myAds.length === 0 ? (
                <p className="py-4 text-center text-sm text-muted-foreground">
                  Nothing uploaded yet. Your first ad will appear here.
                </p>
              ) : (
                <div className="space-y-3">
                  {myAds.map((ad) => (
                    <div key={ad.id} className="rounded-xl border border-border p-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate font-medium">{ad.title}</p>
                          <p className="text-xs capitalize text-muted-foreground">
                            {ad.kind}
                            {ad.category ? ` · ${ad.category}` : ""}
                          </p>
                        </div>
                        <Badge variant={ad.status === "active" ? "default" : ad.status === "paused" ? "secondary" : "outline"}>
                          {ad.status}
                        </Badge>
                      </div>
                      <div className="mt-3 flex gap-2">
                        <Button variant="outline" size="sm" onClick={() => toggleStatus(ad)}>
                          {ad.status === "active" ? <><Pause className="mr-1 h-3.5 w-3.5" /> Pause</> : <><Play className="mr-1 h-3.5 w-3.5" /> Make active</>}
                        </Button>
                        <Button variant="ghost" size="sm" className="text-destructive hover:text-destructive" onClick={() => removeAd(ad)}>
                          <Trash2 className="mr-1 h-3.5 w-3.5" /> Delete
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        <div className="lg:col-span-7">
          <Card>
            <CardHeader>
              <CardTitle>How it looks between text</CardTitle>
              <CardDescription>
                This preview uses your live ads when you have them, otherwise the card you are typing.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="mx-auto max-w-xl space-y-4 rounded-2xl border border-border bg-muted/30 p-5">
                <p className="text-sm leading-relaxed text-muted-foreground">{sampleParagraphs[0]}</p>
                <AdCard ad={feedAds[0]} className="bg-background" />
                <p className="text-sm leading-relaxed text-muted-foreground">{sampleParagraphs[1]}</p>
                {feedAds[1] && <AdCard ad={feedAds[1]} className="bg-background" />}
                <p className="text-center text-[11px] text-muted-foreground">
                  Sponsored cards are always labelled. They never change the answer itself.
                </p>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
