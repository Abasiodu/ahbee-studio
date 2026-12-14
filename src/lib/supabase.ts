import { createClient } from "@supabase/supabase-js";

// Public (publishable/anon) credentials for the connected Ahbee AI project.
// These are safe to expose in the browser — access is controlled by Row Level
// Security. Never put a service_role / secret key here.
const supabaseUrl =
  import.meta.env.VITE_SUPABASE_URL ??
  "https://urkazogwcbpdolklwezk.supabase.co";
const supabaseAnonKey =
  import.meta.env.VITE_SUPABASE_ANON_KEY ??
  "sb_publishable_dzY9tahuip82T-VObt1FCA_RLLozKcq";

export const supabase = createClient(supabaseUrl, supabaseAnonKey);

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
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      [_ in never]: never;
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