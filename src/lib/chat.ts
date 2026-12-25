import { supabase } from "@/lib/supabase";
import { createShortCode } from "@/lib/links";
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
  member_posting: boolean;
  share_token: string | null;
  created_at: string;
  updated_at: string;
};

export type ChatMessage = {
  id: string;
  room_id: string;
  user_id: string;
  content: string;
  parent_message_id: string | null;
  pinned?: boolean;
  announcement?: boolean;
  image_url: string | null;
  file_url: string | null;
  file_type: string | null;
  file_size: number | null;
  voice_url: string | null;
  voice_duration: number | null;
  created_at: string;
  updated_at: string;
  deleted_at?: string | null;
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
  parent_message_id?: string | null;
  reaction_count?: number;
  user_reaction?: string | null;
  content: string;
  image_url: string | null;
  file_url: string | null;
  file_type: string | null;
  file_size: number | null;
  voice_url: string | null;
  voice_duration: number | null;
  read_at: string | null;
  created_at: string;
  updated_at: string;
  deleted_at?: string | null;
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

export function getVoiceNoteStoragePath(savedValue: string | null): string | null {
  if (!savedValue) return null;
  if (!/^https?:\/\//i.test(savedValue)) return savedValue;
  try {
    const url = new URL(savedValue);
    const marker = "/storage/v1/object/sign/voice-notes/";
    const index = url.pathname.indexOf(marker);
    return index < 0 ? null : decodeURIComponent(url.pathname.slice(index + marker.length));
  } catch {
    return null;
  }
}

async function resolveVoiceNoteUrl(savedValue: string | null): Promise<string | null> {
  const path = getVoiceNoteStoragePath(savedValue);
  if (!path) return savedValue && /^https?:\/\//i.test(savedValue) ? savedValue : null;
  const { data, error } = await supabase.storage.from("voice-notes").createSignedUrl(path, 3600);
  if (error) return null;
  return data.signedUrl;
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
      profiles:community_person (username, avatar_url),
      chat_message_reactions (user_id, emoji)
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
  const { data: { session } } = await supabase.auth.getSession();
  return Promise.all(rows.map(async (row) => {
    const voiceUrl = row.file_type === "audio/webm" ? await resolveVoiceNoteUrl(row.file_url) : null;
    return {
      ...row,
      username: row.profiles?.username || null,
      avatar_url: row.profiles?.avatar_url || null,
      voice_url: voiceUrl,
      voice_duration: row.file_type === "audio/webm" ? (row.file_size ?? null) : null,
      reaction_count: row.chat_message_reactions?.length ?? 0,
      user_reaction: row.chat_message_reactions?.find((reaction: { user_id: string }) => reaction.user_id === session?.user.id)?.emoji ?? null,
    };
  }));
}

export async function sendChatMessage(
  roomId: string,
  content: string,
  parentMessageId: string | null = null,
  imageUrl: string | null = null,
  fileUrl: string | null = null,
  fileType: string | null = null,
  fileSize: number | null = null,
  voiceUrl: string | null = null,
  voiceDuration: number | null = null
): Promise<ChatMessage> {
  const { data, error } = await supabase
    .from("chat_messages")
    .insert({
      room_id: roomId,
      content,
      parent_message_id: parentMessageId,
      image_url: imageUrl,
      file_url: voiceUrl ?? fileUrl,
      file_type: voiceUrl ? "audio/webm" : fileType,
      file_size: voiceUrl ? voiceDuration : fileSize,
    })
    .select(
      `
      *,
      profiles:community_person (
        username,
        avatar_url
      )
    `
    )
    .single();

  if (error) throw error;
  const signedVoiceUrl = voiceUrl ? await resolveVoiceNoteUrl(data.file_url) : null;
  return {
    ...data,
    username: data.profiles?.username || null,
    avatar_url: data.profiles?.avatar_url || null,
    voice_url: signedVoiceUrl,
    voice_duration: voiceUrl ? voiceDuration : null,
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
  const { data: { session } } = await supabase.auth.getSession();
  const { error } = await supabase
    .from("chat_message_reactions")
    .delete()
    .eq("user_id", session?.user.id)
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
      profiles:community_person (
        username,
        avatar_url
      ),
      direct_message_reactions(user_id,emoji)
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
  const { data: { session } } = await supabase.auth.getSession();
  return Promise.all(rows.map(async (row) => {
    const voiceUrl = row.file_type === "audio/webm" ? await resolveVoiceNoteUrl(row.file_url) : null;
    return {
      ...row,
      sender_username: row.profiles?.username || null,
      sender_avatar_url: row.profiles?.avatar_url || null,
      voice_url: voiceUrl,
      voice_duration: row.file_type === "audio/webm" ? (row.file_size ?? null) : null,
      reaction_count: row.direct_message_reactions?.length || 0,
      user_reaction: row.direct_message_reactions?.find((value: { user_id: string }) => value.user_id === session?.user.id)?.emoji ?? null,
    };
  }));
}

export async function sendDirectMessage(
  conversationId: string,
  content: string,
  imageUrl: string | null = null,
  fileUrl: string | null = null,
  fileType: string | null = null,
  fileSize: number | null = null,
  parentMessageId: string | null = null,
  voiceUrl: string | null = null,
  voiceDuration: number | null = null
): Promise<DirectMessage> {
  const { data, error } = await supabase
    .from("direct_messages")
    .insert({
      conversation_id: conversationId,
      parent_message_id: parentMessageId,
      content,
      image_url: imageUrl,
      file_url: voiceUrl ?? fileUrl,
      file_type: voiceUrl ? "audio/webm" : fileType,
      file_size: voiceUrl ? voiceDuration : fileSize,
    })
    .select(
      `
      *,
      profiles:community_person (
        username,
        avatar_url
      )
    `
    )
    .single();

  if (error) throw error;
  const signedVoiceUrl = voiceUrl ? await resolveVoiceNoteUrl(data.file_url) : null;
  return {
    ...data,
    sender_username: data.profiles?.username || null,
    sender_avatar_url: data.profiles?.avatar_url || null,
    voice_url: signedVoiceUrl,
    voice_duration: voiceUrl ? voiceDuration : null,
  } as DirectMessage;
}

export async function searchUsersByUsername(query: string): Promise<any[]> {
  const { data, error } = await supabase.rpc("community_people", { keyword: query });

  if (error) throw error;
  return data || [];
}

export async function fetchUserProfile(userId: string): Promise<any> {
  const { data, error } = await supabase.rpc("community_people", { ids: [userId] });

  if (error) throw error;
  return data?.[0] ?? null;
}

export async function fetchNotifications(limit = 20): Promise<Notification[]> {
  const { data, error } = await supabase
    .from("notifications")
    .select(
      `
      *,
      profiles:community_person (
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
  const { data: { session } } = await supabase.auth.getSession();
  const { data } = await supabase
    .from("user_blocks")
    .select("id")
    .eq("blocker_id", session?.user.id)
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
      profiles:community_person (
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
      profiles:community_person (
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

export async function uploadChatFile(file: File, conversationType: "room" | "dm", id: string): Promise<string> {
  const extensions: Record<string, string> = { "image/jpeg": "jpeg", "image/png": "png", "image/webp": "webp", "application/pdf": "pdf" };
  const extension = extensions[file.type];
  if (!extension || !file.size || file.size > 10 * 1024 * 1024) throw new Error("Choose a JPEG, PNG, WebP or PDF under 10 MB.");
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error("Sign in again to upload an attachment.");
  const path = `${session.user.id}/${conversationType}/${id}/${crypto.randomUUID()}.${extension}`;
  const { error } = await supabase.storage.from("chat-attachments").upload(path, file);
  if (error) throw error;
  return path;
}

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
  membershipPolicy: "open" | "approval_required",
  memberPosting = true
): Promise<ChatRoom> {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");

  const { data: { user }, error: userError } = await supabase.auth.getUser();
  if (userError || !user) throw new Error("Sign in again to create a channel.");

  const { data, error } = await supabase
    .from("chat_rooms")
    .insert({
      name,
      slug,
      description,
      image_url: imageUrl,
      is_default: false,
      created_by: user.id,
      visibility,
      membership_policy: membershipPolicy,
      member_posting: memberPosting,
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
    member_posting?: boolean;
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
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error("Sign in again to upload a channel image.");
  const types: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
  const ext = types[file.type];
  if (!ext || !file.size || file.size > 5 * 1024 * 1024) throw new Error("Use a JPEG, PNG or WebP image under 5 MB.");
  const path = session.user.id + "/channel-" + roomId + "-" + crypto.randomUUID() + "." + ext;
  const bucket = supabase.storage.from("avatars");
  const { error } = await bucket.upload(path, file);
  if (error) throw error;
  return bucket.getPublicUrl(path).data.publicUrl;
}

export async function fetchChannelMembers(roomId: string): Promise<ChannelMember[]> {
  const { data, error } = await supabase
    .from("chat_room_members")
    .select(
      `*,
      profiles:community_person (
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
      profiles:community_person (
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
  requestId: string
): Promise<void> {
  const { error } = await supabase.rpc("review_chat_room_request", { request_id: requestId, decision: "approved" });
  if (error) throw error;
}

export async function rejectJoinRequest(requestId: string): Promise<void> {
  const { error } = await supabase.rpc("review_chat_room_request", { request_id: requestId, decision: "rejected" });
  if (error) throw error;
}

export async function requestToJoinChannel(roomId: string, userId: string): Promise<void> {
  const { error } = await supabase
    .from("chat_room_join_requests")
    .insert({ room_id: roomId, user_id: userId });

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

export async function generateShareToken(roomId: string): Promise<string> {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error("Sign in again to generate a share link.");

  for (let attempt = 0; attempt < 5; attempt++) {
    const token = createShortCode(7);

    const { data, error } = await supabase
      .from("chat_rooms")
      .update({ share_token: token })
      .eq("id", roomId)
      .select("share_token")
      .single();

    if (!error) return data.share_token;
    // Another channel already uses this code — generate a new one.
    if (error.code !== "23505") throw error;
  }

  throw new Error("Could not create a unique share link. Try again.");
}

export async function revokeShareToken(roomId: string): Promise<void> {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error("Sign in again to revoke the share link.");

  const { error } = await supabase
    .from("chat_rooms")
    .update({ share_token: null })
    .eq("id", roomId);

  if (error) throw error;
}

export async function fetchRoomByShareToken(token: string): Promise<ChatRoom | null> {
  const { data, error } = await supabase
    .from("chat_rooms")
    .select("*")
    .eq("share_token", token)
    .maybeSingle();

  if (error) throw error;
  return (data || null) as ChatRoom | null;
}
