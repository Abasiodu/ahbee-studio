import { supabase } from "@/lib/supabase";
import { formatRelativeDate } from "@/lib/utils";

export type ChatRoom = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  image_url: string | null;
  is_default: boolean;
  created_by: string;
  visibility: "public" | "private";
  membership_policy: "open" | "approval_required";
  created_at: string;
  updated_at: string;
};

export type ChatMessage = {
  id: string;
  room_id: string;
  user_id: string;
  content: string;
  parent_message_id: string | null;
  image_url: string | null;
  file_url: string | null;
  file_type: string | null;
  file_size: number | null;
  created_at: string;
  updated_at: string;
  // Joined fields
  username: string | null;
  avatar_url: string | null;
  reaction_count: number;
  user_reaction: string | null;
};

export type DirectMessageConversation = {
  id: string;
  created_at: string;
  updated_at: string;
  // Joined fields
  other_user_id: string | null;
  other_username: string | null;
  other_avatar_url: string | null;
  unread_count: number;
  last_message: string | null;
  last_message_at: string | null;
};

export type DirectMessage = {
  id: string;
  conversation_id: string;
  sender_id: string;
  content: string;
  image_url: string | null;
  file_url: string | null;
  file_type: string | null;
  file_size: number | null;
  read_at: string | null;
  created_at: string;
  updated_at: string;
  // Joined fields
  sender_username: string | null;
  sender_avatar_url: string | null;
};

export type DiscussionPost = {
  id: string;
  author_id: string;
  title: string;
  content: string;
  created_at: string;
  updated_at: string;
  // Joined fields
  author_username: string | null;
  author_avatar_url: string | null;
  reaction_count: number;
  user_reaction: string | null;
  comment_count: number;
};

export type DiscussionComment = {
  id: string;
  post_id: string;
  author_id: string;
  parent_comment_id: string | null;
  content: string;
  created_at: string;
  updated_at: string;
  // Joined fields
  author_username: string | null;
  author_avatar_url: string | null;
  reaction_count: number;
  user_reaction: string | null;
};

export type Notification = {
  id: string;
  user_id: string;
  type: string;
  actor_id: string | null;
  entity_type: string;
  entity_id: string;
  read: boolean;
  created_at: string;
  // Joined fields
  actor_username: string | null;
  actor_avatar_url: string | null;
};

export function formatMessageTime(iso: string): string {
  return formatRelativeDate(iso);
}

