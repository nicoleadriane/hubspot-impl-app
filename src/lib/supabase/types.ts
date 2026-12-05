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
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      audit_log: {
        Row: {
          claude_message_id: string | null
          duration_ms: number | null
          executed_at: string
          id: string
          input: Json
          is_error: boolean
          result: Json | null
          tool_name: string
          user_id: string
          workspace_id: string
        }
        Insert: {
          claude_message_id?: string | null
          duration_ms?: number | null
          executed_at?: string
          id?: string
          input: Json
          is_error?: boolean
          result?: Json | null
          tool_name: string
          user_id: string
          workspace_id: string
        }
        Update: {
          claude_message_id?: string | null
          duration_ms?: number | null
          executed_at?: string
          id?: string
          input?: Json
          is_error?: boolean
          result?: Json | null
          tool_name?: string
          user_id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "audit_log_claude_message_id_fkey"
            columns: ["claude_message_id"]
            isOneToOne: false
            referencedRelation: "messages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "audit_log_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      claude_usage_metrics: {
        Row: {
          cache_creation_input_tokens: number
          cache_read_input_tokens: number
          cost_micro_usd: number
          created_at: string
          id: string
          input_tokens: number
          message_id: string | null
          model: string
          output_tokens: number
          stop_reason: string | null
          task_id: string | null
          workspace_id: string
        }
        Insert: {
          cache_creation_input_tokens?: number
          cache_read_input_tokens?: number
          cost_micro_usd?: number
          created_at?: string
          id?: string
          input_tokens: number
          message_id?: string | null
          model: string
          output_tokens: number
          stop_reason?: string | null
          task_id?: string | null
          workspace_id: string
        }
        Update: {
          cache_creation_input_tokens?: number
          cache_read_input_tokens?: number
          cost_micro_usd?: number
          created_at?: string
          id?: string
          input_tokens?: number
          message_id?: string | null
          model?: string
          output_tokens?: number
          stop_reason?: string | null
          task_id?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "claude_usage_metrics_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "messages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "claude_usage_metrics_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "claude_usage_metrics_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      clients: {
        Row: {
          created_at: string
          created_by: string
          id: string
          name: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          created_by: string
          id?: string
          name: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string
          id?: string
          name?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "clients_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      hubspot_connections: {
        Row: {
          access_token: string
          authorized_by_email: string | null
          authorized_by_hubspot_user_id: string | null
          account_type: string | null
          created_at: string
          data_hosting_location: string | null
          display_name: string | null
          expires_at: string
          hub_domain: string | null
          hub_id: string
          id: string
          is_default: boolean
          last_refreshed_at: string
          portal_type: string
          refresh_token: string
          revoked_at: string | null
          scopes: string
          ui_domain: string | null
          workspace_id: string
        }
        Insert: {
          access_token: string
          authorized_by_email?: string | null
          authorized_by_hubspot_user_id?: string | null
          account_type?: string | null
          created_at?: string
          data_hosting_location?: string | null
          display_name?: string | null
          expires_at: string
          hub_domain?: string | null
          hub_id: string
          id?: string
          is_default?: boolean
          last_refreshed_at?: string
          portal_type?: string
          refresh_token: string
          revoked_at?: string | null
          scopes: string
          ui_domain?: string | null
          workspace_id: string
        }
        Update: {
          access_token?: string
          authorized_by_email?: string | null
          authorized_by_hubspot_user_id?: string | null
          account_type?: string | null
          created_at?: string
          data_hosting_location?: string | null
          display_name?: string | null
          expires_at?: string
          hub_domain?: string | null
          hub_id?: string
          id?: string
          is_default?: boolean
          last_refreshed_at?: string
          portal_type?: string
          refresh_token?: string
          revoked_at?: string | null
          scopes?: string
          ui_domain?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "hubspot_connections_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      initiatives: {
        Row: {
          created_at: string
          created_by: string
          default_model: string | null
          description: string | null
          hubspot_connection_id: string | null
          id: string
          name: string
          preferred_provider: string
          status: string
          updated_at: string
          workspace_id: string
        }
        Insert: {
          created_at?: string
          created_by: string
          default_model?: string | null
          description?: string | null
          hubspot_connection_id?: string | null
          id?: string
          name: string
          preferred_provider?: string
          status?: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          created_by?: string
          default_model?: string | null
          description?: string | null
          hubspot_connection_id?: string | null
          id?: string
          name?: string
          preferred_provider?: string
          status?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "initiatives_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "initiatives_hubspot_connection_id_fkey"
            columns: ["hubspot_connection_id"]
            isOneToOne: false
            referencedRelation: "hubspot_connections"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "initiatives_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      messages: {
        Row: {
          attachments: Json
          content: Json
          created_at: string
          id: string
          metadata: Json | null
          role: string
          synthetic: boolean
          task_id: string
        }
        Insert: {
          attachments?: Json
          content: Json
          created_at?: string
          id?: string
          metadata?: Json | null
          role: string
          synthetic?: boolean
          task_id: string
        }
        Update: {
          attachments?: Json
          content?: Json
          created_at?: string
          id?: string
          metadata?: Json | null
          role?: string
          synthetic?: boolean
          task_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "messages_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      pending_write_approvals: {
        Row: {
          claude_message_id: string
          created_at: string
          expires_at: string
          hubspot_connection_id: string | null
          id: string
          input_hash: string
          tool_name: string
          workspace_id: string
        }
        Insert: {
          claude_message_id: string
          created_at?: string
          expires_at?: string
          hubspot_connection_id?: string | null
          id?: string
          input_hash: string
          tool_name: string
          workspace_id: string
        }
        Update: {
          claude_message_id?: string
          created_at?: string
          expires_at?: string
          hubspot_connection_id?: string | null
          id?: string
          input_hash?: string
          tool_name?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "pending_write_approvals_claude_message_id_fkey"
            columns: ["claude_message_id"]
            isOneToOne: false
            referencedRelation: "messages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pending_write_approvals_hubspot_connection_id_fkey"
            columns: ["hubspot_connection_id"]
            isOneToOne: false
            referencedRelation: "hubspot_connections"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pending_write_approvals_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      tasks: {
        Row: {
          created_at: string
          created_by: string
          description: string | null
          hubspot_connection_id: string | null
          id: string
          initiative_id: string
          preferred_model: string | null
          status: string
          title: string
          updated_at: string
          workspace_id: string
        }
        Insert: {
          created_at?: string
          created_by: string
          description?: string | null
          hubspot_connection_id?: string | null
          id?: string
          initiative_id: string
          preferred_model?: string | null
          status?: string
          title: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          created_by?: string
          description?: string | null
          hubspot_connection_id?: string | null
          id?: string
          initiative_id?: string
          preferred_model?: string | null
          status?: string
          title?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tasks_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_hubspot_connection_id_fkey"
            columns: ["hubspot_connection_id"]
            isOneToOne: false
            referencedRelation: "hubspot_connections"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_initiative_id_fkey"
            columns: ["initiative_id"]
            isOneToOne: false
            referencedRelation: "initiatives"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      users: {
        Row: {
          avatar_url: string | null
          created_at: string
          email: string
          id: string
          name: string | null
          role: string
          updated_at: string
        }
        Insert: {
          avatar_url?: string | null
          created_at?: string
          email: string
          id: string
          name?: string | null
          role?: string
          updated_at?: string
        }
        Update: {
          avatar_url?: string | null
          created_at?: string
          email?: string
          id?: string
          name?: string | null
          role?: string
          updated_at?: string
        }
        Relationships: []
      }
      workspace_files: {
        Row: {
          anthropic_file_id: string | null
          anthropic_uploaded_at: string | null
          category: string
          description: string | null
          id: string
          initiative_id: string | null
          mime_type: string
          name: string
          size_bytes: number
          storage_path: string
          uploaded_at: string
          uploaded_by: string
          workspace_id: string
        }
        Insert: {
          anthropic_file_id?: string | null
          anthropic_uploaded_at?: string | null
          category: string
          description?: string | null
          id?: string
          initiative_id?: string | null
          mime_type: string
          name: string
          size_bytes: number
          storage_path: string
          uploaded_at?: string
          uploaded_by: string
          workspace_id: string
        }
        Update: {
          anthropic_file_id?: string | null
          anthropic_uploaded_at?: string | null
          category?: string
          description?: string | null
          id?: string
          initiative_id?: string | null
          mime_type?: string
          name?: string
          size_bytes?: number
          storage_path?: string
          uploaded_at?: string
          uploaded_by?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "workspace_files_initiative_id_fkey"
            columns: ["initiative_id"]
            isOneToOne: false
            referencedRelation: "initiatives"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workspace_files_uploaded_by_fkey"
            columns: ["uploaded_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workspace_files_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      workspace_invitations: {
        Row: {
          accepted_at: string | null
          accepted_user_id: string | null
          clerk_invitation_id: string
          created_at: string
          email: string
          id: string
          invited_by: string
          revoked_at: string | null
          workspace_id: string
        }
        Insert: {
          accepted_at?: string | null
          accepted_user_id?: string | null
          clerk_invitation_id: string
          created_at?: string
          email: string
          id?: string
          invited_by: string
          revoked_at?: string | null
          workspace_id: string
        }
        Update: {
          accepted_at?: string | null
          accepted_user_id?: string | null
          clerk_invitation_id?: string
          created_at?: string
          email?: string
          id?: string
          invited_by?: string
          revoked_at?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "workspace_invitations_accepted_user_id_fkey"
            columns: ["accepted_user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workspace_invitations_invited_by_fkey"
            columns: ["invited_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workspace_invitations_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      workspace_members: {
        Row: {
          added_at: string
          role: string
          user_id: string
          workspace_id: string
        }
        Insert: {
          added_at?: string
          role?: string
          user_id: string
          workspace_id: string
        }
        Update: {
          added_at?: string
          role?: string
          user_id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "workspace_members_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workspace_members_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      workspace_rate_limits: {
        Row: {
          reset_hour_at: string
          reset_minute_at: string
          workspace_id: string
          writes_this_hour: number
          writes_this_minute: number
        }
        Insert: {
          reset_hour_at?: string
          reset_minute_at?: string
          workspace_id: string
          writes_this_hour?: number
          writes_this_minute?: number
        }
        Update: {
          reset_hour_at?: string
          reset_minute_at?: string
          workspace_id?: string
          writes_this_hour?: number
          writes_this_minute?: number
        }
        Relationships: [
          {
            foreignKeyName: "workspace_rate_limits_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: true
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      workspaces: {
        Row: {
          client_id: string
          context: string | null
          context_updated_at: string | null
          context_updated_by_message_id: string | null
          created_at: string
          created_by: string
          id: string
          name: string
          updated_at: string
        }
        Insert: {
          client_id: string
          context?: string | null
          context_updated_at?: string | null
          context_updated_by_message_id?: string | null
          created_at?: string
          created_by: string
          id?: string
          name: string
          updated_at?: string
        }
        Update: {
          client_id?: string
          context?: string | null
          context_updated_at?: string | null
          context_updated_by_message_id?: string | null
          created_at?: string
          created_by?: string
          id?: string
          name?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "workspaces_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: true
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workspaces_context_updated_by_message_id_fkey"
            columns: ["context_updated_by_message_id"]
            isOneToOne: false
            referencedRelation: "messages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workspaces_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      v_audit_write_errors_24h: {
        Row: {
          duration_ms: number | null
          executed_at: string | null
          result: Json | null
          tool_name: string | null
          workspace_id: string | null
        }
        Insert: {
          duration_ms?: number | null
          executed_at?: string | null
          result?: Json | null
          tool_name?: string | null
          workspace_id?: string | null
        }
        Update: {
          duration_ms?: number | null
          executed_at?: string | null
          result?: Json | null
          tool_name?: string | null
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "audit_log_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      v_audit_write_volume_7d: {
        Row: {
          avg_duration_ms: number | null
          errors: number | null
          tool_name: string | null
          total_calls: number | null
          workspace_id: string | null
        }
        Relationships: [
          {
            foreignKeyName: "audit_log_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      v_claude_workspace_daily: {
        Row: {
          cache_creation_tokens: number | null
          cache_hit_pct: number | null
          cache_read_tokens: number | null
          calls: number | null
          day: string | null
          input_tokens: number | null
          output_tokens: number | null
          workspace_id: string | null
        }
        Relationships: [
          {
            foreignKeyName: "claude_usage_metrics_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      v_task_costs: {
        Row: {
          calls: number | null
          last_used_at: string | null
          task_id: string | null
          total_cache_creation_tokens: number | null
          total_cache_read_tokens: number | null
          total_cost_micro_usd: number | null
          total_input_tokens: number | null
          total_output_tokens: number | null
          workspace_id: string | null
        }
        Relationships: [
          {
            foreignKeyName: "claude_usage_metrics_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "claude_usage_metrics_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Functions: {
      current_clerk_user_id: { Args: never; Returns: string }
      is_initiative_member: {
        Args: { _initiative_id: string }
        Returns: boolean
      }
      is_task_member: { Args: { _task_id: string }; Returns: boolean }
      is_workspace_member: { Args: { _workspace_id: string }; Returns: boolean }
      is_workspace_owner: { Args: { _workspace_id: string }; Returns: boolean }
    }
    Enums: {
      [_ in never]: never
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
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
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
