import { useCallback, useEffect, useState } from "react";
import { Archive, CalendarDays, CheckCircle2, Circle, Plus, Save, Trash2 } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

type Task = { id: string; description: string; deadline: string | null; completed: boolean; completed_at: string | null };
type Project = { id: string; user_id: string; client_id: string; name: string; description: string; start_date: string | null; deadline: string | null; priority: string; status: string; requirements: string; notes: string; archived: boolean; client_project_tasks: Task[] };
type ProjectForm = Omit<Project, "id" | "user_id" | "client_id" | "client_project_tasks">;

const blankProject: ProjectForm = { name: "", description: "", start_date: "", deadline: "", priority: "Medium", status: "Not started", requirements: "", notes: "", archived: false };
const statuses = ["Not started", "In progress", "Awaiting client feedback", "Completed", "On hold", "Cancelled"];
const priorities = ["Low", "Medium", "High", "Urgent"];
const dueState = (date: string | null) => {
  if (!date) return "";
  const days = (new Date(`${date}T23:59:59`).getTime() - Date.now()) / 86400000;
  if (days < 0) return "Overdue";
  if (days <= 7) return "Due soon";
  return "";
};

export function ClientProjects({ userId, clientId, clientName }: { userId: string; clientId: string; clientName: string }) {
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [showArchived, setShowArchived] = useState(false);
  const [statusFilter, setStatusFilter] = useState("");
  const [priorityFilter, setPriorityFilter] = useState("");
  const [deadlineFilter, setDeadlineFilter] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [form, setForm] = useState<ProjectForm>(blankProject);
  const [taskText, setTaskText] = useState<Record<string, string>>({});
  const [taskDeadline, setTaskDeadline] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    setLoading(true);
    const { data, error: queryError } = await supabase.from("client_projects").select("*").eq("client_id", clientId).eq("user_id", userId).order("created_at", { ascending: false });
    if (queryError) setError(queryError.message);
    else if (!data?.length) setProjects([]);
    else {
      const { data: taskRows, error: taskError } = await supabase.from("client_project_tasks").select("*").in("project_id", data.map((project) => project.id)).eq("user_id", userId).order("position");
      if (taskError) setError(taskError.message);
      else setProjects(data.map((project) => ({ ...project, client_project_tasks: (taskRows || []).filter((task) => task.project_id === project.id) })) as Project[]);
    }
    setLoading(false);
  }, [clientId, userId]);

  useEffect(() => { void load(); }, [load]);

  const openNew = () => { setEditing("new"); setForm(blankProject); setError(""); };
  const openEdit = (project: Project) => {
    setEditing(project.id);
    setForm({ name: project.name, description: project.description, start_date: project.start_date || "", deadline: project.deadline || "", priority: project.priority, status: project.status, requirements: project.requirements, notes: project.notes, archived: project.archived });
  };

  const saveProject = async () => {
    if (!form.name.trim()) return;
    setBusy(true); setError("");
    const payload = { ...form, name: form.name.trim(), start_date: form.start_date || null, deadline: form.deadline || null, updated_at: new Date().toISOString() };
    const result = editing === "new"
      ? await supabase.from("client_projects").insert({ ...payload, user_id: userId, client_id: clientId })
      : await supabase.from("client_projects").update(payload).eq("id", editing!).eq("user_id", userId);
    if (result.error) setError(result.error.message);
    else { setEditing(null); await load(); }
    setBusy(false);
  };

  const addTask = async (projectId: string) => {
    const description = (taskText[projectId] || "").trim();
    if (!description) return;
    setBusy(true); setError("");
    const { error: insertError } = await supabase.from("client_project_tasks").insert({ user_id: userId, project_id: projectId, description, deadline: taskDeadline[projectId] || null });
    if (insertError) setError(insertError.message);
    else { setTaskText((current) => ({ ...current, [projectId]: "" })); setTaskDeadline((current) => ({ ...current, [projectId]: "" })); await load(); }
    setBusy(false);
  };

  const toggleTask = async (task: Task) => {
    setBusy(true); setError("");
    const completed = !task.completed;
    const { error: updateError } = await supabase.from("client_project_tasks").update({ completed, completed_at: completed ? new Date().toISOString() : null, updated_at: new Date().toISOString() }).eq("id", task.id).eq("user_id", userId);
    if (updateError) setError(updateError.message);
    else await load();
    setBusy(false);
  };

  const deleteProject = async (projectId: string) => {
    if (!window.confirm("Permanently delete this project and its task checklist?")) return;
    setBusy(true);
    const { error: deleteError } = await supabase.from("client_projects").delete().eq("id", projectId).eq("user_id", userId);
    if (deleteError) setError(deleteError.message); else await load();
    setBusy(false);
  };

  const visible = projects.filter((project) => {
    if (!showArchived && project.archived) return false;
    if (statusFilter && project.status !== statusFilter) return false;
    if (priorityFilter && project.priority !== priorityFilter) return false;
    if (deadlineFilter === "overdue" && !(project.deadline && new Date(`${project.deadline}T23:59:59`).getTime() < Date.now())) return false;
    if (deadlineFilter === "soon" && dueState(project.deadline) !== "Due soon") return false;
    return true;
  });

  return <Card className="min-w-0 border-border bg-card text-card-foreground"><CardHeader className="gap-3 sm:flex-row sm:items-center sm:justify-between"><div><CardTitle>Projects · {clientName}</CardTitle><p className="mt-1 text-sm text-muted-foreground">Project plans, requirements, tasks and editable notes.</p></div><Button onClick={openNew}><Plus className="mr-2 size-4" />New project</Button></CardHeader>
    <CardContent className="space-y-4">
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <select aria-label="Filter projects by status" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} className="h-10 min-w-0 rounded-lg border border-input bg-background px-3 text-sm text-foreground"><option value="">All statuses</option>{statuses.map((value) => <option key={value}>{value}</option>)}</select>
        <select aria-label="Filter projects by priority" value={priorityFilter} onChange={(event) => setPriorityFilter(event.target.value)} className="h-10 min-w-0 rounded-lg border border-input bg-background px-3 text-sm text-foreground"><option value="">All priorities</option>{priorities.map((value) => <option key={value}>{value}</option>)}</select>
        <select aria-label="Filter projects by deadline" value={deadlineFilter} onChange={(event) => setDeadlineFilter(event.target.value)} className="h-10 min-w-0 rounded-lg border border-input bg-background px-3 text-sm text-foreground"><option value="">Any deadline</option><option value="soon">Due within 7 days</option><option value="overdue">Overdue</option></select>
        <Button variant="outline" onClick={() => setShowArchived((value) => !value)}><Archive className="mr-2 size-4" />{showArchived ? "Hide archived" : "Show archived"}</Button>
      </div>
      {error && <p role="alert" className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}
      {editing && <section className="space-y-3 rounded-2xl border border-primary/30 bg-primary/5 p-4">
        <h3 className="font-semibold">{editing === "new" ? "Create project" : "Edit project"}</h3>
        <div className="grid gap-3 sm:grid-cols-2"><div className="space-y-1"><Label>Project name</Label><Input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} maxLength={160} /></div><div className="space-y-1"><Label>Start date</Label><Input type="date" value={form.start_date || ""} onChange={(event) => setForm({ ...form, start_date: event.target.value })} /></div><div className="space-y-1"><Label>Deadline</Label><Input type="date" value={form.deadline || ""} onChange={(event) => setForm({ ...form, deadline: event.target.value })} /></div><div className="grid grid-cols-2 gap-2"><div className="space-y-1"><Label>Priority</Label><select value={form.priority} onChange={(event) => setForm({ ...form, priority: event.target.value })} className="h-10 w-full rounded-lg border border-input bg-background px-2 text-sm text-foreground">{priorities.map((value) => <option key={value}>{value}</option>)}</select></div><div className="space-y-1"><Label>Status</Label><select value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value })} className="h-10 w-full rounded-lg border border-input bg-background px-2 text-sm text-foreground">{statuses.map((value) => <option key={value}>{value}</option>)}</select></div></div></div>
        <div className="space-y-1"><Label>Description</Label><Textarea value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} /></div><div className="space-y-1"><Label>Client requirements</Label><Textarea value={form.requirements} onChange={(event) => setForm({ ...form, requirements: event.target.value })} /></div><div className="space-y-1"><Label>Project notes</Label><Textarea value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} placeholder="Notes stay editable after project completion." /></div>
        <div className="flex flex-wrap gap-2"><Button disabled={busy || !form.name.trim()} onClick={() => void saveProject()}><Save className="mr-2 size-4" />Save project</Button><Button variant="outline" onClick={() => setEditing(null)}>Cancel</Button></div>
      </section>}
      {loading ? <p className="py-8 text-center text-sm text-muted-foreground">Loading projects…</p> : visible.length === 0 ? <p className="rounded-xl bg-muted p-5 text-center text-sm text-muted-foreground">No projects match these filters yet.</p> : <div className="space-y-3">{visible.map((project) => {
        const done = project.client_project_tasks.filter((task) => task.completed).length;
        const progress = project.client_project_tasks.length ? Math.round(done / project.client_project_tasks.length * 100) : 0;
        const due = dueState(project.deadline);
        return <article key={project.id} className="min-w-0 rounded-2xl border border-border p-4">
          <div className="flex flex-wrap items-start justify-between gap-3"><div className="min-w-0"><h3 className="break-words text-lg font-semibold">{project.name}</h3><p className="mt-1 break-words text-sm text-muted-foreground">{project.description || "No description"}</p><p className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground"><span>{project.priority} priority</span><span>·</span><span>{project.status}</span>{project.deadline && <><span>·</span><span className={due === "Overdue" ? "font-semibold text-destructive" : due ? "font-semibold text-amber-600 dark:text-amber-400" : ""}><CalendarDays className="mr-1 inline size-3" />{new Date(`${project.deadline}T00:00:00`).toLocaleDateString()}{due ? ` · ${due}` : ""}</span></>}</p></div><div className="flex flex-wrap gap-2"><Button size="sm" variant="outline" onClick={() => openEdit(project)}>Edit</Button><Button size="sm" variant="outline" onClick={async () => { setBusy(true); const { error: archiveError } = await supabase.from("client_projects").update({ archived: !project.archived, updated_at: new Date().toISOString() }).eq("id", project.id).eq("user_id", userId); if (archiveError) setError(archiveError.message); else await load(); setBusy(false); }}>{project.archived ? "Unarchive" : "Archive"}</Button><Button size="sm" variant="destructive" aria-label={`Delete ${project.name}`} onClick={() => void deleteProject(project.id)}><Trash2 className="size-4" /></Button></div></div>
          <div className="mt-4"><div className="mb-1 flex justify-between text-xs text-muted-foreground"><span>Task completion</span><span>{progress}% · {done}/{project.client_project_tasks.length}</span></div><div className="h-2 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-primary transition-[width]" style={{ width: `${progress}%` }} /></div></div>
          {project.requirements && <div className="mt-4 rounded-xl bg-muted/60 p-3"><p className="text-xs font-semibold uppercase text-muted-foreground">Client requirements</p><p className="mt-1 whitespace-pre-wrap break-words text-sm">{project.requirements}</p></div>}
          <div className="mt-4 space-y-2"><h4 className="text-sm font-semibold">Deliverables &amp; tasks</h4>{project.client_project_tasks.map((task) => { const taskDue = dueState(task.deadline); return <div key={task.id} className="flex min-w-0 items-start gap-2 rounded-lg border border-border/70 p-2"><button type="button" aria-label={task.completed ? "Mark task incomplete" : "Complete task"} disabled={busy} onClick={() => void toggleTask(task)} className="mt-0.5 shrink-0 text-primary">{task.completed ? <CheckCircle2 className="size-5" /> : <Circle className="size-5" />}</button><div className="min-w-0 flex-1"><p className={`break-words text-sm ${task.completed ? "text-muted-foreground line-through" : ""}`}>{task.description}</p>{(task.deadline || task.completed_at) && <p className={`mt-1 text-xs ${taskDue === "Overdue" && !task.completed ? "text-destructive" : "text-muted-foreground"}`}>{task.deadline && `Due ${new Date(`${task.deadline}T00:00:00`).toLocaleDateString()}${taskDue && !task.completed ? ` · ${taskDue}` : ""}`}{task.completed_at && ` · Completed ${new Date(task.completed_at).toLocaleDateString()}`}</p>}</div></div>; })}
            <div className="grid gap-2 sm:grid-cols-[1fr_160px_auto]"><Input aria-label="Task description" placeholder="Add a requirement or deliverable…" value={taskText[project.id] || ""} onChange={(event) => setTaskText((current) => ({ ...current, [project.id]: event.target.value }))} /><Input aria-label="Optional task deadline" type="date" value={taskDeadline[project.id] || ""} onChange={(event) => setTaskDeadline((current) => ({ ...current, [project.id]: event.target.value }))} /><Button variant="outline" disabled={busy || !(taskText[project.id] || "").trim()} onClick={() => void addTask(project.id)}><Plus className="mr-1 size-4" />Add task</Button></div>
          </div>
        </article>;
      })}</div>}
    </CardContent>
  </Card>;
}

export default ClientProjects;
