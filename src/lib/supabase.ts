import { createClient } from "@supabase/supabase-js";

// Public (publishable/anon) credentials for the connected Ahbee AI project.
// These are safe to expose in the browser — access is controlled by Row Level
// Security. Never put a service_role / secret key here.
export const supabaseUrl =
  import.meta.env.VITE_SUPABASE_URL ??
  "https://urkazogwcbpdolklwezk.supabase.co";
export const supabaseAnonKey =
  import.meta.env.VITE_SUPABASE_ANON_KEY ??
  "sb_publishable_dzY9tahuip82T-VObt1FCA_RLLozKcq";

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
});

/**
 * Always return a fresh access token for server calls.
 *
 * getSession() can hand back a token that is about to expire (or has just
 * expired) if the background refresh has not run yet, which makes the
 * server reject it with "Invalid or expired session". This helper refreshes
 * proactively when the token is close to expiry and falls back to an
 * explicit refreshSession() call, so callers never send a stale token.
 */
export async function getFreshAccessToken(forceRefresh = false): Promise<string | null> {
  const { data } = await supabase.auth.getSession();
  const session = data.session;
  if (!session?.access_token) return null;

  const expiresAtMs = session.expires_at ? session.expires_at * 1000 : 0;
  const needsRefresh = forceRefresh || !expiresAtMs || expiresAtMs - Date.now() < 60_000;
  if (!needsRefresh) return session.access_token;

  const { data: refreshed, error } = await supabase.auth.refreshSession();
  if (!error && refreshed.session?.access_token) {
    return refreshed.session.access_token;
  }
  // Refresh failed (e.g. offline): fall back to the stored token rather
  // than failing outright — the server makes the final call.
  return session.access_token;
}

