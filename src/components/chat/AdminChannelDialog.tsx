"use client";

import { useState, useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { useToast } from "@/components/ui/use-toast";
import { useAuth } from "@/hooks/useAuth";
import {
  createChatRoom,
  updateChatRoom,
  uploadChannelImage,
  isChatAdmin,
} from "@/lib/chat";
import { Image as ImageIcon } from "lucide-react";

const channelFormSchema = z.object({
  name: z.string().min(2, "Channel name must be at least 2 characters").max(100),
  description: z.string().max(500).optional().or(z.literal("")),
  member_posting: z.boolean(),
  visibility: z.enum(["public", "private"]),
  membership_policy: z.enum(["open", "approval_required"]),
});

type ChannelFormValues = z.infer<typeof channelFormSchema>;

type AdminChannelDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess: () => void;
  editingRoom?: {
    id: string;
    name: string;
    description: string | null;
    image_url: string | null;
    visibility: string;
    membership_policy: string;
    member_posting: boolean;
  } | null;
};

export function AdminChannelDialog({
  open,
  onOpenChange,
  onSuccess,
  editingRoom,
}: AdminChannelDialogProps) {
  const { user } = useAuth();
  const { toast } = useToast();
  const [isAdmin, setIsAdmin] = useState<boolean | null>(null);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const form = useForm<ChannelFormValues>({
    resolver: zodResolver(channelFormSchema),
    defaultValues: {
      name: "",
      description: "",
      visibility: "public",
      membership_policy: "open",
      member_posting: true,
    },
  });

  const isEditing = !!editingRoom;

  useEffect(() => {
    if (open) {
      isChatAdmin()
        .then(setIsAdmin)
        .catch(() => setIsAdmin(false));
    }
  }, [open]);

  useEffect(() => {
    if (editingRoom) {
      form.reset({
        name: editingRoom.name,
        member_posting: editingRoom.member_posting,
        description: editingRoom.description ?? "",
        visibility: (editingRoom.visibility as "public" | "private") ?? "public",
        membership_policy: (editingRoom.membership_policy as "open" | "approval_required") ?? "open",
      });
      setImagePreview(editingRoom.image_url ?? null);
    } else {
      form.reset({
        name: "",
        description: "",
        visibility: "public",
        membership_policy: "open",
        member_posting: true,
      });
      setImagePreview(null);
    }
    setImageFile(null);
  }, [editingRoom, form, open]);

  const handleImageSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      toast({ title: "Invalid file", description: "Please upload an image file.", variant: "destructive" });
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast({ title: "File too large", description: "Image must be under 5MB.", variant: "destructive" });
      return;
    }
    setImageFile(file);
    setImagePreview(URL.createObjectURL(file));
  };

  const removeImage = () => {
    setImageFile(null);
    setImagePreview(null);
    if (imagePreview && !editingRoom?.image_url) {
      URL.revokeObjectURL(imagePreview);
    }
  };

  const onSubmit = async (values: ChannelFormValues) => {
    if (!user) return;
    setSaving(true);

    try {
      let imageUrl = editingRoom?.image_url ?? null;

      if (isEditing && editingRoom) {
        if (imageFile) {
          imageUrl = await uploadChannelImage(imageFile, editingRoom.id);
        } else if (!imagePreview) {
          imageUrl = null;
        }

        await updateChatRoom(editingRoom.id, {
          name: values.name,
          description: values.description || null,
          image_url: imageUrl,
          visibility: values.visibility,
          membership_policy: values.membership_policy,
          member_posting: values.member_posting,
        });
        toast({ title: "Channel updated", description: `Channel #${values.name} has been updated.` });
      } else {
        const newRoom = await createChatRoom(
          values.name,
          values.description || null,
          null,
          values.visibility,
          values.membership_policy,
          values.member_posting
        );

        if (imageFile) {
          imageUrl = await uploadChannelImage(imageFile, newRoom.id);
          await updateChatRoom(newRoom.id, { image_url: imageUrl });
        }
        toast({ title: "Channel created", description: `Channel #${values.name} is now available.` });
      }

      onSuccess();
      onOpenChange(false);
      form.reset();
      setImageFile(null);
      setImagePreview(null);
    } catch (err: any) {
      toast({
        title: "Error",
        description: err?.message || "Could not save channel. Please verify you have administrator permissions.",
        variant: "destructive",
      });
    } finally {
      setSaving(false);
    }
  };

  if (!open) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[90dvh] w-[calc(100%-1rem)] max-w-2xl flex-col overflow-hidden p-4 sm:p-6">
        <DialogHeader className="shrink-0">
          <DialogTitle>{isEditing ? "Edit Channel" : "Create Channel"}</DialogTitle>
          <DialogDescription className="break-words">
            {isEditing
              ? "Update channel details, visibility, or membership requirements."
              : "Create a new custom channel. Choose whether it is open to all or requires approval."}
          </DialogDescription>
        </DialogHeader>

        {isAdmin === false ? (
          <div className="py-6 text-center text-sm text-destructive">
            You do not have administrator permissions to manage channels.
          </div>
        ) : (
          <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto overscroll-contain px-0.5">
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" {...form.register("member_posting")} /> Allow members to post messages</label>
              <FormField
                control={form.control}
                name="name"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Channel name</FormLabel>
                    <FormControl>
                      <Input {...field} placeholder="e.g. Growth Hacking" />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="description"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Description</FormLabel>
                    <FormControl>
                      <textarea
                        {...field}
                        rows={3}
                        className="flex w-full rounded-md border border-input bg-background px-3 py-2 text-base ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 md:text-sm"
                        placeholder="Briefly describe what this channel is about…"
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="visibility"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Visibility</FormLabel>
                    <Select onValueChange={field.onChange} value={field.value}>
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue placeholder="Select visibility" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        <SelectItem value="public">Public (listed to everyone)</SelectItem>
                        <SelectItem value="private">Private (hidden from non-members)</SelectItem>
                      </SelectContent>
                    </Select>
                    <FormDescription>
                      Public channels appear in the channels directory. Private channels are only visible to approved members and admins.
                    </FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="membership_policy"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Membership policy</FormLabel>
                    <Select onValueChange={field.onChange} value={field.value}>
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue placeholder="Select policy" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        <SelectItem value="open">Open (any registered user can join)</SelectItem>
                        <SelectItem value="approval_required">Approval required (admin must approve requests)</SelectItem>
                      </SelectContent>
                    </Select>
                    <FormDescription>
                      In approval-required channels, non-members cannot read or post messages until the administrator approves their request.
                    </FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <div className="rounded-xl border border-input bg-muted/20 p-4">
                <div className="flex items-center gap-2 mb-3">
                  <ImageIcon className="h-4 w-4 text-orange-600" />
                  <span className="text-sm font-semibold">Channel Image (optional)</span>
                </div>
                <div className="flex items-center gap-4">
                  {imagePreview ? (
                    <div className="relative group shrink-0">
                      <img
                        src={imagePreview}
                        alt="Channel avatar"
                        className="h-16 w-16 rounded-xl object-cover border border-border"
                      />
                      <button
                        type="button"
                        onClick={removeImage}
                        className="absolute -top-1.5 -right-1.5 rounded-full bg-destructive text-white p-0.5 text-xs shadow hover:bg-destructive/90"
                        title="Remove image"
                      >
                        ✕
                      </button>
                    </div>
                  ) : (
                    <div className="h-16 w-16 rounded-xl border-2 border-dashed border-border flex items-center justify-center text-muted-foreground shrink-0">
                      <ImageIcon className="h-6 w-6" />
                    </div>
                  )}

                  <div className="space-y-1">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => document.getElementById("channel-img-input")?.click()}
                    >
                      {imageFile || imagePreview ? "Change image" : "Upload image"}
                    </Button>
                    <p className="text-xs text-muted-foreground">PNG, JPG or WebP up to 5MB.</p>
                  </div>
                  <input
                    id="channel-img-input"
                    type="file"
                    className="hidden"
                    accept="image/*"
                    onChange={handleImageSelect}
                  />
                </div>
              </div>

              <DialogFooter className="sticky bottom-0 -mx-0.5 flex-col-reverse border-t bg-background/95 pt-3 backdrop-blur sm:flex-row">
                <Button type="button" variant="outline" onClick={() => onOpenChange(false)} className="w-full sm:w-auto">
                  Cancel
                </Button>
                <Button
                  type="submit"
                  disabled={saving}
                  className="w-full bg-orange-600 text-white hover:bg-orange-700 sm:w-auto"
                >
                  {saving ? "Publishing…" : isEditing ? "Save changes" : "Publish channel"}
                </Button>
              </DialogFooter>
            </form>
          </Form>
        )}
      </DialogContent>
    </Dialog>
  );
}