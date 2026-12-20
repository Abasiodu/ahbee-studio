import { useState } from "react";
import { Globe2, ExternalLink, Link2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/lib/supabase";
import { publishedSiteLink } from "@/lib/links";
import type { SiteDesign } from "@/lib/website-templates";

export function SitePublishing({ id, name, description, design, slug, published, onChange }: {
  id: string; name: string; description: string; design: SiteDesign; slug?: string; published: boolean;
  onChange: (published: boolean, slug: string | null) => void;
}) {
  const [input, setInput] = useState(slug || `${name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 32).replace(/-$/, "") || "site"}-${id.slice(0, 4)}`);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const link = published && slug ? publishedSiteLink(slug) : null;

  async function change(shouldPublish: boolean) {
    setError("");
    setMessage("");
    const publicSlug = input.trim().toLowerCase();
    if (shouldPublish && (!/^[a-z0-9][a-z0-9-]{1,58}[a-z0-9]$/.test(publicSlug) || !name.trim())) {
      setError("Enter a site name and a URL slug of 3–60 letters, numbers or hyphens. Start and end with a letter or number.");
      return;
    }
    if (!shouldPublish && !window.confirm("Unpublish this website? The public link will stop working.")) return;
    setBusy(true);
    try {
      const { error } = await supabase.from("website_projects").update(shouldPublish ? {
        public_slug: publicSlug,
        published: true,
        published_snapshot: { name: name.trim(), description: description.trim(), design },
        name: name.trim(), description, design, updated_at: new Date().toISOString(),
      } : { published: false, published_snapshot: null, updated_at: new Date().toISOString() })
        .eq("id", id).select("id").single();
      if (error) {
        setError(error.code === "23505" ? "That URL is already taken. Choose another slug." : "Could not update the public website. Check your connection and try again.");
        return;
      }
      onChange(shouldPublish, shouldPublish ? publicSlug : slug ?? null);
      setMessage(shouldPublish ? "Your website is live." : "Your website is no longer public.");
    } finally {
      setBusy(false);
    }
  }

  return <Card>
    <CardHeader>
      <CardTitle className="flex items-center gap-2 text-lg"><Globe2 className="size-5 text-primary" /> Publishing</CardTitle>
      <CardDescription>Share a public link. Draft edits stay private until you republish.</CardDescription>
    </CardHeader>
    <CardContent className="space-y-3">
      <div className="space-y-1"><Label htmlFor="website-public-slug">Website URL slug</Label><Input id="website-public-slug" value={input} maxLength={60} onChange={(event) => setInput(event.target.value)} /><a href={publishedSiteLink(input)} target="_blank" rel="noopener noreferrer" className="block break-all text-xs text-orange-700 underline underline-offset-2 hover:text-orange-800">{publishedSiteLink(input).replace(/^https?:\/\//, "")}</a></div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {message && <p role="status" className="text-sm text-muted-foreground">{message}</p>}
      <div className="flex flex-wrap gap-2">
        <Button size="sm" disabled={busy} onClick={() => void change(true)}>{link ? "Republish Website" : "Publish Website"}</Button>
        {link && <Button size="sm" variant="outline" disabled={busy} onClick={() => void change(false)}>Unpublish Website</Button>}
      </div>
      {link && <div className="flex flex-wrap gap-2">
        <Button variant="secondary" size="sm" onClick={async () => {
          try { await navigator.clipboard.writeText(link); setMessage("Website link copied."); setError(""); }
          catch { setError("Could not copy automatically. Open your website and copy its address."); }
        }}><Link2 className="mr-1 size-4" /> Copy Website Link</Button>
        <Button asChild variant="ghost" size="sm"><a href={link} target="_blank" rel="noopener noreferrer">View Published Website <ExternalLink className="ml-1 size-4" /></a></Button>
      </div>}
    </CardContent>
  </Card>;
}