export function formatMessageTimestamp(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export async function fetchChatRooms(): Promise<ChatRoom[]> {
  const { data, error } = await supabase
    .from("chat_rooms")
    .select("*")
    .order("is_default", { ascending: false })
    .order("name", { ascending: true });

  if (error) throw error;
  return (data || []) as ChatRoom[];
}

export async function fetchChatMessages(
  roomId: string,
  limit = 50,
  before?: string
): Promise<ChatMessage[]> {
  let query = supabase
    .from("chat_messages")
    .select(
      `
      *,
      profiles!inner (
        username,
        avatar_url
      )
    `
    )
    .eq("room_id", roomId)
    .order("created_at", { ascending: false })
    .limit(limit);

  if (before) {
    query = query.lt("created_at", before);
  }

  const { data, error } = await query;

  if (error) throw error;

  const rows = (data || []) as any[];
  return rows.map((row) => ({
    ...row,
    username: row.profiles?.username || null,
    avatar_url: row.profiles?.avatar_url || null,
    reaction_count: 0,
    user_reaction: null,
  }));
}

export async function sendChatMessage(
  roomId: string,
  content: string,
  parentMessageId: string | null = null,
  imageUrl: string | null = null,
  fileUrl: string | null = null,
  fileType: string | null = null,
  fileSize: number | null = null
): Promise<ChatMessage> {
  const { data, error } = await supabase
    .from("chat_messages")
    .insert({
      room_id: roomId,
      content,
      parent_message_id: parentMessageId,
      image_url: imageUrl,
      file_url: fileUrl,
      file_type: fileType,
      file_size: fileSize,
    })
    .select(
      `
      *,
      profiles!inner (
        username,
        avatar_url
      )
    `
    )
    .single();

  if (error) throw error;
  return {
    ...data,
    username: data.profiles?.username || null,
    avatar_url: data.profiles?.avatar_url || null,
    reaction_count: 0,
    user_reaction: null,
  } as ChatMessage;
}

export async function addMessageReaction(
  messageId: string,
  emoji: string
): Promise<void> {
  const { error } = await supabase
    .from("chat_message_reactions")
    .insert({ message_id: messageId, emoji });

  if (error) throw error;
}

export async function removeMessageReaction(
  messageId: string,
  emoji: string
): Promise<void> {
  const { error } = await supabase
    .from("chat_message_reactions")
    .delete()
    .eq("message_id", messageId)
    .eq("emoji", emoji);

  if (error) throw error;
}

export async function fetchDirectMessages(
  conversationId: string,
  limit = 50,
  before?: string
): Promise<DirectMessage[]> {
  let query = supabase
    .from("direct_messages")
    .select(
      `
      *,
      profiles!inner (
        username,
        avatar_url
      )
    `
    )
    .eq("conversation_id", conversationId)
    .order("created_at", { ascending: false })
    .limit(limit);

  if (before) {
    query = query.lt("created_at", before);
  }

  const { data, error } = await query;

  if (error) throw error;

  const rows = (data || []) as any[];
  return rows.map((row) => ({
    ...row,
    sender_username: row.profiles?.username || null,
    sender_avatar_url: row.profiles?.avatar_url || null,
  }));
}

export async function sendDirectMessage(
  conversationId: string,
  content: string,
  imageUrl: string | null = null,
  fileUrl: string | null = null,
  fileType: string | null = null,
  fileSize: number | null = null
): Promise<DirectMessage> {
  const { data, error } = await supabase
    .from("direct_messages")
    .insert({
      conversation_id: conversationId,
      content,
      image_url: imageUrl,
      file_url: fileUrl,
      file_type: fileType,
      file_size: fileSize,
    })
    .select(
      `
      *,
      profiles!inner (
        username,
        avatar_url
      )
    `
    )
    .single();

  if (error) throw error;
  return {
    ...data,
    sender_username: data.profiles?.username || null,
    sender_avatar_url: data.profiles?.avatar_url || null,
  } as DirectMessage;
}

export async function searchUsersByUsername(query: string): Promise<any[]> {
  const { data, error } = await supabase
    .from("profiles")
    .select("id, username, avatar_url, full_name, first_name, last_name")
    .ilike("username", `%${query}%`)
    .not("username", "is", null)
    .order("username", { ascending: true })
    .limit(20);

  if (error) throw error;
  return data || [];
}

export async function fetchUserProfile(userId: string): Promise<any> {
  const { data, error } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", userId)
    .single();

  if (error) throw error;
  return data;
}

export async function fetchNotifications(limit = 20): Promise<Notification[]> {
  const { data, error } = await supabase
    .from("notifications")
    .select(
      `
      *,
      profiles!actor_id (
        username,
        avatar_url
      )
    `
    )
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error) throw error;

  const rows = (data || []) as any[];
  return rows.map((row) => ({
    ...row,
    actor_username: row.profiles?.username || null,
    actor_avatar_url: row.profiles?.avatar_url || null,
  }));
}

export async function markNotificationRead(notificationId: string): Promise<void> {
  const { error } = await supabase
    .from("notifications")
    .update({ read: true })
    .eq("id", notificationId);

  if (error) throw error;
}

export async function blockUser(blockedId: string): Promise<void> {
  const { error } = await supabase
    .from("user_blocks")
    .insert({ blocked_id: blockedId });

  if (error) throw error;
}

export async function unblockUser(blockedId: string): Promise<void> {
  const { error } = await supabase
    .from("user_blocks")
    .delete()
    .eq("blocked_id", blockedId);

  if (error) throw error;
}

export async function isUserBlocked(blockedId: string): Promise<boolean> {
  const { data } = await supabase
    .from("user_blocks")
    .select("id")
    .eq("blocked_id", blockedId)
    .maybeSingle();

  return !!data;
}

export async function createDirectMessageConversation(
  participantId: string
): Promise<string> {
  const { data, error } = await supabase.rpc(
    "create_dm_conversation",
    { participant_id: participantId }
  );

  if (error) throw error;
  return data as string;
}

