// Manual TypeScript types matching the latest supabase/migrations/*.sql.
// When the schema grows, replace with: `supabase gen types typescript`.

export type UserRole = "admin" | "member" | "viewer";
export type WorkspaceMemberRole = "editor" | "viewer";
export type TaskStatus = "open" | "in_progress" | "done" | "archived";
export type MessageRole = "user" | "assistant" | "system";

export type Database = {
  public: {
    Tables: {
      users: {
        Row: {
          id: string;
          email: string;
          name: string | null;
          avatar_url: string | null;
          role: UserRole;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          email: string;
          name?: string | null;
          avatar_url?: string | null;
          role?: UserRole;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          email?: string;
          name?: string | null;
          avatar_url?: string | null;
          role?: UserRole;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      clients: {
        Row: {
          id: string;
          name: string;
          created_by: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          created_by: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          name?: string;
          created_by?: string;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "clients_created_by_fkey";
            columns: ["created_by"];
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
      hubspot_connections: {
        Row: {
          id: string;
          workspace_id: string;
          hub_id: string;
          hub_domain: string | null;
          access_token: string;
          refresh_token: string;
          expires_at: string;
          scopes: string;
          last_refreshed_at: string;
          revoked_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          workspace_id: string;
          hub_id: string;
          hub_domain?: string | null;
          access_token: string;
          refresh_token: string;
          expires_at: string;
          scopes: string;
          last_refreshed_at?: string;
          revoked_at?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          workspace_id?: string;
          hub_id?: string;
          hub_domain?: string | null;
          access_token?: string;
          refresh_token?: string;
          expires_at?: string;
          scopes?: string;
          last_refreshed_at?: string;
          revoked_at?: string | null;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "hubspot_connections_workspace_id_fkey";
            columns: ["workspace_id"];
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      workspaces: {
        Row: {
          id: string;
          client_id: string;
          name: string;
          context: string | null;
          created_by: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          client_id: string;
          name: string;
          context?: string | null;
          created_by: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          client_id?: string;
          name?: string;
          context?: string | null;
          created_by?: string;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "workspaces_client_id_fkey";
            columns: ["client_id"];
            referencedRelation: "clients";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "workspaces_created_by_fkey";
            columns: ["created_by"];
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
      workspace_members: {
        Row: {
          workspace_id: string;
          user_id: string;
          role: WorkspaceMemberRole;
          added_at: string;
        };
        Insert: {
          workspace_id: string;
          user_id: string;
          role?: WorkspaceMemberRole;
          added_at?: string;
        };
        Update: {
          workspace_id?: string;
          user_id?: string;
          role?: WorkspaceMemberRole;
          added_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "workspace_members_workspace_id_fkey";
            columns: ["workspace_id"];
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "workspace_members_user_id_fkey";
            columns: ["user_id"];
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
      tasks: {
        Row: {
          id: string;
          workspace_id: string;
          title: string;
          status: TaskStatus;
          created_by: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          workspace_id: string;
          title: string;
          status?: TaskStatus;
          created_by: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          workspace_id?: string;
          title?: string;
          status?: TaskStatus;
          created_by?: string;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "tasks_workspace_id_fkey";
            columns: ["workspace_id"];
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "tasks_created_by_fkey";
            columns: ["created_by"];
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
      workspace_context_files: {
        Row: {
          id: string;
          workspace_id: string;
          name: string;
          mime_type: string;
          size_bytes: number;
          storage_path: string;
          uploaded_by: string;
          uploaded_at: string;
        };
        Insert: {
          id?: string;
          workspace_id: string;
          name: string;
          mime_type: string;
          size_bytes: number;
          storage_path: string;
          uploaded_by: string;
          uploaded_at?: string;
        };
        Update: {
          id?: string;
          workspace_id?: string;
          name?: string;
          mime_type?: string;
          size_bytes?: number;
          storage_path?: string;
          uploaded_by?: string;
          uploaded_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "workspace_context_files_workspace_id_fkey";
            columns: ["workspace_id"];
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "workspace_context_files_uploaded_by_fkey";
            columns: ["uploaded_by"];
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
      messages: {
        Row: {
          id: string;
          task_id: string;
          role: MessageRole;
          content: string;
          attachments: unknown;
          created_at: string;
        };
        Insert: {
          id?: string;
          task_id: string;
          role: MessageRole;
          content: string;
          attachments?: unknown;
          created_at?: string;
        };
        Update: {
          id?: string;
          task_id?: string;
          role?: MessageRole;
          content?: string;
          attachments?: unknown;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "messages_task_id_fkey";
            columns: ["task_id"];
            referencedRelation: "tasks";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Views: Record<never, never>;
    Functions: {
      current_clerk_user_id: {
        Args: Record<string, never>;
        Returns: string;
      };
      is_workspace_owner: {
        Args: { _workspace_id: string };
        Returns: boolean;
      };
      is_workspace_member: {
        Args: { _workspace_id: string };
        Returns: boolean;
      };
      is_task_member: {
        Args: { _task_id: string };
        Returns: boolean;
      };
    };
    Enums: Record<never, never>;
    CompositeTypes: Record<never, never>;
  };
};
