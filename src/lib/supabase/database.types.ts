// Generated from the isolated PostgreSQL schema containing the pending Phase 2.5 migration.
// Replace using pnpm db:types after the official remote migration is authorized/applied.
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];
export type Database = { public: { Tables: {
"audit_logs": {
Row: { "id": string; "actor_type": string; "actor_id": string | null; "action": string; "entity_type": string; "entity_id": string; "metadata": Json; "created_at": string };
Insert: { "id"?: string; "actor_type": string; "actor_id"?: string | null; "action": string; "entity_type": string; "entity_id": string; "metadata": Json; "created_at"?: string };
Update: { "id"?: string; "actor_type"?: string; "actor_id"?: string | null; "action"?: string; "entity_type"?: string; "entity_id"?: string; "metadata"?: Json; "created_at"?: string };
Relationships: [{ foreignKeyName: "audit_logs_actor_id_fkey"; columns: ["actor_id"]; isOneToOne: false; referencedRelation: "users"; referencedColumns: ["id"] }];
};
"availability_blocks": {
Row: { "id": string; "inventory_item_id": string; "start_date": string; "end_date": string; "reason": string; "created_by": string | null; "released_at": string | null; "created_at": string; "start_at": string | null; "end_at": string | null };
Insert: { "id"?: string; "inventory_item_id": string; "start_date": string; "end_date": string; "reason": string; "created_by"?: string | null; "released_at"?: string | null; "created_at"?: string; "start_at"?: string | null; "end_at"?: string | null };
Update: { "id"?: string; "inventory_item_id"?: string; "start_date"?: string; "end_date"?: string; "reason"?: string; "created_by"?: string | null; "released_at"?: string | null; "created_at"?: string; "start_at"?: string | null; "end_at"?: string | null };
Relationships: [{ foreignKeyName: "availability_blocks_created_by_fkey"; columns: ["created_by"]; isOneToOne: false; referencedRelation: "users"; referencedColumns: ["id"] },{ foreignKeyName: "availability_blocks_inventory_item_id_fkey"; columns: ["inventory_item_id"]; isOneToOne: false; referencedRelation: "inventory_items"; referencedColumns: ["id"] }];
};
"availability_holds": {
Row: { "id": string; "customer_id": string | null; "session_reference": string | null; "inventory_item_id": string; "booking_id": string | null; "event_date": string; "expires_at": string; "status": string; "created_at": string; "expired_at": string | null; "start_at": string | null; "end_at": string | null; "attempt_id": string | null };
Insert: { "id"?: string; "customer_id"?: string | null; "session_reference"?: string | null; "inventory_item_id": string; "booking_id"?: string | null; "event_date": string; "expires_at": string; "status"?: string; "created_at"?: string; "expired_at"?: string | null; "start_at"?: string | null; "end_at"?: string | null; "attempt_id"?: string | null };
Update: { "id"?: string; "customer_id"?: string | null; "session_reference"?: string | null; "inventory_item_id"?: string; "booking_id"?: string | null; "event_date"?: string; "expires_at"?: string; "status"?: string; "created_at"?: string; "expired_at"?: string | null; "start_at"?: string | null; "end_at"?: string | null; "attempt_id"?: string | null };
Relationships: [{ foreignKeyName: "availability_holds_booking_id_fkey"; columns: ["booking_id"]; isOneToOne: false; referencedRelation: "bookings"; referencedColumns: ["id"] },{ foreignKeyName: "availability_holds_customer_id_fkey"; columns: ["customer_id"]; isOneToOne: false; referencedRelation: "profiles"; referencedColumns: ["id"] },{ foreignKeyName: "availability_holds_inventory_item_id_fkey"; columns: ["inventory_item_id"]; isOneToOne: false; referencedRelation: "inventory_items"; referencedColumns: ["id"] }];
};
"booking_items": {
Row: { "id": string; "booking_id": string; "product_id": string | null; "combo_id": string | null; "name_snapshot": string; "unit_price_cents": number; "quantity": number; "total_cents": number | null; "created_at": string };
Insert: { "id"?: string; "booking_id": string; "product_id"?: string | null; "combo_id"?: string | null; "name_snapshot": string; "unit_price_cents": number; "quantity": number; "total_cents"?: number | null; "created_at"?: string };
Update: { "id"?: string; "booking_id"?: string; "product_id"?: string | null; "combo_id"?: string | null; "name_snapshot"?: string; "unit_price_cents"?: number; "quantity"?: number; "total_cents"?: number | null; "created_at"?: string };
Relationships: [{ foreignKeyName: "booking_items_booking_id_fkey"; columns: ["booking_id"]; isOneToOne: false; referencedRelation: "bookings"; referencedColumns: ["id"] },{ foreignKeyName: "booking_items_combo_id_fkey"; columns: ["combo_id"]; isOneToOne: false; referencedRelation: "combos"; referencedColumns: ["id"] },{ foreignKeyName: "booking_items_product_id_fkey"; columns: ["product_id"]; isOneToOne: false; referencedRelation: "products"; referencedColumns: ["id"] }];
};
"booking_settings": {
Row: { "id": string; "singleton": boolean; "deposit_percentage": number; "balance_due_days": number; "cancellation_days": number; "nonpayment_refund_percentage_of_deposit": number; "nonpayment_retention_percentage_of_deposit": number; "customer_self_cancellation_enabled": boolean; "business_timezone": string; "updated_by": string | null; "created_at": string; "updated_at": string; "pickup_day_offset": number | null; "pickup_time": string | null; "return_day_offset": number | null; "return_time": string | null };
Insert: { "id"?: string; "singleton"?: boolean; "deposit_percentage": number; "balance_due_days": number; "cancellation_days": number; "nonpayment_refund_percentage_of_deposit": number; "nonpayment_retention_percentage_of_deposit": number; "customer_self_cancellation_enabled": boolean; "business_timezone"?: string; "updated_by"?: string | null; "created_at"?: string; "updated_at"?: string; "pickup_day_offset"?: number | null; "pickup_time"?: string | null; "return_day_offset"?: number | null; "return_time"?: string | null };
Update: { "id"?: string; "singleton"?: boolean; "deposit_percentage"?: number; "balance_due_days"?: number; "cancellation_days"?: number; "nonpayment_refund_percentage_of_deposit"?: number; "nonpayment_retention_percentage_of_deposit"?: number; "customer_self_cancellation_enabled"?: boolean; "business_timezone"?: string; "updated_by"?: string | null; "created_at"?: string; "updated_at"?: string; "pickup_day_offset"?: number | null; "pickup_time"?: string | null; "return_day_offset"?: number | null; "return_time"?: string | null };
Relationships: [{ foreignKeyName: "booking_settings_updated_by_fkey"; columns: ["updated_by"]; isOneToOne: false; referencedRelation: "users"; referencedColumns: ["id"] }];
};
"booking_status_history": {
Row: { "id": string; "booking_id": string; "from_status": string | null; "to_status": string; "reason": string | null; "actor_type": string; "actor_id": string | null; "created_at": string };
Insert: { "id"?: string; "booking_id": string; "from_status"?: string | null; "to_status": string; "reason"?: string | null; "actor_type": string; "actor_id"?: string | null; "created_at"?: string };
Update: { "id"?: string; "booking_id"?: string; "from_status"?: string | null; "to_status"?: string; "reason"?: string | null; "actor_type"?: string; "actor_id"?: string | null; "created_at"?: string };
Relationships: [{ foreignKeyName: "booking_status_history_actor_id_fkey"; columns: ["actor_id"]; isOneToOne: false; referencedRelation: "users"; referencedColumns: ["id"] },{ foreignKeyName: "booking_status_history_booking_id_fkey"; columns: ["booking_id"]; isOneToOne: false; referencedRelation: "bookings"; referencedColumns: ["id"] }];
};
"bookings": {
Row: { "id": string; "public_code": string; "customer_id": string; "source": string; "status": string; "event_date": string; "total_cents": number; "deposit_percentage_snapshot": number; "cancellation_days_snapshot": number; "balance_due_days_snapshot": number; "default_retention_percentage_snapshot": number; "nonpayment_refund_percentage_snapshot": number; "customer_self_cancellation_enabled_snapshot": boolean; "business_timezone_snapshot": string; "deposit_cents": number | null; "balance_cents": number | null; "balance_due_date": string | null; "cancellation_deadline": string | null; "created_at": string; "updated_at": string; "confirmed_at": string | null; "cancelled_at": string | null; "start_at": string | null; "end_at": string | null };
Insert: { "id"?: string; "public_code"?: string; "customer_id": string; "source": string; "status"?: string; "event_date": string; "total_cents"?: number; "deposit_percentage_snapshot": number; "cancellation_days_snapshot": number; "balance_due_days_snapshot": number; "default_retention_percentage_snapshot": number; "nonpayment_refund_percentage_snapshot": number; "customer_self_cancellation_enabled_snapshot": boolean; "business_timezone_snapshot": string; "deposit_cents"?: number | null; "balance_cents"?: number | null; "balance_due_date"?: string | null; "cancellation_deadline"?: string | null; "created_at"?: string; "updated_at"?: string; "confirmed_at"?: string | null; "cancelled_at"?: string | null; "start_at"?: string | null; "end_at"?: string | null };
Update: { "id"?: string; "public_code"?: string; "customer_id"?: string; "source"?: string; "status"?: string; "event_date"?: string; "total_cents"?: number; "deposit_percentage_snapshot"?: number; "cancellation_days_snapshot"?: number; "balance_due_days_snapshot"?: number; "default_retention_percentage_snapshot"?: number; "nonpayment_refund_percentage_snapshot"?: number; "customer_self_cancellation_enabled_snapshot"?: boolean; "business_timezone_snapshot"?: string; "deposit_cents"?: number | null; "balance_cents"?: number | null; "balance_due_date"?: string | null; "cancellation_deadline"?: string | null; "created_at"?: string; "updated_at"?: string; "confirmed_at"?: string | null; "cancelled_at"?: string | null; "start_at"?: string | null; "end_at"?: string | null };
Relationships: [{ foreignKeyName: "bookings_customer_id_fkey"; columns: ["customer_id"]; isOneToOne: false; referencedRelation: "profiles"; referencedColumns: ["id"] }];
};
"builder_components": {
Row: { "id": string; "title": string; "category": string; "description": string | null; "image_path": string | null; "price_cents": number; "width_cm": number; "height_cm": number; "default_x": number; "default_y": number; "default_scale": number; "min_scale": number; "max_scale": number; "default_rotation": number; "default_z_index": number; "can_move": boolean; "can_resize": boolean; "can_remove": boolean; "can_change_layer": boolean; "available_in_builder": boolean; "is_active": boolean; "sort_order": number; "archived_at": string | null; "created_at": string; "updated_at": string };
Insert: { "id"?: string; "title": string; "category": string; "description"?: string | null; "image_path"?: string | null; "price_cents"?: number; "width_cm"?: number; "height_cm"?: number; "default_x"?: number; "default_y"?: number; "default_scale"?: number; "min_scale"?: number; "max_scale"?: number; "default_rotation"?: number; "default_z_index"?: number; "can_move"?: boolean; "can_resize"?: boolean; "can_remove"?: boolean; "can_change_layer"?: boolean; "available_in_builder"?: boolean; "is_active"?: boolean; "sort_order"?: number; "archived_at"?: string | null; "created_at"?: string; "updated_at"?: string };
Update: { "id"?: string; "title"?: string; "category"?: string; "description"?: string | null; "image_path"?: string | null; "price_cents"?: number; "width_cm"?: number; "height_cm"?: number; "default_x"?: number; "default_y"?: number; "default_scale"?: number; "min_scale"?: number; "max_scale"?: number; "default_rotation"?: number; "default_z_index"?: number; "can_move"?: boolean; "can_resize"?: boolean; "can_remove"?: boolean; "can_change_layer"?: boolean; "available_in_builder"?: boolean; "is_active"?: boolean; "sort_order"?: number; "archived_at"?: string | null; "created_at"?: string; "updated_at"?: string };
Relationships: [];
};
"categories": {
Row: { "id": string; "name": string; "slug": string; "description": string | null; "image_path": string | null; "sort_order": number; "is_active": boolean; "created_at": string; "updated_at": string };
Insert: { "id"?: string; "name": string; "slug": string; "description"?: string | null; "image_path"?: string | null; "sort_order"?: number; "is_active"?: boolean; "created_at"?: string; "updated_at"?: string };
Update: { "id"?: string; "name"?: string; "slug"?: string; "description"?: string | null; "image_path"?: string | null; "sort_order"?: number; "is_active"?: boolean; "created_at"?: string; "updated_at"?: string };
Relationships: [];
};
"combo_items": {
Row: { "id": string; "combo_id": string; "inventory_item_id": string; "quantity": number; "archived_at": string | null; "created_at": string };
Insert: { "id"?: string; "combo_id": string; "inventory_item_id": string; "quantity"?: number; "archived_at"?: string | null; "created_at"?: string };
Update: { "id"?: string; "combo_id"?: string; "inventory_item_id"?: string; "quantity"?: number; "archived_at"?: string | null; "created_at"?: string };
Relationships: [{ foreignKeyName: "combo_items_combo_id_fkey"; columns: ["combo_id"]; isOneToOne: false; referencedRelation: "combos"; referencedColumns: ["id"] },{ foreignKeyName: "combo_items_inventory_item_id_fkey"; columns: ["inventory_item_id"]; isOneToOne: false; referencedRelation: "inventory_items"; referencedColumns: ["id"] }];
};
"combos": {
Row: { "id": string; "name": string; "slug": string; "description": string | null; "price_cents": number; "is_active": boolean; "is_featured": boolean; "archived_at": string | null; "created_at": string; "updated_at": string };
Insert: { "id"?: string; "name": string; "slug": string; "description"?: string | null; "price_cents": number; "is_active"?: boolean; "is_featured"?: boolean; "archived_at"?: string | null; "created_at"?: string; "updated_at"?: string };
Update: { "id"?: string; "name"?: string; "slug"?: string; "description"?: string | null; "price_cents"?: number; "is_active"?: boolean; "is_featured"?: boolean; "archived_at"?: string | null; "created_at"?: string; "updated_at"?: string };
Relationships: [];
};
"component_inventory_resources": {
Row: { "id": string; "component_id": string; "inventory_item_id": string; "archived_at": string | null; "created_at": string; "updated_at": string };
Insert: { "id"?: string; "component_id": string; "inventory_item_id": string; "archived_at"?: string | null; "created_at"?: string; "updated_at"?: string };
Update: { "id"?: string; "component_id"?: string; "inventory_item_id"?: string; "archived_at"?: string | null; "created_at"?: string; "updated_at"?: string };
Relationships: [{ foreignKeyName: "component_inventory_resources_component_id_fkey"; columns: ["component_id"]; isOneToOne: false; referencedRelation: "builder_components"; referencedColumns: ["id"] },{ foreignKeyName: "component_inventory_resources_inventory_item_id_fkey"; columns: ["inventory_item_id"]; isOneToOne: false; referencedRelation: "inventory_items"; referencedColumns: ["id"] }];
};
"customer_addresses": {
Row: { "id": string; "customer_id": string; "label": string | null; "recipient_name": string; "postal_code": string; "street": string; "number": string; "complement": string | null; "neighborhood": string; "city": string; "state": string; "archived_at": string | null; "created_at": string; "updated_at": string };
Insert: { "id"?: string; "customer_id": string; "label"?: string | null; "recipient_name": string; "postal_code": string; "street": string; "number": string; "complement"?: string | null; "neighborhood": string; "city": string; "state": string; "archived_at"?: string | null; "created_at"?: string; "updated_at"?: string };
Update: { "id"?: string; "customer_id"?: string; "label"?: string | null; "recipient_name"?: string; "postal_code"?: string; "street"?: string; "number"?: string; "complement"?: string | null; "neighborhood"?: string; "city"?: string; "state"?: string; "archived_at"?: string | null; "created_at"?: string; "updated_at"?: string };
Relationships: [{ foreignKeyName: "customer_addresses_customer_id_fkey"; columns: ["customer_id"]; isOneToOne: false; referencedRelation: "profiles"; referencedColumns: ["id"] }];
};
"inventory_items": {
Row: { "id": string; "name": string; "internal_code": string; "status": string; "notes": string | null; "is_active": boolean; "created_at": string; "updated_at": string };
Insert: { "id"?: string; "name": string; "internal_code": string; "status"?: string; "notes"?: string | null; "is_active"?: boolean; "created_at"?: string; "updated_at"?: string };
Update: { "id"?: string; "name"?: string; "internal_code"?: string; "status"?: string; "notes"?: string | null; "is_active"?: boolean; "created_at"?: string; "updated_at"?: string };
Relationships: [];
};
"notification_logs": {
Row: { "id": string; "customer_id": string; "booking_id": string | null; "channel": string; "template_key": string; "destination_masked": string; "status": string; "provider_reference": string | null; "created_at": string; "sent_at": string | null };
Insert: { "id"?: string; "customer_id": string; "booking_id"?: string | null; "channel": string; "template_key": string; "destination_masked": string; "status"?: string; "provider_reference"?: string | null; "created_at"?: string; "sent_at"?: string | null };
Update: { "id"?: string; "customer_id"?: string; "booking_id"?: string | null; "channel"?: string; "template_key"?: string; "destination_masked"?: string; "status"?: string; "provider_reference"?: string | null; "created_at"?: string; "sent_at"?: string | null };
Relationships: [{ foreignKeyName: "notification_logs_booking_id_fkey"; columns: ["booking_id"]; isOneToOne: false; referencedRelation: "bookings"; referencedColumns: ["id"] },{ foreignKeyName: "notification_logs_customer_id_fkey"; columns: ["customer_id"]; isOneToOne: false; referencedRelation: "profiles"; referencedColumns: ["id"] }];
};
"payment_attempts": {
Row: { "id": string; "payment_id": string; "provider": string; "provider_reference": string | null; "status": string; "idempotency_key": string; "created_at": string; "updated_at": string; "expires_at": string | null };
Insert: { "id"?: string; "payment_id": string; "provider": string; "provider_reference"?: string | null; "status"?: string; "idempotency_key": string; "created_at"?: string; "updated_at"?: string; "expires_at"?: string | null };
Update: { "id"?: string; "payment_id"?: string; "provider"?: string; "provider_reference"?: string | null; "status"?: string; "idempotency_key"?: string; "created_at"?: string; "updated_at"?: string; "expires_at"?: string | null };
Relationships: [{ foreignKeyName: "payment_attempts_payment_id_fkey"; columns: ["payment_id"]; isOneToOne: false; referencedRelation: "payments"; referencedColumns: ["id"] }];
};
"payments": {
Row: { "id": string; "booking_id": string; "type": string; "amount_cents": number; "status": string; "provider": string; "provider_payment_id": string | null; "paid_at": string | null; "created_at": string; "updated_at": string };
Insert: { "id"?: string; "booking_id": string; "type": string; "amount_cents": number; "status"?: string; "provider": string; "provider_payment_id"?: string | null; "paid_at"?: string | null; "created_at"?: string; "updated_at"?: string };
Update: { "id"?: string; "booking_id"?: string; "type"?: string; "amount_cents"?: number; "status"?: string; "provider"?: string; "provider_payment_id"?: string | null; "paid_at"?: string | null; "created_at"?: string; "updated_at"?: string };
Relationships: [{ foreignKeyName: "payments_booking_id_fkey"; columns: ["booking_id"]; isOneToOne: false; referencedRelation: "bookings"; referencedColumns: ["id"] }];
};
"product_addons": {
Row: { "id": string; "product_id": string; "addon_product_id": string; "price_override_cents": number | null; "is_active": boolean; "sort_order": number; "archived_at": string | null; "created_at": string; "updated_at": string };
Insert: { "id"?: string; "product_id": string; "addon_product_id": string; "price_override_cents"?: number | null; "is_active"?: boolean; "sort_order"?: number; "archived_at"?: string | null; "created_at"?: string; "updated_at"?: string };
Update: { "id"?: string; "product_id"?: string; "addon_product_id"?: string; "price_override_cents"?: number | null; "is_active"?: boolean; "sort_order"?: number; "archived_at"?: string | null; "created_at"?: string; "updated_at"?: string };
Relationships: [{ foreignKeyName: "product_addons_addon_product_id_fkey"; columns: ["addon_product_id"]; isOneToOne: false; referencedRelation: "products"; referencedColumns: ["id"] },{ foreignKeyName: "product_addons_product_id_fkey"; columns: ["product_id"]; isOneToOne: false; referencedRelation: "products"; referencedColumns: ["id"] }];
};
"product_builder_components": {
Row: { "id": string; "product_id": string; "component_id": string; "is_included": boolean; "is_required": boolean; "default_selected": boolean; "price_override_cents": number | null; "sort_order": number; "archived_at": string | null; "created_at": string; "updated_at": string };
Insert: { "id"?: string; "product_id": string; "component_id": string; "is_included"?: boolean; "is_required"?: boolean; "default_selected"?: boolean; "price_override_cents"?: number | null; "sort_order"?: number; "archived_at"?: string | null; "created_at"?: string; "updated_at"?: string };
Update: { "id"?: string; "product_id"?: string; "component_id"?: string; "is_included"?: boolean; "is_required"?: boolean; "default_selected"?: boolean; "price_override_cents"?: number | null; "sort_order"?: number; "archived_at"?: string | null; "created_at"?: string; "updated_at"?: string };
Relationships: [{ foreignKeyName: "product_builder_components_component_id_fkey"; columns: ["component_id"]; isOneToOne: false; referencedRelation: "builder_components"; referencedColumns: ["id"] },{ foreignKeyName: "product_builder_components_product_id_fkey"; columns: ["product_id"]; isOneToOne: false; referencedRelation: "products"; referencedColumns: ["id"] }];
};
"product_images": {
Row: { "id": string; "product_id": string; "storage_path": string; "alt_text": string; "sort_order": number; "is_primary": boolean; "archived_at": string | null; "created_at": string };
Insert: { "id"?: string; "product_id": string; "storage_path": string; "alt_text": string; "sort_order"?: number; "is_primary"?: boolean; "archived_at"?: string | null; "created_at"?: string };
Update: { "id"?: string; "product_id"?: string; "storage_path"?: string; "alt_text"?: string; "sort_order"?: number; "is_primary"?: boolean; "archived_at"?: string | null; "created_at"?: string };
Relationships: [{ foreignKeyName: "product_images_product_id_fkey"; columns: ["product_id"]; isOneToOne: false; referencedRelation: "products"; referencedColumns: ["id"] }];
};
"products": {
Row: { "id": string; "category_id": string; "name": string; "slug": string; "description": string | null; "price_cents": number; "is_featured": boolean; "is_active": boolean; "sort_order": number; "deleted_at": string | null; "created_at": string; "updated_at": string; "combo_id": string | null };
Insert: { "id"?: string; "category_id": string; "name": string; "slug": string; "description"?: string | null; "price_cents": number; "is_featured"?: boolean; "is_active"?: boolean; "sort_order"?: number; "deleted_at"?: string | null; "created_at"?: string; "updated_at"?: string; "combo_id"?: string | null };
Update: { "id"?: string; "category_id"?: string; "name"?: string; "slug"?: string; "description"?: string | null; "price_cents"?: number; "is_featured"?: boolean; "is_active"?: boolean; "sort_order"?: number; "deleted_at"?: string | null; "created_at"?: string; "updated_at"?: string; "combo_id"?: string | null };
Relationships: [{ foreignKeyName: "products_category_id_fkey"; columns: ["category_id"]; isOneToOne: false; referencedRelation: "categories"; referencedColumns: ["id"] },{ foreignKeyName: "products_combo_id_fkey"; columns: ["combo_id"]; isOneToOne: false; referencedRelation: "combos"; referencedColumns: ["id"] }];
};
"profiles": {
Row: { "id": string; "auth_user_id": string | null; "full_name": string; "email": string | null; "phone_e164": string | null; "cpf": string | null; "archived_at": string | null; "created_at": string; "updated_at": string };
Insert: { "id"?: string; "auth_user_id"?: string | null; "full_name": string; "email"?: string | null; "phone_e164"?: string | null; "cpf"?: string | null; "archived_at"?: string | null; "created_at"?: string; "updated_at"?: string };
Update: { "id"?: string; "auth_user_id"?: string | null; "full_name"?: string; "email"?: string | null; "phone_e164"?: string | null; "cpf"?: string | null; "archived_at"?: string | null; "created_at"?: string; "updated_at"?: string };
Relationships: [{ foreignKeyName: "profiles_auth_user_id_fkey"; columns: ["auth_user_id"]; isOneToOne: false; referencedRelation: "users"; referencedColumns: ["id"] }];
};
"refunds": {
Row: { "id": string; "payment_id": string; "booking_id": string; "amount_cents": number; "reason": string; "status": string; "provider_refund_id": string | null; "created_at": string; "updated_at": string; "completed_at": string | null };
Insert: { "id"?: string; "payment_id": string; "booking_id": string; "amount_cents": number; "reason": string; "status"?: string; "provider_refund_id"?: string | null; "created_at"?: string; "updated_at"?: string; "completed_at"?: string | null };
Update: { "id"?: string; "payment_id"?: string; "booking_id"?: string; "amount_cents"?: number; "reason"?: string; "status"?: string; "provider_refund_id"?: string | null; "created_at"?: string; "updated_at"?: string; "completed_at"?: string | null };
Relationships: [{ foreignKeyName: "refunds_booking_id_fkey"; columns: ["booking_id"]; isOneToOne: false; referencedRelation: "bookings"; referencedColumns: ["id"] },{ foreignKeyName: "refunds_payment_id_booking_id_fkey"; columns: ["payment_id","booking_id"]; isOneToOne: false; referencedRelation: "payments"; referencedColumns: ["id","booking_id"] }];
};
}; Views: { [_ in never]: never }; Functions: {
"admin_builder_component": { Args: { "p_document": Json; "p_resources": string[]; "p_id"?: string }; Returns: string };
"admin_builder_image": { Args: { "p_component": string; "p_path": string }; Returns: undefined };
"admin_product_builder": { Args: { "p_product": string; "p_bindings": Json }; Returns: undefined };
"admin_product_image": { Args: { "p_image": string; "p_action": string }; Returns: undefined };
"admin_product_photo": { Args: { "p_product": string; "p_action": string; "p_image"?: string; "p_document"?: Json }; Returns: string };
"admin_save_product": { Args: { "p_document": Json; "p_resources": string[]; "p_product"?: string }; Returns: string };
"admin_set_product_components": { Args: { "p_product": string; "p_resources": string[] }; Returns: undefined };
"builder_draft": { Args: { "p_key": string; "p_token": string; "p_product": string; "p_action": string; "p_document"?: Json }; Returns: Json };
"builder_ready": { Args: { "p_product": string }; Returns: boolean };
"catalog_components": { Args: { "p_product": string }; Returns: Json };
"commerce_cart": { Args: { "p_gateway_key": string; "p_cart_token": string; "p_items": Json; "p_event_date"?: string; "p_action"?: string }; Returns: Json };
"current_admin_access": { Args: Record<string, never>; Returns: boolean };
}; Enums: { [_ in never]: never }; CompositeTypes: { [_ in never]: never } } };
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
