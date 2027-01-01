// This will be auto-generated from your Supabase schema
// For now, it's a placeholder
// Later, you can generate types using: npx supabase gen types typescript --project-id your-project-id > app/types/database.ts

export type Database = {
  public: {
    Tables: {
      log_entries: {
        Row: {
          id: string
          user_id: string
          date: string
          role: string
          aircraft_category_class: string
          category_class_time: number | null
          aircraft_make_model: string
          registration: string
          flight_number: string | null
          departure: string
          destination: string
          route: string | null
          training_elements: string | null
          training_instructor: string | null
          instructor_certificate: string | null
          pic_name: string | null
          sic_name: string | null
          flight_conditions: string[]
          tags: string[]
          remarks: string | null
          flight_time: Record<string, any>
          performance: Record<string, any>
          oooi: Record<string, any> | null
          meters: Record<string, any> | null
          is_turbine: boolean | null
          is_complex: boolean | null
          is_plat: boolean
          plat_page_id: string | null
          flagged: boolean
          created_at: string
          updated_at: string
          data_hash: string | null
          version: number
          is_imported: boolean
          import_source: string | null
          import_batch_id: string | null
          original_entry_date: string | null
          import_metadata: Record<string, any> | null
          fcv_flight_id: string | null
          signature_pending: boolean
          pending_instructor_id: string | null
          amends_entry_id: string | null
          is_void: boolean
          logbook_type: string | null
        }
        Insert: {
          id?: string
          user_id: string
          date: string
          role: string
          aircraft_category_class: string
          category_class_time?: number | null
          aircraft_make_model: string
          registration: string
          flight_number?: string | null
          departure: string
          destination: string
          route?: string | null
          training_elements?: string | null
          training_instructor?: string | null
          instructor_certificate?: string | null
          pic_name?: string | null
          sic_name?: string | null
          flight_conditions?: string[]
          tags?: string[]
          remarks?: string | null
          flight_time?: Record<string, any>
          performance?: Record<string, any>
          oooi?: Record<string, any> | null
          meters?: Record<string, any> | null
          is_turbine?: boolean | null
          is_complex?: boolean | null
          is_plat?: boolean
          plat_page_id?: string | null
          flagged?: boolean
          created_at?: string
          updated_at?: string
          data_hash?: string | null
          version?: number
          is_imported?: boolean
          import_source?: string | null
          import_batch_id?: string | null
          original_entry_date?: string | null
          import_metadata?: Record<string, any> | null
          fcv_flight_id?: string | null
          signature_pending?: boolean
          pending_instructor_id?: string | null
          amends_entry_id?: string | null
          is_void?: boolean
          logbook_type?: string | null
        }
        Update: {
          id?: string
          user_id?: string
          date?: string
          role?: string
          aircraft_category_class?: string
          category_class_time?: number | null
          aircraft_make_model?: string
          registration?: string
          flight_number?: string | null
          departure?: string
          destination?: string
          route?: string | null
          training_elements?: string | null
          training_instructor?: string | null
          instructor_certificate?: string | null
          pic_name?: string | null
          sic_name?: string | null
          flight_conditions?: string[]
          tags?: string[]
          remarks?: string | null
          flight_time?: Record<string, any>
          performance?: Record<string, any>
          oooi?: Record<string, any> | null
          meters?: Record<string, any> | null
          is_turbine?: boolean | null
          is_complex?: boolean | null
          is_plat?: boolean
          plat_page_id?: string | null
          flagged?: boolean
          created_at?: string
          updated_at?: string
          data_hash?: string | null
          version?: number
          is_imported?: boolean
          import_source?: string | null
          import_batch_id?: string | null
          original_entry_date?: string | null
          import_metadata?: Record<string, any> | null
          fcv_flight_id?: string | null
          signature_pending?: boolean
          pending_instructor_id?: string | null
          amends_entry_id?: string | null
          is_void?: boolean
          logbook_type?: string | null
        }
      }
      crew_profiles: {
        Row: {
          id: string
          user_id: string
          name: string
          certificate_number: string | null
          certificate_type: string | null
          notes: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          user_id: string
          name: string
          certificate_number?: string | null
          certificate_type?: string | null
          notes?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          name?: string
          certificate_number?: string | null
          certificate_type?: string | null
          notes?: string | null
          created_at?: string
          updated_at?: string
        }
      }
      log_entry_deletions: {
        Row: {
          id: string
          user_id: string
          entry_id: string
          deleted_at: string
        }
        Insert: {
          id?: string
          user_id: string
          entry_id: string
          deleted_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          entry_id?: string
          deleted_at?: string
        }
      }
      logbook_transfer_requests: {
        Row: {
          id: string
          user_id: string
          email: string
          source_app: string | null
          note: string | null
          status: string
          created_at: string
        }
        Insert: {
          id?: string
          user_id: string
          email: string
          source_app?: string | null
          note?: string | null
          status?: string
          created_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          email?: string
          source_app?: string | null
          note?: string | null
          status?: string
          created_at?: string
        }
      }
      fcv_integrations: {
        Row: {
          id: string
          user_id: string
          access_token: string
          refresh_token: string
          expires_at: string
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          user_id: string
          access_token: string
          refresh_token: string
          expires_at: string
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          access_token?: string
          refresh_token?: string
          expires_at?: string
          created_at?: string
          updated_at?: string
        }
      }
      skywest_integrations: {
        Row: {
          id: string
          user_id: string
          connected_at: string
          last_ok_at: string | null
          last_error: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          user_id: string
          connected_at?: string
          last_ok_at?: string | null
          last_error?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          connected_at?: string
          last_ok_at?: string | null
          last_error?: string | null
          created_at?: string
          updated_at?: string
        }
      }
      flica_integrations: {
        Row: {
          id: string
          user_id: string
          airline_code: string
          portal_host: string
          username: string
          password_ciphertext: string
          password_nonce: string
          key_version: number
          last_ok_at: string | null
          last_error: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          user_id: string
          airline_code?: string
          portal_host?: string
          username: string
          password_ciphertext: string
          password_nonce: string
          key_version?: number
          last_ok_at?: string | null
          last_error?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          airline_code?: string
          portal_host?: string
          username?: string
          password_ciphertext?: string
          password_nonce?: string
          key_version?: number
          last_ok_at?: string | null
          last_error?: string | null
          created_at?: string
          updated_at?: string
        }
      }
      audit_logs: {
        Row: {
          id: string
          entry_id: string
          user_id: string | null
          action: 'create' | 'update' | 'delete' | 'sign' | 'export' | 'restore' | 'amend' | 'supersede'
          old_data: Record<string, any> | null
          new_data: Record<string, any> | null
          changed_fields: string[] | null
          change_summary: string | null
          timestamp: string
          ip_address: string | null
          user_agent: string | null
          session_id: string | null
          is_compliance_event: boolean
          compliance_reason: string | null
        }
        Insert: {
          id?: string
          entry_id: string
          user_id?: string | null
          action: 'create' | 'update' | 'delete' | 'sign' | 'export' | 'restore' | 'amend' | 'supersede'
          old_data?: Record<string, any> | null
          new_data?: Record<string, any> | null
          changed_fields?: string[] | null
          change_summary?: string | null
          timestamp?: string
          ip_address?: string | null
          user_agent?: string | null
          session_id?: string | null
          is_compliance_event?: boolean
          compliance_reason?: string | null
        }
        Update: {
          id?: string
          entry_id?: string
          user_id?: string | null
          action?: 'create' | 'update' | 'delete' | 'sign' | 'export' | 'restore'
          old_data?: Record<string, any> | null
          new_data?: Record<string, any> | null
          changed_fields?: string[] | null
          change_summary?: string | null
          timestamp?: string
          ip_address?: string | null
          user_agent?: string | null
          session_id?: string | null
          is_compliance_event?: boolean
          compliance_reason?: string | null
        }
      }
      entry_revisions: {
        Row: {
          id: string
          entry_id: string
          version: number
          entry_data: Record<string, any>
          data_hash: string
          created_at: string
          created_by: string | null
          reason: string | null
        }
        Insert: {
          id?: string
          entry_id: string
          version: number
          entry_data: Record<string, any>
          data_hash: string
          created_at?: string
          created_by?: string | null
          reason?: string | null
        }
        Update: {
          id?: string
          entry_id?: string
          version?: number
          entry_data?: Record<string, any>
          data_hash?: string
          created_at?: string
          created_by?: string | null
          reason?: string | null
        }
      }
      catalog_entity_tags: {
        Row: {
          id: string
          user_id: string
          entity_type: 'family' | 'aircraft' | 'person'
          entity_id: string
          tag: string
        }
        Insert: {
          id?: string
          user_id: string
          entity_type: 'family' | 'aircraft' | 'person'
          entity_id: string
          tag: string
        }
        Update: {
          id?: string
          user_id?: string
          entity_type?: 'family' | 'aircraft' | 'person'
          entity_id?: string
          tag?: string
        }
      }
      user_tag_presets: {
        Row: {
          id: string
          user_id: string
          tag: string
        }
        Insert: {
          id?: string
          user_id: string
          tag: string
        }
        Update: {
          id?: string
          user_id?: string
          tag?: string
        }
      }
      digifi_scan_sessions: {
        Row: {
          id: string
          user_id: string
          storage_path: string
          page_side: string
          spread_id: string | null
          template_name: string | null
          layout: string
          row_count: number
          model_used: string | null
          scan_payload: Json | null
          created_at: string
          expires_at: string
        }
        Insert: {
          id?: string
          user_id: string
          storage_path: string
          page_side: string
          spread_id?: string | null
          template_name?: string | null
          layout?: string
          row_count?: number
          model_used?: string | null
          scan_payload?: Json | null
          created_at?: string
          expires_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          storage_path?: string
          page_side?: string
          spread_id?: string | null
          template_name?: string | null
          layout?: string
          row_count?: number
          model_used?: string | null
          scan_payload?: Json | null
          created_at?: string
          expires_at?: string
        }
      }
      digifi_spread_charges: {
        Row: {
          id: string
          user_id: string
          spread_id: string
          layout: string
          credits_charged: number
          first_scan_session_id: string | null
          created_at: string
        }
        Insert: {
          id?: string
          user_id: string
          spread_id: string
          layout: string
          credits_charged?: number
          first_scan_session_id?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          spread_id?: string
          layout?: string
          credits_charged?: number
          first_scan_session_id?: string | null
          created_at?: string
        }
      }
      credit_transactions: {
        Row: {
          id: string
          user_id: string
          amount: number
          balance_after: number
          type: string
          description: string | null
          spread_id: string | null
          payment_method: string | null
          reference_id: string | null
          created_at: string
        }
        Insert: {
          id?: string
          user_id: string
          amount: number
          balance_after: number
          type: string
          description?: string | null
          spread_id?: string | null
          payment_method?: string | null
          reference_id?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          amount?: number
          balance_after?: number
          type?: string
          description?: string | null
          spread_id?: string | null
          payment_method?: string | null
          reference_id?: string | null
          created_at?: string
        }
      }
      digifi_capture_sessions: {
        Row: {
          id: string
          user_id: string
          token: string
          status: string
          max_photos: number
          created_at: string
          expires_at: string
          closed_at: string | null
        }
        Insert: {
          id?: string
          user_id: string
          token: string
          status?: string
          max_photos?: number
          created_at?: string
          expires_at?: string
          closed_at?: string | null
        }
        Update: {
          id?: string
          user_id?: string
          token?: string
          status?: string
          max_photos?: number
          created_at?: string
          expires_at?: string
          closed_at?: string | null
        }
      }
      digifi_capture_photos: {
        Row: {
          id: string
          session_id: string
          user_id: string
          storage_path: string
          mime_type: string
          byte_size: number
          capture_source: string
          metadata: Record<string, any>
          created_at: string
        }
        Insert: {
          id?: string
          session_id: string
          user_id: string
          storage_path: string
          mime_type: string
          byte_size: number
          capture_source?: string
          metadata?: Record<string, any>
          created_at?: string
        }
        Update: {
          id?: string
          session_id?: string
          user_id?: string
          storage_path?: string
          mime_type?: string
          byte_size?: number
          capture_source?: string
          metadata?: Record<string, any>
          created_at?: string
        }
      }
      plat_settings: {
        Row: {
          id: number
          max_open_jobs: number
          updated_at: string
        }
        Insert: {
          id?: number
          max_open_jobs?: number
          updated_at?: string
        }
        Update: {
          id?: number
          max_open_jobs?: number
          updated_at?: string
        }
      }
      plat_messages: {
        Row: {
          id: string
          plat_request_id: string
          author_user_id: string
          body: string
          created_at: string
        }
        Insert: {
          id?: string
          plat_request_id: string
          author_user_id: string
          body: string
          created_at?: string
        }
        Update: {
          id?: string
          plat_request_id?: string
          author_user_id?: string
          body?: string
          created_at?: string
        }
      }
      plat_requests: {
        Row: {
          id: string
          user_id: string
          status: 'pending' | 'approved' | 'declined' | 'closed'
          estimated_pages: number | null
          notes: string | null
          upload_session_id: string | null
          created_at: string
          approved_at: string | null
          updated_at: string
          signup_notified_at: string | null
          page_estimate_prompt_dismissed_at: string | null
          submitted_page_count: number | null
          stripe_invoice_id: string | null
          stripe_invoice_status: string | null
          stripe_hosted_invoice_url: string | null
          invoice_amount_cents: number | null
          invoice_memo: string | null
          invoice_sent_at: string | null
          paid_at: string | null
          work_started_at: string | null
          submit_notified_at: string | null
          invoice_claimed_at: string | null
          invoice_attempt: number
          slot_notified_at: string | null
        }
        Insert: {
          id?: string
          user_id: string
          status?: 'pending' | 'approved' | 'declined' | 'closed'
          estimated_pages?: number | null
          notes?: string | null
          upload_session_id?: string | null
          created_at?: string
          approved_at?: string | null
          updated_at?: string
          signup_notified_at?: string | null
          page_estimate_prompt_dismissed_at?: string | null
          submitted_page_count?: number | null
          stripe_invoice_id?: string | null
          stripe_invoice_status?: string | null
          stripe_hosted_invoice_url?: string | null
          invoice_amount_cents?: number | null
          invoice_memo?: string | null
          invoice_sent_at?: string | null
          paid_at?: string | null
          work_started_at?: string | null
          submit_notified_at?: string | null
          invoice_claimed_at?: string | null
          invoice_attempt?: number
          slot_notified_at?: string | null
        }
        Update: {
          id?: string
          user_id?: string
          status?: 'pending' | 'approved' | 'declined' | 'closed'
          estimated_pages?: number | null
          notes?: string | null
          upload_session_id?: string | null
          created_at?: string
          approved_at?: string | null
          updated_at?: string
          signup_notified_at?: string | null
          page_estimate_prompt_dismissed_at?: string | null
          submitted_page_count?: number | null
          stripe_invoice_id?: string | null
          stripe_invoice_status?: string | null
          stripe_hosted_invoice_url?: string | null
          invoice_amount_cents?: number | null
          invoice_memo?: string | null
          invoice_sent_at?: string | null
          paid_at?: string | null
          work_started_at?: string | null
          submit_notified_at?: string | null
          invoice_claimed_at?: string | null
          invoice_attempt?: number
          slot_notified_at?: string | null
        }
      }
      plat_upload_sessions: {
        Row: {
          id: string
          user_id: string
          created_by: string | null
          token: string
          status: 'active' | 'closed' | 'expired'
          max_photos: number
          expires_at: string
          closed_at: string | null
          created_at: string
          updated_at: string
          pilot_notes: string | null
          uploads_submitted_at: string | null
          logbook_layout: Record<string, any> | null
        }
        Insert: {
          id?: string
          user_id: string
          created_by?: string | null
          token: string
          status?: 'active' | 'closed' | 'expired'
          max_photos?: number
          expires_at: string
          closed_at?: string | null
          created_at?: string
          updated_at?: string
          pilot_notes?: string | null
          uploads_submitted_at?: string | null
          logbook_layout?: Record<string, any> | null
        }
        Update: {
          id?: string
          user_id?: string
          created_by?: string | null
          token?: string
          status?: 'active' | 'closed' | 'expired'
          max_photos?: number
          expires_at?: string
          closed_at?: string | null
          created_at?: string
          updated_at?: string
          pilot_notes?: string | null
          uploads_submitted_at?: string | null
          logbook_layout?: Record<string, any> | null
        }
      }
      plat_documents: {
        Row: {
          id: string
          user_id: string
          session_id: string | null
          storage_bucket: string
          storage_path: string
          file_name: string
          mime_type: string | null
          size_bytes: number
          pilot_note: string | null
          created_at: string
        }
        Insert: {
          id?: string
          user_id: string
          session_id?: string | null
          storage_bucket?: string
          storage_path: string
          file_name: string
          mime_type?: string | null
          size_bytes: number
          pilot_note?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          session_id?: string | null
          storage_bucket?: string
          storage_path?: string
          file_name?: string
          mime_type?: string | null
          size_bytes?: number
          pilot_note?: string | null
          created_at?: string
        }
      }
      plat_pages: {
        Row: {
          id: string
          user_id: string
          session_id: string | null
          assigned_worker_id: string | null
          storage_bucket: string
          storage_path: string
          page_number: number | null
          ai_extracted: Record<string, any> | null
          confidence: Record<string, any> | null
          worker_corrections: Record<string, any> | any[] | null
          status: 'uploaded' | 'extracted' | 'in_review' | 'approved' | 'imported' | 'rejected'
          import_batch_id: string | null
          created_at: string
          updated_at: string
          pilot_note: string | null
          spread_number: number | null
          page_side: 'left' | 'right' | 'single' | null
          ocr_json: Record<string, any> | null
        }
        Insert: {
          id?: string
          user_id: string
          session_id?: string | null
          assigned_worker_id?: string | null
          storage_bucket?: string
          storage_path: string
          page_number?: number | null
          ai_extracted?: Record<string, any> | null
          confidence?: Record<string, any> | null
          worker_corrections?: Record<string, any> | any[] | null
          status?: 'uploaded' | 'extracted' | 'in_review' | 'approved' | 'imported' | 'rejected'
          import_batch_id?: string | null
          created_at?: string
          updated_at?: string
          pilot_note?: string | null
          spread_number?: number | null
          page_side?: 'left' | 'right' | 'single' | null
          ocr_json?: Record<string, any> | null
        }
        Update: {
          id?: string
          user_id?: string
          session_id?: string | null
          assigned_worker_id?: string | null
          storage_bucket?: string
          storage_path?: string
          page_number?: number | null
          ai_extracted?: Record<string, any> | null
          confidence?: Record<string, any> | null
          worker_corrections?: Record<string, any> | any[] | null
          status?: 'uploaded' | 'extracted' | 'in_review' | 'approved' | 'imported' | 'rejected'
          import_batch_id?: string | null
          created_at?: string
          updated_at?: string
          pilot_note?: string | null
          spread_number?: number | null
          page_side?: 'left' | 'right' | 'single' | null
          ocr_json?: Record<string, any> | null
        }
      }
      digifi_correction_feedback: {
        Row: {
          id: string
          user_id: string
          field_key: string
          raw_value: string
          raw_value_key: string
          corrected_value: string
          corrected_value_key: string
          context_key: string
          context: Record<string, any>
          sample_count: number
          created_at: string
          last_corrected_at: string
        }
        Insert: {
          id?: string
          user_id: string
          field_key: string
          raw_value: string
          raw_value_key: string
          corrected_value: string
          corrected_value_key: string
          context_key?: string
          context?: Record<string, any>
          sample_count?: number
          created_at?: string
          last_corrected_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          field_key?: string
          raw_value?: string
          raw_value_key?: string
          corrected_value?: string
          corrected_value_key?: string
          context_key?: string
          context?: Record<string, any>
          sample_count?: number
          created_at?: string
          last_corrected_at?: string
        }
      }
      digifi_user_vocabulary: {
        Row: {
          id: string
          user_id: string
          vocab_type: 'aircraft' | 'airport'
          value: string
          context: Record<string, any>
          last_seen_at: string
          created_at: string
        }
        Insert: {
          id?: string
          user_id: string
          vocab_type: 'aircraft' | 'airport'
          value: string
          context?: Record<string, any>
          last_seen_at?: string
          created_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          vocab_type?: 'aircraft' | 'airport'
          value?: string
          context?: Record<string, any>
          last_seen_at?: string
          created_at?: string
        }
      }
      user_profiles: {
        Row: {
          id: string
          full_name: string | null
          certificate_number: string | null
          date_of_birth: string | null
          place_of_birth: string | null
          residential_address: Record<string, unknown> | null
          mailing_address: Record<string, unknown> | null
          preferences: Record<string, unknown> | null
          column_config: Record<string, unknown> | null
          credits: number
          role: 'STUDENT' | 'INSTRUCTOR' | 'DUAL'
          cfi_number: string | null
          cfi_expiration: string | null
          signing_pin_hash: string | null
          digifi_learning_opt_in: boolean
          digifi_learning_opted_in_at: string | null
          digifi_preferred_sink: 'logten' | 'logifi' | null
          digifi_pilot_notes: string | null
          digifi_pilot_notes_priors: Record<string, unknown> | null
          digifi_ai_consent_at: string | null
          medical_class: string | null
          medical_expires_on: string | null
          signup_source: 'digifi' | 'logifi' | 'plat' | null
          platform_role: 'pilot' | 'plat_worker' | 'admin'
          created_at: string
          updated_at: string
        }
        Insert: {
          id: string
          full_name?: string | null
          certificate_number?: string | null
          date_of_birth?: string | null
          place_of_birth?: string | null
          residential_address?: Record<string, unknown> | null
          mailing_address?: Record<string, unknown> | null
          preferences?: Record<string, unknown> | null
          column_config?: Record<string, unknown> | null
          credits?: number
          role?: 'STUDENT' | 'INSTRUCTOR' | 'DUAL'
          cfi_number?: string | null
          cfi_expiration?: string | null
          signing_pin_hash?: string | null
          digifi_learning_opt_in?: boolean
          digifi_learning_opted_in_at?: string | null
          digifi_preferred_sink?: 'logten' | 'logifi' | null
          digifi_pilot_notes?: string | null
          digifi_pilot_notes_priors?: Record<string, unknown> | null
          digifi_ai_consent_at?: string | null
          medical_class?: string | null
          medical_expires_on?: string | null
          signup_source?: 'digifi' | 'logifi' | 'plat' | null
          platform_role?: 'pilot' | 'plat_worker' | 'admin'
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          full_name?: string | null
          certificate_number?: string | null
          date_of_birth?: string | null
          place_of_birth?: string | null
          residential_address?: Record<string, unknown> | null
          mailing_address?: Record<string, unknown> | null
          preferences?: Record<string, unknown> | null
          column_config?: Record<string, unknown> | null
          credits?: number
          role?: 'STUDENT' | 'INSTRUCTOR' | 'DUAL'
          cfi_number?: string | null
          cfi_expiration?: string | null
          digifi_learning_opt_in?: boolean
          digifi_learning_opted_in_at?: string | null
          digifi_preferred_sink?: 'logten' | 'logifi' | null
          digifi_pilot_notes?: string | null
          digifi_pilot_notes_priors?: Record<string, unknown> | null
          digifi_ai_consent_at?: string | null
          medical_class?: string | null
          medical_expires_on?: string | null
          signup_source?: 'digifi' | 'logifi' | 'plat' | null
          platform_role?: 'pilot' | 'plat_worker' | 'admin'
          signing_pin_hash?: string | null
          created_at?: string
          updated_at?: string
        }
      }
      instructor_student_relationships: {
        Row: {
          id: string
          student_id: string
          instructor_id: string
          status: 'PENDING' | 'ACTIVE' | 'REVOKED'
          relationship_kind: 'main' | 'linked'
          expires_at: string | null
          created_at: string
        }
        Insert: {
          id?: string
          student_id: string
          instructor_id: string
          status?: 'PENDING' | 'ACTIVE' | 'REVOKED'
          relationship_kind?: 'main' | 'linked'
          expires_at?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          student_id?: string
          instructor_id?: string
          status?: 'PENDING' | 'ACTIVE' | 'REVOKED'
          relationship_kind?: 'main' | 'linked'
          expires_at?: string | null
          created_at?: string
        }
      }
      endorsements: {
        Row: {
          id: string
          student_id: string
          instructor_id: string | null
          template_code: string
          regulation_refs: string
          title: string
          body_template: string
          field_values: Record<string, string>
          rendered_body: string
          status: 'draft' | 'pending' | 'signed' | 'cancelled' | 'imported'
          expires_at: string | null
          signed_at: string | null
          signature_hash: string | null
          cfi_number: string | null
          cfi_expiration: string | null
          instructor_full_name: string | null
          is_imported: boolean
          import_source: string | null
          import_external_id: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          student_id: string
          instructor_id?: string | null
          template_code: string
          regulation_refs?: string
          title: string
          body_template: string
          field_values?: Record<string, string>
          rendered_body?: string
          status?: 'draft' | 'pending' | 'signed' | 'cancelled' | 'imported'
          expires_at?: string | null
          signed_at?: string | null
          signature_hash?: string | null
          cfi_number?: string | null
          cfi_expiration?: string | null
          instructor_full_name?: string | null
          is_imported?: boolean
          import_source?: string | null
          import_external_id?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          student_id?: string
          instructor_id?: string | null
          template_code?: string
          regulation_refs?: string
          title?: string
          body_template?: string
          field_values?: Record<string, string>
          rendered_body?: string
          status?: 'draft' | 'pending' | 'signed' | 'cancelled' | 'imported'
          expires_at?: string | null
          signed_at?: string | null
          signature_hash?: string | null
          cfi_number?: string | null
          cfi_expiration?: string | null
          instructor_full_name?: string | null
          is_imported?: boolean
          import_source?: string | null
          import_external_id?: string | null
          created_at?: string
          updated_at?: string
        }
      }
      flight_signatures: {
        Row: {
          id: string
          log_entry_id: string
          signer_id: string | null
          signed_at: string
          flight_data_hash: string
          signature_hash: string
          drawn_signature_url: string | null
          guest_name: string | null
          guest_certificate_number: string | null
          sign_method: 'roster_pin' | 'guest_drawn'
          signer_name: string
          signer_certificate_number: string
          signer_certificate_expiration: string
        }
        Insert: {
          id?: string
          log_entry_id: string
          signer_id?: string | null
          signed_at?: string
          flight_data_hash: string
          signature_hash: string
          drawn_signature_url?: string | null
          guest_name?: string | null
          guest_certificate_number?: string | null
          sign_method?: 'roster_pin' | 'guest_drawn'
          signer_name: string
          signer_certificate_number: string
          signer_certificate_expiration: string
        }
        Update: {
          id?: string
          log_entry_id?: string
          signer_id?: string | null
          signed_at?: string
          flight_data_hash?: string
          signature_hash?: string
          drawn_signature_url?: string | null
          guest_name?: string | null
          guest_certificate_number?: string | null
          sign_method?: 'roster_pin' | 'guest_drawn'
          signer_name?: string
          signer_certificate_number?: string
          signer_certificate_expiration?: string
        }
      }
      signature_request_emails: {
        Row: {
          id: string
          student_id: string
          instructor_id: string
          log_entry_id: string
          created_at: string
        }
        Insert: {
          id?: string
          student_id: string
          instructor_id: string
          log_entry_id: string
          created_at?: string
        }
        Update: {
          id?: string
          student_id?: string
          instructor_id?: string
          log_entry_id?: string
          created_at?: string
        }
      }
      welcome_emails: {
        Row: {
          user_id: string
          sent_at: string
        }
        Insert: {
          user_id: string
          sent_at?: string
        }
        Update: {
          user_id?: string
          sent_at?: string
        }
      }
      guest_sign_sessions: {
        Row: {
          id: string
          token: string
          user_id: string
          log_entry_id: string
          status: 'pending' | 'completed' | 'expired' | 'cancelled'
          expires_at: string
          completed_at: string | null
          created_at: string
        }
        Insert: {
          id?: string
          token: string
          user_id: string
          log_entry_id: string
          status?: 'pending' | 'completed' | 'expired' | 'cancelled'
          expires_at: string
          completed_at?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          token?: string
          user_id?: string
          log_entry_id?: string
          status?: 'pending' | 'completed' | 'expired' | 'cancelled'
          expires_at?: string
          completed_at?: string | null
          created_at?: string
        }
      }
      logbook_builder_templates: {
        Row: {
          id: string
          user_id: string
          name: string
          layout: string
          default_row_count: number
          columns: Record<string, unknown>
          tags_column_width: number | null
          default_import_role: string | null
          two_page_split_index: number | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          user_id: string
          name: string
          layout?: string
          default_row_count?: number
          columns?: Record<string, unknown>
          tags_column_width?: number | null
          default_import_role?: string | null
          two_page_split_index?: number | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          name?: string
          layout?: string
          default_row_count?: number
          columns?: Record<string, unknown>
          tags_column_width?: number | null
          default_import_role?: string | null
          two_page_split_index?: number | null
          created_at?: string
          updated_at?: string
        }
      }
      flight_lookup_cache: {
        Row: {
          ident: string
          departure_date: string
          dep_airport: string
          arr_airport: string
          registration: string | null
          aircraft_type: string | null
          actual_out: string | null
          actual_off: string | null
          actual_on: string | null
          actual_in: string | null
          scheduled_out: string | null
          fa_flight_id: string | null
          source: string
          fetched_at: string
          is_final: boolean
        }
        Insert: {
          ident: string
          departure_date: string
          dep_airport: string
          arr_airport: string
          registration?: string | null
          aircraft_type?: string | null
          actual_out?: string | null
          actual_off?: string | null
          actual_on?: string | null
          actual_in?: string | null
          scheduled_out?: string | null
          fa_flight_id?: string | null
          source?: string
          fetched_at?: string
          is_final?: boolean
        }
        Update: {
          ident?: string
          departure_date?: string
          dep_airport?: string
          arr_airport?: string
          registration?: string | null
          aircraft_type?: string | null
          actual_out?: string | null
          actual_off?: string | null
          actual_on?: string | null
          actual_in?: string | null
          scheduled_out?: string | null
          fa_flight_id?: string | null
          source?: string
          fetched_at?: string
          is_final?: boolean
        }
      }
      airline_fleet_tails: {
        Row: {
          airline_icao: string
          fleet_number: string
          registration: string
          aircraft_type: string | null
          first_seen_date: string
          last_seen_date: string
          updated_at: string
        }
        Insert: {
          airline_icao: string
          fleet_number: string
          registration: string
          aircraft_type?: string | null
          first_seen_date: string
          last_seen_date: string
          updated_at?: string
        }
        Update: {
          airline_icao?: string
          fleet_number?: string
          registration?: string
          aircraft_type?: string | null
          first_seen_date?: string
          last_seen_date?: string
          updated_at?: string
        }
      }
      referral_codes: {
        Row: {
          user_id: string
          code: string
          created_at: string
        }
        Insert: {
          user_id: string
          code: string
          created_at?: string
        }
        Update: {
          user_id?: string
          code?: string
          created_at?: string
        }
      }
      referrals: {
        Row: {
          user_id: string
          referred_by: string
          created_at: string
        }
        Insert: {
          user_id: string
          referred_by: string
          created_at?: string
        }
        Update: {
          user_id?: string
          referred_by?: string
          created_at?: string
        }
      }
      digifi_scan_events: {
        Row: {
          id: string
          user_id: string
          scan_session_id: string | null
          spread_id: string | null
          page_side: string | null
          created_at: string
          model: string | null
          prompt_tokens: number | null
          output_tokens: number | null
          total_tokens: number | null
          estimated_cost_usd: string | null
          latency_ms: number | null
          status: 'ok' | 'error' | 'import'
          error_code: string | null
          column_corrections: Json | null
        }
        Insert: {
          id?: string
          user_id: string
          scan_session_id?: string | null
          spread_id?: string | null
          page_side?: string | null
          created_at?: string
          model?: string | null
          prompt_tokens?: number | null
          output_tokens?: number | null
          total_tokens?: number | null
          estimated_cost_usd?: string | null
          latency_ms?: number | null
          status: 'ok' | 'error' | 'import'
          error_code?: string | null
          column_corrections?: Json | null
        }
        Update: {
          id?: string
          user_id?: string
          scan_session_id?: string | null
          spread_id?: string | null
          page_side?: string | null
          created_at?: string
          model?: string | null
          prompt_tokens?: number | null
          output_tokens?: number | null
          total_tokens?: number | null
          estimated_cost_usd?: string | null
          latency_ms?: number | null
          status?: 'ok' | 'error' | 'import'
          error_code?: string | null
          column_corrections?: Json | null
        }
      }
      referral_rewards: {
        Row: {
          id: string
          referrer_user_id: string
          referred_user_id: string
          kind: 'friend_bonus' | 'referrer_bonus'
          credits: number
          created_at: string
        }
        Insert: {
          id?: string
          referrer_user_id: string
          referred_user_id: string
          kind: 'friend_bonus' | 'referrer_bonus'
          credits: number
          created_at?: string
        }
        Update: {
          id?: string
          referrer_user_id?: string
          referred_user_id?: string
          kind?: 'friend_bonus' | 'referrer_bonus'
          credits?: number
          created_at?: string
        }
      }
      import_batches: {
        Row: {
          id: string
          user_id: string
          source_type: string
          file_name: string | null
          file_size: number | null
          imported_at: string
          total_entries: number
          successful_imports: number
          duplicates_skipped: number
          errors: number
          import_metadata: Record<string, any> | null
          validation_results: Record<string, any> | null
        }
        Insert: {
          id?: string
          user_id: string
          source_type: string
          file_name?: string | null
          file_size?: number | null
          imported_at?: string
          total_entries?: number
          successful_imports?: number
          duplicates_skipped?: number
          errors?: number
          import_metadata?: Record<string, any> | null
          validation_results?: Record<string, any> | null
        }
        Update: {
          id?: string
          user_id?: string
          source_type?: string
          file_name?: string | null
          file_size?: number | null
          imported_at?: string
          total_entries?: number
          successful_imports?: number
          duplicates_skipped?: number
          errors?: number
          import_metadata?: Record<string, any> | null
          validation_results?: Record<string, any> | null
        }
      }
      partner_apps: {
        Row: {
          id: string
          name: string
          slug: string
          client_id: string
          client_secret_hash: string
          redirect_uris: string[]
          status: 'active' | 'disabled'
          token_endpoint_auth_method: 'client_secret_basic' | 'none'
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          name: string
          slug: string
          client_id: string
          client_secret_hash: string
          redirect_uris?: string[]
          status?: 'active' | 'disabled'
          token_endpoint_auth_method?: 'client_secret_basic' | 'none'
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          name?: string
          slug?: string
          client_id?: string
          token_endpoint_auth_method?: 'client_secret_basic' | 'none'
          client_secret_hash?: string
          redirect_uris?: string[]
          status?: 'active' | 'disabled'
          created_at?: string
          updated_at?: string
        }
      }
      partner_connections: {
        Row: {
          id: string
          user_id: string
          partner_app_id: string
          scope: string
          granted_at: string
          revoked_at: string | null
          last_used_at: string | null
        }
        Insert: {
          id?: string
          user_id: string
          partner_app_id: string
          scope?: string
          granted_at?: string
          revoked_at?: string | null
          last_used_at?: string | null
        }
        Update: {
          id?: string
          user_id?: string
          partner_app_id?: string
          scope?: string
          granted_at?: string
          revoked_at?: string | null
          last_used_at?: string | null
        }
      }
      partner_authorization_codes: {
        Row: {
          id: string
          connection_id: string
          code_hash: string
          redirect_uri: string
          expires_at: string
          used_at: string | null
          code_challenge: string | null
          resource: string | null
        }
        Insert: {
          id?: string
          connection_id: string
          code_hash: string
          redirect_uri: string
          expires_at: string
          used_at?: string | null
          code_challenge?: string | null
          resource?: string | null
        }
        Update: {
          id?: string
          connection_id?: string
          code_hash?: string
          redirect_uri?: string
          expires_at?: string
          used_at?: string | null
          code_challenge?: string | null
          resource?: string | null
        }
      }
      partner_tokens: {
        Row: {
          id: string
          connection_id: string
          token_type: 'access' | 'refresh'
          token_hash: string
          expires_at: string
          revoked_at: string | null
          replaced_by: string | null
        }
        Insert: {
          id?: string
          connection_id: string
          token_type: 'access' | 'refresh'
          token_hash: string
          expires_at: string
          revoked_at?: string | null
          replaced_by?: string | null
        }
        Update: {
          id?: string
          connection_id?: string
          token_type?: 'access' | 'refresh'
          token_hash?: string
          expires_at?: string
          revoked_at?: string | null
          replaced_by?: string | null
        }
      }
      partner_api_rate_buckets: {
        Row: {
          bucket_key: string
          count: number
          window_starts_at: string
          expires_at: string
        }
        Insert: {
          bucket_key: string
          count?: number
          window_starts_at: string
          expires_at: string
        }
        Update: {
          bucket_key?: string
          count?: number
          window_starts_at?: string
          expires_at?: string
        }
      }
      partner_review_items: {
        Row: {
          id: string
          user_id: string
          partner_app_id: string
          connection_id: string | null
          kind: 'heuristic_duplicate' | 'partner_update'
          external_id: string
          existing_entry_id: string | null
          candidate_entry_ids: string[]
          proposed_payload: Record<string, any>
          status: 'pending' | 'keep_both' | 'keep_mine' | 'use_theirs'
          resolved_at: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          user_id: string
          partner_app_id: string
          connection_id?: string | null
          kind: 'heuristic_duplicate' | 'partner_update'
          external_id: string
          existing_entry_id?: string | null
          candidate_entry_ids?: string[]
          proposed_payload: Record<string, any>
          status?: 'pending' | 'keep_both' | 'keep_mine' | 'use_theirs'
          resolved_at?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          partner_app_id?: string
          connection_id?: string | null
          kind?: 'heuristic_duplicate' | 'partner_update'
          external_id?: string
          existing_entry_id?: string | null
          candidate_entry_ids?: string[]
          proposed_payload?: Record<string, any>
          status?: 'pending' | 'keep_both' | 'keep_mine' | 'use_theirs'
          resolved_at?: string | null
          created_at?: string
          updated_at?: string
        }
      }
    }
    Views: {
      // Views will be added here
    }
    Functions: {
      is_logifi_admin: {
        Args: Record<string, never>
        Returns: boolean
      }
      is_plat_staff: {
        Args: Record<string, never>
        Returns: boolean
      }
      is_logifi_white_glove_admin: {
        Args: Record<string, never>
        Returns: boolean
      }
      service_increment_user_credits: {
        Args: {
          p_user_id: string
          p_delta: number
        }
        Returns: number
      }
      service_apply_credit_delta: {
        Args: {
          p_user_id: string
          p_delta: number
          p_type: string
          p_description?: string | null
          p_spread_id?: string | null
          p_payment_method?: string | null
          p_reference_id?: string | null
        }
        Returns: number
      }
      service_reconcile_credits_from_ledger: {
        Args: {
          p_user_id: string
        }
        Returns: number
      }
      purge_user_data_for_account_deletion: {
        Args: {
          p_user_id: string
        }
        Returns: undefined
      }
      partner_api_rate_hit: {
        Args: {
          p_bucket_key: string
          p_window_seconds: number
          p_limit: number
        }
        Returns: {
          allowed: boolean
          retry_after: number
        }[]
      }
      validate_entry_integrity: {
        Args: {
          entry_uuid: string
        }
        Returns: {
          is_valid: boolean
          current_hash: string
          computed_hash: string
        }[]
      }
      request_instructor_link: {
        Args: {
          p_instructor_email: string
        }
        Returns: string
      }
      set_main_instructor: {
        Args: {
          p_relationship_id: string
        }
        Returns: undefined
      }
      get_roster_member_profile: {
        Args: {
          p_user_id: string
        }
        Returns: {
          id: string
          full_name: string | null
          role: 'STUDENT' | 'INSTRUCTOR' | 'DUAL'
          cfi_number: string | null
          cfi_expiration: string | null
        }[]
      }
      set_signing_pin: {
        Args: {
          p_pin: string
        }
        Returns: undefined
      }
      sign_log_entry: {
        Args: {
          p_entry_id: string
          p_instructor_id: string
          p_pin: string
          p_expected_data_hash?: string | null
        }
        Returns: string
      }
      request_endorsement: {
        Args: {
          p_instructor_id: string
          p_template_code: string
          p_title: string
          p_regulation_refs: string
          p_body_template: string
          p_field_values: Record<string, string>
          p_rendered_body: string
          p_expires_at?: string | null
          p_id?: string | null
          p_created_at?: string | null
        }
        Returns: string
      }
      issue_endorsement: {
        Args: {
          p_student_id: string
          p_template_code: string
          p_title: string
          p_regulation_refs: string
          p_body_template: string
          p_field_values: Record<string, string>
          p_rendered_body: string
          p_expires_at?: string | null
          p_id?: string | null
          p_created_at?: string | null
        }
        Returns: string
      }
      sign_endorsement: {
        Args: {
          p_endorsement_id: string
          p_pin: string
          p_signed_at?: string | null
        }
        Returns: string
      }
      get_student_logbook_summary_for_instructor: {
        Args: {
          p_student_id: string
        }
        Returns: {
          entry_count: number
          total_time: number
          dual_received: number
          pic: number
          last_flight_date: string | null
        }[]
      }
      list_endorsements_for_student_as_instructor: {
        Args: {
          p_student_id: string
        }
        Returns: {
          id: string
          student_id: string
          instructor_id: string | null
          template_code: string
          regulation_refs: string
          title: string
          rendered_body: string
          status: string
          expires_at: string | null
          signed_at: string | null
          signature_hash: string | null
          cfi_number: string | null
          cfi_expiration: string | null
          instructor_full_name: string | null
          is_imported: boolean
          import_source: string | null
          created_at: string
        }[]
      }
      record_imported_endorsement: {
        Args: {
          p_template_code: string
          p_title: string
          p_regulation_refs: string
          p_body_template: string
          p_field_values: Record<string, string>
          p_rendered_body: string
          p_instructor_full_name: string
          p_cfi_number?: string | null
          p_cfi_expiration?: string | null
          p_paper_signed_at?: string | null
          p_expires_at?: string | null
          p_id?: string | null
        }
        Returns: string
      }
      cancel_endorsement: {
        Args: {
          p_endorsement_id: string
        }
        Returns: undefined
      }
      guest_sign_log_entry: {
        Args: {
          p_entry_id: string
          p_guest_name: string
          p_guest_certificate_number: string
          p_guest_certificate_expiration: string
          p_drawn_signature_url: string
          p_expected_data_hash?: string | null
        }
        Returns: string
      }
      guest_sign_log_entry_for_session: {
        Args: {
          p_session_token: string
          p_guest_name: string
          p_guest_certificate_number: string
          p_guest_certificate_expiration: string
          p_drawn_signature_url: string
          p_expected_data_hash?: string | null
        }
        Returns: string
      }
      list_pending_signatures_for_instructor: {
        Args: Record<string, never>
        Returns: {
          log_entry_id: string
          student_id: string
          student_name: string | null
          date: string
          departure: string
          destination: string
          registration: string
          aircraft_make_model: string
          dual_received: number
          total_time: number
          updated_at: string
          amends_entry_id: string | null
        }[]
      }
      get_pending_signature_entry: {
        Args: {
          p_entry_id: string
        }
        Returns: Record<string, unknown>
      }
      restore_log_entry_revision: {
        Args: {
          p_entry_id: string
          p_version: number
        }
        Returns: undefined
      }
      start_plat_work: {
        Args: {
          p_request_id: string
        }
        Returns: {
          ok: boolean
          code?: string
          alreadyStarted?: boolean
          maxOpenJobs?: number
        }
      }
      publish_plat_page: {
        Args: {
          p_page_id: string
          p_batch_id: string
          p_entries: unknown
        }
        Returns: {
          ok: boolean
          alreadyImported: boolean
          importedEntries: number
        }
      }
    }
  }
}

