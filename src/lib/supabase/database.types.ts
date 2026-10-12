// Official Supabase SDK baseline with locally generated pending interactive-demo additions.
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
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      audit_logs: {
        Row: {
          action: string
          actor_id: string | null
          actor_type: string
          created_at: string
          entity_id: string
          entity_type: string
          id: string
          metadata: Json
        }
        Insert: {
          action: string
          actor_id?: string | null
          actor_type: string
          created_at?: string
          entity_id: string
          entity_type: string
          id?: string
          metadata: Json
        }
        Update: {
          action?: string
          actor_id?: string | null
          actor_type?: string
          created_at?: string
          entity_id?: string
          entity_type?: string
          id?: string
          metadata?: Json
        }
        Relationships: []
      }
      availability_blocks: {
        Row: {
          created_at: string
          created_by: string | null
          end_at: string | null
          end_date: string
          id: string
          inventory_item_id: string
          reason: string
          released_at: string | null
          start_at: string | null
          start_date: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          end_at?: string | null
          end_date: string
          id?: string
          inventory_item_id: string
          reason: string
          released_at?: string | null
          start_at?: string | null
          start_date: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          end_at?: string | null
          end_date?: string
          id?: string
          inventory_item_id?: string
          reason?: string
          released_at?: string | null
          start_at?: string | null
          start_date?: string
        }
        Relationships: [
          {
            foreignKeyName: "availability_blocks_inventory_item_id_fkey"
            columns: ["inventory_item_id"]
            isOneToOne: false
            referencedRelation: "inventory_items"
            referencedColumns: ["id"]
          },
        ]
      }
      availability_holds: {
        Row: {
          attempt_id: string | null
          booking_id: string | null
          created_at: string
          customer_id: string | null
          end_at: string | null
          event_date: string
          expired_at: string | null
          expires_at: string
          id: string
          inventory_item_id: string
          session_reference: string | null
          start_at: string | null
          status: string
        }
        Insert: {
          attempt_id?: string | null
          booking_id?: string | null
          created_at?: string
          customer_id?: string | null
          end_at?: string | null
          event_date: string
          expired_at?: string | null
          expires_at: string
          id?: string
          inventory_item_id: string
          session_reference?: string | null
          start_at?: string | null
          status?: string
        }
        Update: {
          attempt_id?: string | null
          booking_id?: string | null
          created_at?: string
          customer_id?: string | null
          end_at?: string | null
          event_date?: string
          expired_at?: string | null
          expires_at?: string
          id?: string
          inventory_item_id?: string
          session_reference?: string | null
          start_at?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "availability_holds_booking_id_fkey"
            columns: ["booking_id"]
            isOneToOne: false
            referencedRelation: "bookings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "availability_holds_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "availability_holds_inventory_item_id_fkey"
            columns: ["inventory_item_id"]
            isOneToOne: false
            referencedRelation: "inventory_items"
            referencedColumns: ["id"]
          },
        ]
      }
      booking_items: {
        Row: {
          booking_id: string
          combo_id: string | null
          created_at: string
          id: string
          name_snapshot: string
          product_id: string | null
          quantity: number
          total_cents: number | null
          unit_price_cents: number
        }
        Insert: {
          booking_id: string
          combo_id?: string | null
          created_at?: string
          id?: string
          name_snapshot: string
          product_id?: string | null
          quantity: number
          total_cents?: number | null
          unit_price_cents: number
        }
        Update: {
          booking_id?: string
          combo_id?: string | null
          created_at?: string
          id?: string
          name_snapshot?: string
          product_id?: string | null
          quantity?: number
          total_cents?: number | null
          unit_price_cents?: number
        }
        Relationships: [
          {
            foreignKeyName: "booking_items_booking_id_fkey"
            columns: ["booking_id"]
            isOneToOne: false
            referencedRelation: "bookings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "booking_items_combo_id_fkey"
            columns: ["combo_id"]
            isOneToOne: false
            referencedRelation: "combos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "booking_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      booking_settings: {
        Row: {
          balance_due_days: number
          business_timezone: string
          cancellation_days: number
          created_at: string
          customer_self_cancellation_enabled: boolean
          deposit_percentage: number
          id: string
          nonpayment_refund_percentage_of_deposit: number
          nonpayment_retention_percentage_of_deposit: number
          pickup_day_offset: number | null
          pickup_time: string | null
          return_day_offset: number | null
          return_time: string | null
          singleton: boolean
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          balance_due_days: number
          business_timezone?: string
          cancellation_days: number
          created_at?: string
          customer_self_cancellation_enabled: boolean
          deposit_percentage: number
          id?: string
          nonpayment_refund_percentage_of_deposit: number
          nonpayment_retention_percentage_of_deposit: number
          pickup_day_offset?: number | null
          pickup_time?: string | null
          return_day_offset?: number | null
          return_time?: string | null
          singleton?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          balance_due_days?: number
          business_timezone?: string
          cancellation_days?: number
          created_at?: string
          customer_self_cancellation_enabled?: boolean
          deposit_percentage?: number
          id?: string
          nonpayment_refund_percentage_of_deposit?: number
          nonpayment_retention_percentage_of_deposit?: number
          pickup_day_offset?: number | null
          pickup_time?: string | null
          return_day_offset?: number | null
          return_time?: string | null
          singleton?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      booking_status_history: {
        Row: {
          actor_id: string | null
          actor_type: string
          booking_id: string
          created_at: string
          from_status: string | null
          id: string
          reason: string | null
          to_status: string
        }
        Insert: {
          actor_id?: string | null
          actor_type: string
          booking_id: string
          created_at?: string
          from_status?: string | null
          id?: string
          reason?: string | null
          to_status: string
        }
        Update: {
          actor_id?: string | null
          actor_type?: string
          booking_id?: string
          created_at?: string
          from_status?: string | null
          id?: string
          reason?: string | null
          to_status?: string
        }
        Relationships: [
          {
            foreignKeyName: "booking_status_history_booking_id_fkey"
            columns: ["booking_id"]
            isOneToOne: false
            referencedRelation: "bookings"
            referencedColumns: ["id"]
          },
        ]
      }
      bookings: {
        Row: {
          balance_cents: number | null
          balance_due_date: string | null
          balance_due_days_snapshot: number
          business_timezone_snapshot: string
          cancellation_days_snapshot: number
          cancellation_deadline: string | null
          cancelled_at: string | null
          confirmed_at: string | null
          created_at: string
          customer_id: string
          customer_self_cancellation_enabled_snapshot: boolean
          default_retention_percentage_snapshot: number
          deposit_cents: number | null
          deposit_percentage_snapshot: number
          end_at: string | null
          event_date: string
          id: string
          nonpayment_refund_percentage_snapshot: number
          public_code: string
          source: string
          start_at: string | null
          status: string
          total_cents: number
          updated_at: string
        }
        Insert: {
          balance_cents?: number | null
          balance_due_date?: string | null
          balance_due_days_snapshot: number
          business_timezone_snapshot: string
          cancellation_days_snapshot: number
          cancellation_deadline?: string | null
          cancelled_at?: string | null
          confirmed_at?: string | null
          created_at?: string
          customer_id: string
          customer_self_cancellation_enabled_snapshot: boolean
          default_retention_percentage_snapshot: number
          deposit_cents?: number | null
          deposit_percentage_snapshot: number
          end_at?: string | null
          event_date: string
          id?: string
          nonpayment_refund_percentage_snapshot: number
          public_code?: string
          source: string
          start_at?: string | null
          status?: string
          total_cents?: number
          updated_at?: string
        }
        Update: {
          balance_cents?: number | null
          balance_due_date?: string | null
          balance_due_days_snapshot?: number
          business_timezone_snapshot?: string
          cancellation_days_snapshot?: number
          cancellation_deadline?: string | null
          cancelled_at?: string | null
          confirmed_at?: string | null
          created_at?: string
          customer_id?: string
          customer_self_cancellation_enabled_snapshot?: boolean
          default_retention_percentage_snapshot?: number
          deposit_cents?: number | null
          deposit_percentage_snapshot?: number
          end_at?: string | null
          event_date?: string
          id?: string
          nonpayment_refund_percentage_snapshot?: number
          public_code?: string
          source?: string
          start_at?: string | null
          status?: string
          total_cents?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "bookings_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      "builder_components": {
Row: { "id": string; "title": string; "category": string; "description": string | null; "image_path": string | null; "price_cents": number; "width_cm": number; "height_cm": number; "default_x": number; "default_y": number; "default_scale": number; "min_scale": number; "max_scale": number; "default_rotation": number; "default_z_index": number; "can_move": boolean; "can_resize": boolean; "can_remove": boolean; "can_change_layer": boolean; "available_in_builder": boolean; "is_active": boolean; "sort_order": number; "archived_at": string | null; "created_at": string; "updated_at": string; "component_type": string; "dimension_source": string; "depth_cm": number | null; "preferred_slot": string; "render_priority": number };
Insert: { "id"?: string; "title": string; "category": string; "description"?: string | null; "image_path"?: string | null; "price_cents"?: number; "width_cm"?: number; "height_cm"?: number; "default_x"?: number; "default_y"?: number; "default_scale"?: number; "min_scale"?: number; "max_scale"?: number; "default_rotation"?: number; "default_z_index"?: number; "can_move"?: boolean; "can_resize"?: boolean; "can_remove"?: boolean; "can_change_layer"?: boolean; "available_in_builder"?: boolean; "is_active"?: boolean; "sort_order"?: number; "archived_at"?: string | null; "created_at"?: string; "updated_at"?: string; "component_type"?: string; "dimension_source"?: string; "depth_cm"?: number | null; "preferred_slot"?: string; "render_priority"?: number };
Update: { "id"?: string; "title"?: string; "category"?: string; "description"?: string | null; "image_path"?: string | null; "price_cents"?: number; "width_cm"?: number; "height_cm"?: number; "default_x"?: number; "default_y"?: number; "default_scale"?: number; "min_scale"?: number; "max_scale"?: number; "default_rotation"?: number; "default_z_index"?: number; "can_move"?: boolean; "can_resize"?: boolean; "can_remove"?: boolean; "can_change_layer"?: boolean; "available_in_builder"?: boolean; "is_active"?: boolean; "sort_order"?: number; "archived_at"?: string | null; "created_at"?: string; "updated_at"?: string; "component_type"?: string; "dimension_source"?: string; "depth_cm"?: number | null; "preferred_slot"?: string; "render_priority"?: number };
Relationships: [];
};
      categories: {
        Row: {
          created_at: string
          description: string | null
          id: string
          image_path: string | null
          is_active: boolean
          name: string
          slug: string
          sort_order: number
          updated_at: string
        }
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          image_path?: string | null
          is_active?: boolean
          name: string
          slug: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          image_path?: string | null
          is_active?: boolean
          name?: string
          slug?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: []
      }
      combo_items: {
        Row: {
          archived_at: string | null
          combo_id: string
          created_at: string
          id: string
          inventory_item_id: string
          quantity: number
        }
        Insert: {
          archived_at?: string | null
          combo_id: string
          created_at?: string
          id?: string
          inventory_item_id: string
          quantity?: number
        }
        Update: {
          archived_at?: string | null
          combo_id?: string
          created_at?: string
          id?: string
          inventory_item_id?: string
          quantity?: number
        }
        Relationships: [
          {
            foreignKeyName: "combo_items_combo_id_fkey"
            columns: ["combo_id"]
            isOneToOne: false
            referencedRelation: "combos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "combo_items_inventory_item_id_fkey"
            columns: ["inventory_item_id"]
            isOneToOne: false
            referencedRelation: "inventory_items"
            referencedColumns: ["id"]
          },
        ]
      }
      combos: {
        Row: {
          archived_at: string | null
          created_at: string
          description: string | null
          id: string
          is_active: boolean
          is_featured: boolean
          name: string
          price_cents: number
          slug: string
          updated_at: string
        }
        Insert: {
          archived_at?: string | null
          created_at?: string
          description?: string | null
          id?: string
          is_active?: boolean
          is_featured?: boolean
          name: string
          price_cents: number
          slug: string
          updated_at?: string
        }
        Update: {
          archived_at?: string | null
          created_at?: string
          description?: string | null
          id?: string
          is_active?: boolean
          is_featured?: boolean
          name?: string
          price_cents?: number
          slug?: string
          updated_at?: string
        }
        Relationships: []
      }
      component_inventory_resources: {
        Row: {
          archived_at: string | null
          component_id: string
          created_at: string
          id: string
          inventory_item_id: string
          updated_at: string
        }
        Insert: {
          archived_at?: string | null
          component_id: string
          created_at?: string
          id?: string
          inventory_item_id: string
          updated_at?: string
        }
        Update: {
          archived_at?: string | null
          component_id?: string
          created_at?: string
          id?: string
          inventory_item_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "component_inventory_resources_component_id_fkey"
            columns: ["component_id"]
            isOneToOne: false
            referencedRelation: "builder_components"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "component_inventory_resources_inventory_item_id_fkey"
            columns: ["inventory_item_id"]
            isOneToOne: false
            referencedRelation: "inventory_items"
            referencedColumns: ["id"]
          },
        ]
      }
      customer_addresses: {
        Row: {
          archived_at: string | null
          city: string
          complement: string | null
          created_at: string
          customer_id: string
          id: string
          label: string | null
          neighborhood: string
          number: string
          postal_code: string
          recipient_name: string
          state: string
          street: string
          updated_at: string
        }
        Insert: {
          archived_at?: string | null
          city: string
          complement?: string | null
          created_at?: string
          customer_id: string
          id?: string
          label?: string | null
          neighborhood: string
          number: string
          postal_code: string
          recipient_name: string
          state: string
          street: string
          updated_at?: string
        }
        Update: {
          archived_at?: string | null
          city?: string
          complement?: string | null
          created_at?: string
          customer_id?: string
          id?: string
          label?: string | null
          neighborhood?: string
          number?: string
          postal_code?: string
          recipient_name?: string
          state?: string
          street?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "customer_addresses_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      inventory_items: {
        Row: {
          created_at: string
          id: string
          internal_code: string
          is_active: boolean
          name: string
          notes: string | null
          status: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          id?: string
          internal_code: string
          is_active?: boolean
          name: string
          notes?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          internal_code?: string
          is_active?: boolean
          name?: string
          notes?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      notification_logs: {
        Row: {
          booking_id: string | null
          channel: string
          created_at: string
          customer_id: string
          destination_masked: string
          id: string
          provider_reference: string | null
          sent_at: string | null
          status: string
          template_key: string
        }
        Insert: {
          booking_id?: string | null
          channel: string
          created_at?: string
          customer_id: string
          destination_masked: string
          id?: string
          provider_reference?: string | null
          sent_at?: string | null
          status?: string
          template_key: string
        }
        Update: {
          booking_id?: string | null
          channel?: string
          created_at?: string
          customer_id?: string
          destination_masked?: string
          id?: string
          provider_reference?: string | null
          sent_at?: string | null
          status?: string
          template_key?: string
        }
        Relationships: [
          {
            foreignKeyName: "notification_logs_booking_id_fkey"
            columns: ["booking_id"]
            isOneToOne: false
            referencedRelation: "bookings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notification_logs_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      payment_attempts: {
        Row: {
          created_at: string
          expires_at: string | null
          id: string
          idempotency_key: string
          payment_id: string
          provider: string
          provider_reference: string | null
          status: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          expires_at?: string | null
          id?: string
          idempotency_key: string
          payment_id: string
          provider: string
          provider_reference?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          expires_at?: string | null
          id?: string
          idempotency_key?: string
          payment_id?: string
          provider?: string
          provider_reference?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "payment_attempts_payment_id_fkey"
            columns: ["payment_id"]
            isOneToOne: false
            referencedRelation: "payments"
            referencedColumns: ["id"]
          },
        ]
      }
      payments: {
        Row: {
          amount_cents: number
          booking_id: string
          created_at: string
          id: string
          paid_at: string | null
          provider: string
          provider_payment_id: string | null
          status: string
          type: string
          updated_at: string
        }
        Insert: {
          amount_cents: number
          booking_id: string
          created_at?: string
          id?: string
          paid_at?: string | null
          provider: string
          provider_payment_id?: string | null
          status?: string
          type: string
          updated_at?: string
        }
        Update: {
          amount_cents?: number
          booking_id?: string
          created_at?: string
          id?: string
          paid_at?: string | null
          provider?: string
          provider_payment_id?: string | null
          status?: string
          type?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "payments_booking_id_fkey"
            columns: ["booking_id"]
            isOneToOne: false
            referencedRelation: "bookings"
            referencedColumns: ["id"]
          },
        ]
      }
      product_addons: {
        Row: {
          addon_product_id: string
          archived_at: string | null
          created_at: string
          id: string
          is_active: boolean
          price_override_cents: number | null
          product_id: string
          sort_order: number
          updated_at: string
        }
        Insert: {
          addon_product_id: string
          archived_at?: string | null
          created_at?: string
          id?: string
          is_active?: boolean
          price_override_cents?: number | null
          product_id: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          addon_product_id?: string
          archived_at?: string | null
          created_at?: string
          id?: string
          is_active?: boolean
          price_override_cents?: number | null
          product_id?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_addons_addon_product_id_fkey"
            columns: ["addon_product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_addons_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      "product_builder_components": {
Row: { "id": string; "product_id": string; "component_id": string; "is_included": boolean; "is_required": boolean; "default_selected": boolean; "price_override_cents": number | null; "sort_order": number; "archived_at": string | null; "created_at": string; "updated_at": string; "can_customer_remove": boolean; "alternative_slot": string | null; "incompatible_with": string[] };
Insert: { "id"?: string; "product_id": string; "component_id": string; "is_included"?: boolean; "is_required"?: boolean; "default_selected"?: boolean; "price_override_cents"?: number | null; "sort_order"?: number; "archived_at"?: string | null; "created_at"?: string; "updated_at"?: string; "can_customer_remove"?: boolean; "alternative_slot"?: string | null; "incompatible_with"?: string[] };
Update: { "id"?: string; "product_id"?: string; "component_id"?: string; "is_included"?: boolean; "is_required"?: boolean; "default_selected"?: boolean; "price_override_cents"?: number | null; "sort_order"?: number; "archived_at"?: string | null; "created_at"?: string; "updated_at"?: string; "can_customer_remove"?: boolean; "alternative_slot"?: string | null; "incompatible_with"?: string[] };
Relationships: [{ foreignKeyName: "product_builder_components_component_id_fkey"; columns: ["component_id"]; isOneToOne: false; referencedRelation: "builder_components"; referencedColumns: ["id"] },{ foreignKeyName: "product_builder_components_product_id_fkey"; columns: ["product_id"]; isOneToOne: false; referencedRelation: "products"; referencedColumns: ["id"] }];
};
      product_images: {
        Row: {
          alt_text: string
          archived_at: string | null
          created_at: string
          id: string
          is_primary: boolean
          product_id: string
          sort_order: number
          storage_path: string
        }
        Insert: {
          alt_text: string
          archived_at?: string | null
          created_at?: string
          id?: string
          is_primary?: boolean
          product_id: string
          sort_order?: number
          storage_path: string
        }
        Update: {
          alt_text?: string
          archived_at?: string | null
          created_at?: string
          id?: string
          is_primary?: boolean
          product_id?: string
          sort_order?: number
          storage_path?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_images_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      products: {
        Row: {
          category_id: string
          combo_id: string | null
          created_at: string
          deleted_at: string | null
          description: string | null
          id: string
          is_active: boolean
          is_featured: boolean
          name: string
          price_cents: number
          slug: string
          sort_order: number
          updated_at: string
        }
        Insert: {
          category_id: string
          combo_id?: string | null
          created_at?: string
          deleted_at?: string | null
          description?: string | null
          id?: string
          is_active?: boolean
          is_featured?: boolean
          name: string
          price_cents: number
          slug: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          category_id?: string
          combo_id?: string | null
          created_at?: string
          deleted_at?: string | null
          description?: string | null
          id?: string
          is_active?: boolean
          is_featured?: boolean
          name?: string
          price_cents?: number
          slug?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "products_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "products_combo_id_fkey"
            columns: ["combo_id"]
            isOneToOne: false
            referencedRelation: "combos"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          archived_at: string | null
          auth_user_id: string | null
          cpf: string | null
          created_at: string
          email: string | null
          full_name: string
          id: string
          phone_e164: string | null
          updated_at: string
        }
        Insert: {
          archived_at?: string | null
          auth_user_id?: string | null
          cpf?: string | null
          created_at?: string
          email?: string | null
          full_name: string
          id?: string
          phone_e164?: string | null
          updated_at?: string
        }
        Update: {
          archived_at?: string | null
          auth_user_id?: string | null
          cpf?: string | null
          created_at?: string
          email?: string | null
          full_name?: string
          id?: string
          phone_e164?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      refunds: {
        Row: {
          amount_cents: number
          booking_id: string
          completed_at: string | null
          created_at: string
          id: string
          payment_id: string
          provider_refund_id: string | null
          reason: string
          status: string
          updated_at: string
        }
        Insert: {
          amount_cents: number
          booking_id: string
          completed_at?: string | null
          created_at?: string
          id?: string
          payment_id: string
          provider_refund_id?: string | null
          reason: string
          status?: string
          updated_at?: string
        }
        Update: {
          amount_cents?: number
          booking_id?: string
          completed_at?: string | null
          created_at?: string
          id?: string
          payment_id?: string
          provider_refund_id?: string | null
          reason?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "refunds_booking_id_fkey"
            columns: ["booking_id"]
            isOneToOne: false
            referencedRelation: "bookings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "refunds_payment_id_booking_id_fkey"
            columns: ["payment_id", "booking_id"]
            isOneToOne: false
            referencedRelation: "payments"
            referencedColumns: ["id", "booking_id"]
          },
        ]
      }

"product_builder_layouts": {
Row: { "id": string; "product_id": string; "scene_path": string | null; "width_cm": number; "height_cm": number; "version": number; "status": string; "layout": Json; "created_at": string; "updated_at": string };
Insert: { "id"?: string; "product_id": string; "scene_path"?: string | null; "width_cm"?: number; "height_cm"?: number; "version"?: number; "status"?: string; "layout"?: Json; "created_at"?: string; "updated_at"?: string };
Update: { "id"?: string; "product_id"?: string; "scene_path"?: string | null; "width_cm"?: number; "height_cm"?: number; "version"?: number; "status"?: string; "layout"?: Json; "created_at"?: string; "updated_at"?: string };
Relationships: [{ foreignKeyName: "product_builder_layouts_product_id_fkey"; columns: ["product_id"]; isOneToOne: false; referencedRelation: "products"; referencedColumns: ["id"] }];
};
}
    Views: {
      [_ in never]: never
    }
    Functions: {
      admin_builder_component: {
        Args: { p_document: Json; p_id?: string; p_resources: string[] }
        Returns: string
      }
      admin_builder_image: {
        Args: { p_component: string; p_path: string }
        Returns: undefined
      }
      admin_product_builder: {
        Args: { p_bindings: Json; p_product: string }
        Returns: undefined
      }
      admin_product_image: {
        Args: { p_action: string; p_image: string }
        Returns: undefined
      }
      admin_product_photo: {
        Args: {
          p_action: string
          p_document?: Json
          p_image?: string
          p_product: string
        }
        Returns: string
      }
      admin_save_product: {
        Args: { p_document: Json; p_product?: string; p_resources: string[] }
        Returns: string
      }
      admin_set_product_components: {
        Args: { p_product: string; p_resources: string[] }
        Returns: undefined
      }
      builder_draft: {
        Args: {
          p_action: string
          p_document?: Json
          p_key: string
          p_product: string
          p_token: string
        }
        Returns: Json
      }
      builder_ready: { Args: { p_product: string }; Returns: boolean }
      catalog_components: { Args: { p_product: string }; Returns: Json }
      commerce_cart: {
        Args: {
          p_action?: string
          p_cart_token: string
          p_event_date?: string
          p_gateway_key: string
          p_items: Json
        }
        Returns: Json
      }
      current_admin_access: { Args: never; Returns: boolean }

"builder_selection": { Args: { "p_key": string; "p_token": string; "p_product": string; "p_action": string; "p_document"?: Json }; Returns: Json };

"admin_product_demo": { Args: { "p_product": string; "p_document": Json; "p_revision"?: number }; Returns: Json };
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
    Enums: {},
  },
} as const