export async function fetchDiscussionPosts(limit = 20, before?: string): Promise<DiscussionPost[]> {
  let query = supabase
    .from("discussion_posts")
    .select(
      `
      *,
      profiles!author_id (
        username,
        avatar_url
      )
    `
    )
    .order("created_at", { ascending: false })
    .limit(limit);

  if (before) {
    query = query.lt("created_at", before);
  }

  const { data, error } = await query;

  if (error) throw error;

  const rows = (data || []) as any[];
  return rows.map((row) => ({
    ...row,
    author_username: row.profiles?.username || null,
    author_avatar_url: row.profiles?.avatar_url || null,
    reaction_count: 0,
    user_reaction: null,
    comment_count: 0,
  }));
}

export async function createDiscussionPost(
  title: string,
  content: string
): Promise<DiscussionPost> {
  const { data, error } = await supabase
    .from("discussion_posts")
    .insert({ title, content })
    .select(
      `
      *,
      profiles!author_id (
        username,
        avatar_url
      )
    `
    )
    .single();

  if (error) throw error;
  return {
    ...data,
    author_username: data.profiles?.username || null,
    author_avatar_url: data.profiles?.avatar_url || null,
    reaction_count: 0,
    user_reaction: null,
    comment_count: 0,
  } as DiscussionPost;
}

export async function uploadChatFile(
  file: File,
  conversationType: "room" | "dm",
  id: string
): Promise<string> {
  const ext = file.name.split(".").pop()?.toLowerCase().replace(/[^a-z0-9]/g, "") || "bin";
  const path = `${conversationType}/${id}/${Date.now()}-${file.name.replace(/[^a-zA-Z0-9.-]/g, "_")}`;

  const { error: uploadError } = await supabase.storage
    .from("chat-attachments")
    .upload(path, file, { upsert: false, cacheControl: "3600" });

  if (uploadError) throw uploadError;

  const { data } = supabase.storage.from("chat-attachments").getPublicUrl(path);
  return data.publicUrl;
}

// ---------------------------------------------------------------------------
// Admin channel management
// ---------------------------------------------------------------------------

export type ChannelMember = {
  id: string;
  room_id: string;
  user_id: string;
  joined_at: string;
  username: string | null;
  avatar_url: string | null;
};

export type ChannelJoinRequest = {
  id: string;
  room_id: string;
  user_id: string;
  status: "pending" | "approved" | "rejected";
  requested_at: string;
  reviewed_at: string | null;
  reviewed_by: string | null;
  username: string | null;
  avatar_url: string | null;
};

export async function isChatAdmin(): Promise<boolean> {
  const { data, error } = await supabase.rpc("is_chat_admin");
  if (error) throw error;
  return Boolean(data);
}

export async function createChatRoom(
  name: string,
  description: string | null,
  imageUrl: string | null,
  visibility: "public" | "private",
  membershipPolicy: "open" | "approval_required"
): Promise<ChatRoom> {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");

  const { data, error } = await supabase
    .from("chat_rooms")
    .insert({
      name,
      slug,
      description,
      image_url: imageUrl,
      is_default: false,
      visibility,
      membership_policy: membershipPolicy,
    })
    .select("*")
    .single();

  if (error) throw error;
  return data as ChatRoom;
}

export async function updateChatRoom(
  roomId: string,
  updates: {
    name?: string;
    description?: string | null;
    image_url?: string | null;
    visibility?: "public" | "private";
    membership_policy?: "open" | "approval_required";
  }
): Promise<ChatRoom> {
  const { data, error } = await supabase
    .from("chat_rooms")
    .update(updates)
    .eq("id", roomId)
    .select("*")
    .single();

  if (error) throw error;
  return data as ChatRoom;
}

export async function deleteChatRoom(roomId: string): Promise<void> {
  const { error } = await supabase.from("chat_rooms").delete().eq("id", roomId);
  if (error) throw error;
}

export async function uploadChannelImage(file: File, roomId: string): Promise<string> {
  const ext = file.name.split(".").pop()?.toLowerCase().replace(/[^a-z0-9]/g, "") || "bin";
  const path = `channel-images/${roomId}/${Date.now()}-${file.name.replace(/[^a-zA-Z0-9.-]/g, "_")}`;

  const { error: uploadError } = await supabase.storage
    .from("chat-attachments")
    .upload(path, file, { upsert: false, cacheControl: "3600" });

  if (uploadError) throw uploadError;

  const { data } = supabase.storage.from("chat-attachments").getPublicUrl(path);
  return data.publicUrl;
}