export type Database = {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string;
          email: string | null;
          first_name: string | null;
          last_name: string | null;
          full_name: string | null;
          username: string | null;
          avatar_url: string | null;
          agency_name: string | null;
          role: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          email?: string | null;
          first_name?: string | null;
          last_name?: string | null;
          full_name?: string | null;
          avatar_url?: string | null;
          agency_name?: string | null;
          role?: string | null;
        };
        Update: {
          id?: string;
          email?: string | null;
          first_name?: string | null;
          last_name?: string | null;
          full_name?: string | null;
          avatar_url?: string | null;
          agency_name?: string | null;
          role?: string | null;
          updated_at?: string;
        };
      };
      clients: {
        Row: {
          id: string;
          user_id: string;
          name: string;
          email: string | null;
          phone: string | null;
          website: string | null;
          business_name: string | null;
          services: string[] | null;
          status: string;
          notes: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          name: string;
          email?: string | null;
          phone?: string | null;
          website?: string | null;
          business_name?: string | null;
          services?: string[] | null;
          status?: string;
          notes?: string | null;
        };
        Update: {
          id?: string;
          user_id?: string;
          name?: string;
          email?: string | null;
          phone?: string | null;
          website?: string | null;
          business_name?: string | null;
          services?: string[] | null;
          status?: string;
          notes?: string | null;
          updated_at?: string;
        };
      };
      seo_audits: {
        Row: {
          id: string;
          user_id: string;
          url: string;
          title: string | null;
          meta_description: string | null;
          heading_structure: string[] | null;
          image_alt_text: string[] | null;
          broken_links: string[] | null;
          load_time: number | null;
          mobile_friendly: boolean | null;
          technical_seo: string | null;
          content_recommendations: string | null;
          overall_score: number | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          url: string;
          title?: string | null;
          meta_description?: string | null;
          heading_structure?: string[] | null;
          image_alt_text?: string[] | null;
          broken_links?: string[] | null;
          load_time?: number | null;
          mobile_friendly?: boolean | null;
          technical_seo?: string | null;
          content_recommendations?: string | null;
          overall_score?: number | null;
        };
        Update: {
          id?: string;
          user_id?: string;
          url?: string;
          title?: string | null;
          meta_description?: string | null;
          heading_structure?: string[] | null;
          image_alt_text?: string[] | null;
          broken_links?: string[] | null;
          load_time?: number | null;
          mobile_friendly?: boolean | null;
          technical_seo?: string | null;
          content_recommendations?: string | null;
          overall_score?: number | null;
        };
      };
      generated_content: {
        Row: {
          id: string;
          user_id: string;
          platform: string;
          industry: string | null;
          topic: string;
          tone: string;
          length: string;
          content: string;
          saved: boolean;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          platform: string;
          industry?: string | null;
          topic: string;
          tone: string;
          length: string;
          content: string;
          saved?: boolean;
        };
        Update: {
          id?: string;
          user_id?: string;
          platform?: string;
          industry?: string | null;
          topic?: string;
          tone?: string;
          length?: string;
          content?: string;
          saved?: boolean;
        };
      };
      ai_conversations: {
        Row: {
          id: string;
          user_id: string;
          title: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          title: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          title?: string;
          updated_at?: string;
        };
      };
      ai_messages: {
        Row: {
          id: string;
          conversation_id: string;
          role: string;
          content: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          conversation_id: string;
          role: string;
          content: string;
        };
        Update: {
          id?: string;
          conversation_id?: string;
          role?: string;
          content?: string;
        };
      };
      website_projects: {
        Row: {
          id: string;
          user_id: string;
          name: string;
          description: string | null;
          website_type: string;
          copy: string | null;
          layout: string | null;
          sections: string | null;
          published: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          name: string;
          description?: string | null;
          website_type: string;
          copy?: string | null;
          layout?: string | null;
          sections?: string | null;
          published?: boolean;
        };
        Update: {
          id?: string;
          user_id?: string;
          name?: string;
          description?: string | null;
          website_type?: string;
          copy?: string | null;
          layout?: string | null;
          sections?: string | null;
          published?: boolean;
          updated_at?: string;
        };
      };
      email_campaigns: {
        Row: {
          id: string;
          user_id: string;
          name: string;
          subject_line: string | null;
          content: string | null;
          status: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          name: string;
          subject_line?: string | null;
          content?: string | null;
          status?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          name?: string;
          subject_line?: string | null;
          content?: string | null;
          status?: string;
          updated_at?: string;
        };
      };
      marketing_reports: {
        Row: {
          id: string;
          user_id: string;
          title: string;
          campaign_performance: string | null;
          website_traffic: string | null;
          leads: string | null;
          ai_explanation: string | null;
          data_source: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          title: string;
          campaign_performance?: string | null;
          website_traffic?: string | null;
          leads?: string | null;
          ai_explanation?: string | null;
          data_source?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          title?: string;
          campaign_performance?: string | null;
          website_traffic?: string | null;
          leads?: string | null;
          ai_explanation?: string | null;
          data_source?: string;
        };
      };
      integrations: {
        Row: {
          id: string;
          user_id: string;
          provider: string;
          status: string;
          connected_at: string | null;
          config: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          provider: string;
          status?: string;
          connected_at?: string | null;
          config?: string | null;
        };
        Update: {
          id?: string;
          user_id?: string;
          provider?: string;
          status?: string;
          connected_at?: string | null;
          config?: string | null;
          updated_at?: string;
        };
      };
      user_settings: {
        Row: {
          user_id: string;
          notifications: Record<string, boolean>;
          preferences: Record<string, string | boolean>;
          privacy: Record<string, string | boolean>;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          user_id: string;
          notifications?: Record<string, boolean>;
          preferences?: Record<string, string | boolean>;
          privacy?: Record<string, string | boolean>;
          updated_at?: string;
        };
        Update: {
          user_id?: string;
          notifications?: Record<string, boolean>;
          preferences?: Record<string, string | boolean>;
          privacy?: Record<string, string | boolean>;
          updated_at?: string;
        };
      };
      subscriptions: {
        Row: {
          id: string;
          user_id: string;
          plan: string;
          status: string;
          provider: string | null;
          provider_customer_id: string | null;
          provider_subscription_id: string | null;
          paddle_customer_id: string | null;
          paddle_subscription_id: string | null;
          paddle_status: string | null;
          paddle_price_id: string | null;
          paystack_customer_code: string | null;
          paystack_subscription_code: string | null;
          paystack_plan_code: string | null;
          paystack_status: string | null;
          current_period_start: string | null;
          current_period_end: string | null;
          cancel_at_period_end: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          plan?: string;
          status?: string;
          provider?: string | null;
          provider_customer_id?: string | null;
          provider_subscription_id?: string | null;
          paddle_customer_id?: string | null;
          paddle_subscription_id?: string | null;
          paddle_status?: string | null;
          paddle_price_id?: string | null;
          paystack_customer_code?: string | null;
          paystack_subscription_code?: string | null;
          paystack_plan_code?: string | null;
          paystack_status?: string | null;
          current_period_start?: string | null;
          current_period_end?: string | null;
          cancel_at_period_end?: boolean;
        };
        Update: {
          id?: string;
          user_id?: string;
          plan?: string;
          status?: string;
          provider?: string | null;
          provider_customer_id?: string | null;
          provider_subscription_id?: string | null;
          paddle_customer_id?: string | null;
          paddle_subscription_id?: string | null;
          paddle_status?: string | null;
          paddle_price_id?: string | null;
          paystack_customer_code?: string | null;
          paystack_subscription_code?: string | null;
          paystack_plan_code?: string | null;
          paystack_status?: string | null;
          current_period_start?: string | null;
          current_period_end?: string | null;
          cancel_at_period_end?: boolean;
          updated_at?: string;
        };
      };
      billing_history: {
        Row: {
          id: string;
          user_id: string;
          provider: string | null;
          provider_invoice_id: string | null;
          paddle_transaction_id: string | null;
          paddle_subscription_id: string | null;
          paddle_customer_id: string | null;
          amount_cents: number | null;
          currency: string | null;
          status: string | null;
          description: string | null;
          invoice_url: string | null;
          issued_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          provider?: string | null;
          provider_invoice_id?: string | null;
          paddle_transaction_id?: string | null;
          paddle_subscription_id?: string | null;
          paddle_customer_id?: string | null;
          amount_cents?: number | null;
          currency?: string | null;
          status?: string | null;
          description?: string | null;
          invoice_url?: string | null;
          issued_at?: string | null;
        };
        Update: {
          id?: string;
          user_id?: string;
          provider?: string | null;
          provider_invoice_id?: string | null;
          paddle_transaction_id?: string | null;
          paddle_subscription_id?: string | null;
          paddle_customer_id?: string | null;
          amount_cents?: number | null;
          currency?: string | null;
          status?: string | null;
          description?: string | null;
          invoice_url?: string | null;
          issued_at?: string | null;
        };
      };
      paystack_plan_codes: {
        Row: {
          plan_key: string;
          plan_code: string;
          amount_kobo: number;
          currency: string;
          created_at: string;
        };
        Insert: {
          plan_key: string;
          plan_code: string;
          amount_kobo: number;
          currency?: string;
        };
        Update: {
          plan_key?: string;
          plan_code?: string;
          amount_kobo?: number;
          currency?: string;
        };
      };
      paystack_webhook_events: {
        Row: {
          event_id: string;
          event_type: string;
          subscription_id: string | null;
          transaction_id: string | null;
          customer_code: string | null;
          user_id: string | null;
          processed_at: string;
        };
        Insert: {
          event_id: string;
          event_type: string;
          subscription_id?: string | null;
          transaction_id?: string | null;
          customer_code?: string | null;
          user_id?: string | null;
        };
        Update: {
          event_id?: string;
          event_type?: string;
          subscription_id?: string | null;
          transaction_id?: string | null;
          customer_code?: string | null;
          user_id?: string | null;
        };
      };
      call_recipients: {
        Row: { call_id: string; user_id: string; status: string; created_at: string; updated_at: string };
        Insert: { call_id: string; user_id: string; status?: string; created_at?: string; updated_at?: string };
        Update: { call_id?: string; user_id?: string; status?: string; created_at?: string; updated_at?: string };
      };
      call_history: {
        Row: {
          id: string;
          channel_id: string | null;
          caller_id: string;
          call_type: string;
          status: string;
          started_at: string;
          ended_at: string | null;
          duration_seconds: number;
          participants: string[] | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          channel_id?: string | null;
          caller_id: string;
          call_type?: string;
          status?: string;
          started_at?: string;
          ended_at?: string | null;
          duration_seconds?: number;
          participants?: string[] | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          channel_id?: string | null;
          caller_id?: string;
          call_type?: string;
          status?: string;
          started_at?: string;
          ended_at?: string | null;
          duration_seconds?: number;
          participants?: string[] | null;
          created_at?: string;
        };
      };
      call_history_hidden: {
        Row: { user_id: string; call_id: string; created_at: string };
        Insert: { user_id: string; call_id: string; created_at?: string };
        Update: { user_id?: string; call_id?: string; created_at?: string };
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      create_channel_call_recipients: { Args: { p_call_id: string }; Returns: number };
      send_voice_call_signal_v1: { Args: { p_call_id: string; p_signal: Record<string, unknown> }; Returns: undefined };
      end_channel_voice_call: { Args: { p_call_id: string }; Returns: undefined };
      expire_channel_voice_call: { Args: { p_call_id: string }; Returns: boolean };
      admin_block_community_user: { Args: { target_user: string }; Returns: undefined };
      admin_unblock_community_user: { Args: { target_user: string }; Returns: undefined };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

export type Tables = Database["public"]["Tables"];