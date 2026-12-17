export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.1"
  }
  public: {
    Tables: {
      admin_alert_log: {
        Row: {
          key: string
          told_at: string
        }
        ComputedFields: never
        Insert: {
          key: string
          told_at?: string
        }
        Update: {
          key?: string
          told_at?: string
        }
        Relationships: []
      }
      ai_usage: {
        Row: {
          cache_read_tokens: number
          cache_write_tokens: number
          created_at: string
          id: number
          input_tokens: number
          model: string
          output_tokens: number
        }
        ComputedFields: never
        Insert: {
          cache_read_tokens?: number
          cache_write_tokens?: number
          created_at?: string
          id?: never
          input_tokens?: number
          model: string
          output_tokens?: number
        }
        Update: {
          cache_read_tokens?: number
          cache_write_tokens?: number
          created_at?: string
          id?: never
          input_tokens?: number
          model?: string
          output_tokens?: number
        }
        Relationships: []
      }
      apns_provider_token: {
        Row: {
          issued_at: number
          key_id: string
          token: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          issued_at: number
          key_id: string
          token: string
          updated_at?: string
        }
        Update: {
          issued_at?: number
          key_id?: string
          token?: string
          updated_at?: string
        }
        Relationships: []
      }
      apple_subscriptions: {
        Row: {
          environment: string
          expires_at: string | null
          original_transaction_id: string
          product_id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          environment: string
          expires_at?: string | null
          original_transaction_id: string
          product_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          environment?: string
          expires_at?: string | null
          original_transaction_id?: string
          product_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      ask_log: {
        Row: {
          created_at: string
          id: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: never
          user_id: string
        }
        Update: {
          created_at?: string
          id?: never
          user_id?: string
        }
        Relationships: []
      }
      client_events: {
        Row: {
          created_at: string
          detail: string | null
          device: string
          id: number
          kind: string
          name: string
          page: string
          value: number | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          detail?: string | null
          device: string
          id?: never
          kind: string
          name: string
          page: string
          value?: number | null
        }
        Update: {
          created_at?: string
          detail?: string | null
          device?: string
          id?: never
          kind?: string
          name?: string
          page?: string
          value?: number | null
        }
        Relationships: []
      }
      comment_likes: {
        Row: {
          comment_id: string
          created_at: string
          id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          comment_id: string
          created_at?: string
          id?: string
          user_id: string
        }
        Update: {
          comment_id?: string
          created_at?: string
          id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "comment_likes_comment_id_fkey"
            columns: ["comment_id"]
            isOneToOne: false
            referencedRelation: "incident_comments"
            referencedColumns: ["id"]
          },
        ]
      }
      community_reports: {
        Row: {
          area: string | null
          category: string
          created_at: string
          description: string
          event_id: string | null
          id: string
          image_url: string | null
          lat: number | null
          lng: number | null
          review_reason: string | null
          status: string
          title: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          area?: string | null
          category: string
          created_at?: string
          description: string
          event_id?: string | null
          id?: string
          image_url?: string | null
          lat?: number | null
          lng?: number | null
          review_reason?: string | null
          status?: string
          title: string
          user_id: string
        }
        Update: {
          area?: string | null
          category?: string
          created_at?: string
          description?: string
          event_id?: string | null
          id?: string
          image_url?: string | null
          lat?: number | null
          lng?: number | null
          review_reason?: string | null
          status?: string
          title?: string
          user_id?: string
        }
        Relationships: []
      }
      contact_messages: {
        Row: {
          created_at: string
          email: string
          id: string
          message: string
          name: string
          read: boolean
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
          id?: string
          message: string
          name: string
          read?: boolean
        }
        Update: {
          created_at?: string
          email?: string
          id?: string
          message?: string
          name?: string
          read?: boolean
        }
        Relationships: []
      }
      content_reports: {
        Row: {
          created_at: string
          id: string
          reason: string
          reporter_id: string
          status: string
          target_id: string
          target_type: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          reason: string
          reporter_id: string
          status?: string
          target_id: string
          target_type: string
        }
        Update: {
          created_at?: string
          id?: string
          reason?: string
          reporter_id?: string
          status?: string
          target_id?: string
          target_type?: string
        }
        Relationships: []
      }
      crime_codes: {
        Row: {
          category: string
          crime: string
          id: number
        }
        ComputedFields: never
        Insert: {
          category: string
          crime: string
          id?: never
        }
        Update: {
          category?: string
          crime?: string
          id?: never
        }
        Relationships: []
      }
      email_optouts: {
        Row: {
          created_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          user_id?: string
        }
        Relationships: []
      }
      event_follows: {
        Row: {
          created_at: string
          incident_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          incident_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          incident_id?: string
          user_id?: string
        }
        Relationships: []
      }
      event_views: {
        Row: {
          day: string
          incident_id: string
          source: string
          views: number
        }
        ComputedFields: never
        Insert: {
          day: string
          incident_id: string
          source: string
          views?: number
        }
        Update: {
          day?: string
          incident_id?: string
          source?: string
          views?: number
        }
        Relationships: []
      }
      external_events: {
        Row: {
          area: string | null
          category: string | null
          created_at: string
          ends_at: string | null
          id: string
          kind: string
          lat: number | null
          lng: number | null
          published_at: string
          severity: string
          source: string
          summary: string
          title: string
          updated_at: string
          url: string | null
        }
        ComputedFields: never
        Insert: {
          area?: string | null
          category?: string | null
          created_at?: string
          ends_at?: string | null
          id: string
          kind: string
          lat?: number | null
          lng?: number | null
          published_at: string
          severity?: string
          source: string
          summary?: string
          title: string
          updated_at?: string
          url?: string | null
        }
        Update: {
          area?: string | null
          category?: string | null
          created_at?: string
          ends_at?: string | null
          id?: string
          kind?: string
          lat?: number | null
          lng?: number | null
          published_at?: string
          severity?: string
          source?: string
          summary?: string
          title?: string
          updated_at?: string
          url?: string | null
        }
        Relationships: []
      }
      feedback: {
        Row: {
          created_at: string
          id: number
          message: string | null
          rating: number
          source: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: never
          message?: string | null
          rating: number
          source: string
          user_id?: string | null
        }
        Update: {
          created_at?: string
          id?: never
          message?: string | null
          rating?: number
          source?: string
          user_id?: string | null
        }
        Relationships: []
      }
      geocode_cache: {
        Row: {
          created_at: string
          id: string
          lat: number
          lng: number
          precision: string
          query: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          lat: number
          lng: number
          precision?: string
          query: string
        }
        Update: {
          created_at?: string
          id?: string
          lat?: number
          lng?: number
          precision?: string
          query?: string
        }
        Relationships: []
      }
      heatmap_month_sums: {
        Row: {
          deso: string
          made_at: string
          month: string
          reports: number
        }
        ComputedFields: never
        Insert: {
          deso: string
          made_at?: string
          month: string
          reports: number
        }
        Update: {
          deso?: string
          made_at?: string
          month?: string
          reports?: number
        }
        Relationships: []
      }
      incident_comments: {
        Row: {
          created_at: string
          id: string
          incident_id: string
          text: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          incident_id: string
          text: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          incident_id?: string
          text?: string
          user_id?: string
        }
        Relationships: []
      }
      incident_reactions: {
        Row: {
          created_at: string
          id: string
          incident_id: string
          reaction_type: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          incident_id: string
          reaction_type: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          incident_id?: string
          reaction_type?: string
          user_id?: string
        }
        Relationships: []
      }
      ingest_state: {
        Row: {
          key: string
          last_run_at: string
        }
        ComputedFields: never
        Insert: {
          key: string
          last_run_at?: string
        }
        Update: {
          key?: string
          last_run_at?: string
        }
        Relationships: []
      }
      invite_codes: {
        Row: {
          code: string
          created_at: string
          pro_until: string | null
          rewarded: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string
          pro_until?: string | null
          rewarded?: number
          user_id: string
        }
        Update: {
          code?: string
          created_at?: string
          pro_until?: string | null
          rewarded?: number
          user_id?: string
        }
        Relationships: []
      }
      invites: {
        Row: {
          created_at: string
          invitee_id: string
          inviter_id: string
          rewarded: boolean
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          invitee_id: string
          inviter_id: string
          rewarded: boolean
        }
        Update: {
          created_at?: string
          invitee_id?: string
          inviter_id?: string
          rewarded?: boolean
        }
        Relationships: []
      }
      lifecycle_email_log: {
        Row: {
          kind: string
          sent_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          kind: string
          sent_at?: string
          user_id: string
        }
        Update: {
          kind?: string
          sent_at?: string
          user_id?: string
        }
        Relationships: []
      }
      newsletter_contacts: {
        Row: {
          email: string
          synced_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          email: string
          synced_at?: string
          user_id: string
        }
        Update: {
          email?: string
          synced_at?: string
          user_id?: string
        }
        Relationships: []
      }
      notification_preferences: {
        Row: {
          created_at: string
          id: string
          kommun: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          kommun: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          kommun?: string
          user_id?: string
        }
        Relationships: []
      }
      notification_settings: {
        Row: {
          all_sweden: boolean
          kommun_chat: boolean
          min_risk: string
          near_lat: number | null
          near_lng: number | null
          near_radius_km: number | null
          nearby_reports: boolean
          quiet_end: number | null
          quiet_start: number | null
          themes: string[] | null
          types: string[]
          updated_at: string
          user_id: string
          weekly_summary: boolean
        }
        ComputedFields: never
        Insert: {
          all_sweden?: boolean
          kommun_chat?: boolean
          min_risk?: string
          near_lat?: number | null
          near_lng?: number | null
          near_radius_km?: number | null
          nearby_reports?: boolean
          quiet_end?: number | null
          quiet_start?: number | null
          themes?: string[] | null
          types?: string[]
          updated_at?: string
          user_id: string
          weekly_summary?: boolean
        }
        Update: {
          all_sweden?: boolean
          kommun_chat?: boolean
          min_risk?: string
          near_lat?: number | null
          near_lng?: number | null
          near_radius_km?: number | null
          nearby_reports?: boolean
          quiet_end?: number | null
          quiet_start?: number | null
          themes?: string[] | null
          types?: string[]
          updated_at?: string
          user_id?: string
          weekly_summary?: boolean
        }
        Relationships: []
      }
      page_stats: {
        Row: {
          day: string
          device: string
          page: string
          views: number
        }
        ComputedFields: never
        Insert: {
          day: string
          device: string
          page: string
          views?: number
        }
        Update: {
          day?: string
          device?: string
          page?: string
          views?: number
        }
        Relationships: []
      }
      place_names: {
        Row: {
          hits: number
          key: string
          kind: string
          kommun: string
          lat: number | null
          lng: number | null
          name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          hits?: number
          key: string
          kind: string
          kommun: string
          lat?: number | null
          lng?: number | null
          name: string
          updated_at?: string
        }
        Update: {
          hits?: number
          key?: string
          kind?: string
          kommun?: string
          lat?: number | null
          lng?: number | null
          name?: string
          updated_at?: string
        }
        Relationships: []
      }
      police_events_archive: {
        Row: {
          area: string | null
          created_at: string
          description: string | null
          id: string
          lat: number | null
          lng: number | null
          location_precision: string | null
          original_type: string | null
          risk: string | null
          source: string | null
          status: string | null
          time: string
          title: string
          type: string
          url: string | null
        }
        ComputedFields: never
        Insert: {
          area?: string | null
          created_at?: string
          description?: string | null
          id: string
          lat?: number | null
          lng?: number | null
          location_precision?: string | null
          original_type?: string | null
          risk?: string | null
          source?: string | null
          status?: string | null
          time: string
          title: string
          type: string
          url?: string | null
        }
        Update: {
          area?: string | null
          created_at?: string
          description?: string | null
          id?: string
          lat?: number | null
          lng?: number | null
          location_precision?: string | null
          original_type?: string | null
          risk?: string | null
          source?: string | null
          status?: string | null
          time?: string
          title?: string
          type?: string
          url?: string | null
        }
        Relationships: []
      }
      posting_bans: {
        Row: {
          created_at: string
          target_id: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          target_id?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          target_id?: string | null
          user_id?: string
        }
        Relationships: []
      }
      premium_interest: {
        Row: {
          created_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "premium_interest_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      pro_status: {
        Row: {
          checked_at: string
          pro_until: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          checked_at?: string
          pro_until?: string | null
          user_id: string
        }
        Update: {
          checked_at?: string
          pro_until?: string | null
          user_id?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          cookie_consent: boolean
          created_at: string
          display_name: string | null
          id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          cookie_consent?: boolean
          created_at?: string
          display_name?: string | null
          id: string
          updated_at?: string
        }
        Update: {
          cookie_consent?: boolean
          created_at?: string
          display_name?: string | null
          id?: string
          updated_at?: string
        }
        Relationships: []
      }
      push_subscriptions: {
        Row: {
          auth: string
          created_at: string
          endpoint: string
          id: string
          p256dh: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          auth: string
          created_at?: string
          endpoint: string
          id?: string
          p256dh: string
          user_id: string
        }
        Update: {
          auth?: string
          created_at?: string
          endpoint?: string
          id?: string
          p256dh?: string
          user_id?: string
        }
        Relationships: []
      }
      reported_crime_area_counts: {
        Row: {
          code_id: number
          dated: number
          deso: string
          kommun: string
          late: number
          list_date: string
          reports: number
        }
        ComputedFields: never
        Insert: {
          code_id: number
          dated?: number
          deso: string
          kommun?: string
          late?: number
          list_date: string
          reports: number
        }
        Update: {
          code_id?: number
          dated?: number
          deso?: string
          kommun?: string
          late?: number
          list_date?: string
          reports?: number
        }
        Relationships: [
          {
            foreignKeyName: "reported_crime_area_counts_code_id_fkey"
            columns: ["code_id"]
            isOneToOne: false
            referencedRelation: "crime_codes"
            referencedColumns: ["id"]
          },
        ]
      }
      reported_crime_counts: {
        Row: {
          code_id: number
          kommun: string
          lan: string
          list_date: string
          reports: number
        }
        ComputedFields: never
        Insert: {
          code_id: number
          kommun?: string
          lan?: string
          list_date: string
          reports: number
        }
        Update: {
          code_id?: number
          kommun?: string
          lan?: string
          list_date?: string
          reports?: number
        }
        Relationships: [
          {
            foreignKeyName: "reported_crime_counts_code_id_fkey"
            columns: ["code_id"]
            isOneToOne: false
            referencedRelation: "crime_codes"
            referencedColumns: ["id"]
          },
        ]
      }
      reported_crime_month_days: {
        Row: {
          days: number
          first_day: string
          last_day: string
          month: string
        }
        ComputedFields: never
        Insert: {
          days: number
          first_day: string
          last_day: string
          month: string
        }
        Update: {
          days?: number
          first_day?: string
          last_day?: string
          month?: string
        }
        Relationships: []
      }
      reported_crime_month_sums: {
        Row: {
          category: string
          kommun: string
          month: string
          reports: number
        }
        ComputedFields: never
        Insert: {
          category: string
          kommun: string
          month: string
          reports: number
        }
        Update: {
          category?: string
          kommun?: string
          month?: string
          reports?: number
        }
        Relationships: []
      }
      reviews: {
        Row: {
          created_at: string
          display_name: string
          id: string
          message: string
          rating: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          display_name?: string
          id?: string
          message: string
          rating: number
          user_id: string
        }
        Update: {
          created_at?: string
          display_name?: string
          id?: string
          message?: string
          rating?: number
          user_id?: string
        }
        Relationships: []
      }
      sent_push_log: {
        Row: {
          event_id: string
          id: string
          sent_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          event_id: string
          id?: string
          sent_at?: string
          user_id: string
        }
        Update: {
          event_id?: string
          id?: string
          sent_at?: string
          user_id?: string
        }
        Relationships: []
      }
      situation_reports: {
        Row: {
          generated_at: string
          kommun: string
          last_week: number
          model: string | null
          summary: string
          this_week: number
        }
        ComputedFields: never
        Insert: {
          generated_at?: string
          kommun: string
          last_week?: number
          model?: string | null
          summary: string
          this_week?: number
        }
        Update: {
          generated_at?: string
          kommun?: string
          last_week?: number
          model?: string | null
          summary?: string
          this_week?: number
        }
        Relationships: []
      }
      traffic_sources: {
        Row: {
          day: string
          source: string
          visits: number
        }
        ComputedFields: never
        Insert: {
          day: string
          source: string
          visits?: number
        }
        Update: {
          day?: string
          source?: string
          visits?: number
        }
        Relationships: []
      }
      user_blocks: {
        Row: {
          blocked_id: string
          blocker_id: string
          created_at: string
          via_report: string | null
        }
        ComputedFields: never
        Insert: {
          blocked_id: string
          blocker_id: string
          created_at?: string
          via_report?: string | null
        }
        Update: {
          blocked_id?: string
          blocker_id?: string
          created_at?: string
          via_report?: string | null
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      visitor_counts: {
        Row: {
          day: string
          device: string
          visitors: number
        }
        ComputedFields: never
        Insert: {
          day: string
          device: string
          visitors?: number
        }
        Update: {
          day?: string
          device?: string
          visitors?: number
        }
        Relationships: []
      }
      visitor_hashes: {
        Row: {
          day: string
          visitor: string
        }
        ComputedFields: never
        Insert: {
          day: string
          visitor: string
        }
        Update: {
          day?: string
          visitor?: string
        }
        Relationships: []
      }
      visitor_salts: {
        Row: {
          day: string
          salt: string
        }
        ComputedFields: never
        Insert: {
          day: string
          salt: string
        }
        Update: {
          day?: string
          salt?: string
        }
        Relationships: []
      }
      watch_places: {
        Row: {
          created_at: string
          id: string
          kind: string
          label: string
          lat: number
          lng: number
          radius_km: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          kind?: string
          label: string
          lat: number
          lng: number
          radius_km: number
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          kind?: string
          label?: string
          lat?: number
          lng?: number
          radius_km?: number
          user_id?: string
        }
        Relationships: []
      }
      weekly_summary_log: {
        Row: {
          sent_at: string
          user_id: string
          week: string
        }
        ComputedFields: never
        Insert: {
          sent_at?: string
          user_id: string
          week: string
        }
        Update: {
          sent_at?: string
          user_id?: string
          week?: string
        }
        Relationships: []
      }
    }
    Views: {
      community_reports_public: {
        Row: {
          area: string | null
          category: string | null
          created_at: string | null
          description: string | null
          event_id: string | null
          id: string | null
          image_url: string | null
          lat: number | null
          lng: number | null
          status: string | null
          title: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      reviews_public: {
        Row: {
          created_at: string | null
          display_name: string | null
          id: string | null
          message: string | null
          rating: number | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          display_name?: string | null
          id?: string | null
          message?: string | null
          rating?: number | null
        }
        Update: {
          created_at?: string | null
          display_name?: string | null
          id?: string | null
          message?: string | null
          rating?: number | null
        }
        Relationships: []
      }
    }
    Functions: {
      account_count: { Args: Record<PropertyKey, never>; Returns: number }
      admin_activity: { Args: Record<PropertyKey, never>; Returns: Json }
      archive_daily_counts: {
        Args: { _days?: number }
        Returns: {
          day: string
          kommun: number
          lan: number
          no_area: number
          summaries: number
          total: number
        }[]
      }
      block_report_author: { Args: { _report_id: string }; Returns: undefined }
      can_see_reported_crimes: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      community_reports_visible: {
        Args: Record<PropertyKey, never>
        Returns: {
          area: string
          category: string
          created_at: string
          description: string
          event_id: string
          id: string
          image_url: string
          lat: number
          lng: number
          status: string
          title: string
        }[]
      }
      content_hidden: {
        Args: { _author: string; _id: string; _type: string }
        Returns: boolean
      }
      crime_atlas: {
        Args: { _days?: number }
        Returns: {
          area: string
          before_count: number
          category: string
          now_count: number
        }[]
      }
      crime_atlas_places: {
        Args: { _days?: number }
        Returns: {
          area: string
          before_count: number
          category: string
          lat: number
          lng: number
          now_count: number
          place: string
        }[]
      }
      display_names: {
        Args: { _ids: string[] }
        Returns: {
          display_name: string
          id: string
        }[]
      }
      has_blocked_words: { Args: { _text: string }; Returns: boolean }
      has_pro: { Args: { _user_id: string }; Returns: boolean }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      heatmap_areas: {
        Args: { _desos: string[]; _month: string }
        Returns: {
          category: string
          reports: number
        }[]
      }
      heatmap_latest_month: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      heatmap_month: { Args: Record<PropertyKey, never>; Returns: Json }
      import_reported_crime_counts: {
        Args: { _list_date: string; _replace?: boolean; _rows: Json }
        Returns: number
      }
      import_reported_month: {
        Args: { _from: string; _replace?: boolean; _rows: Json; _to: string }
        Returns: number
      }
      invite_from: {
        Args: { _code: string }
        Returns: {
          inviter_name: string
          valid: boolean
        }[]
      }
      is_posting_banned: { Args: { _user_id: string }; Returns: boolean }
      kommun_month_counts: {
        Args: { _kommun: string; _month: string }
        Returns: {
          area: string
          day: string
          events: number
          original_type: string
          type: string
        }[]
      }
      lifecycle_candidates: {
        Args: Record<PropertyKey, never>
        Returns: {
          created_at: string
          email: string
          id: string
          last_used: string
        }[]
      }
      live_reports: {
        Args: Record<PropertyKey, never>
        Returns: {
          area: string
          category: string
          created_at: string
          event_id: string
          id: string
          lat: number
          lng: number
          reporter: number
        }[]
      }
      log_client_event: {
        Args: {
          _detail: string
          _device: string
          _kind: string
          _name: string
          _page: string
          _value: number
        }
        Returns: undefined
      }
      monitoring_summary: { Args: { _days?: number }; Returns: Json }
      my_invite: {
        Args: Record<PropertyKey, never>
        Returns: {
          can_redeem: boolean
          code: string
          pro_until: string
          rewarded: number
        }[]
      }
      my_report_blocks: {
        Args: Record<PropertyKey, never>
        Returns: {
          created_at: string
          report_id: string
        }[]
      }
      police_fetch_status: { Args: Record<PropertyKey, never>; Returns: Json }
      redeem_invite: { Args: { _code: string }; Returns: string }
      refresh_reported_crime_sums: {
        Args: { _from?: string; _to?: string }
        Returns: undefined
      }
      report_events: {
        Args: { _from: string; _kommun: string; _to: string }
        Returns: {
          area: string
          category: string
          happened: string
          has_time: boolean
          title: string
        }[]
      }
      reported_crime_area_crimes: {
        Args: { _desos: string[]; _from: string; _kommun: string; _to: string }
        Returns: {
          category: string
          crime: string
          deso: string
          reports: number
        }[]
      }
      reported_crime_areas: {
        Args: { _from: string; _kommun: string; _to: string }
        Returns: {
          category: string
          deso: string
          reports: number
        }[]
      }
      reported_crime_delays: {
        Args: { _from: string; _kommun: string; _to: string }
        Returns: {
          category: string
          crime: string
          dated: number
          late: number
          reports: number
        }[]
      }
      reported_crime_details: {
        Args: { _from: string; _kommun: string; _to: string }
        Returns: {
          category: string
          crime: string
          list_date: string
          reports: number
        }[]
      }
      reported_crime_lists: {
        Args: Record<PropertyKey, never>
        Returns: {
          list_date: string
          reports: number
        }[]
      }
      reported_crime_months: {
        Args: Record<PropertyKey, never>
        Returns: {
          days: number
          first_day: string
          last_day: string
          month: string
        }[]
      }
      reported_crime_series: {
        Args: { _from: string; _kommun: string; _to: string }
        Returns: {
          category: string
          month: string
          reports: number
        }[]
      }
      reported_crime_stats: {
        Args: { _from: string; _to: string }
        Returns: {
          category: string
          kommun: string
          reports: number
        }[]
      }
      reported_month_kommuner: {
        Args: { _month: string }
        Returns: {
          categories: Json
          kommun: string
          last_year: number
          last_year_categories: Json
          previous: number
          previous_categories: Json
          reports: number
        }[]
      }
      send_feedback: {
        Args: { _message: string; _rating: number; _source: string }
        Returns: string
      }
      top_event_views: {
        Args: { _days: number; _limit?: number }
        Returns: Json
      }
      track_event_view: {
        Args: { _incident_id: string; _source: string }
        Returns: undefined
      }
      track_page_view: {
        Args: { _device: string; _page: string }
        Returns: undefined
      }
      track_visit_source: { Args: { _source: string }; Returns: undefined }
      traffic_sources_summary: { Args: { _days: number }; Returns: Json }
      unblock_report_author: {
        Args: { _report_id: string }
        Returns: undefined
      }
    }
    Enums: {
      app_role: "admin" | "user"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: ["admin", "user"],
    },
  },
} as const