export async function fetchChannelMembers(roomId: string): Promise<ChannelMember[]> {
  const { data, error } = await supabase
    .from("chat_room_members")
    .select(
      `*,
      profiles!inner (
        username,
        avatar_url
      )`
    )
    .eq("room_id", roomId)
    .order("joined_at", { ascending: true });

  if (error) throw error;

  const rows = (data || []) as any[];
  return rows.map((row) => ({
    id: row.id,
    room_id: row.room_id,
    user_id: row.user_id,
    joined_at: row.joined_at,
    username: row.profiles?.username || null,
    avatar_url: row.profiles?.avatar_url || null,
  }));
}

export async function fetchChannelJoinRequests(
  roomId: string
): Promise<ChannelJoinRequest[]> {
  const { data, error } = await supabase
    .from("chat_room_join_requests")
    .select(
      `*,
      profiles!inner (
        username,
        avatar_url
      )`
    )
    .eq("room_id", roomId)
    .eq("status", "pending")
    .order("requested_at", { ascending: true });

  if (error) throw error;

  const rows = (data || []) as any[];
  return rows.map((row) => ({
    id: row.id,
    room_id: row.room_id,
    user_id: row.user_id,
    status: row.status,
    requested_at: row.requested_at,
    reviewed_at: row.reviewed_at,
    reviewed_by: row.reviewed_by,
    username: row.profiles?.username || null,
    avatar_url: row.profiles?.avatar_url || null,
  }));
}

export async function approveJoinRequest(
  requestId: string,
  roomId: string,
  userId: string,
  adminId: string
): Promise<void> {
  const { error: memberError } = await supabase
    .from("chat_room_members")
    .upsert({ room_id: roomId, user_id: userId }, { onConflict: "room_id,user_id" });

  if (memberError) throw memberError;

  const { error } = await supabase
    .from("chat_room_join_requests")
    .update({ status: "approved", reviewed_at: new Date().toISOString(), reviewed_by: adminId })
    .eq("id", requestId);

  if (error) throw error;
}

export async function rejectJoinRequest(requestId: string, adminId: string): Promise<void> {
  const { error } = await supabase
    .from("chat_room_join_requests")
    .update({ status: "rejected", reviewed_at: new Date().toISOString(), reviewed_by: adminId })
    .eq("id", requestId);

  if (error) throw error;
}

export async function requestToJoinChannel(roomId: string, userId: string): Promise<void> {
  const { error } = await supabase
    .from("chat_room_join_requests")
    .upsert(
      {
        room_id: roomId,
        user_id: userId,
        status: "pending",
        requested_at: new Date().toISOString(),
      },
      { onConflict: "room_id,user_id" }
    );

  if (error) throw error;
}

export async function joinOpenChannel(roomId: string, userId: string): Promise<void> {
  const { error } = await supabase
    .from("chat_room_members")
    .upsert({ room_id: roomId, user_id: userId }, { onConflict: "room_id,user_id" });

  if (error) throw error;
}

export async function fetchUserMemberships(userId: string): Promise<string[]> {
  const { data, error } = await supabase
    .from("chat_room_members")
    .select("room_id")
    .eq("user_id", userId);

  if (error) throw error;
  return (data || []).map((row: any) => row.room_id);
}

export async function fetchUserJoinRequests(userId: string): Promise<Record<string, "pending" | "approved" | "rejected">> {
  const { data, error } = await supabase
    .from("chat_room_join_requests")
    .select("room_id, status")
    .eq("user_id", userId);

  if (error) throw error;
  const map: Record<string, "pending" | "approved" | "rejected"> = {};
  for (const row of data || []) {
    map[row.room_id] = row.status as "pending" | "approved" | "rejected";
  }
  return map;
}

export async function fetchPendingRequestCounts(): Promise<Record<string, number>> {
  const { data, error } = await supabase
    .from("chat_room_join_requests")
    .select("room_id")
    .eq("status", "pending");

  if (error) return {};
  const counts: Record<string, number> = {};
  for (const row of data || []) {
    counts[row.room_id] = (counts[row.room_id] || 0) + 1;
  }
  return counts;
}

export async function addChannelMember(roomId: string, userId: string): Promise<void> {
  const { error } = await supabase.from("chat_room_members").insert({
    room_id: roomId,
    user_id: userId,
  });

  if (error) throw error;
}

export async function removeChannelMember(roomId: string, userId: string): Promise<void> {
  const { error } = await supabase
    .from("chat_room_members")
    .delete()
    .eq("room_id", roomId)
    .eq("user_id", userId);

  if (error) throw error;
}
