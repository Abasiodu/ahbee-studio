"use client";

import { useState, useEffect } from "react";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Mail,
  Globe,
  Search,
  Share2,
  Send,
  CheckCircle,
  AlertCircle,
  Clock,
} from "lucide-react";

const integrationOptions = [
  {
    id: "google_analytics",
    name: "Google Analytics",
    description: "Track website traffic and user behavior",
    icon: Globe,
    category: "Analytics",
  },
  {
    id: "google_search_console",
    name: "Google Search Console",
    description: "Monitor search performance and indexing",
    icon: Search,
    category: "SEO",
  },
  {
    id: "meta_facebook",
    name: "Meta & Facebook",
    description: "Manage Facebook and Instagram ad campaigns",
    icon: Share2,
    category: "Advertising",
  },
  {
    id: "instagram",
    name: "Instagram",
    description: "Connect Instagram business account",
    icon: Share2,
    category: "Social Media",
  },
  {
    id: "email_provider",
    name: "Email Marketing Provider",
    description: "Connect your email service for campaign delivery",
    icon: Mail,
    category: "Email",
  },
];

export default function IntegrationsPage() {
  const { user } = useAuth();
  const [integrations, setIntegrations] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user) return;
    loadIntegrations();
  }, [user]);

  const loadIntegrations = async () => {
    if (!user) return;
    const { data } = await supabase
      .from("integrations")
      .select("*")
      .eq("user_id", user.id);
    setIntegrations(data || []);
    setLoading(false);
  };

  const getIntegration = (id: string) =>
    integrationOptions.find((i) => i.id === id);

  const connectIntegration = async (id: string) => {
    if (!user) return;
    const existing = integrations.find((i) => i.provider === id);
    if (existing) {
      alert(`${getIntegration(id)?.name} is already connected.`);
      return;
    }

    // In a real app, this would initiate OAuth flow
    // For now, we mark it as pending
    await supabase.from("integrations").insert({
      user_id: user.id,
      provider: id,
      status: "pending",
      connected_at: null,
      config: null,
    });
    loadIntegrations();
  };

  const disconnectIntegration = async (id: string) => {
    if (!user) return;
    await supabase.from("integrations").delete().eq("provider", id).eq("user_id", user.id);
    loadIntegrations();
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Integrations</h1>
        <p className="text-muted-foreground">
          Connect Ahbee Studio to your marketing tools and platforms
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {integrationOptions.map((option) => {
          const connected = integrations.find((i) => i.provider === option.id);
          return (
            <Card key={option.id}>
              <CardHeader>
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-lg bg-muted flex items-center justify-center">
                    <option.icon className="w-5 h-5" />
                  </div>
                  <div>
                    <CardTitle className="text-base">{option.name}</CardTitle>
                    <CardDescription className="text-xs">
                      {option.category}
                    </CardDescription>
                  </div>
                </div>
              </CardHeader>
              <CardContent>
                <p className="text-sm text-muted-foreground mb-4">
                  {option.description}
                </p>
                {connected ? (
                  <div className="space-y-2">
                    <div className="flex items-center gap-2">
                      <CheckCircle className="w-4 h-4 text-green-500" />
                      <span className="text-sm font-medium">Connected</span>
                    </div>
                    {connected.connected_at && (
                      <div className="flex items-center gap-2">
                        <Clock className="w-3 h-3 text-muted-foreground" />
                        <span className="text-xs text-muted-foreground">
                          Connected {new Date(connected.connected_at).toLocaleDateString()}
                        </span>
                      </div>
                    )}
                    <Button
                      variant="destructive"
                      size="sm"
                      onClick={() => disconnectIntegration(option.id)}
                    >
                      Disconnect
                    </Button>
                  </div>
                ) : (
                  <Button
                    onClick={() => connectIntegration(option.id)}
                    className="w-full"
                  >
                    Connect
                  </Button>
                )}
              </CardContent>
              <CardFooter>
                <p className="text-xs text-muted-foreground">
                  {connected?.status === "pending"
                    ? "Authentication in progress"
                    : "Not connected"}
                </p>
              </CardFooter>
            </Card>
          );
        })}
      </div>

      <div className="bg-muted rounded-lg p-4">
        <h3 className="font-semibold mb-2">Important Notes</h3>
        <ul className="text-sm text-muted-foreground space-y-2">
          <li>
            Integrations are not connected until real authentication and data retrieval have been implemented.
          </li>
            <li>
            Email delivery requires a properly configured email provider and your explicit approval.
          </li>
            <li>
            No data is imported automatically - you control what gets connected.
          </li>
        </ul>
      </div>
    </div>
  );
}