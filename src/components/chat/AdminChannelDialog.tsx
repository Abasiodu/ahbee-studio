"use client";

import { useState } from "react";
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
import {
  Button,
} from "@/components/ui/button";
import {
  Input,
} from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Form,
  FormControl,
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
import { Plus, Trash2, Edit3, Image as ImageIcon, ShieldAlert } from "lucide-react";
import { cn } from "@/lib/utils";

const channelFormSchema = z.object({
  name: z.string().min(2, "Channel name must be at least 2 characters").max(100),
  description: z.string().max(500).optional().or(z.literal("")),
  visibility: z.enum(["public", "private"]),
  membership_policy: z.enum(["open", "approval_required"]),
});

type ChannelFormValues = z.infer<typeof channelFormSchema>;

type AdminChannelDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess: () => void;
  editingRoom?: { id: string; name: string; description: string | null; image_url: string | null; visibility: string; membership_policy: string } | null;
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
  const [uploading, setUploading] = useState(false);

  const form = useForm<ChannelFormValues>({
    resolver: zodResolver(channelFormSchema),
    defaultValues: {
      name: editingRoom?.name ?? "",
      description: editingRoom?.description ?? "",
      visibility: (editingRoom?.visibility as "public" | "private") ?? "public",
      membership_policy: (editingRoom?.membership_policy as "open" | "approval_required") ?? "open",
    },
  });

  const isEditing = !!editingRoom;

  // Check admin status on mount
  const checkAdmin = async () => {
    try {
      const admin = await isChatAdmin();
      setIsAdmin(admin);
    } catch {
      setIsAdmin(false);
    }
  };

  // We check admin status when the dialog opens
  // Using a simple effect-like pattern
  if (open && isAdmin === null) {
    void checkAdmin();
  }

  if (!isAdmin) {
    return null;
  }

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
    if (imagePreview) {
      URL.revokeObjectURL(imagePreview);
    }
  };

  const onSubmit = async (values: ChannelFormValues) => {
    if (!user) return;

    try {
      let imageUrl = editingRoom?.image_url ?? null;

      // Upload new image if one was selected
      if (imageFile) {
        if (!editingRoom) {
          // For new rooms, we need to create first then upload
          // We'll handle this after creation
        } else {
          imageUrl = await uploadChannelImage(imageFile, editingRoom.id);
        }
      }

      if (isEditing && editingRoom) {
        await updateChatRoom(editingRoom.id, {
          name: values.name,
          description: values.description || null,
          image_url: imageUrl,
          visibility: values.visibility,
          membership_policy: values.membership_policy,
        });
        toast({ title: "Channel updated" });
      } else {
        // Create the room first (without image), then upload image
        const newRoom = await createChatRoom(
          values.name,
          values.description || null,
          null,
          values.visibility,
          values.membership_policy
        );

        if (imageFile) {
          imageUrl = await uploadChannelImage(imageFile, newRoom.id);
          await updateChatRoom(newRoom.id, { image_url: imageUrl });
        }
        toast({ title: "Channel created" });
      }

      onSuccess();
      onOpenChange(false);
      form.reset();
      setImageFile(null);
      setImagePreview(null);
    } catch (err: any) {
      toast({ title: "Error", description: err?.message || "Could not save channel.", variant: "destructive" });
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{isEditing ? "Edit Channel" : "Create Channel"}</DialogTitle>
          <DialogDescription>
            {isEditing
              ? "Update the channel details. Changes apply immediately to all members."
              : "Create a new channel. You can set who can join and whether approval is required."}
          </DialogDescription>
        </DialogHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
            <FormField
              control={form.control}
              name="name"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Channel name</FormLabel>
                  <FormControl {...field} placeholder="e.g. Product Launch" />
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
                  <FormControl
                    {...field}
                    asChild
                  >
                    <textarea
                      className="flex h-24 w-full rounded-md border border-input bg-background px-3 py-2 text-base ring-offset-background file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 md:text-sm"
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
                  <Select onValueChange={field.onValue} defaultValue={field.value}>
                    <FormControl>
                      <SelectTrigger>
                        <SelectValue placeholder="Select visibility" />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      <SelectLabel>Visibility</SelectLabel>
                      <SelectItem value="public">Public</SelectItem>
                      <SelectItem value="private">Private</SelectItem>
                    </SelectContent>
                  </Select>
                  <FormDescription>
                    Public channels appear in the channel list for all users.
                    Private channels are only visible to members.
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
                  <Select onValueChange={field.onValue} defaultValue={field.value}>
                    <FormControl>
                      <SelectTrigger>
                        <SelectValue placeholder="Select policy" />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      <SelectLabel>Membership policy</SelectLabel>
                      <SelectItem value="open">Open — anyone can join</SelectItem>
                      <SelectItem value="approval_required">Approval required — admin must approve join requests</SelectItem>
                    </SelectContent>
                  </Select>
                  <FormDescription>
                    Open channels let any registered user join instantly.
                    Approval-required channels need admin approval before users can see messages.
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />

            <div className="rounded-xl border border-input bg-background p-4">
              <div className="flex items-center gap-3 mb-4">
                <ImageIcon className="h-5 w-5 text-muted-foreground" />
                <h3 className="font-semibold">Channel image</h3>
              </div>
              <div className="space-y-3">
                {imagePreview ? (
                  <div className="relative group">
                    <img src={imagePreview} alt="Channel preview" className="h-32 w-32 rounded-xl object-cover border border-border" />
                    <button
                      type="button"
                      onClick={removeImage}
                      className="absolute -top-2 -right-2 rounded-full bg-destructive p-1 text-white hover:bg-destructive/90 transition-colors"
                      aria-label="Remove image"
                    >
                      ✕
                    </button>
                  </div>
                ) : (
                  <div className="aspect-square h-32 w-32 rounded-xl border-2 border-dashed border-border rounded-lg flex items-center justify-center text-muted-foreground hover:border-orange-500 hover:text-orange-600 transition-colors">
                    <ImageIcon className="h-8 w-8" />
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => document.getElementById("channel-image-input")?.click()}
                  className="w-full flex items-center justify-center gap-2 text-sm text-orange-600 hover:text-orange-700"
                >
                  <ImageIcon className="h-4 w-4" />
                  {imageFile ? "Change image" : "Upload channel image"}
                </button>
                <input
                  id="channel-image-input"
                  type="file"
                  className="hidden"
                  accept="image/*"
                  onChange={handleImageSelect}
                />
                {uploading && <p className="text-xs text-muted-foreground">Uploading…</p>}
              </div>
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={uploading}
                className="bg-orange-600 text-white hover:bg-orange-700"
              >
                {isEditing ? "Save changes" : "Create channel"}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}