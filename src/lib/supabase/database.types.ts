// 手動撰寫,對應 /database/schema.sql。
// 之後接上真正的 Supabase 專案後,建議改用:
//   supabase gen types typescript --project-id <ref> > src/lib/supabase/database.types.ts
// 取代這份手寫版本,確保跟遠端 schema 100% 同步。

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type SiteRole = "site_admin" | "user";
export type WorldRole = "admin" | "editor" | "member";
export type MembershipStatus = "active" | "banned";
export type NodeType =
  | "location"
  | "item"
  | "character"
  | "faction"
  | "concept"
  | "event"
  | "article"
  | "unspecified";
export type NodeStatus = "pending" | "approved" | "rejected";
export type EditMode = "owner_only" | "collaborative";
export type ContentVisibility = "public" | "members" | "selected" | "staff";
export type CharacterType = "pc" | "npc";
export type RelationshipStatus = "active" | "revoked";
export type RelationshipDirection = "uni" | "bi";
export type WorldDeletionRequestStatus = "pending" | "approved" | "rejected";
export type RelationshipDeletionRequestStatus = "pending" | "approved" | "rejected";
export type NoteVisibility = "private" | "world";
export type ReportTargetType = "relationship" | "node";
export type ReportStatus = "open" | "resolved" | "dismissed";
export type FeedbackCategory = "bug" | "violation" | "suggestion" | "other";
export type FeedbackStatus = "open" | "resolved";
export type ReportReasonCategory =
  | "infringement"
  | "content_violation"
  | "setting_conflict"
  | "other";
export type StoryScope = "official" | "character";
export type AttachmentKind = "image" | "file";
export type NotificationType =
  | "new_follower"
  | "followed_node"
  | "followed_world_join"
  | "post_like"
  | "post_comment"
  | "stage_request"
  | "stage_unlocked"
  | "node_assign_request"
  | "node_assigned"
  | "node_assign_declined";
export type NodeAssignmentStatus = "requested" | "active";
export type StageItemStatus = "pending" | "approved" | "rejected";
export type PostVisibility = "public" | "followers";
export type FieldInputType = "text" | "select" | "range";
export type StoryChapterSubmissionStatus =
  | "draft"
  | "pending"
  | "approved"
  | "rejected";
export type WorldEventEntryStatus = "pending" | "drawn" | "not_drawn" | "withdrawn";

