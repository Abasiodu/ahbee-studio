import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, MessageSquare, ThumbsUp } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { createDiscussionPost, fetchDiscussionPosts } from "@/lib/chat";
import { supabase } from "@/lib/supabase";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

export function DiscussionBoard() {
  const { user } = useAuth();
  const cache = useQueryClient();
  const [selected, setSelected] = useState<string>();
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [reply, setReply] = useState<{ id: string; username: string }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const feed = useQuery({ queryKey: ["discussion-feed"], queryFn: () => fetchDiscussionPosts(50) });
  const threadKey = ["discussion-thread", selected];
  const thread = useQuery({ queryKey: threadKey, enabled: !!selected, queryFn: async () => {
    const [post, comments] = await Promise.all([
      supabase.from("discussion_posts").select("id,title,content,created_at,author:community_person(username),post_reactions(user_id)").eq("id", selected).single(),
      supabase.from("discussion_comments").select("id,content,parent_comment_id,created_at,author:community_person(username),comment_reactions(user_id)").eq("post_id", selected).order("created_at").limit(200),
    ]);
    if (post.error || comments.error) throw new Error("Could not load discussion");
    return { post: post.data, comments: comments.data };
  } });

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!body.trim()) return;
    setBusy(true);
    setError("");
    try {
      if (selected) {
        const { error } = await supabase.from("discussion_comments").insert({ post_id: selected, content: body.trim(), parent_comment_id: reply?.id });
        if (error) throw error;
        await cache.invalidateQueries({ queryKey: threadKey });
      } else {
        if (!title.trim()) return;
        const post = await createDiscussionPost(title.trim(), body.trim());
        setSelected(post.id);
        await cache.invalidateQueries({ queryKey: ["discussion-feed"] });
      }
      setTitle(""); setBody(""); setReply(undefined);
    } catch { setError("Could not save your discussion or comment."); }
    finally { setBusy(false); }
  }

  async function react(kind: "post" | "comment", id: string, reactions: Array<{ user_id: string }>) {
    const table = kind === "post" ? "post_reactions" : "comment_reactions";
    const foreignKey = kind === "post" ? "post_id" : "comment_id";
    const already = reactions.some((item) => item.user_id === user?.id);
    const query = supabase.from(table);
    const { error } = await (already ? query.delete().eq("user_id", user?.id).eq(foreignKey, id).eq("emoji", "👍") : query.insert({ [foreignKey]: id, emoji: "👍" }));
    if (error) setError("Could not update the reaction."); else await cache.invalidateQueries({ queryKey: threadKey });
  }

  const author = (profile: unknown) => (profile as { username?: string } | null)?.username || "Member";
  return <section className="space-y-4 p-4 lg:col-span-2" aria-label="Community discussions">
    <div className="flex flex-wrap items-center gap-2">{selected && <Button size="sm" variant="ghost" onClick={() => { setSelected(undefined); setBody(""); setReply(undefined); }}><ArrowLeft className="mr-1 size-4" /> Back</Button>}<h2 className="text-xl font-bold">Discussions</h2></div>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {!selected && <>
      <form className="space-y-2 rounded-xl border p-4" onSubmit={submit}><Input aria-label="Discussion title" placeholder="Discussion title" value={title} maxLength={150} required onChange={(event) => setTitle(event.target.value)} /><Textarea aria-label="Discussion topic" placeholder="What would you like to discuss?" maxLength={4000} required value={body} onChange={(event) => setBody(event.target.value)} /><Button disabled={busy}>Start discussion</Button></form>
      {feed.isPending && <p>Loading discussions…</p>}{feed.isError && <p>Could not load discussions.</p>}
      {feed.data?.map((post) => <button key={post.id} type="button" className="block w-full rounded-xl border p-4 text-left hover:bg-muted" onClick={() => { setSelected(post.id); setBody(""); }}><strong>{post.title}</strong><span className="mt-1 block text-xs text-muted-foreground">{post.author_username || "Member"} · {new Date(post.created_at).toLocaleDateString()}</span></button>)}
    </>}
    {selected && thread.isPending && <p>Loading conversation…</p>}{selected && thread.isError && <p>Could not load this discussion.</p>}
    {selected && thread.data && <>
      <article className="space-y-2 rounded-xl border p-4"><h3 className="text-lg font-bold">{thread.data.post.title}</h3><p className="text-xs text-muted-foreground">{author(thread.data.post.author)} · {new Date(thread.data.post.created_at).toLocaleString()}</p><p className="whitespace-pre-wrap break-words">{thread.data.post.content}</p>
        <Button variant="outline" size="sm" onClick={() => react("post", selected, thread.data.post.post_reactions)}><ThumbsUp className="mr-1 size-4" /> Like · {thread.data.post.post_reactions.length}</Button></article>
      <h3 className="flex items-center gap-2 font-semibold"><MessageSquare className="size-4" /> Comments</h3>
      {thread.data.comments.map((comment) => {
        const parent = thread.data.comments.find((item) => item.id === comment.parent_comment_id);
        return <article key={comment.id} className={`space-y-2 rounded-lg bg-muted/50 p-3 ${parent ? "ml-4" : ""}`}>
          <p className="text-xs text-muted-foreground">{author(comment.author)} · {new Date(comment.created_at).toLocaleString()}{parent ? ` · Reply to ${author(parent.author)}` : ""}</p><p className="whitespace-pre-wrap break-words">{comment.content}</p>
          <div className="flex flex-wrap gap-1"><Button variant="ghost" size="sm" onClick={() => react("comment", comment.id, comment.comment_reactions)}>Like comment · {comment.comment_reactions.length}</Button><Button variant="ghost" size="sm" onClick={() => setReply({ id: comment.id, username: author(comment.author) })}>Reply to comment</Button></div>
        </article>;
      })}
      <form onSubmit={submit} className="space-y-2">
        {reply && <p className="text-sm">Reply to {reply.username} · <button type="button" className="underline" onClick={() => setReply(undefined)}>Cancel</button></p>}
        <Textarea aria-label="Comment" placeholder="Write a comment…" maxLength={4000} required value={body} onChange={(event) => setBody(event.target.value)} /><Button disabled={busy}>{reply ? "Post reply" : "Post comment"}</Button>
      </form>
    </>}
  </section>;
}
