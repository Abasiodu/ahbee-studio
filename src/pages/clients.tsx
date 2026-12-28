"use client";

import { useState, useEffect } from "react";
import { useAuth } from "@/hooks/useAuth";
import { ClientProjects } from "@/components/clients/ClientProjects";
import { supabase } from "@/lib/supabase";
import { useSubscription } from "@/hooks/useSubscription";
import { formatDate } from "@/lib/utils";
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
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Users,
  Plus,
  Edit2,
  Trash2,
  Loader2,
  AlertTriangle,
} from "lucide-react";

type Client = {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  website: string | null;
  business_name: string | null;
  services: string[] | null;
  status: string;
  notes: string | null;
  created_at: string;
};

const statuses = ["Active", "Inactive", "Prospect", "Former"];

const emptyForm = {
  name: "",
  email: "",
  phone: "",
  website: "",
  business_name: "",
  services: "",
  status: "Active",
  notes: "",
};

export default function ClientsPage() {
  const { user } = useAuth();
  const { loading: planLoading } = useSubscription();
  // Clients are a Free feature — every signed-in user can manage them.
  const canManageClients = true;
  const [clients, setClients] = useState<Client[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Client | null>(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [projectsFor, setProjectsFor] = useState<Client | null>(null);
  const [formData, setFormData] = useState(emptyForm);

  useEffect(() => {
    if (!user || planLoading) return;
    loadClients();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, planLoading]);

  const loadClients = async () => {
    if (!user) return;
    setLoading(true);
    const { data, error: loadError } = await supabase
      .from("clients")
      .select("*")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false });
    if (loadError) {
      setError(`Could not load clients: ${loadError.message}`);
    }
    setClients(data || []);
    setLoading(false);
  };

  const openCreate = () => {
    if (!canManageClients) return;
    setEditing(null);
    setFormData(emptyForm);
    setError(null);
    setOpen(true);
  };

  const openEdit = (client: Client) => {
    if (!canManageClients) return;
    setEditing(client);
    setFormData({
      name: client.name || "",
      email: client.email || "",
      phone: client.phone || "",
      website: client.website || "",
      business_name: client.business_name || "",
      services: client.services ? client.services.join(", ") : "",
      status: client.status || "Active",
      notes: client.notes || "",
    });
    setError(null);
    setOpen(true);
  };

  const filteredClients = clients.filter((c) => {
    const matchesSearch =
      c.name.toLowerCase().includes(search.toLowerCase()) ||
      (c.business_name && c.business_name.toLowerCase().includes(search.toLowerCase())) ||
      (c.email && c.email.toLowerCase().includes(search.toLowerCase()));
    const matchesStatus = !statusFilter || c.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  const saveClient = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !canManageClients) return;
    setSaving(true);
    setError(null);

    const services = formData.services
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

    const payload = {
      name: formData.name,
      email: formData.email || null,
      phone: formData.phone || null,
      website: formData.website || null,
      business_name: formData.business_name || null,
      services,
      status: formData.status,
      notes: formData.notes || null,
    };

    let saveError: any = null;
    if (editing) {
      const res = await supabase
        .from("clients")
        .update({ ...payload, updated_at: new Date().toISOString() })
        .eq("id", editing.id);
      saveError = res.error;
    } else {
      const res = await supabase.from("clients").insert({ user_id: user.id, ...payload });
      saveError = res.error;
    }

    setSaving(false);
    if (saveError) {
      setError(`Could not save client: ${saveError.message}`);
      return;
    }

    setOpen(false);
    setEditing(null);
    loadClients();
  };

  const deleteClient = async (id: string) => {
    if (!canManageClients) return;
    if (!window.confirm("Are you sure you want to delete this client?")) return;
    await supabase.from("clients").delete().eq("id", id);
    loadClients();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Client Management</h1>
          <p className="text-muted-foreground">
            Manage your client relationships and track project status
          </p>
        </div>
        <Button onClick={openCreate} disabled={!canManageClients}>
          <Plus className="w-4 h-4 mr-2" />
          Add Client
        </Button>
      </div>

      {error && (
        <div className="flex items-start gap-3 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm">
          <AlertTriangle className="w-4 h-4 text-destructive shrink-0 mt-0.5" />
          <p className="text-destructive">{error}</p>
        </div>
      )}

      {projectsFor && user && <ClientProjects key={projectsFor.id} userId={user.id} clientId={projectsFor.id} clientName={projectsFor.name} />}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-3">
          <Card>
            <CardHeader>
              <CardTitle>Filters</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label>Search</Label>
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search clients..."
                />
              </div>
              <div className="space-y-2">
                <Label>Status</Label>
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="w-full p-2 border rounded-lg bg-input"
                >
                  <option value="">All statuses</option>
                  {statuses.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
              <p className="text-xs text-muted-foreground">
                {clients.length} total client(s) in your account.
              </p>
            </CardContent>
          </Card>
        </div>

        <div className="lg:col-span-9">
          <Card>
            <CardHeader>
              <CardTitle>Clients</CardTitle>
              <CardDescription>{filteredClients.length} client(s) found</CardDescription>
            </CardHeader>
            <CardContent>
              {loading || planLoading ? (
                <div className="flex items-center justify-center py-10">
                  <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Client</TableHead>
                        <TableHead className="text-center">Business</TableHead>
                        <TableHead className="text-center">Contact</TableHead>
                        <TableHead className="text-center">Status</TableHead>
                        <TableHead className="text-right">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {filteredClients.length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={5} className="text-center py-8 text-muted-foreground">
                            {clients.length === 0
                              ? "No clients yet. Click \"Add Client\" to create your first one."
                              : "No clients match your search or filter."}
                          </TableCell>
                        </TableRow>
                      ) : (
                        filteredClients.map((client) => (
                          <TableRow key={client.id}>
                            <TableCell>
                              <div className="font-medium">{client.name}</div>
                              <div className="text-xs text-muted-foreground">
                                {formatDate(client.created_at)}
                              </div>
                            </TableCell>
                            <TableCell className="text-center">
                              {client.business_name || (
                                <span className="text-muted-foreground text-xs">N/A</span>
                              )}
                            </TableCell>
                            <TableCell className="text-center">
                              {client.email || client.phone || (
                                <span className="text-muted-foreground text-xs">N/A</span>
                              )}
                            </TableCell>
                            <TableCell className="text-center">
                              <Badge
                                variant={
                                  client.status === "Active"
                                    ? "default"
                                    : client.status === "Prospect"
                                      ? "secondary"
                                      : "outline"
                                }
                              >
                                {client.status}
                              </Badge>
                            </TableCell>
                            <TableCell className="text-right">
                              <div className="flex flex-wrap justify-end gap-1">
                                <Button variant="outline" size="sm" onClick={() => setProjectsFor((current) => current?.id === client.id ? null : client)}>
                                  {projectsFor?.id === client.id ? "Close projects" : "Projects"}
                                </Button>
                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={() => openEdit(client)}
                                  disabled={!canManageClients}
                                >
                                  <Edit2 className="w-3 h-3 mr-1" />
                                  Edit
                                </Button>
                                <Button
                                  variant="destructive"
                                  disabled={!canManageClients}
                                  size="sm"
                                  onClick={() => deleteClient(client.id)}
                                >
                                  <Trash2 className="w-3 h-3" />
                                </Button>
                              </div>
                            </TableCell>
                          </TableRow>
                        ))
                      )}
                    </TableBody>
                  </Table>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editing ? "Edit Client" : "Add New Client"}</DialogTitle>
            <DialogDescription>
              {editing ? "Update client information" : "Add a new client to your database"}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={saveClient} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Full Name</Label>
                <Input
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  required
                />
              </div>
              <div className="space-y-2">
                <Label>Email</Label>
                <Input
                  type="email"
                  value={formData.email}
                  onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Phone</Label>
                <Input
                  type="tel"
                  value={formData.phone}
                  onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                />
              </div>
              <div className="space-y-2">
                <Label>Website</Label>
                <Input
                  type="url"
                  value={formData.website}
                  onChange={(e) => setFormData({ ...formData, website: e.target.value })}
                  placeholder="https://..."
                />
              </div>
            </div>
            <div className="space-y-2">
              <Label>Business Name</Label>
              <Input
                value={formData.business_name}
                onChange={(e) => setFormData({ ...formData, business_name: e.target.value })}
              />
            </div>
            <div className="space-y-2">
              <Label>Services (comma-separated)</Label>
              <Input
                value={formData.services}
                onChange={(e) => setFormData({ ...formData, services: e.target.value })}
                placeholder="e.g. SEO, Social Media, PPC"
              />
            </div>
            <div className="space-y-2">
              <Label>Status</Label>
              <select
                value={formData.status}
                onChange={(e) => setFormData({ ...formData, status: e.target.value })}
                className="w-full p-2 border rounded-lg bg-input"
              >
                {statuses.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-2">
              <Label>Notes</Label>
              <Textarea
                value={formData.notes}
                onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                placeholder="Add notes about this client..."
                className="min-h-[80px]"
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={saving}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving || !canManageClients}>
                {saving ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" /> Saving...
                  </>
                ) : editing ? (
                  "Update Client"
                ) : (
                  "Add Client"
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
