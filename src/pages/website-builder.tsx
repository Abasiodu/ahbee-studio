"use client";

import { useState, useEffect } from "react";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { callOpenRouter } from "@/lib/api";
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Globe,
  Layout,
  FileText,
  Save,
  Eye,
  Code,
  Palette,
  Plus,
  Trash2,
  ArrowUp,
  Download,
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
  const [loading, setLoading] = useState(false);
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
    const { data } = await supabase
      .from("website_projects")
      .select("*")
      .eq("user_id", user.id)
      .order("updated_at", { ascending: false });
    setProjects(data || []);
  };

  const createProject = () => {
    setActiveProject(null);
    setSiteName("");
    setSiteDescription("");
    setWebsiteType("business");
    setLayout("modern");
    setSiteCopy("");
    setViewMode("editor");
  };

  const saveProject = async () => {
    if (!user) return;
    setLoading(true);

    const projectData = {
      user_id: user.id,
      name: siteName,
      description: siteDescription,
      website_type: websiteType,
      copy: siteCopy,
      layout,
      published: false,
    };

    if (activeProject) {
      await supabase
        .from("website_projects")
        .update({ ...projectData, updated_at: new Date().toISOString() })
        .eq("id", activeProject.id);
    } else {
      const { data } = await supabase
        .from("website_projects")
        .insert(projectData)
        .select()
        .single();
      if (data) setActiveProject(data);
    }

    setLoading(false);
    loadProjects();
  };

  const generateCopy = async () => {
    if (!siteName.trim()) return;
    setLoading(true);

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
            content: "You are an expert website copywriter. Create compelling, conversion-focused website copy.",
          },
          { role: "user", content: prompt },
        ],
        { model: "openrouter/auto", temperature: 0.7, max_tokens: 2000 }
      );
      setSiteCopy(response);
    } catch (err: any) {
      alert(`Error generating copy: ${err.message}`);
    } finally {
      setLoading(false);
    }
  };

  const selectProject = (project: any) => {
    setActiveProject(project);
    setSiteName(project.name);
    setSiteDescription(project.description || "");
    setWebsiteType(project.website_type);
    setLayout(project.layout || "modern");
    setSiteCopy(project.copy || "");
    setViewMode("editor");
  };

  const renderPreview = () => {
    const copyLines = siteCopy.split("\n").filter(Boolean);
    return (
      <div className="bg-white p-8 rounded-xl shadow-2xl border border-gray-200">
        <header className="mb-8">
          <h1 className="text-4xl font-bold text-gray-900">{siteName || "My Website"}</h1>
          {siteDescription && (
            <p className="text-gray-600 mt-2">{siteDescription}</p>
          )}
        </header>

        <div className="space-y-8">
          {copyLines.map((line, i) => (
            <div key={i} className="pb-6 border-b border-gray-100 last:border-0">
              <h2 className="text-2xl font-semibold text-gray-900 mb-3">
                {line.length > 60 ? line.slice(0, 60) + "..." : line}
              </h2>
              <p className="text-gray-600 leading-relaxed">
                {line}
              </p>
            </div>
          ))}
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
          <Button
            onClick={createProject}
            disabled={loading}
          >
            <Plus className="w-4 h-4 mr-2" />
            New Project
          </Button>
          <Button
            onClick={() => setViewMode("preview")}
            disabled={!siteName}
          >
            <Eye className="w-4 h-4 mr-2" />
            Preview
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Existing projects */}
        <div className="lg:col-span-3">
          <Card>
            <CardHeader>
              <CardTitle>Your Projects</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-2">
                {projects.length === 0 ? (
                  <p className="text-xs text-muted-foreground text-center py-4">
                    No website projects yet
                  </p>
                ) : (
                  projects.map((project) => (
                    <button
                      key={project.id}
                      onClick={() => selectProject(project)}
                      className={cn(
                        "w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm transition-colors border",
                        activeProject?.id === project.id
                          ? "bg-accent text-accent-foreground border-transparent"
                          : "border-border text-sidebar-foreground hover:bg-sidebar-accent"
                      )}
                    >
                      <Globe className="w-4 h-4 shrink-0 opacity-50" />
                      <span className="truncate">{project.name}</span>
                    </button>
                  ))
                )}
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Editor */}
        <div className="lg:col-span-9">
          <Card>
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle>Website Editor</CardTitle>
                  <CardDescription>
                    Edit your website content and settings
                  </CardDescription>
                </div>
                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={saveProject}
                    disabled={loading || !siteName}
                  >
                    <Save className="w-3 h-3 mr-1" />
                    Save
                  </Button>
                </div>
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
                <div className="flex gap-2">
                  <Button
                    onClick={generateCopy}
                    disabled={loading || !siteName.trim()}
                    className="flex-1"
                  >
                    {loading ? "Generating..." : "Generate AI Copy"}
                  </Button>
                </div>
                <Textarea
                  value={siteCopy}
                  onChange={(e) => setSiteCopy(e.target.value)}
                  placeholder="Your website content..."
                  className="min-h-[300px] font-mono text-sm"
                />
              </div>
            </CardContent>
            <CardFooter>
              <p className="text-xs text-muted-foreground">
                Websites are saved to your account. Publishing requires a separate hosting integration.
              </p>
            </CardFooter>
          </Card>
        </div>
      </div>

      {viewMode === "preview" && (
        <div className="fixed inset-0 z-50 bg-background flex flex-col">
          <div className="p-4 border-b border-border flex items-center justify-between">
            <h2 className="font-bold">Preview: {siteName || "My Website"}</h2>
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => setViewMode("editor")}>
                <Code className="w-4 h-4 mr-1" />
                Edit
              </Button>
              <Button onClick={saveProject} disabled={loading || !siteName}>
                <Save className="w-4 h-4 mr-1" />
                Save
              </Button>
            </div>
          </div>
          <div className="flex-1 overflow-auto p-8">
            {renderPreview()}
          </div>
        </div>
      )}
    </div>
  );
}

function cn(...classes: (string | boolean | undefined)[]): string {
  return classes.filter(Boolean).join(" ");
}