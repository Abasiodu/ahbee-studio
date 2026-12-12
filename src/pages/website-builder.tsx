"use client";

import { useState, useEffect, useMemo } from "react";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/lib/supabase";
import { callOpenRouter } from "@/lib/api";
import { cn, formatRelativeDate } from "@/lib/utils";
import {
  websiteTemplates,
  templateCategories,
  getTemplate,
  cloneDesign,
  resolveDesign,
  countPages,
  type SiteDesign,
  type WebsiteTemplate,
} from "@/lib/website-templates";
import { SiteRenderer } from "@/components/website/site-renderer";
import { UpgradeBanner } from "@/components/subscription/upgrade-banner";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Globe,
  Save,
  Eye,
  Code,
  Plus,
  Trash2,
  Loader2,
  AlertTriangle,
  Check,
  Search,
  LayoutTemplate,
  Copy,
  Sparkles,
  Monitor,
  Smartphone,
  X,
} from "lucide-react";

type View = "dashboard" | "templates" | "editor";

export default function WebsiteBuilder() {
  const { user } = useAuth();
  const [projects, setProjects] = useState<any[]>([]);
  const [loadingProjects, setLoadingProjects] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<View>("dashboard");

  // Template library state
  const [templateSearch, setTemplateSearch] = useState("");
  const [templateCategory, setTemplateCategory] = useState("All");
  const [previewTemplate, setPreviewTemplate] = useState<WebsiteTemplate | null>(null);
  const [creatingFrom, setCreatingFrom] = useState<string | null>(null);

  // Editor state
  const [activeProject, setActiveProject] = useState<any | null>(null);
  const [siteName, setSiteName] = useState("");
  const [siteDescription, setSiteDescription] = useState("");
  const [design, setDesign] = useState<SiteDesign | null>(null);
  const [templateId, setTemplateId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedFlash, setSavedFlash] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [previewMode, setPreviewMode] = useState<"desktop" | "mobile">("desktop");
  const [showPreview, setShowPreview] = useState(false);

  useEffect(() => {
    if (!user) return;
    loadProjects();
  }, [user]);

  const loadProjects = async () => {
    if (!user) return;
    setLoadingProjects(true);
    const { data, error: loadError } = await supabase
      .from("website_projects")
      .select("*")
      .eq("user_id", user.id)
      .order("updated_at", { ascending: false });
    if (loadError) {
      setError(`Could not load projects: ${loadError.message}`);
    }
    setProjects(data || []);
    setLoadingProjects(false);
  };

  const filteredTemplates = useMemo(() => {
    return websiteTemplates.filter((t) => {
      const matchesCategory = templateCategory === "All" || t.category === templateCategory;
      const q = templateSearch.trim().toLowerCase();
      const matchesSearch =
        !q ||
        t.name.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q);
      return matchesCategory && matchesSearch;
    });
  }, [templateSearch, templateCategory]);

  const openEditor = (project: any) => {
    setActiveProject(project);
    setSiteName(project.name || "");
    setSiteDescription(project.description || "");
    setTemplateId(project.template_id || null);
    setDesign(resolveDesign(project));
    setError(null);
    setView("editor");
  };

  const createFromTemplate = async (template: WebsiteTemplate) => {
    if (!user) return;
    setCreatingFrom(template.id);
    setError(null);
    const newDesign = cloneDesign(template.design);
    const { data, error: insertError } = await supabase
      .from("website_projects")
      .insert({
        user_id: user.id,
        name: template.name,
        description: template.description,
        website_type: template.category.toLowerCase(),
        layout: "modern",
        design: newDesign,
        template_id: template.id,
        status: "draft",
        published: false,
      })
      .select()
      .single();
    setCreatingFrom(null);
    if (insertError || !data) {
      setError(`Could not create website: ${insertError?.message || "unknown error"}`);
      return;
    }
    setPreviewTemplate(null);
    await loadProjects();
    openEditor(data);
  };

  const createBlank = async () => {
    if (!user) return;
    setError(null);
    const blank = resolveDesign({ name: "My Website", description: "", copy: "" });
    const { data, error: insertError } = await supabase
      .from("website_projects")
      .insert({
        user_id: user.id,
        name: "My Website",
        description: "",
        website_type: "business",
        layout: "modern",
        design: blank,
        template_id: null,
        status: "draft",
        published: false,
      })
      .select()
      .single();
    if (insertError || !data) {
      setError(`Could not create website: ${insertError?.message || "unknown error"}`);
      return;
    }
    await loadProjects();
    openEditor(data);
  };

  const saveProject = async () => {
    if (!user || !activeProject || !design || !siteName.trim()) return;
    setSaving(true);
    setError(null);
    const { error: saveError } = await supabase
      .from("website_projects")
      .update({
        name: siteName,
        description: siteDescription || null,
        design,
        template_id: templateId,
        status: "draft",
        updated_at: new Date().toISOString(),
      })
      .eq("id", activeProject.id);
    setSaving(false);
    if (saveError) {
      setError(`Could not save project: ${saveError.message}`);
      return;
    }
    setSavedFlash(true);
    setTimeout(() => setSavedFlash(false), 2000);
    loadProjects();
  };

  const generateCopy = async () => {
    if (!siteName.trim() || !design) return;
    setGenerating(true);
    setError(null);
    try {
      const response = await callOpenRouter(
        [
          {
            role: "system",
            content:
              "You are an expert website copywriter. Create compelling, conversion-focused website copy.",
          },
          {
            role: "user",
            content: `Generate website copy for a business called "${siteName}". Description: ${siteDescription}. Provide: 1) Hero headline and subheadline, 2) About section, 3) Services list, 4) A call to action. Keep each part short and clear.`,
          },
        ],
        { model: "openrouter/auto", temperature: 0.7, max_tokens: 1200 }
      );
      const lines = response.split("\n").map((l) => l.trim()).filter(Boolean);
      const next = cloneDesign(design);
      const home = next.pages[0];
      if (home) {
        const hero = home.sections.find((s) => s.type === "hero");
        if (hero && lines[0]) hero.heading = lines[0].replace(/^#+\s*/, "");
        if (hero && lines[1]) hero.subheading = lines[1];
        const about = home.sections.find((s) => s.type === "about");
        if (about && lines.length > 2) about.body = lines.slice(2).join("\n\n");
      }
      setDesign(next);
    } catch (err: any) {
      setError(
        err?.message
          ? `AI copy generation failed: ${err.message}. Check that the server has OPENROUTER_API_KEY configured, then try again.`
          : "AI copy generation failed. Please try again."
      );
    } finally {
      setGenerating(false);
    }
  };

  const deleteProject = async (project: any) => {
    if (!window.confirm(`Delete the website "${project.name}"? This cannot be undone.`)) return;
    await supabase.from("website_projects").delete().eq("id", project.id);
    setProjects((prev) => prev.filter((p) => p.id !== project.id));
    if (activeProject?.id === project.id) {
      setActiveProject(null);
      setView("dashboard");
    }
  };

  const duplicateProject = async (project: any) => {
    if (!user) return;
    const { error: insertError } = await supabase.from("website_projects").insert({
      user_id: user.id,
      name: `${project.name} (copy)`,
      description: project.description,
      website_type: project.website_type,
      copy: project.copy,
      layout: project.layout,
      design: project.design,
      template_id: project.template_id,
      status: "draft",
      published: false,
    });
    if (insertError) {
      setError(`Could not duplicate website: ${insertError.message}`);
      return;
    }
    loadProjects();
  };

  const statusBadge = (project: any) => {
    if (project.published) return <Badge>Published</Badge>;
    if (project.status === "downloaded") return <Badge variant="secondary">Downloaded</Badge>;
    return <Badge variant="outline">Draft</Badge>;
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Website Builder</h1>
          <p className="text-muted-foreground">
            Create beautiful websites from templates — no code needed
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => setView("templates")}>
            <LayoutTemplate className="w-4 h-4 mr-2" />
            Browse Templates
          </Button>
          <Button onClick={createBlank}>
            <Plus className="w-4 h-4 mr-2" />
            Blank Website
          </Button>
        </div>
      </div>

      {error && (
        <div className="flex items-start gap-3 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm">
          <AlertTriangle className="w-4 h-4 text-destructive shrink-0 mt-0.5" />
          <p className="text-destructive">{error}</p>
        </div>
      )}

      <UpgradeBanner />

      {view === "dashboard" && (
        <Card>
          <CardHeader>
            <CardTitle>Your Websites</CardTitle>
            <CardDescription>
              {projects.length} website(s) · saved privately to your account
            </CardDescription>
          </CardHeader>
          <CardContent>
            {loadingProjects ? (
              <div className="flex items-center justify-center py-10">
                <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
              </div>
            ) : projects.length === 0 ? (
              <div className="text-center py-10">
                <Globe className="w-12 h-12 mx-auto mb-3 text-muted-foreground opacity-50" />
                <p className="font-medium mb-1">No websites yet</p>
                <p className="text-sm text-muted-foreground mb-4">
                  Start from a template or create a blank website.
                </p>
                <div className="flex justify-center gap-2">
                  <Button variant="outline" onClick={() => setView("templates")}>
                    <LayoutTemplate className="w-4 h-4 mr-2" /> Browse Templates
                  </Button>
                  <Button onClick={createBlank}>
                    <Plus className="w-4 h-4 mr-2" /> Blank Website
                  </Button>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {projects.map((project) => {
                  const d = resolveDesign(project);
                  const tpl = getTemplate(project.template_id);
                  return (
                    <Card key={project.id} className="flex flex-col">
                      <CardHeader className="pb-2">
                        <div className="flex items-start justify-between gap-2">
                          <CardTitle className="text-base truncate">{project.name}</CardTitle>
                          {statusBadge(project)}
                        </div>
                        <CardDescription className="line-clamp-2">
                          {project.description || "No description yet"}
                        </CardDescription>
                      </CardHeader>
                      <CardContent className="flex-1 space-y-2 text-sm text-muted-foreground">
                        <p>
                          Template:{" "}
                          <span className="text-foreground font-medium">
                            {tpl ? tpl.name : "Custom / legacy"}
                          </span>
                        </p>
                        <p>
                          Pages: <span className="text-foreground font-medium">{countPages(d)}</span>
                          {" · "}Last edited:{" "}
                          <span className="text-foreground font-medium">
                            {formatRelativeDate(project.updated_at || project.created_at)}
                          </span>
                        </p>
                      </CardContent>
                      <CardFooter className="flex flex-wrap gap-2">
                        <Button size="sm" onClick={() => openEditor(project)}>
                          <Code className="w-3.5 h-3.5 mr-1" /> Continue Editing
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => duplicateProject(project)}
                        >
                          <Copy className="w-3.5 h-3.5 mr-1" /> Duplicate
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="text-destructive hover:text-destructive"
                          onClick={() => deleteProject(project)}
                        >
                          <Trash2 className="w-3.5 h-3.5 mr-1" /> Delete
                        </Button>
                      </CardFooter>
                    </Card>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {view === "templates" && (
        <div className="space-y-4">
          <div className="flex flex-col md:flex-row gap-3 md:items-center">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <Input
                value={templateSearch}
                onChange={(e) => setTemplateSearch(e.target.value)}
                placeholder="Search templates..."
                className="pl-9"
              />
            </div>
            <div className="flex flex-wrap gap-1.5">
              {templateCategories.map((cat) => (
                <Button
                  key={cat}
                  size="sm"
                  variant={templateCategory === cat ? "default" : "outline"}
                  onClick={() => setTemplateCategory(cat)}
                >
                  {cat}
                </Button>
              ))}
            </div>
          </div>

          {filteredTemplates.length === 0 ? (
            <Card>
              <CardContent className="text-center py-12 text-muted-foreground">
                No templates match your search. Try a different keyword or category.
              </CardContent>
            </Card>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {filteredTemplates.map((template) => (
                <Card key={template.id} className="flex flex-col overflow-hidden">
                  <div
                    onClick={() => setPreviewTemplate(template)}
                    className="block text-left cursor-pointer"
                    role="button"
                    tabIndex={0}
                    aria-label={`Preview ${template.name}`}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") setPreviewTemplate(template);
                    }}
                  >
                    <div className="pointer-events-none h-44 overflow-hidden bg-gray-100">
                      <div className="origin-top-left scale-[0.32] w-[312%]">
                        <SiteRenderer design={template.design} siteName={template.name} />
                      </div>
                    </div>
                  </div>
                  <CardHeader className="pb-2">
                    <div className="flex items-center justify-between gap-2">
                      <CardTitle className="text-base">{template.name}</CardTitle>
                      <Badge variant="secondary">{template.category}</Badge>
                    </div>
                    <CardDescription className="line-clamp-2">
                      {template.description}
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="flex-1">
                    <div className="flex items-center gap-1.5">
                      <span
                        className="h-4 w-4 rounded-full border border-border"
                        style={{ backgroundColor: template.palette.primary }}
                      />
                      <span
                        className="h-4 w-4 rounded-full border border-border"
                        style={{ backgroundColor: template.palette.accent }}
                      />
                      <span
                        className="h-4 w-4 rounded-full border border-border"
                        style={{ backgroundColor: template.palette.background }}
                      />
                      <span className="text-xs text-muted-foreground ml-1">
                        {countPages(template.design)} page(s) · Free
                      </span>
                    </div>
                  </CardContent>
                  <CardFooter className="flex gap-2">
                    <Button
                      size="sm"
                      className="flex-1"
                      onClick={() => createFromTemplate(template)}
                      disabled={creatingFrom === template.id}
                    >
                      {creatingFrom === template.id ? (
                        <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" />
                      ) : null}
                      Use Template
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setPreviewTemplate(template)}
                    >
                      <Eye className="w-3.5 h-3.5 mr-1" /> Preview
                    </Button>
                  </CardFooter>
                </Card>
              ))}
            </div>
          )}
        </div>
      )}

      {view === "editor" && design && (
        <div className="space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" onClick={() => setView("dashboard")}>
                ← My Websites
              </Button>
              <Badge variant="secondary">
                {getTemplate(templateId)?.name || "Custom design"}
              </Badge>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex rounded-lg border border-border overflow-hidden">
                <Button
                  size="sm"
                  variant={previewMode === "desktop" ? "default" : "ghost"}
                  className="rounded-none"
                  onClick={() => setPreviewMode("desktop")}
                >
                  <Monitor className="w-4 h-4 mr-1" /> Desktop
                </Button>
                <Button
                  size="sm"
                  variant={previewMode === "mobile" ? "default" : "ghost"}
                  className="rounded-none"
                  onClick={() => setPreviewMode("mobile")}
                >
                  <Smartphone className="w-4 h-4 mr-1" /> Mobile
                </Button>
              </div>
              <Button variant="outline" size="sm" onClick={() => setShowPreview(true)}>
                <Eye className="w-4 h-4 mr-1" /> Full Preview
              </Button>
              <Button size="sm" onClick={saveProject} disabled={saving || !siteName.trim()}>
                {saving ? (
                  <Loader2 className="w-4 h-4 mr-1 animate-spin" />
                ) : savedFlash ? (
                  <Check className="w-4 h-4 mr-1 text-green-400" />
                ) : (
                  <Save className="w-4 h-4 mr-1" />
                )}
                {savedFlash ? "Saved" : "Save"}
              </Button>
            </div>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
            <div className="xl:col-span-4 space-y-4">
              <Card>
                <CardHeader>
                  <CardTitle>Site Settings</CardTitle>
                  <CardDescription>Basic details for this website</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="space-y-2">
                    <Label>Site Name</Label>
                    <Input
                      value={siteName}
                      onChange={(e) => setSiteName(e.target.value)}
                      placeholder="My Business"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Description</Label>
                    <Textarea
                      value={siteDescription}
                      onChange={(e) => setSiteDescription(e.target.value)}
                      placeholder="Describe your business..."
                      className="min-h-[80px]"
                    />
                  </div>
                  <Button
                    variant="outline"
                    className="w-full"
                    onClick={generateCopy}
                    disabled={generating || !siteName.trim()}
                  >
                    {generating ? (
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    ) : (
                      <Sparkles className="w-4 h-4 mr-2" />
                    )}
                    Generate AI Copy
                  </Button>
                  <p className="text-xs text-muted-foreground">
                    AI copy updates the hero and about sections. The full visual editor arrives in
                    Stage 2.
                  </p>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>Pages</CardTitle>
                  <CardDescription>{countPages(design)} page(s) in this website</CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="space-y-1.5">
                    {design.pages.map((p) => (
                      <div
                        key={p.id}
                        className="flex items-center justify-between rounded-lg border border-border px-3 py-2 text-sm"
                      >
                        <span className="font-medium">{p.name}</span>
                        <span className="text-xs text-muted-foreground">
                          {p.sections.length} section(s)
                        </span>
                      </div>
                    ))}
                  </div>
                  <p className="text-xs text-muted-foreground mt-3">
                    Page and navigation editing arrives in Stage 3.
                  </p>
                </CardContent>
              </Card>
            </div>

            <div className="xl:col-span-8">
              <Card>
                <CardHeader>
                  <CardTitle>Live Preview</CardTitle>
                  <CardDescription>
                    {previewMode === "desktop" ? "Desktop" : "Mobile"} preview · click Full
                    Preview to interact with pages
                  </CardDescription>
                </CardHeader>
                <CardContent className="bg-muted/40">
                  <SiteRenderer
                    design={design}
                    siteName={siteName || "My Website"}
                    previewMode={previewMode}
                  />
                </CardContent>
              </Card>
            </div>
          </div>
        </div>
      )}

      {previewTemplate && (
        <div className="fixed inset-0 z-50 bg-background flex flex-col">
          <div className="p-4 border-b border-border flex items-center justify-between gap-3">
            <div className="min-w-0">
              <h2 className="font-bold truncate">{previewTemplate.name}</h2>
              <p className="text-xs text-muted-foreground truncate">
                {previewTemplate.category} · {previewTemplate.description}
              </p>
            </div>
            <div className="flex gap-2 shrink-0">
              <Button
                onClick={() => createFromTemplate(previewTemplate)}
                disabled={creatingFrom === previewTemplate.id}
              >
                {creatingFrom === previewTemplate.id ? (
                  <Loader2 className="w-4 h-4 mr-1 animate-spin" />
                ) : null}
                Use Template
              </Button>
              <Button variant="outline" onClick={() => setPreviewTemplate(null)}>
                <X className="w-4 h-4 mr-1" /> Close
              </Button>
            </div>
          </div>
          <div className="flex-1 overflow-auto p-4 sm:p-8 bg-muted/40">
            <SiteRenderer
              design={previewTemplate.design}
              siteName={previewTemplate.name}
              interactive
            />
          </div>
        </div>
      )}

      {showPreview && design && (
        <div className="fixed inset-0 z-50 bg-background flex flex-col">
          <div className="p-4 border-b border-border flex items-center justify-between gap-3">
            <h2 className="font-bold truncate">Preview: {siteName || "My Website"}</h2>
            <div className="flex gap-2 shrink-0">
              <Button variant="outline" onClick={() => setShowPreview(false)}>
                <Code className="w-4 h-4 mr-1" /> Back to Editor
              </Button>
              <Button onClick={saveProject} disabled={saving || !siteName.trim()}>
                {saving ? (
                  <Loader2 className="w-4 h-4 mr-1 animate-spin" />
                ) : (
                  <Save className="w-4 h-4 mr-1" />
                )}
                Save
              </Button>
            </div>
          </div>
          <div className="flex-1 overflow-auto p-4 sm:p-8 bg-muted/40">
            <SiteRenderer
              design={design}
              siteName={siteName || "My Website"}
              previewMode={previewMode}
              interactive
            />
          </div>
        </div>
      )}
    </div>
  );
}
