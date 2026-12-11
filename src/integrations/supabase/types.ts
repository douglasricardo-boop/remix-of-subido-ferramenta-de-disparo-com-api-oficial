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
    PostgrestVersion: "17.1"
  }
  public: {
    Tables: {
      api_keys_registry: {
        Row: {
          created_at: string
          id: string
          is_active: boolean
          label: string | null
          last_test_at: string | null
          last_test_status: string | null
          service_name: string
          updated_at: string
          user_id: string | null
          vault_secret_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          is_active?: boolean
          label?: string | null
          last_test_at?: string | null
          last_test_status?: string | null
          service_name: string
          updated_at?: string
          user_id?: string | null
          vault_secret_id: string
        }
        Update: {
          created_at?: string
          id?: string
          is_active?: boolean
          label?: string | null
          last_test_at?: string | null
          last_test_status?: string | null
          service_name?: string
          updated_at?: string
          user_id?: string | null
          vault_secret_id?: string
        }
        Relationships: []
      }
      app_modules: {
        Row: {
          enabled: boolean
          key: string
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          enabled?: boolean
          key: string
          updated_at?: string | null
        }
        Update: {
          enabled?: boolean
          key?: string
          updated_at?: string | null
        }
        Relationships: []
      }
      app_settings: {
        Row: {
          created_at: string
          id: string
          key: string
          updated_at: string
          value: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          key: string
          updated_at?: string
          value: string
        }
        Update: {
          created_at?: string
          id?: string
          key?: string
          updated_at?: string
          value?: string
        }
        Relationships: []
      }
      broadcast_campaigns: {
        Row: {
          batch_size: number
          column_mapping: Json | null
          completed_at: string | null
          created_at: string
          custom_fields: string[] | null
          delay_between_batches: number
          delay_between_batches_max: number
          delay_max_ms: number
          delay_min_ms: number
          failed_count: number
          flow_id: string | null
          id: string
          instance_id: string | null
          instance_ids: string[] | null
          media_rotation_mode: string
          media_url: string | null
          media_urls: string[]
          message_template: string
          message_type: string
          meta_connection_id: string | null
          name: string
          next_batch_at: string | null
          rotation_strategy: string
          sent_count: number
          started_at: string | null
          status: string
          template_header_media: Json | null
          template_language: string | null
          template_name: string | null
          total_recipients: number
          updated_at: string
          user_id: string
          voice_profile_id: string | null
        }
        ComputedFields: never
        Insert: {
          batch_size?: number
          column_mapping?: Json | null
          completed_at?: string | null
          created_at?: string
          custom_fields?: string[] | null
          delay_between_batches?: number
          delay_between_batches_max?: number
          delay_max_ms?: number
          delay_min_ms?: number
          failed_count?: number
          flow_id?: string | null
          id?: string
          instance_id?: string | null
          instance_ids?: string[] | null
          media_rotation_mode?: string
          media_url?: string | null
          media_urls?: string[]
          message_template: string
          message_type?: string
          meta_connection_id?: string | null
          name: string
          next_batch_at?: string | null
          rotation_strategy?: string
          sent_count?: number
          started_at?: string | null
          status?: string
          template_header_media?: Json | null
          template_language?: string | null
          template_name?: string | null
          total_recipients?: number
          updated_at?: string
          user_id: string
          voice_profile_id?: string | null
        }
        Update: {
          batch_size?: number
          column_mapping?: Json | null
          completed_at?: string | null
          created_at?: string
          custom_fields?: string[] | null
          delay_between_batches?: number
          delay_between_batches_max?: number
          delay_max_ms?: number
          delay_min_ms?: number
          failed_count?: number
          flow_id?: string | null
          id?: string
          instance_id?: string | null
          instance_ids?: string[] | null
          media_rotation_mode?: string
          media_url?: string | null
          media_urls?: string[]
          message_template?: string
          message_type?: string
          meta_connection_id?: string | null
          name?: string
          next_batch_at?: string | null
          rotation_strategy?: string
          sent_count?: number
          started_at?: string | null
          status?: string
          template_header_media?: Json | null
          template_language?: string | null
          template_name?: string | null
          total_recipients?: number
          updated_at?: string
          user_id?: string
          voice_profile_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "broadcast_campaigns_flow_id_fkey"
            columns: ["flow_id"]
            isOneToOne: false
            referencedRelation: "flows"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "broadcast_campaigns_instance_id_fkey"
            columns: ["instance_id"]
            isOneToOne: false
            referencedRelation: "whatsapp_instances"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "broadcast_campaigns_voice_profile_id_fkey"
            columns: ["voice_profile_id"]
            isOneToOne: false
            referencedRelation: "voice_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      broadcast_recipients: {
        Row: {
          campaign_id: string
          created_at: string
          error_message: string | null
          id: string
          message_id: string | null
          phone_number: string
          sent_at: string | null
          sent_media_url: string | null
          status: string
          variables: Json | null
          variation_indices: number[] | null
        }
        ComputedFields: never
        Insert: {
          campaign_id: string
          created_at?: string
          error_message?: string | null
          id?: string
          message_id?: string | null
          phone_number: string
          sent_at?: string | null
          sent_media_url?: string | null
          status?: string
          variables?: Json | null
          variation_indices?: number[] | null
        }
        Update: {
          campaign_id?: string
          created_at?: string
          error_message?: string | null
          id?: string
          message_id?: string | null
          phone_number?: string
          sent_at?: string | null
          sent_media_url?: string | null
          status?: string
          variables?: Json | null
          variation_indices?: number[] | null
        }
        Relationships: [
          {
            foreignKeyName: "broadcast_recipients_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "broadcast_campaigns"
            referencedColumns: ["id"]
          },
        ]
      }
      contact_list_members: {
        Row: {
          contact_id: string
          created_at: string
          id: string
          list_id: string
        }
        ComputedFields: never
        Insert: {
          contact_id: string
          created_at?: string
          id?: string
          list_id: string
        }
        Update: {
          contact_id?: string
          created_at?: string
          id?: string
          list_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "contact_list_members_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contact_list_members_list_id_fkey"
            columns: ["list_id"]
            isOneToOne: false
            referencedRelation: "contact_lists"
            referencedColumns: ["id"]
          },
        ]
      }
      contact_lists: {
        Row: {
          created_at: string
          id: string
          name: string
          source: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          name: string
          source?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          source?: string
          updated_at?: string
        }
        Relationships: []
      }
      contacts: {
        Row: {
          city: string | null
          company: string | null
          created_at: string
          custom_fields: NonNullable<Json>
          id: string
          is_blacklisted: boolean
          name: string
          phone: string
          score: number
          status: string
          tags: string[] | null
          updated_at: string
          whatsapp_valid: boolean | null
        }
        ComputedFields: never
        Insert: {
          city?: string | null
          company?: string | null
          created_at?: string
          custom_fields?: NonNullable<Json>
          id?: string
          is_blacklisted?: boolean
          name: string
          phone: string
          score?: number
          status?: string
          tags?: string[] | null
          updated_at?: string
          whatsapp_valid?: boolean | null
        }
        Update: {
          city?: string | null
          company?: string | null
          created_at?: string
          custom_fields?: NonNullable<Json>
          id?: string
          is_blacklisted?: boolean
          name?: string
          phone?: string
          score?: number
          status?: string
          tags?: string[] | null
          updated_at?: string
          whatsapp_valid?: boolean | null
        }
        Relationships: []
      }
      conversation_messages: {
        Row: {
          contact_id: string
          content: string
          created_at: string
          direction: string
          id: string
          instance_id: string | null
          media_url: string | null
          message_id: string | null
          source: string
          source_id: string | null
        }
        ComputedFields: never
        Insert: {
          contact_id: string
          content?: string
          created_at?: string
          direction?: string
          id?: string
          instance_id?: string | null
          media_url?: string | null
          message_id?: string | null
          source?: string
          source_id?: string | null
        }
        Update: {
          contact_id?: string
          content?: string
          created_at?: string
          direction?: string
          id?: string
          instance_id?: string | null
          media_url?: string | null
          message_id?: string | null
          source?: string
          source_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "conversation_messages_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
        ]
      }
      dispatch_profiles: {
        Row: {
          batch_size: number
          created_at: string
          delay_max_s: number
          delay_min_s: number
          description: string | null
          id: string
          is_default: boolean
          name: string
          pause_between_batches_max: number
          pause_between_batches_min: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          batch_size?: number
          created_at?: string
          delay_max_s?: number
          delay_min_s?: number
          description?: string | null
          id?: string
          is_default?: boolean
          name: string
          pause_between_batches_max?: number
          pause_between_batches_min?: number
          updated_at?: string
        }
        Update: {
          batch_size?: number
          created_at?: string
          delay_max_s?: number
          delay_min_s?: number
          description?: string | null
          id?: string
          is_default?: boolean
          name?: string
          pause_between_batches_max?: number
          pause_between_batches_min?: number
          updated_at?: string
        }
        Relationships: []
      }
      flow_edges: {
        Row: {
          created_at: string
          flow_id: string
          id: string
          source_handle: string | null
          source_node_id: string
          target_node_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          flow_id: string
          id?: string
          source_handle?: string | null
          source_node_id: string
          target_node_id: string
        }
        Update: {
          created_at?: string
          flow_id?: string
          id?: string
          source_handle?: string | null
          source_node_id?: string
          target_node_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "flow_edges_flow_id_fkey"
            columns: ["flow_id"]
            isOneToOne: false
            referencedRelation: "flows"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "flow_edges_source_node_id_fkey"
            columns: ["source_node_id"]
            isOneToOne: false
            referencedRelation: "flow_nodes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "flow_edges_target_node_id_fkey"
            columns: ["target_node_id"]
            isOneToOne: false
            referencedRelation: "flow_nodes"
            referencedColumns: ["id"]
          },
        ]
      }
      flow_execution_logs: {
        Row: {
          action: string
          created_at: string
          execution_id: string
          id: string
          node_id: string | null
          result: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          action?: string
          created_at?: string
          execution_id: string
          id?: string
          node_id?: string | null
          result?: NonNullable<Json>
        }
        Update: {
          action?: string
          created_at?: string
          execution_id?: string
          id?: string
          node_id?: string | null
          result?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "flow_execution_logs_execution_id_fkey"
            columns: ["execution_id"]
            isOneToOne: false
            referencedRelation: "flow_executions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "flow_execution_logs_node_id_fkey"
            columns: ["node_id"]
            isOneToOne: false
            referencedRelation: "flow_nodes"
            referencedColumns: ["id"]
          },
        ]
      }
      flow_executions: {
        Row: {
          completed_at: string | null
          contact_id: string | null
          current_node_id: string | null
          flow_id: string
          id: string
          started_at: string
          status: string
          variables: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          completed_at?: string | null
          contact_id?: string | null
          current_node_id?: string | null
          flow_id: string
          id?: string
          started_at?: string
          status?: string
          variables?: NonNullable<Json>
        }
        Update: {
          completed_at?: string | null
          contact_id?: string | null
          current_node_id?: string | null
          flow_id?: string
          id?: string
          started_at?: string
          status?: string
          variables?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "flow_executions_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "flow_executions_current_node_id_fkey"
            columns: ["current_node_id"]
            isOneToOne: false
            referencedRelation: "flow_nodes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "flow_executions_flow_id_fkey"
            columns: ["flow_id"]
            isOneToOne: false
            referencedRelation: "flows"
            referencedColumns: ["id"]
          },
        ]
      }
      flow_nodes: {
        Row: {
          config: NonNullable<Json>
          created_at: string
          flow_id: string
          id: string
          position_x: number
          position_y: number
          type: string
        }
        ComputedFields: never
        Insert: {
          config?: NonNullable<Json>
          created_at?: string
          flow_id: string
          id?: string
          position_x?: number
          position_y?: number
          type?: string
        }
        Update: {
          config?: NonNullable<Json>
          created_at?: string
          flow_id?: string
          id?: string
          position_x?: number
          position_y?: number
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "flow_nodes_flow_id_fkey"
            columns: ["flow_id"]
            isOneToOne: false
            referencedRelation: "flows"
            referencedColumns: ["id"]
          },
        ]
      }
      flows: {
        Row: {
          created_at: string
          description: string | null
          id: string
          name: string
          status: string
          trigger_config: NonNullable<Json>
          trigger_type: string
          updated_at: string
          webhook_amostra: Json | null
          webhook_amostra_em: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          name: string
          status?: string
          trigger_config?: NonNullable<Json>
          trigger_type?: string
          updated_at?: string
          webhook_amostra?: Json | null
          webhook_amostra_em?: string | null
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          name?: string
          status?: string
          trigger_config?: NonNullable<Json>
          trigger_type?: string
          updated_at?: string
          webhook_amostra?: Json | null
          webhook_amostra_em?: string | null
        }
        Relationships: []
      }
      invites: {
        Row: {
          accepted_at: string | null
          codigo: string
          created_at: string
          email: string
          expires_at: string
          id: string
          invited_by: string | null
          role: Database["public"]["Enums"]["app_role"]
        }
        ComputedFields: never
        Insert: {
          accepted_at?: string | null
          codigo?: string
          created_at?: string
          email: string
          expires_at?: string
          id?: string
          invited_by?: string | null
          role?: Database["public"]["Enums"]["app_role"]
        }
        Update: {
          accepted_at?: string | null
          codigo?: string
          created_at?: string
          email?: string
          expires_at?: string
          id?: string
          invited_by?: string | null
          role?: Database["public"]["Enums"]["app_role"]
        }
        Relationships: []
      }
      meta_connections: {
        Row: {
          app_id: string | null
          created_at: string
          id: string
          is_active: boolean
          phone_number_id: string
          updated_at: string
          user_id: string | null
          waba_id: string
        }
        ComputedFields: never
        Insert: {
          app_id?: string | null
          created_at?: string
          id?: string
          is_active?: boolean
          phone_number_id: string
          updated_at?: string
          user_id?: string | null
          waba_id: string
        }
        Update: {
          app_id?: string | null
          created_at?: string
          id?: string
          is_active?: boolean
          phone_number_id?: string
          updated_at?: string
          user_id?: string | null
          waba_id?: string
        }
        Relationships: []
      }
      meta_templates: {
        Row: {
          category: string
          components: NonNullable<Json>
          created_at: string
          id: string
          instance_id: string | null
          labels: string[] | null
          language: string
          meta_connection_id: string | null
          meta_template_id: string | null
          name: string
          samples: Json | null
          status: string
          updated_at: string
          validation_score: number | null
        }
        ComputedFields: never
        Insert: {
          category?: string
          components?: NonNullable<Json>
          created_at?: string
          id?: string
          instance_id?: string | null
          labels?: string[] | null
          language?: string
          meta_connection_id?: string | null
          meta_template_id?: string | null
          name: string
          samples?: Json | null
          status?: string
          updated_at?: string
          validation_score?: number | null
        }
        Update: {
          category?: string
          components?: NonNullable<Json>
          created_at?: string
          id?: string
          instance_id?: string | null
          labels?: string[] | null
          language?: string
          meta_connection_id?: string | null
          meta_template_id?: string | null
          name?: string
          samples?: Json | null
          status?: string
          updated_at?: string
          validation_score?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "meta_templates_instance_id_fkey"
            columns: ["instance_id"]
            isOneToOne: false
            referencedRelation: "whatsapp_instances"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "meta_templates_meta_connection_id_fkey"
            columns: ["meta_connection_id"]
            isOneToOne: false
            referencedRelation: "meta_connections"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          avatar_url: string | null
          created_at: string
          email: string | null
          full_name: string | null
          id: string
          onboarded: boolean
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string | null
          created_at?: string
          email?: string | null
          full_name?: string | null
          id: string
          onboarded?: boolean
          updated_at?: string
        }
        Update: {
          avatar_url?: string | null
          created_at?: string
          email?: string | null
          full_name?: string | null
          id?: string
          onboarded?: boolean
          updated_at?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      uso_ia: {
        Row: {
          caracteres: number
          created_at: string
          funcao: string
          id: string
          modelo: string
          provedor: string
          tokens_entrada: number
          tokens_saida: number
        }
        ComputedFields: never
        Insert: {
          caracteres?: number
          created_at?: string
          funcao: string
          id?: string
          modelo: string
          provedor: string
          tokens_entrada?: number
          tokens_saida?: number
        }
        Update: {
          caracteres?: number
          created_at?: string
          funcao?: string
          id?: string
          modelo?: string
          provedor?: string
          tokens_entrada?: number
          tokens_saida?: number
        }
        Relationships: []
      }
      voice_profiles: {
        Row: {
          created_at: string
          description: string | null
          elevenlabs_model: string
          elevenlabs_voice_id: string
          id: string
          is_default: boolean
          name: string
          similarity_boost: number
          speed: number
          stability: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string | null
          elevenlabs_model?: string
          elevenlabs_voice_id?: string
          id?: string
          is_default?: boolean
          name: string
          similarity_boost?: number
          speed?: number
          stability?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string | null
          elevenlabs_model?: string
          elevenlabs_voice_id?: string
          id?: string
          is_default?: boolean
          name?: string
          similarity_boost?: number
          speed?: number
          stability?: number
          updated_at?: string
        }
        Relationships: []
      }
      webhook_message_dedup: {
        Row: {
          created_at: string
          flow_id: string
          message_id: string
          phone: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          flow_id: string
          message_id: string
          phone: string
        }
        Update: {
          created_at?: string
          flow_id?: string
          message_id?: string
          phone?: string
        }
        Relationships: []
      }
      whatsapp_instance_secrets: {
        Row: {
          api_url: string
          created_at: string
          id: string
          instance_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          api_url: string
          created_at?: string
          id?: string
          instance_id: string
          updated_at?: string
        }
        Update: {
          api_url?: string
          created_at?: string
          id?: string
          instance_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "whatsapp_instance_secrets_instance_id_fkey"
            columns: ["instance_id"]
            isOneToOne: false
            referencedRelation: "whatsapp_instances"
            referencedColumns: ["id"]
          },
        ]
      }
      whatsapp_instances: {
        Row: {
          created_at: string
          id: string
          instance_id_external: string | null
          instance_name: string
          is_active: boolean
          is_default: boolean
          meta_connection_id: string | null
          metadata: Json | null
          name: string
          phone_number: string | null
          provider_type: string
          qr_code: string | null
          reply_to_groups: boolean
          status: string
          updated_at: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          instance_id_external?: string | null
          instance_name: string
          is_active?: boolean
          is_default?: boolean
          meta_connection_id?: string | null
          metadata?: Json | null
          name: string
          phone_number?: string | null
          provider_type?: string
          qr_code?: string | null
          reply_to_groups?: boolean
          status?: string
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          instance_id_external?: string | null
          instance_name?: string
          is_active?: boolean
          is_default?: boolean
          meta_connection_id?: string | null
          metadata?: Json | null
          name?: string
          phone_number?: string | null
          provider_type?: string
          qr_code?: string | null
          reply_to_groups?: boolean
          status?: string
          updated_at?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "whatsapp_instances_meta_connection_id_fkey"
            columns: ["meta_connection_id"]
            isOneToOne: false
            referencedRelation: "meta_connections"
            referencedColumns: ["id"]
          },
        ]
      }
      zernio_conversas: {
        Row: {
          account_id: string
          conversation_id: string
          phone: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          account_id: string
          conversation_id: string
          phone: string
          updated_at?: string
        }
        Update: {
          account_id?: string
          conversation_id?: string
          phone?: string
          updated_at?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      alterar_papel: {
        Args: {
          p_papel: Database["public"]["Enums"]["app_role"]
          p_user: string
        }
        Returns: undefined
      }
      bootstrap_self: { Args: Record<PropertyKey, never>; Returns: Json }
      campos_personalizados: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      delete_secret: { Args: { p_service: string }; Returns: boolean }
      flow_webhook_token: {
        Args: { p_flow_id: string; p_renovar?: boolean }
        Returns: string
      }
      garantir_agendador: { Args: { p_base_url: string }; Returns: undefined }
      get_secret: { Args: { p_service: string }; Returns: string }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      importar_contatos: {
        Args: { p_contatos: Json }
        Returns: {
          id: string
          phone: string
        }[]
      }
      is_admin: { Args: Record<PropertyKey, never>; Returns: boolean }
      marcar_onboarding_concluido: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      meta_webhook_verify_token: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      modo_demo: { Args: Record<PropertyKey, never>; Returns: boolean }
      pode_cadastrar: {
        Args: { p_codigo?: string; p_email: string }
        Returns: boolean
      }
      remover_acesso: { Args: { p_user: string }; Returns: undefined }
      rodar_agendador: { Args: { p_base_url: string }; Returns: undefined }
      salvar_app_secret_meta: { Args: { p_valor: string }; Returns: undefined }
      salvar_chave_ia: {
        Args: { p_servico: string; p_valor: string }
        Returns: undefined
      }
      set_secret: {
        Args: {
          p_label?: string
          p_service: string
          p_user?: string
          p_value: string
        }
        Returns: string
      }
      signup_mode: { Args: Record<PropertyKey, never>; Returns: string }
      status_agendador: { Args: Record<PropertyKey, never>; Returns: Json }
      tem_perfil: { Args: Record<PropertyKey, never>; Returns: boolean }
      tem_secret: { Args: { p_service: string }; Returns: boolean }
    }
    Enums: {
      app_role: "admin" | "member"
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
      app_role: ["admin", "member"],
    },
  },
} as const
