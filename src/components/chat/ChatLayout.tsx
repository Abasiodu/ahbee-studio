"use client";

import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { useSubscription } from "@/hooks/useSubscription";
import { ChannelList } from "@/components/chat/ChannelList";
import { MessageList } from "@/components/chat/MessageList";
import { MessageComposer } from "@/components/chat/MessageComposer";
import { DirectMessageList } from "@/components/chat/DirectMessageList";
import { DirectMessageThread } from "@/components/chat/DirectMessageThread";
import { UserSearch } from "@/components/chat/UserSearch";
import { ProfilePicker } from "@/components/chat/ProfilePicker";
import { NotificationList } from "@/components/chat/NotificationList";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Search, MessageCircle2, Users, Plus, Bell, Settings as SettingsIcon, LogOut, ArrowLeft } from "lucide-react";
import { cn } from "@/lib/utils";

type View = "channels" | "dm-list" | "dm-thread" | "user-search" | "notifications";

export function ChatLayout() {
  const { user, profile, signOut } = useAuth();
  const { plan } = useSubscription();
  const navigate = useNavigate();
  const [view, setView] = useState<View>("channels");
  const [selectedRoom, setSelectedRoom] = useState<string | null>(null);
  const [selectedDM, setSelectedDM] = useState<string | null>(null);
  const [showProfilePicker, setShowProfilePicker] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");

  const hasUsername = !!profile?.username;

  if (!hasUsername) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background px-4">
        <Card className="w-full max-w-md">
          <CardHeader>
            <CardTitle>Create your username</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-sm text-muted-foreground">
              Choose a username to participate in Chat Room. This will be displayed
              publicly instead of your email address.
            </p>
            <ProfilePicker
              onComplete={() => setShowProfilePicker(false)}
            />
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="flex h-screen flex-col lg:flex-row bg-background">
      {/* Left Sidebar - Navigation */}
      <div className="hidden lg:flex lg:w-64 flex-col border-r border-border bg-background">
        <div className="p-4">
          <div className="flex items-center gap-2 mb-6">
            <div className="w-8 h-8 rounded-lg bg-orange-500 flex items-center justify-center shrink-0">
              <span className="text-white font-bold text-sm">A</span>
            </div>
            <span className="text-xl font-bold tracking-tight">Ahbee AI</span>
          </div>

          <div className="space-y-2">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search channels, users…"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-9"
              />
            </div>

            <Button
              onClick={() => setView("channels")}
              className={`w-full ${view === "channels" ? "bg-orange-500 text-white" : ""}`}
            >
              <MessageCircle2 className="h-4 w-4 mr-2" />
              Channels
            </Button>
            <Button
              onClick={() => setView("dm-list")}
              className={`w-full ${view === "dm-list" ? "bg-orange-500 text-white" : ""}`}
            >
              <Users className="h-4 w-4 mr-2" />
              Direct Messages
            </Button>
          </div>

          <div className="mt-auto space-y-2">
            <Button
              onClick={() => setView("notifications")}
              variant="outline"
              className="w-full"
            >
              <Bell className="h-4 w-4 mr-2" />
              Notifications
            </Button>
            <Button
              onClick={() => navigate("/profile")}
              variant="outline"
              className="w-full"
            >
              <SettingsIcon className="h-4 w-4 mr-2" />
              Profile
            </Button>
            <Button
              onClick={() => {
                signOut();
                navigate("/auth/login");
              }}
              variant="destructive"
              className="w-full"
            >
              <LogOut className="h-4 w-4 mr-2" />
              Sign out
            </Button>
          </div>
        </div>
      </div>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {view === "channels" && (
          <>
            <div className="flex items-center justify-between px-6 py-4 border-b border-border bg-background/50">
              <h1 className="text-xl font-bold">Channels</h1>
              <Button variant="outline" size="sm" onClick={() => navigate("/pricing")}>
                Upgrade Plan
              </Button>
            </div>
            <ChannelList onSelect={(roomId) => { setSelectedRoom(roomId); setView("dm-list"); }} />
          </>
        )}
        {view === "dm-list" && <DirectMessageList onSelect={(convId) => { setSelectedDM(convId); setView("dm-thread"); }} />}
        {view === "user-search" && <UserSearch onSelectUser={(userId) => { setView("dm-thread"); }} />}
        {view === "notifications" && <NotificationList />}
        {view === "dm-thread" && selectedDM && (
          <div className="flex h-full flex-col min-w-0">
            <div className="flex items-center justify-between px-6 py-4 border-b border-border bg-background/50">
              <button
                onClick={() => setView("dm-list")}
                className="flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground"
              >
                <ArrowLeft className="h-4 w-4" /> Back
              </button>
              <h1 className="text-xl font-bold">Direct Message</h1>
            </div>
            <DirectMessageThread conversationId={selectedDM} />
          </>
        )}
        {view === "dm-thread" && !selectedDM && (
          <div className="flex h-full items-center justify-center">
            <p className="text-muted-foreground">Select a conversation</p>
          </>
        )}
        {view === "channels" && selectedRoom && (
          <div className="flex h-full flex-col min-w-0">
            <div className="flex items-center justify-between px-6 py-4 border-b border-border bg-background/50">
              <button
                onClick={() => setSelectedRoom(null)}
                className="flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground"
              >
                <ArrowLeft className="h-4 w-4" /> Back to channels
              </button>
              <h1 className="text-xl font-bold">Channel</h1>
            </div>
            <MessageList roomId={selectedRoom} />
            <MessageComposer roomId={selectedRoom} />
          </>
        )}
        {view === "channels" && !selectedRoom && (
          <div className="flex h-full items-center justify-center">
            <p className="text-muted-foreground">Select a channel to start chatting</p>
          </>
        )}
      </div>

      {/* Right Sidebar - Online Users (desktop only) */}
      <div className="hidden lg:flex lg:w-64 flex-col border-l border-border bg-background">
        <div className="p-4 border-b border-border">
          <h2 className="text-sm font-semibold">Online</h2>
          <p className="text-xs text-muted-foreground">Members in this channel</p>
        </div>
        <div className="flex-1 overflow-y-auto p-4 space-y-2">
          {/* Online users will be populated by presence */}
          <div className="text-xs text-muted-foreground text-center py-4">
            Online status coming soon
          </div>
        </div>
      </div>
    </div>
  );
}
