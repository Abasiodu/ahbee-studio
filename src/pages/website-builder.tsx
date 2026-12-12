"use client";

import { useState, useEffect } from "react";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/lib/supabase";
import { callOpenRouter } from "@/lib/api";
import { cn } from "@/lib/utils";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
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
} from "lucide-react";

const websiteTypes = [
  { value: "business", label: "Business Website" },
  { value: "portfolio", label: "Portfolio" },
  { value: "ecommerce", label: "E-commerce Store" },
  { value: "blog", label: "Blog" },
  { value: "landing", label: "Landing Page" },
];

const layouts = [
  { value: "modern", label: "Modern", description: "Clean, minimalist design" },
  { value: "corporate", label: "Corporate", description: "Professional business style" },
  { value: "creative", label: "Creative", description: "Bold and artistic" },
];

export default function WebsiteBuilder() {
  const { user } = useAuth();
  const [projects, setProjects] = useState<any[]>([]);
  const [activeProject, setActiveProject] = useState<any | null>(null);
  const [loadingProjects, setLoadingProjects] = useState(true);
  const [saving, setSaving] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [savedFlash, setSavedFlash] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<"editor" | "preview">("editor");

  // Editor state
  const [siteName, setSiteName] = useState("");
  const [siteDescription, setSiteDescription] = useState("");
  const [websiteType, setWebsiteType] = useState("business");
  const [layout, setLayout] = useState("modern");
  const [siteCopy, setSiteCopy] = useState("");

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

  const createProject = () => {
    setActiveProject(null);
    setSiteName("");
    setSiteDescription("");
    setWebsiteType("business");
    setLayout("modern");
    setSiteCopy("");
    setViewMode("editor");
    setError(null);
  };

  const saveProject = async () => {
    if (!user || !siteName.trim()) return;
    setSaving(true);
    setError(null);

    const projectData = {
      user_id: user.id,
      name: siteName,
      description: siteDescription || null,
      website_type: websiteType,
      copy: siteCopy || null,
      layout,
      published: false,
    };

    let saveError: any = null;
    if (activeProject) {
      const res = await supabase
        .from("website_projects")
        .update({ ...projectData, updated_at: new Date().toISOString() })
        .eq("id", activeProject.id);
      saveError = res.error;
    } else {
      const res = await supabase
        .from("website_projects")
        .insert(projectData)
        .select()
        .single();
      saveError = res.error;
      if (res.data) setActiveProject(res.data);
    }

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
    if (!siteName.trim()) return;
    setGenerating(true);
    setError(null);

    const prompt = `Generate website copy for a ${websiteType} called "${siteName}".
Description: ${siteDescription}
Layout style: ${layout}

Please provide:
1. Hero section headline and subheadline
2. About section
3. Services/features section
4. Call to action
5. Footer content

Write compelling, professional copy suitable for a ${websiteType}.`;

    try {
      const response = await callOpenRouter(
        [
          {
            role: "system",
            content:
              "You are an expert website copywriter. Create compelling, conversion-focused website copy.",
          },
          { role: "user", content: prompt },
        ],
        { model: "openrouter/auto", temperature: 0.7, max_tokens: 2000 }
      );
      setSiteCopy(response);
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

  const selectProject = (project: any) => {
    setActiveProject(project);
    setSiteName(project.name || "");
    setSiteDescription(project.description || "");
    setWebsiteType(project.website_type || "business");
    setLayout(project.layout || "modern");
    setSiteCopy(project.copy || "");
    setViewMode("editor");
    setError(null);
  };

  const deleteProject = async (project: any) => {
    if (!window.confirm(`Delete the project "${project.name}"? This cannot be undone.`)) return;
    await supabase.from("website_projects").delete().eq("id", project.id);
    setProjects((prev) => prev.filter((p) => p.id !== project.id));
    if (activeProject?.id === project.id) {
      createProject();
    }
  };

  const renderPreview = () => {
    const copyLines = siteCopy.split("\n").filter(Boolean);
    return (
      <div className="bg-white p-8 rounded-xl shadow-2xl border border-gray-200 max-w-4xl mx-auto">
        <header className="mb-8">
          <h1 className="text-4xl font-bold text-gray-900">{siteName || "My Website"}</h1>
          {siteDescription && <p className="text-gray-600 mt-2">{siteDescription}</p>}
        </header>

        <div className="space-y-8">
          {copyLines.length === 0 ? (
            <p className="text-gray-500">
              No copy yet. Go back to the editor and click "Generate AI Copy" or write your own.
            </p>
          ) : (
            copyLines.map((line, i) => (
              <div key={i} className="pb-6 border-b border-gray-100 last:border-0">
                <h2 className="text-2xl font-semibold text-gray-900 mb-3">
                  {line.length > 60 ? line.slice(0, 60) + "..." : line}
                </h2>
                <p className="text-gray-600 leading-relaxed">{line}</p>
              </div>
            ))
          )}
        </div>

        <footer className="mt-12 pt-8 border-t border-gray-200 text-center">
          <p className="text-gray-500 text-sm">
            Built with Ahbee Studio &copy; {new Date().getFullYear()}
          </p>
        </footer>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Website Builder</h1>
          <p className="text-muted-foreground">
            Create and edit your website with AI-powered copy
          </p>
        </div>
        <div className="flex gap-2">
          <Button onClick={createProject}>
            <Plus className="w-4 h-4 mr-2" />
            New Project
          </Button>
          <Button variant="outline" onClick={() => setViewMode("preview")} disabled={!siteName}>
            <Eye className="w-4 h-4 mr-2" />
            Preview
          </Button>
        </div>
      </div>

      {error && (
        <div className="flex items-start gap-3 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm">
          <AlertTriangle className="w-4 h-4 text-destructive shrink-0 mt-0.5" />
          <p className="text-destructive">{error}</p>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Existing projects */}
        <div className="lg:col-span-3">
          <Card>
            <CardHeader>
              <CardTitle>Your Projects</CardTitle>
              <CardDescription>{projects.length} project(s)</CardDescription>
            </CardHeader>
            <CardContent>
              {loadingProjects ? (
                <div className="flex items-center justify-center py-6">
                  <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
                </div>
              ) : (
                <div className="space-y-2">
                  {projects.length === 0 ? (
                    <p className="text-xs text-muted-foreground text-center py-4">
                      No website projects yet. Fill in the editor and click Save to create your
                      first one.
                    </p>
                  ) : (
                    projects.map((project) => (
                      <div
                        key={project.id}
                        className={cn(
                          "group w-full flex items-center gap-2 px-3 py-2 rounded-lg text-sm transition-colors border",
                          activeProject?.id === project.id
                            ? "bg-accent text-accent-foreground border-transparent"
                            : "border-border text-sidebar-foreground hover:bg-sidebar-accent"
                        )}
                      >
                        <button
                          onClick={() => selectProject(project)}
                          className="flex items-center gap-3 flex-1 min-w-0 text-left"
                        >
                          <Globe className="w-4 h-4 shrink-0 opacity-50" />
                          <span className="truncate">{project.name}</span>
                        </button>
                        <button
                          onClick={() => deleteProject(project)}
                          className="shrink-0 p-1 rounded text-muted-foreground hover:text-destructive opacity-0 group-hover:opacity-100 transition-opacity"
                          aria-label="Delete project"
                          title="Delete project"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))
                  )}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Editor */}
        <div className="lg:col-span-9">
          <Card>
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <CardTitle>Website Editor</CardTitle>
                  <CardDescription>
                    {activeProject
                      ? `Editing "${activeProject.name}"`
                      : "New project — fill in the details and save"}
                  </CardDescription>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={saveProject}
                  disabled={saving || !siteName.trim()}
                >
                  {saving ? (
                    <Loader2 className="w-3 h-3 mr-1 animate-spin" />
                  ) : savedFlash ? (
                    <Check className="w-3 h-3 mr-1 text-green-500" />
                  ) : (
                    <Save className="w-3 h-3 mr-1" />
                  )}
                  {savedFlash ? "Saved" : "Save"}
                </Button>
              </div>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>Site Name</Label>
                  <Input
                    value={siteName}
                    onChange={(e) => setSiteName(e.target.value)}
                    placeholder="My Business"
                  />
                </div>
                <div className="space-y-2">
                  <Label>Website Type</Label>
                  <Select value={websiteType} onValueChange={setWebsiteType}>
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="Select type" />
                    </SelectTrigger>
                    <SelectContent>
                      {websiteTypes.map((t) => (
                        <SelectItem key={t.value} value={t.value}>
                          {t.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="space-y-2">
                <Label>Description</Label>
                <Textarea
                  value={siteDescription}
                  onChange={(e) => setSiteDescription(e.target.value)}
                  placeholder="Describe your business..."
                  className="min-h-[100px]"
                />
              </div>

              <div className="space-y-2">
                <Label>Layout Style</Label>
                <Select value={layout} onValueChange={setLayout}>
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Select layout" />
                  </SelectTrigger>
                  <SelectContent>
                    {layouts.map((l) => (
                      <SelectItem key={l.value} value={l.value}>
                        {l.label} - {l.description}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label>Website Copy</Label>
                <Button
                  onClick={generateCopy}
                  disabled={generating || !siteName.trim()}
                  className="w-full sm:w-auto"
                >
                  {generating ? (
                    <>
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" /> Generating...
                    </>
                  ) : (
                    "Generate AI Copy"
                  )}
                </Button>
                <Textarea
                  value={siteCopy}
                  onChange={(e) => setSiteCopy(e.target.value)}
                  placeholder="Your website content... Generate with AI or write your own."
                  className="min-h-[300px] font-mono text-sm"
                />
              </div>
            </CardContent>
            <CardFooter>
              <p className="text-xs text-muted-foreground">
                Websites are saved to your account. Publishing requires a separate hosting
                integration — nothing is published automatically.
              </p>
            </CardFooter>
          </Card>
        </div>
      </div>

      {viewMode === "preview" && (
        <div className="fixed inset-0 z-50 bg-background flex flex-col">
          <div className="p-4 border-b border-border flex items-center justify-between gap-3">
            <h2 className="font-bold truncate">Preview: {siteName || "My Website"}</h2>
            <div className="flex gap-2 shrink-0">
              <Button variant="outline" onClick={() => setViewMode("editor")}>
                <Code className="w-4 h-4 mr-1" />
                Edit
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
          <div className="flex-1 overflow-auto p-4 sm:p-8">{renderPreview()}</div>
        </div>
      )}
    </div>
  );
}
