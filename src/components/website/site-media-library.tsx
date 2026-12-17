import { useEffect, useState } from "react";
import { ImagePlus, Film, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getFreshAccessToken, supabase, supabaseAnonKey, supabaseUrl } from "@/lib/supabase";
import { WEBSITE_MEDIA_GROUPS, WEBSITE_MEDIA_SLOTS, websiteMediaGroup, type WebsiteMediaSlot, type WebsiteMediaUrls } from "@/lib/website-media";

function upload(bucket: string, path: string, file: File, token: string, replace: boolean, progress: (percent: number) => void) {
  return new Promise<void>((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open("POST", `${supabaseUrl}/storage/v1/object/${bucket}/${path}`);
    request.setRequestHeader("apikey", supabaseAnonKey);
    request.setRequestHeader("Authorization", `Bearer ${token}`);
    request.setRequestHeader("Content-Type", file.type);
    request.setRequestHeader("x-upsert", String(replace));
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) progress(Math.round((event.loaded / event.total) * 100));
    };
    request.onload = () => request.status >= 200 && request.status < 300
      ? resolve()
      : reject(new Error(request.status === 409 ? "This slot was filled in another session. Reopen the editor and try again." : `Storage rejected the upload (${request.status}). Check the format and size and try again.`));
    request.onerror = () => reject(new Error("The connection dropped. Try the upload again."));
    request.send(file);
  });
}

export function SiteMediaLibrary({ projectId, urls, onUrls, selected, onSelect, isPublished }: {
  projectId: string;
  urls: WebsiteMediaUrls;
  onUrls: (projectId: string, urls: WebsiteMediaUrls) => void;
  selected: WebsiteMediaSlot[];
  onSelect: (slot: WebsiteMediaSlot, checked: boolean) => void;
  isPublished: boolean;
}) {
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    async function load() {
      const groups = await Promise.all(WEBSITE_MEDIA_GROUPS.map(async ({ bucket, kind }) => {
        const storage = supabase.storage.from(bucket);
        const { data, error } = await storage.list(projectId, { limit: 10 });
        if (error) throw error;
        const paths = WEBSITE_MEDIA_SLOTS.filter((slot) => slot.startsWith(kind) && data.some((file) => file.name === slot)).map((slot) => `${projectId}/${slot}`);
        if (!paths.length) return [];
        const signed = await storage.createSignedUrls(paths, 3600);
        if (signed.error || signed.data.some((file) => !file.signedUrl)) throw new Error("Could not sign website media");
        return signed.data.map((file) => [file.path?.split("/")[1], file.signedUrl]);
      }));
      if (active) onUrls(projectId, Object.fromEntries(groups.flat()));
    }
    load().catch(() => { if (active) setError("Could not load the media library. Reopen the editor to try again."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [projectId, onUrls]);

  async function save(slot: WebsiteMediaSlot, file: File, replace: boolean) {
    const group = websiteMediaGroup(slot);
    if (!(group.mime as readonly string[]).includes(file.type) || !file.size || file.size > group.maxBytes) {
      setError(`Choose a supported ${group.kind} file no larger than ${group.maxBytes / 1024 ** 2} MB.`);
      return;
    }
    setBusy(slot);
    setProgress(0);
    setError("");
    try {
      const token = await getFreshAccessToken();
      if (!token) throw new Error("Sign in again to upload a file.");
      await upload(group.bucket, `${projectId}/${slot}`, file, token, replace, setProgress);
      const { data, error } = await supabase.storage.from(group.bucket).createSignedUrl(`${projectId}/${slot}`, 3600);
      if (error) throw error;
      onUrls(projectId, { ...urls, [slot]: data.signedUrl });
    } catch (error) {
      setError(error instanceof Error ? error.message : "Could not upload the file.");
    } finally {
      setBusy(null);
      setProgress(null);
    }
  }

  async function remove(slot: WebsiteMediaSlot) {
    if (!window.confirm("Delete this file? It will also be removed from the published website.")) return;
    setBusy(slot);
    setError("");
    const { error } = await supabase.storage.from(websiteMediaGroup(slot).bucket).remove([`${projectId}/${slot}`]);
    if (error) setError("Could not delete the file. Please try again.");
    else {
      const next = { ...urls };
      delete next[slot];
      onUrls(projectId, next);
      onSelect(slot, false);
    }
    setBusy(null);
  }

  return <Card>
    <CardHeader>
      <CardTitle className="flex items-center gap-2 text-lg"><ImagePlus className="size-5 text-primary" /> Media library</CardTitle>
      <CardDescription>Choose which files appear on your homepage. Save their selection with your draft or publish it live.</CardDescription>
    </CardHeader>
    <CardContent className="space-y-4">
      {isPublished && <p className="text-xs text-muted-foreground">Replacing or deleting a file in use also changes the live version.</p>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {progress !== null && <progress className="h-2 w-full accent-primary" aria-label="Upload progress" value={progress} max={100} />}
      {loading ? <p className="text-sm text-muted-foreground">Loading media…</p> : WEBSITE_MEDIA_GROUPS.map(({ kind, label, maxBytes, mime }) => {
        const slots = WEBSITE_MEDIA_SLOTS.filter((slot) => slot.startsWith(kind));
        const next = slots.find((slot) => !urls[slot]);
        return <div key={kind} className="space-y-2">
          <p className="flex items-center gap-2 text-sm font-semibold">{kind === "video" && <Film className="size-4" />}{label} · {slots.filter((slot) => urls[slot]).length}/{slots.length}</p>
          <p className="text-xs text-muted-foreground">{kind === "image" ? "JPEG, PNG or WebP" : "MP4 or WebM"} · up to {maxBytes / 1024 ** 2} MB each</p>
          {slots.filter((slot) => urls[slot]).map((slot) => <div className="space-y-2 rounded-lg border p-2" key={slot}>
            {kind === "image" ? <img loading="lazy" alt={slot} src={urls[slot]} className="h-24 w-full rounded object-contain" /> : <video controls preload="metadata" src={urls[slot]} className="h-28 w-full rounded" />}
            <label className="flex items-center gap-2 text-sm"><input disabled={!!busy} type="checkbox" checked={selected.includes(slot)} onChange={(event) => onSelect(slot, event.target.checked)} /> Show {slot} on website</label>
            <div className="flex items-center justify-between gap-1">
              <label className="cursor-pointer text-sm font-medium text-primary hover:underline">Replace<span className="sr-only"> {slot}</span><input className="sr-only" type="file" disabled={!!busy} accept={mime.join(",")} onChange={(event) => { const file = event.target.files?.[0]; if (file) void save(slot, file, true); event.target.value = ""; }} /></label>
              <Button size="icon" variant="ghost" aria-label={`Delete ${slot}`} disabled={!!busy} onClick={() => void remove(slot)}><Trash2 className="size-4" /></Button>
            </div>
          </div>)}
          {next ? <label className="block rounded-lg border border-dashed px-3 py-2 text-sm font-medium text-primary focus-within:ring-2 focus-within:ring-primary">Upload {kind}<input className="mt-1 block w-full text-xs text-muted-foreground" aria-label={`Upload ${kind}`} type="file" disabled={!!busy} accept={mime.join(",")} onChange={(event) => { const file = event.target.files?.[0]; if (file) void save(next, file, false); event.target.value = ""; }} /></label> : <p className="text-xs text-muted-foreground">{label} limit reached. Replace or delete an existing file.</p>}
        </div>;
      })}
    </CardContent>
  </Card>;
}