export type Database = {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string;
          email: string | null;
          username: string | null;
          display_name: string | null;
          bio: string | null;
          avatar_path: string | null;
          banner_path: string | null;
          site_role: SiteRole;
          featured_world_id: string | null;
          created_at: string;
          updated_at: string;
          is_suspended: boolean;
          suspended_at: string | null;
          suspended_by: string | null;
          suspended_reason: string | null;
          social_links: Json;
          hidden_profile_sections: string[];
        };
        Insert: Partial<Database["public"]["Tables"]["profiles"]["Row"]> & {
          id: string;
        };
        Update: Partial<Database["public"]["Tables"]["profiles"]["Row"]>;
        Relationships: [
          {
            foreignKeyName: "profiles_featured_world_id_fkey";
            columns: ["featured_world_id"];
            isOneToOne: false;
            referencedRelation: "worlds";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "profiles_suspended_by_fkey";
            columns: ["suspended_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      invite_codes: {
        Row: {
          id: string;
          code: string;
          created_by: string;
          max_uses: number;
          use_count: number;
          expires_at: string | null;
          created_at: string;
        };
        Insert: Partial<Database["public"]["Tables"]["invite_codes"]["Row"]> & {
          code: string;
          created_by: string;
        };
        Update: Partial<Database["public"]["Tables"]["invite_codes"]["Row"]>;
        Relationships: [
          {
            foreignKeyName: "invite_codes_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      invite_code_redemptions: {
        Row: {
          id: string;
          invite_code_id: string;
          user_id: string;
          redeemed_at: string;
        };
        Insert: Partial<
          Database["public"]["Tables"]["invite_code_redemptions"]["Row"]
        > & { invite_code_id: string; user_id: string };
        Update: Partial<
          Database["public"]["Tables"]["invite_code_redemptions"]["Row"]
        >;
        Relationships: [
          {
            foreignKeyName: "invite_code_redemptions_invite_code_id_fkey";
            columns: ["invite_code_id"];
            isOneToOne: false;
            referencedRelation: "invite_codes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "invite_code_redemptions_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      follows: {
        Row: {
          follower_id: string;
          followee_id: string;
          created_at: string;
        };
        Insert: Partial<Database["public"]["Tables"]["follows"]["Row"]> & {
          follower_id: string;
          followee_id: string;
        };
        Update: Partial<Database["public"]["Tables"]["follows"]["Row"]>;
        Relationships: [
          {
            foreignKeyName: "follows_follower_id_fkey";
            columns: ["follower_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "follows_followee_id_fkey";
            columns: ["followee_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      profile_posts: {
        Row: {
          id: string;
          author_id: string;
          content: string;
          visibility: PostVisibility;
          created_at: string;
          updated_at: string;
        };
        Insert: Partial<Database["public"]["Tables"]["profile_posts"]["Row"]> & {
          author_id: string;
          content: string;
        };
        Update: Partial<Database["public"]["Tables"]["profile_posts"]["Row"]>;
        Relationships: [
          {
            foreignKeyName: "profile_posts_author_id_fkey";
            columns: ["author_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      profile_post_attachments: {
        Row: {
          id: string;
          post_id: string;
          author_id: string;
          storage_path: string;
          file_name: string;
          content_type: string;
          file_size: number;
          created_at: string;
        };
        Insert: Partial<
          Database["public"]["Tables"]["profile_post_attachments"]["Row"]
        > & {
          post_id: string;
          author_id: string;
          storage_path: string;
          file_name: string;
          content_type: string;
          file_size: number;
        };
        Update: Partial<
          Database["public"]["Tables"]["profile_post_attachments"]["Row"]
        >;
        Relationships: [
          {
            foreignKeyName: "profile_post_attachments_post_id_fkey";
            columns: ["post_id"];
            isOneToOne: false;
            referencedRelation: "profile_posts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "profile_post_attachments_author_id_fkey";
            columns: ["author_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      profile_post_likes: {
        Row: {
          post_id: string;
          user_id: string;
          created_at: string;
        };
        Insert: Partial<Database["public"]["Tables"]["profile_post_likes"]["Row"]> & {
          post_id: string;
          user_id: string;
        };
        Update: Partial<Database["public"]["Tables"]["profile_post_likes"]["Row"]>;
        Relationships: [
          {
            foreignKeyName: "profile_post_likes_post_id_fkey";
            columns: ["post_id"];
            isOneToOne: false;
            referencedRelation: "profile_posts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "profile_post_likes_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      profile_post_comments: {
        Row: {
          id: string;
          post_id: string;
          author_id: string;
          content: string;
          created_at: string;
        };
        Insert: Partial<
          Database["public"]["Tables"]["profile_post_comments"]["Row"]
        > & {
          post_id: string;
          author_id: string;
          content: string;
        };
        Update: Partial<Database["public"]["Tables"]["profile_post_comments"]["Row"]>;
        Relationships: [
          {
            foreignKeyName: "profile_post_comments_post_id_fkey";
            columns: ["post_id"];
            isOneToOne: false;
            referencedRelation: "profile_posts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "profile_post_comments_author_id_fkey";
            columns: ["author_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      worlds: {
        Row: {
          id: string;
          slug: string;
          name: string;
          tagline: string | null;
          description: string | null;
          cover_image_url: string | null;
          banner_path: string | null;
          icon_path: string | null;
          owner_id: string;
          default_pc_quota: number;
          is_public: boolean;
          pc_auto_approve: boolean;
          npc_auto_approve: boolean;
          is_solo: boolean;
          member_items_open: boolean;
          unofficial_auto_publish: boolean;
          ends_at: string | null;
          story_timeline_year_start: number | null;
          story_timeline_year_end: number | null;
          social_links: Json;
          created_at: string;
          updated_at: string;
        };
        Insert: Partial<Database["public"]["Tables"]["worlds"]["Row"]> & {
          slug: string;
          name: string;
          owner_id: string;
        };
        Update: Partial<Database["public"]["Tables"]["worlds"]["Row"]>;
        Relationships: [
          {
            foreignKeyName: "worlds_owner_id_fkey";
            columns: ["owner_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      world_deletion_requests: {
        Row: {
          id: string;
          world_id: string | null;
          world_slug: string;
          world_name: string;
          requested_by: string;
          reason: string;
          status: WorldDeletionRequestStatus;
          resolved_by: string | null;
          resolved_at: string | null;
          created_at: string;
        };
        Insert: Partial<Database["public"]["Tables"]["world_deletion_requests"]["Row"]> & {
          world_id: string;
          world_slug: string;
          world_name: string;
          requested_by: string;
          reason: string;
        };
        Update: Partial<Database["public"]["Tables"]["world_deletion_requests"]["Row"]>;
        Relationships: [
          {
            foreignKeyName: "world_deletion_requests_world_id_fkey";
            columns: ["world_id"];
            isOneToOne: false;
            referencedRelation: "worlds";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "world_deletion_requests_requested_by_fkey";
            columns: ["requested_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      world_memberships: {
        Row: {
          id: string;
          world_id: string;
          user_id: string;
          role: WorldRole;
          status: MembershipStatus;
          joined_at: string;
          duty_note: string | null;
        };
        Insert: Partial<
          Database["public"]["Tables"]["world_memberships"]["Row"]
        > & { world_id: string; user_id: string };
        Update: Partial<Database["public"]["Tables"]["world_memberships"]["Row"]>;
        Relationships: [
          {
            foreignKeyName: "world_memberships_world_id_fkey";
            columns: ["world_id"];
            isOneToOne: false;
            referencedRelation: "worlds";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "world_memberships_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      story_stages: {
        Row: {
          id: string;
          world_id: string;
          name: string;
          description: string;
          order_index: number;
          unlocked_at: string | null;
          unlocked_by: string | null;
          created_by: string | null;
          created_at: string;
        };
        Insert: Partial<Database["public"]["Tables"]["story_stages"]["Row"]> & {
          world_id: string;
          name: string;
        };
        Update: Partial<Database["public"]["Tables"]["story_stages"]["Row"]>;
        Relationships: [
          {
            foreignKeyName: "story_stages_world_id_fkey";
            columns: ["world_id"];
            isOneToOne: false;
            referencedRelation: "worlds";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "story_stages_unlocked_by_fkey";
            columns: ["unlocked_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      node_assignments: {
        Row: {
          id: string;
          node_id: string;
          world_id: string;
          user_id: string;
          status: NodeAssignmentStatus;
          assigned_by: string | null;
          note: string;
          created_at: string;
        };
        Insert: Partial<Database["public"]["Tables"]["node_assignments"]["Row"]> & {
          node_id: string;
          world_id: string;
          user_id: string;
          status: NodeAssignmentStatus;
        };
        Update: Partial<Database["public"]["Tables"]["node_assignments"]["Row"]>;
        Relationships: [
          {
            foreignKeyName: "node_assignments_node_id_fkey";
            columns: ["node_id"];
            isOneToOne: false;
            referencedRelation: "nodes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "node_assignments_world_id_fkey";
            columns: ["world_id"];
            isOneToOne: false;
            referencedRelation: "worlds";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "node_assignments_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "node_assignments_assigned_by_fkey";
            columns: ["assigned_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      story_stage_items: {
        Row: {
          id: string;
          stage_id: string;
          node_id: string;
          section_id: string | null;
          attachment_id: string | null;
          target: ContentVisibility;
          status: StageItemStatus;
          requested_by: string | null;
          note: string;
          released_at: string | null;
          created_at: string;
        };
        Insert: Partial<Database["public"]["Tables"]["story_stage_items"]["Row"]> & {
          stage_id: string;
          node_id: string;
          target: ContentVisibility;
          status: StageItemStatus;
        };
        Update: Partial<Database["public"]["Tables"]["story_stage_items"]["Row"]>;
        Relationships: [
          {
            foreignKeyName: "story_stage_items_stage_id_fkey";
            columns: ["stage_id"];
            isOneToOne: false;
            referencedRelation: "story_stages";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "story_stage_items_node_id_fkey";
            columns: ["node_id"];
            isOneToOne: false;
            referencedRelation: "nodes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "story_stage_items_section_id_fkey";
            columns: ["section_id"];
            isOneToOne: false;
            referencedRelation: "node_sections";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "story_stage_items_attachment_id_fkey";
            columns: ["attachment_id"];
            isOneToOne: false;
            referencedRelation: "node_attachments";
            referencedColumns: ["id"];
          },
        ];
      };
      content_view_grants: {
        Row: {
          id: string;
          node_id: string;
          section_id: string | null;
          attachment_id: string | null;
          user_id: string;
          created_at: string;
        };
        Insert: Partial<Database["public"]["Tables"]["content_view_grants"]["Row"]> & {
          node_id: string;
          user_id: string;
        };
        Update: Partial<Database["public"]["Tables"]["content_view_grants"]["Row"]>;
        Relationships: [
          {
            foreignKeyName: "content_view_grants_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      profile_hidden_worlds: {
        Row: {
          user_id: string;
          world_id: string;
          created_at: string;
        };
        Insert: Partial<Database["public"]["Tables"]["profile_hidden_worlds"]["Row"]> & {
          user_id: string;
          world_id: string;
        };
        Update: Partial<Database["public"]["Tables"]["profile_hidden_worlds"]["Row"]>;
        Relationships: [];
      };
      profile_shown_worlds: {
        Row: {
          user_id: string;
          world_id: string;
          created_at: string;
        };
        Insert: Partial<Database["public"]["Tables"]["profile_shown_worlds"]["Row"]> & {
          user_id: string;
          world_id: string;
        };
        Update: Partial<Database["public"]["Tables"]["profile_shown_worlds"]["Row"]>;
        Relationships: [];
      };
      node_usage_grants: {
        Row: {
          node_id: string;
          user_id: string;
          created_at: string;
        };
        Insert: Partial<Database["public"]["Tables"]["node_usage_grants"]["Row"]> & {
          node_id: string;
          user_id: string;
        };
        Update: Partial<Database["public"]["Tables"]["node_usage_grants"]["Row"]>;
        Relationships: [
          {
            foreignKeyName: "node_usage_grants_node_id_fkey";
            columns: ["node_id"];
            isOneToOne: false;
            referencedRelation: "nodes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "node_usage_grants_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      nodes: {
        Row: {
          id: string;
          world_id: string;
          node_type: NodeType;
          title: string;
          slug: string;
          content: string;
          status: NodeStatus;
          edit_mode: EditMode;
          is_placeholder: boolean;
          is_official: boolean;
          usage_permission: "closed" | "granted" | "open";
          creator_id: string;
          reviewed_by: string | null;
          reviewed_at: string | null;
          submitted_at: string | null;
          completed_by: string | null;
          review_note: string | null;
          change_request: "modify" | "delete" | null;
          visibility: ContentVisibility;
          map_layer_id: string | null;
          map_x: number | null;
          map_y: number | null;
          category_id: string | null;
          image_path: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: Partial<Database["public"]["Tables"]["nodes"]["Row"]> & {
          world_id: string;
          node_type: NodeType;
          title: string;
          slug: string;
          creator_id: string;
        };
        Update: Partial<Database["public"]["Tables"]["nodes"]["Row"]>;
        Relationships: [
          {
            foreignKeyName: "nodes_world_id_fkey";
            columns: ["world_id"];
            isOneToOne: false;
            referencedRelation: "worlds";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "nodes_map_layer_id_fkey";
            columns: ["map_layer_id"];
            isOneToOne: false;
            referencedRelation: "world_map_layers";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "nodes_category_id_fkey";
            columns: ["category_id"];
            isOneToOne: false;
            referencedRelation: "world_content_categories";
            referencedColumns: ["id"];
          },
        ];
      };
      world_content_categories: {
        Row: {
          id: string;
          world_id: string;
          name: string;
          description: string | null;
          accepts_submissions: boolean;
          order_index: number;
          parent_id: string | null;
          created_at: string;
        };
        Insert: Partial<
          Database["public"]["Tables"]["world_content_categories"]["Row"]
        > & { world_id: string; name: string };
        Update: Partial<
          Database["public"]["Tables"]["world_content_categories"]["Row"]
        >;
        Relationships: [
          {
            foreignKeyName: "world_content_categories_world_id_fkey";
            columns: ["world_id"];
            isOneToOne: false;
            referencedRelation: "worlds";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "world_content_categories_parent_id_fkey";
            columns: ["parent_id"];
            isOneToOne: false;
            referencedRelation: "world_content_categories";
            referencedColumns: ["id"];
          },
        ];
      };
      world_category_fields: {
        Row: {
          id: string;
          world_id: string;
          category_id: string;
          label: string;
          example_value: string;
          is_required: boolean;
          field_type: FieldInputType;
          options: string[];
          range_min: number | null;
          range_max: number | null;
          range_step: number | null;
          order_index: number;
          created_at: string;
        };
        Insert: Partial<Database["public"]["Tables"]["world_category_fields"]["Row"]> & {
          world_id: string;
          category_id: string;
          label: string;
        };
        Update: Partial<Database["public"]["Tables"]["world_category_fields"]["Row"]>;
        Relationships: [
          {
            foreignKeyName: "world_category_fields_world_id_fkey";
            columns: ["world_id"];
            isOneToOne: false;
            referencedRelation: "worlds";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "world_category_fields_category_id_fkey";
            columns: ["category_id"];
            isOneToOne: false;
            referencedRelation: "world_content_categories";
            referencedColumns: ["id"];
          },
        ];
      };
      world_map_layers: {
        Row: {
          id: string;
          world_id: string;
          name: string;
          image_path: string | null;
          order_index: number;
          created_at: string;
        };
        Insert: Partial<Database["public"]["Tables"]["world_map_layers"]["Row"]> & {
          world_id: string;
          name: string;
        };
        Update: Partial<Database["public"]["Tables"]["world_map_layers"]["Row"]>;
        Relationships: [
          {
            foreignKeyName: "world_map_layers_world_id_fkey";
            columns: ["world_id"];
            isOneToOne: false;
            referencedRelation: "worlds";
            referencedColumns: ["id"];
          },
        ];
      };
      node_revisions: {
        Row: {
          id: string;
          node_id: string;
          editor_id: string;
          title: string;
          content: string;
          change_summary: string | null;
          created_at: string;
        };
        Insert: Partial<Database["public"]["Tables"]["node_revisions"]["Row"]> & {
          node_id: string;
          editor_id: string;
          title: string;
          content: string;
        };
        Update: Partial<Database["public"]["Tables"]["node_revisions"]["Row"]>;
        Relationships: [
          {
            foreignKeyName: "node_revisions_node_id_fkey";
            columns: ["node_id"];
            isOneToOne: false;
            referencedRelation: "nodes";
            referencedColumns: ["id"];
          },
        ];
      };
      node_attachments: {
        Row: {
          id: string;
          node_id: string;
          world_id: string;
          storage_path: string;
          file_name: string;
          content_type: string;
          file_size: number;
          kind: AttachmentKind;
          uploader_id: string;
          is_spoiler: boolean;
          visibility: ContentVisibility;
          created_at: string;
        };
        Insert: Partial<Database["public"]["Tables"]["node_attachments"]["Row"]> & {
          node_id: string;
          world_id: string;
          storage_path: string;
          file_name: string;
          content_type: string;
          file_size: number;
          kind: AttachmentKind;
          uploader_id: string;
        };
        Update: Partial<Database["public"]["Tables"]["node_attachments"]["Row"]>;
        Relationships: [
          {
            foreignKeyName: "node_attachments_node_id_fkey";
            columns: ["node_id"];
            isOneToOne: false;
            referencedRelation: "nodes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "node_attachments_world_id_fkey";
            columns: ["world_id"];
            isOneToOne: false;
            referencedRelation: "worlds";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "node_attachments_uploader_id_fkey";
            columns: ["uploader_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      characters: {
        Row: {
          node_id: string;
          character_type: CharacterType;
          owner_id: string | null;
          persona_id: string | null;
          avatar_path: string | null;
          illustration_path: string | null;
        };
        Insert: Database["public"]["Tables"]["characters"]["Row"];
        Update: Partial<Database["public"]["Tables"]["characters"]["Row"]>;
        Relationships: [
          {
            foreignKeyName: "characters_node_id_fkey";
            columns: ["node_id"];
            isOneToOne: true;
            referencedRelation: "nodes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "characters_owner_id_fkey";
            columns: ["owner_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "characters_persona_id_fkey";
            columns: ["persona_id"];
            isOneToOne: false;
            referencedRelation: "character_personas";
            referencedColumns: ["id"];
          },
        ];
      };
      character_personas: {
        Row: {
          id: string;
          owner_id: string;
          name: string;
          tagline: string | null;
          bio: string | null;
          fields: Json;
          avatar_path: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: Partial<
          Database["public"]["Tables"]["character_personas"]["Row"]
        > & { owner_id: string; name: string };
        Update: Partial<Database["public"]["Tables"]["character_personas"]["Row"]>;
        Relationships: [
          {
            foreignKeyName: "character_personas_owner_id_fkey";
            columns: ["owner_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      node_sections: {
        Row: {
          id: string;
          node_id: string;
          title: string;
          content: string;
          is_spoiler: boolean;
          visibility: ContentVisibility;
          created_by: string | null;
          order_index: number;
          created_at: string;
          updated_at: string;
        };
        Insert: Partial<Database["public"]["Tables"]["node_sections"]["Row"]> & {
          node_id: string;
          title: string;
        };
        Update: Partial<Database["public"]["Tables"]["node_sections"]["Row"]>;
        Relationships: [
          {
            foreignKeyName: "node_sections_node_id_fkey";
            columns: ["node_id"];
            isOneToOne: false;
            referencedRelation: "nodes";
            referencedColumns: ["id"];
          },
        ];
      };
      character_timeline_events: {
        Row: {
          id: string;
          node_id: string;
          label: string;
          description: string;
          content: string;
          image_path: string | null;
          is_spoiler: boolean;
          order_index: number;
          world_year: number | null;
          world_year_month: number | null;
          world_year_day: number | null;
          created_at: string;
          updated_at: string;
        };
        Insert: Partial<
          Database["public"]["Tables"]["character_timeline_events"]["Row"]
        > & { node_id: string; label: string };
        Update: Partial<
          Database["public"]["Tables"]["character_timeline_events"]["Row"]
        >;
        Relationships: [
          {
            foreignKeyName: "character_timeline_events_node_id_fkey";
            columns: ["node_id"];
            isOneToOne: false;
            referencedRelation: "nodes";
            referencedColumns: ["id"];
          },
        ];
      };
      world_character_fields: {
        Row: {
          id: string;
          world_id: string;
          label: string;
          character_type: CharacterType | null;
          example_value: string;
          field_type: FieldInputType;
          options: string[];
          range_min: number | null;
          range_max: number | null;
          range_step: number | null;
          order_index: number;
          created_at: string;
        };
        Insert: Partial<
          Database["public"]["Tables"]["world_character_fields"]["Row"]
        > & { world_id: string; label: string };
        Update: Partial<
          Database["public"]["Tables"]["world_character_fields"]["Row"]
        >;
        Relationships: [
          {
            foreignKeyName: "world_character_fields_world_id_fkey";
            columns: ["world_id"];
            isOneToOne: false;
            referencedRelation: "worlds";
            referencedColumns: ["id"];
          },
        ];
      };
      world_section_templates: {
        Row: {
          id: string;
          world_id: string;
          label: string;
          example_content: string;
          order_index: number;
          created_at: string;
        };
        Insert: Partial<
          Database["public"]["Tables"]["world_section_templates"]["Row"]
        > & { world_id: string; label: string };
        Update: Partial<
          Database["public"]["Tables"]["world_section_templates"]["Row"]
        >;
        Relationships: [
          {
            foreignKeyName: "world_section_templates_world_id_fkey";
            columns: ["world_id"];
            isOneToOne: false;
            referencedRelation: "worlds";
            referencedColumns: ["id"];
          },
        ];
      };
      character_field_values: {
        Row: {
          node_id: string;
          field_id: string;
          value: string;
          updated_at: string;
        };
        Insert: Partial<
          Database["public"]["Tables"]["character_field_values"]["Row"]
        > & { node_id: string; field_id: string };
        Update: Partial<
          Database["public"]["Tables"]["character_field_values"]["Row"]
        >;
        Relationships: [
          {
            foreignKeyName: "character_field_values_node_id_fkey";
            columns: ["node_id"];
            isOneToOne: false;
            referencedRelation: "nodes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "character_field_values_field_id_fkey";
            columns: ["field_id"];
            isOneToOne: false;
            referencedRelation: "world_character_fields";
            referencedColumns: ["id"];
          },
        ];
      };
      category_field_values: {
        Row: {
          node_id: string;
          field_id: string;
          value: string;
          updated_at: string;
        };
        Insert: Partial<
          Database["public"]["Tables"]["category_field_values"]["Row"]
        > & { node_id: string; field_id: string };
        Update: Partial<
          Database["public"]["Tables"]["category_field_values"]["Row"]
        >;
        Relationships: [
          {
            foreignKeyName: "category_field_values_node_id_fkey";
            columns: ["node_id"];
            isOneToOne: false;
            referencedRelation: "nodes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "category_field_values_field_id_fkey";
            columns: ["field_id"];
            isOneToOne: false;
            referencedRelation: "world_category_fields";
            referencedColumns: ["id"];
          },
        ];
      };
      site_rule_fields: {
        Row: {
          id: string;
          label: string;
          content: string;
          order_index: number;
          created_at: string;
        };
        Insert: Partial<Database["public"]["Tables"]["site_rule_fields"]["Row"]> & {
          label: string;
        };
        Update: Partial<Database["public"]["Tables"]["site_rule_fields"]["Row"]>;
        Relationships: [];
      };
      site_feature_cards: {
        Row: {
          id: string;
          card_type: string;
          label: string;
          content: string;
          world_id: string | null;
          order_index: number;
          created_at: string;
        };
        Insert: Partial<Database["public"]["Tables"]["site_feature_cards"]["Row"]>;
        Update: Partial<Database["public"]["Tables"]["site_feature_cards"]["Row"]>;
        Relationships: [
          {
            foreignKeyName: "site_feature_cards_world_id_fkey";
            columns: ["world_id"];
            isOneToOne: false;
            referencedRelation: "worlds";
            referencedColumns: ["id"];
          },
        ];
      };
      site_settings: {
        Row: {
          id: boolean;
          hero_title: string;
          hero_tagline: string;
          disclaimer_content: string;
          cta_heading: string;
          cta_description_guest: string;
          cta_description_member: string;
          staff_contact_username: string | null;
          updated_at: string;
        };
        Insert: Partial<Database["public"]["Tables"]["site_settings"]["Row"]>;
        Update: Partial<Database["public"]["Tables"]["site_settings"]["Row"]>;
        Relationships: [];
      };
      world_rule_fields: {
        Row: {
          id: string;
          world_id: string;
          label: string;
          content: string;
          order_index: number;
          created_at: string;
        };
        Insert: Partial<Database["public"]["Tables"]["world_rule_fields"]["Row"]> & {
          world_id: string;
          label: string;
        };
        Update: Partial<Database["public"]["Tables"]["world_rule_fields"]["Row"]>;
        Relationships: [
          {
            foreignKeyName: "world_rule_fields_world_id_fkey";
            columns: ["world_id"];
            isOneToOne: false;
            referencedRelation: "worlds";
            referencedColumns: ["id"];
          },
        ];
      };
      world_announcements: {
        Row: {
          id: string;
          world_id: string;
          author_id: string;
          title: string;
          content: string;
          created_at: string;
          updated_at: string;
        };
        Insert: Partial<Database["public"]["Tables"]["world_announcements"]["Row"]> & {
          world_id: string;
          author_id: string;
          title: string;
          content: string;
        };
        Update: Partial<Database["public"]["Tables"]["world_announcements"]["Row"]>;
        Relationships: [
          {
            foreignKeyName: "world_announcements_world_id_fkey";
            columns: ["world_id"];
            isOneToOne: false;
            referencedRelation: "worlds";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "world_announcements_author_id_fkey";
            columns: ["author_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      announcement_attachments: {
        Row: {
          id: string;
          announcement_id: string;
          world_id: string;
          storage_path: string;
          file_name: string;
          content_type: string;
          file_size: number;
          uploader_id: string;
          created_at: string;
        };
        Insert: Partial<
          Database["public"]["Tables"]["announcement_attachments"]["Row"]
        > & {
          announcement_id: string;
          world_id: string;
          storage_path: string;
          file_name: string;
          content_type: string;
          file_size: number;
          uploader_id: string;
        };
        Update: Partial<Database["public"]["Tables"]["announcement_attachments"]["Row"]>;
        Relationships: [
          {
            foreignKeyName: "announcement_attachments_announcement_id_fkey";
            columns: ["announcement_id"];
            isOneToOne: false;
            referencedRelation: "world_announcements";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "announcement_attachments_world_id_fkey";
            columns: ["world_id"];
            isOneToOne: false;
            referencedRelation: "worlds";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "announcement_attachments_uploader_id_fkey";
            columns: ["uploader_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      relationships: {
        Row: {
          id: string;
          world_id: string;
          node_a_id: string;
          node_b_id: string;
          label: string | null;
          label_reverse: string | null;
          description: string | null;
          status: RelationshipStatus;
          direction: RelationshipDirection;
          creator_id: string;
          created_at: string;
          revoked_by: string | null;
          revoked_at: string | null;
        };
        Insert: Partial<Database["public"]["Tables"]["relationships"]["Row"]> & {
          world_id: string;
          node_a_id: string;
          node_b_id: string;
          creator_id: string;
        };
        Update: Partial<Database["public"]["Tables"]["relationships"]["Row"]>;
        Relationships: [
          {
            foreignKeyName: "relationships_world_id_fkey";
            columns: ["world_id"];
            isOneToOne: false;
            referencedRelation: "worlds";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "relationships_node_a_id_fkey";
            columns: ["node_a_id"];
            isOneToOne: false;
            referencedRelation: "nodes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "relationships_node_b_id_fkey";
            columns: ["node_b_id"];
            isOneToOne: false;
            referencedRelation: "nodes";
            referencedColumns: ["id"];
          },
        ];
      };
      relationship_deletion_requests: {
        Row: {
          id: string;
          relationship_id: string | null;
          world_id: string;
          relationship_summary: string;
          requested_by: string;
          reason: string | null;
          status: RelationshipDeletionRequestStatus;
          resolved_by: string | null;
          resolved_at: string | null;
          created_at: string;
        };
        Insert: Partial<
          Database["public"]["Tables"]["relationship_deletion_requests"]["Row"]
        > & {
          relationship_id: string;
          world_id: string;
          relationship_summary: string;
          requested_by: string;
        };
        Update: Partial<Database["public"]["Tables"]["relationship_deletion_requests"]["Row"]>;
        Relationships: [
          {
            foreignKeyName: "relationship_deletion_requests_relationship_id_fkey";
            columns: ["relationship_id"];
            isOneToOne: false;
            referencedRelation: "relationships";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "relationship_deletion_requests_world_id_fkey";
            columns: ["world_id"];
            isOneToOne: false;
            referencedRelation: "worlds";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "relationship_deletion_requests_requested_by_fkey";
            columns: ["requested_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "relationship_deletion_requests_resolved_by_fkey";
            columns: ["resolved_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      reports: {
        Row: {
          id: string;
          target_type: ReportTargetType;
          target_id: string;
          reporter_id: string;
          reason: string;
          status: ReportStatus;
          resolved_by: string | null;
          resolved_at: string | null;
          created_at: string;
          reason_category: ReportReasonCategory;
          is_anonymous: boolean;
        };
        Insert: Partial<Database["public"]["Tables"]["reports"]["Row"]> & {
          target_type: ReportTargetType;
          target_id: string;
          reporter_id: string;
          reason: string;
        };
        Update: Partial<Database["public"]["Tables"]["reports"]["Row"]>;
        Relationships: [
          {
            foreignKeyName: "reports_reporter_id_fkey";
            columns: ["reporter_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "reports_resolved_by_fkey";
            columns: ["resolved_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      site_feedback: {
        Row: {
          id: string;
          user_id: string;
          category: FeedbackCategory;
          content: string;
          page_url: string | null;
          status: FeedbackStatus;
          resolved_by: string | null;
          resolved_at: string | null;
          created_at: string;
        };
        Insert: {
          user_id: string;
          category: FeedbackCategory;
          content: string;
          page_url?: string | null;
        };
        Update: { status?: FeedbackStatus };
        Relationships: [
          {
            foreignKeyName: "site_feedback_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "site_feedback_resolved_by_fkey";
            columns: ["resolved_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      staff_actions_log: {
        Row: {
          id: string;
          actor_id: string;
          target_type: string;
          target_id: string | null;
          action: string;
          detail: string | null;
          created_at: string;
        };
        Insert: Partial<
          Database["public"]["Tables"]["staff_actions_log"]["Row"]
        > & { actor_id: string; target_type: string; action: string };
        Update: Partial<Database["public"]["Tables"]["staff_actions_log"]["Row"]>;
        Relationships: [
          {
            foreignKeyName: "staff_actions_log_actor_id_fkey";
            columns: ["actor_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      node_slug_redirects: {
        Row: {
          id: string;
          world_id: string;
          old_slug: string;
          node_id: string;
          created_at: string;
        };
        Insert: Partial<
          Database["public"]["Tables"]["node_slug_redirects"]["Row"]
        > & { world_id: string; old_slug: string; node_id: string };
        Update: Partial<Database["public"]["Tables"]["node_slug_redirects"]["Row"]>;
        Relationships: [
          {
            foreignKeyName: "node_slug_redirects_world_id_fkey";
            columns: ["world_id"];
            isOneToOne: false;
            referencedRelation: "worlds";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "node_slug_redirects_node_id_fkey";
            columns: ["node_id"];
            isOneToOne: false;
            referencedRelation: "nodes";
            referencedColumns: ["id"];
          },
        ];
      };
      world_events: {
        Row: {
          id: string;
          world_id: string;
          creator_id: string;
          title: string;
          description: string;
          quota: number;
          signup_opens_at: string;
          signup_closes_at: string;
          submission_deadline: string | null;
          allow_multiple_entries_per_account: boolean;
          drawn_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: Partial<Database["public"]["Tables"]["world_events"]["Row"]> & {
          world_id: string;
          creator_id: string;
          title: string;
          quota: number;
          signup_opens_at: string;
          signup_closes_at: string;
        };
        Update: Partial<Database["public"]["Tables"]["world_events"]["Row"]>;
        Relationships: [
          {
            foreignKeyName: "world_events_world_id_fkey";
            columns: ["world_id"];
            isOneToOne: false;
            referencedRelation: "worlds";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "world_events_creator_id_fkey";
            columns: ["creator_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      world_event_eligibility_rules: {
        Row: {
          id: string;
          event_id: string;
          field_id: string;
          required_value: string;
          created_at: string;
        };
        Insert: Partial<
          Database["public"]["Tables"]["world_event_eligibility_rules"]["Row"]
        > & { event_id: string; field_id: string; required_value: string };
        Update: Partial<
          Database["public"]["Tables"]["world_event_eligibility_rules"]["Row"]
        >;
        Relationships: [
          {
            foreignKeyName: "world_event_eligibility_rules_event_id_fkey";
            columns: ["event_id"];
            isOneToOne: false;
            referencedRelation: "world_events";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "world_event_eligibility_rules_field_id_fkey";
            columns: ["field_id"];
            isOneToOne: false;
            referencedRelation: "world_character_fields";
            referencedColumns: ["id"];
          },
        ];
      };
      scene_sessions: {
        Row: {
          id: string;
          event_id: string;
          world_id: string;
          created_by: string;
          created_at: string;
          ended_at: string | null;
        };
        Insert: Partial<Database["public"]["Tables"]["scene_sessions"]["Row"]> & {
          event_id: string;
          world_id: string;
        };
        Update: Partial<Database["public"]["Tables"]["scene_sessions"]["Row"]>;
        Relationships: [
          {
            foreignKeyName: "scene_sessions_event_id_fkey";
            columns: ["event_id"];
            isOneToOne: true;
            referencedRelation: "world_events";
            referencedColumns: ["id"];
          },
        ];
      };
      scene_acts: {
        Row: {
          id: string;
          session_id: string;
          order_index: number;
          title: string;
          created_at: string;
          closed_at: string | null;
        };
        Insert: Partial<Database["public"]["Tables"]["scene_acts"]["Row"]> & {
          session_id: string;
          title: string;
        };
        Update: Partial<Database["public"]["Tables"]["scene_acts"]["Row"]>;
        Relationships: [
          {
            foreignKeyName: "scene_acts_session_id_fkey";
            columns: ["session_id"];
            isOneToOne: false;
            referencedRelation: "scene_sessions";
            referencedColumns: ["id"];
          },
        ];
      };
      scene_lines: {
        Row: {
          id: string;
          seq: number;
          act_id: string;
          author_id: string;
          kind: "narration" | "npc" | "say" | "act" | "think";
          character_node_id: string | null;
          speaker_name: string;
          content: string;
          created_at: string;
        };
        Insert: Partial<Database["public"]["Tables"]["scene_lines"]["Row"]> & {
          act_id: string;
          kind: "narration" | "npc" | "say" | "act" | "think";
          content: string;
        };
        Update: Partial<Database["public"]["Tables"]["scene_lines"]["Row"]>;
        Relationships: [
          {
            foreignKeyName: "scene_lines_act_id_fkey";
            columns: ["act_id"];
            isOneToOne: false;
            referencedRelation: "scene_acts";
            referencedColumns: ["id"];
          },
        ];
      };
      world_event_entries: {
        Row: {
          id: string;
          event_id: string;
          character_node_id: string;
          account_id: string;
          status: WorldEventEntryStatus;
          submission_content: string;
          submitted_at: string | null;
          created_at: string;
        };
        Insert: Partial<Database["public"]["Tables"]["world_event_entries"]["Row"]> & {
          event_id: string;
          character_node_id: string;
          account_id: string;
        };
        Update: Partial<Database["public"]["Tables"]["world_event_entries"]["Row"]>;
        Relationships: [
          {
            foreignKeyName: "world_event_entries_event_id_fkey";
            columns: ["event_id"];
            isOneToOne: false;
            referencedRelation: "world_events";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "world_event_entries_character_node_id_fkey";
            columns: ["character_node_id"];
            isOneToOne: false;
            referencedRelation: "nodes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "world_event_entries_account_id_fkey";
            columns: ["account_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      wikilinks: {
        Row: {
          id: string;
          source_node_id: string;
          target_node_id: string;
          raw_text: string;
          created_at: string;
        };
        Insert: Partial<Database["public"]["Tables"]["wikilinks"]["Row"]> & {
          source_node_id: string;
          target_node_id: string;
          raw_text: string;
        };
        Update: Partial<Database["public"]["Tables"]["wikilinks"]["Row"]>;
        Relationships: [
          {
            foreignKeyName: "wikilinks_source_node_id_fkey";
            columns: ["source_node_id"];
            isOneToOne: false;
            referencedRelation: "nodes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "wikilinks_target_node_id_fkey";
            columns: ["target_node_id"];
            isOneToOne: false;
            referencedRelation: "nodes";
            referencedColumns: ["id"];
          },
        ];
      };
      story_chapters: {
        Row: {
          id: string;
          world_id: string;
          scope: StoryScope;
          character_id: string | null;
          title: string;
          order_index: number;
          description: string | null;
          year_start: number | null;
          year_end: number | null;
          year_start_month: number | null;
          year_start_day: number | null;
          year_end_month: number | null;
          year_end_day: number | null;
          creator_id: string;
          created_at: string;
        };
        Insert: Partial<Database["public"]["Tables"]["story_chapters"]["Row"]> & {
          world_id: string;
          title: string;
          order_index: number;
          creator_id: string;
        };
        Update: Partial<Database["public"]["Tables"]["story_chapters"]["Row"]>;
        Relationships: [
          {
            foreignKeyName: "story_chapters_world_id_fkey";
            columns: ["world_id"];
            isOneToOne: false;
            referencedRelation: "worlds";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "story_chapters_character_id_fkey";
            columns: ["character_id"];
            isOneToOne: false;
            referencedRelation: "nodes";
            referencedColumns: ["id"];
          },
        ];
      };
      story_steps: {
        Row: {
          id: string;
          chapter_id: string;
          node_id: string | null;
          order_index: number;
          custom_text: string | null;
          pov_character_id: string | null;
          created_at: string;
        };
        Insert: Partial<Database["public"]["Tables"]["story_steps"]["Row"]> & {
          chapter_id: string;
          order_index: number;
        };
        Update: Partial<Database["public"]["Tables"]["story_steps"]["Row"]>;
        Relationships: [
          {
            foreignKeyName: "story_steps_chapter_id_fkey";
            columns: ["chapter_id"];
            isOneToOne: false;
            referencedRelation: "story_chapters";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "story_steps_node_id_fkey";
            columns: ["node_id"];
            isOneToOne: false;
            referencedRelation: "nodes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "story_steps_pov_character_id_fkey";
            columns: ["pov_character_id"];
            isOneToOne: false;
            referencedRelation: "nodes";
            referencedColumns: ["id"];
          },
        ];
      };
      story_chapter_participants: {
        Row: {
          chapter_id: string;
          character_node_id: string;
          created_at: string;
        };
        Insert: {
          chapter_id: string;
          character_node_id: string;
          created_at?: string;
        };
        Update: Partial<
          Database["public"]["Tables"]["story_chapter_participants"]["Row"]
        >;
        Relationships: [
          {
            foreignKeyName: "story_chapter_participants_chapter_id_fkey";
            columns: ["chapter_id"];
            isOneToOne: false;
            referencedRelation: "story_chapters";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "story_chapter_participants_character_node_id_fkey";
            columns: ["character_node_id"];
            isOneToOne: false;
            referencedRelation: "nodes";
            referencedColumns: ["id"];
          },
        ];
      };
      story_chapter_submissions: {
        Row: {
          id: string;
          chapter_id: string;
          character_node_id: string | null;
          status: StoryChapterSubmissionStatus;
          content: string;
          submitted_by: string | null;
          submitted_at: string | null;
          reviewed_by: string | null;
          reviewed_at: string | null;
          review_note: string | null;
          updated_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: Partial<
          Database["public"]["Tables"]["story_chapter_submissions"]["Row"]
        > & {
          chapter_id: string;
        };
        Update: Partial<
          Database["public"]["Tables"]["story_chapter_submissions"]["Row"]
        >;
        Relationships: [
          {
            foreignKeyName: "story_chapter_submissions_chapter_id_fkey";
            columns: ["chapter_id"];
            isOneToOne: false;
            referencedRelation: "story_chapters";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "story_chapter_submissions_character_node_id_fkey";
            columns: ["character_node_id"];
            isOneToOne: false;
            referencedRelation: "nodes";
            referencedColumns: ["id"];
          },
        ];
      };
      notes: {
        Row: {
          id: string;
          world_id: string;
          author_id: string;
          title: string | null;
          content: string;
          visibility: NoteVisibility;
          created_at: string;
          updated_at: string;
        };
        Insert: Partial<Database["public"]["Tables"]["notes"]["Row"]> & {
          world_id: string;
          author_id: string;
          content: string;
        };
        Update: Partial<Database["public"]["Tables"]["notes"]["Row"]>;
        Relationships: [
          {
            foreignKeyName: "notes_world_id_fkey";
            columns: ["world_id"];
            isOneToOne: false;
            referencedRelation: "worlds";
            referencedColumns: ["id"];
          },
        ];
      };
      notifications: {
        Row: {
          id: string;
          recipient_id: string;
          type: NotificationType;
          actor_id: string | null;
          node_id: string | null;
          world_id: string | null;
          post_id: string | null;
          is_read: boolean;
          created_at: string;
        };
        Insert: Partial<Database["public"]["Tables"]["notifications"]["Row"]> & {
          recipient_id: string;
          type: NotificationType;
        };
        Update: Partial<Database["public"]["Tables"]["notifications"]["Row"]>;
        Relationships: [
          {
            foreignKeyName: "notifications_recipient_id_fkey";
            columns: ["recipient_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "notifications_actor_id_fkey";
            columns: ["actor_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "notifications_node_id_fkey";
            columns: ["node_id"];
            isOneToOne: false;
            referencedRelation: "nodes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "notifications_world_id_fkey";
            columns: ["world_id"];
            isOneToOne: false;
            referencedRelation: "worlds";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "notifications_post_id_fkey";
            columns: ["post_id"];
            isOneToOne: false;
            referencedRelation: "profile_posts";
            referencedColumns: ["id"];
          },
        ];
      };
      direct_messages: {
        Row: {
          id: string;
          sender_id: string;
          recipient_id: string;
          content: string;
          created_at: string;
          read_at: string | null;
        };
        Insert: Partial<
          Database["public"]["Tables"]["direct_messages"]["Row"]
        > & {
          sender_id: string;
          recipient_id: string;
          content: string;
        };
        Update: Partial<Database["public"]["Tables"]["direct_messages"]["Row"]>;
        Relationships: [
          {
            foreignKeyName: "direct_messages_sender_id_fkey";
            columns: ["sender_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "direct_messages_recipient_id_fkey";
            columns: ["recipient_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      direct_message_attachments: {
        Row: {
          id: string;
          message_id: string;
          storage_path: string;
          file_name: string;
          content_type: string;
          file_size: number;
          kind: AttachmentKind;
          uploader_id: string;
          created_at: string;
        };
        Insert: Partial<
          Database["public"]["Tables"]["direct_message_attachments"]["Row"]
        > & {
          message_id: string;
          storage_path: string;
          file_name: string;
          content_type: string;
          file_size: number;
          kind: AttachmentKind;
          uploader_id: string;
        };
        Update: Partial<
          Database["public"]["Tables"]["direct_message_attachments"]["Row"]
        >;
        Relationships: [
          {
            foreignKeyName: "direct_message_attachments_message_id_fkey";
            columns: ["message_id"];
            isOneToOne: false;
            referencedRelation: "direct_messages";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "direct_message_attachments_uploader_id_fkey";
            columns: ["uploader_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      message_groups: {
        Row: {
          id: string;
          name: string;
          created_by: string;
          created_at: string;
        };
        Insert: Partial<Database["public"]["Tables"]["message_groups"]["Row"]> & {
          name: string;
          created_by: string;
        };
        Update: Partial<Database["public"]["Tables"]["message_groups"]["Row"]>;
        Relationships: [
          {
            foreignKeyName: "message_groups_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      message_group_members: {
        Row: {
          group_id: string;
          user_id: string;
          joined_at: string;
          last_read_at: string;
        };
        Insert: Partial<
          Database["public"]["Tables"]["message_group_members"]["Row"]
        > & {
          group_id: string;
          user_id: string;
        };
        Update: Partial<
          Database["public"]["Tables"]["message_group_members"]["Row"]
        >;
        Relationships: [
          {
            foreignKeyName: "message_group_members_group_id_fkey";
            columns: ["group_id"];
            isOneToOne: false;
            referencedRelation: "message_groups";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "message_group_members_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      group_messages: {
        Row: {
          id: string;
          group_id: string;
          sender_id: string;
          content: string;
          created_at: string;
        };
        Insert: Partial<Database["public"]["Tables"]["group_messages"]["Row"]> & {
          group_id: string;
          sender_id: string;
          content: string;
        };
        Update: Partial<Database["public"]["Tables"]["group_messages"]["Row"]>;
        Relationships: [
          {
            foreignKeyName: "group_messages_group_id_fkey";
            columns: ["group_id"];
            isOneToOne: false;
            referencedRelation: "message_groups";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "group_messages_sender_id_fkey";
            columns: ["sender_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      group_message_attachments: {
        Row: {
          id: string;
          message_id: string;
          storage_path: string;
          file_name: string;
          content_type: string;
          file_size: number;
          kind: AttachmentKind;
          uploader_id: string;
          created_at: string;
        };
        Insert: Partial<
          Database["public"]["Tables"]["group_message_attachments"]["Row"]
        > & {
          message_id: string;
          storage_path: string;
          file_name: string;
          content_type: string;
          file_size: number;
          kind: AttachmentKind;
          uploader_id: string;
        };
        Update: Partial<
          Database["public"]["Tables"]["group_message_attachments"]["Row"]
        >;
        Relationships: [
          {
            foreignKeyName: "group_message_attachments_message_id_fkey";
            columns: ["message_id"];
            isOneToOne: false;
            referencedRelation: "group_messages";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "group_message_attachments_uploader_id_fkey";
            columns: ["uploader_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Views: Record<string, never>;
    Functions: {
      stage_add_item: {
        Args: {
          p_stage_id: string;
          p_node_id: string;
          p_section_id: string | null;
          p_attachment_id: string | null;
          p_target: ContentVisibility;
          p_note?: string;
        };
        Returns: StageItemStatus;
      };
      stage_respond_item: { Args: { p_item_id: string; p_approve: boolean }; Returns: undefined };
      stage_remove_item: { Args: { p_item_id: string }; Returns: undefined };
      is_node_assignee: { Args: { p_node_id: string; p_by_staff?: boolean }; Returns: boolean };
      can_manage_node_assignments: { Args: { p_node_id: string }; Returns: boolean };
      assign_node: { Args: { p_node_id: string; p_user_id: string }; Returns: undefined };
      request_node_assignment: { Args: { p_node_id: string; p_note?: string }; Returns: undefined };
      respond_node_assignment: {
        Args: { p_assignment_id: string; p_approve: boolean };
        Returns: undefined;
      };
      remove_node_assignment: { Args: { p_assignment_id: string }; Returns: undefined };
      stage_unlock: { Args: { p_stage_id: string; p_notify?: boolean }; Returns: number };
      is_site_admin: { Args: Record<string, never>; Returns: boolean };
      is_message_group_member: { Args: { p_group_id: string }; Returns: boolean };
      world_role: { Args: { p_world_id: string }; Returns: WorldRole | null };
      is_world_member: { Args: { p_world_id: string }; Returns: boolean };
      is_world_staff: { Args: { p_world_id: string }; Returns: boolean };
      is_world_admin: { Args: { p_world_id: string }; Returns: boolean };
      world_is_public: { Args: { p_world_id: string }; Returns: boolean };
      can_view_world_content: {
        Args: { p_world_id: string };
        Returns: boolean;
      };
      owns_character: {
        Args: { p_character_node_id: string };
        Returns: boolean;
      };
      can_edit_node: {
        Args: { p_node_id: string };
        Returns: boolean;
      };
      creator_is_world_staff: {
        Args: { p_creator_id: string; p_world_id: string };
        Returns: boolean;
      };
      resolve_world_deletion_request: {
        Args: { p_request_id: string; p_approve: boolean };
        Returns: undefined;
      };
      resolve_relationship_deletion_request: {
        Args: { p_request_id: string; p_approve: boolean };
        Returns: undefined;
      };
      redeem_invite_code: { Args: { p_code: string }; Returns: undefined };
      create_character: {
        Args: {
          p_world_id: string;
          p_title: string;
          p_slug: string;
          p_content: string;
          p_character_type: CharacterType;
          p_owner_id?: string | null;
        };
        Returns: string;
      };
      convert_node_to_character: {
        Args: {
          p_node_id: string;
          p_character_type: CharacterType;
          p_owner_id?: string | null;
        };
        Returns: string;
      };
      rename_node_slug: {
        Args: { p_node_id: string; p_new_slug: string };
        Returns: undefined;
      };
      draw_event_winners: {
        Args: { p_event_id: string };
        Returns: Database["public"]["Tables"]["world_event_entries"]["Row"][];
      };
      profile_hidden_character_nodes: {
        Args: { p_user_id: string };
        Returns: string[];
      };
      public_world_memberships: {
        Args: { p_user_id: string };
        Returns: {
          world_id: string;
          slug: string;
          name: string;
          tagline: string | null;
          role: WorldRole;
          banner_path: string | null;
          icon_path: string | null;
          is_owner: boolean;
          viewer_can_view: boolean;
        }[];
      };
      world_team: {
        Args: { p_world_id: string };
        Returns: {
          user_id: string;
          display_name: string | null;
          username: string | null;
          role: WorldRole;
          duty_note: string | null;
        }[];
      };
      staff_review_summary: {
        Args: Record<string, never>;
        Returns: {
          pending_nodes_count: number;
          open_reports_count: number;
        }[];
      };
    };
    Enums: {
      site_role: SiteRole;
      world_role: WorldRole;
      membership_status: MembershipStatus;
      node_type: NodeType;
      node_status: NodeStatus;
      edit_mode: EditMode;
      character_type: CharacterType;
      relationship_status: RelationshipStatus;
      relationship_direction: RelationshipDirection;
      world_deletion_request_status: WorldDeletionRequestStatus;
      relationship_deletion_request_status: RelationshipDeletionRequestStatus;
      note_visibility: NoteVisibility;
      report_target_type: ReportTargetType;
      report_status: ReportStatus;
      story_scope: StoryScope;
      story_chapter_submission_status: StoryChapterSubmissionStatus;
      notification_type: NotificationType;
      world_event_entry_status: WorldEventEntryStatus;
    };
  };
};
