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
      ai_chat_messages: {
        Row: {
          created_at: string
          id: string
          parts: NonNullable<Json>
          role: string
          thread_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          parts?: NonNullable<Json>
          role: string
          thread_id: string
        }
        Update: {
          created_at?: string
          id?: string
          parts?: NonNullable<Json>
          role?: string
          thread_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_chat_messages_thread_id_fkey"
            columns: ["thread_id"]
            isOneToOne: false
            referencedRelation: "ai_chat_threads"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_chat_threads: {
        Row: {
          created_at: string
          id: string
          title: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          title?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      amc_contracts: {
        Row: {
          asset_id: string | null
          attachments: Json | null
          auto_renew: boolean | null
          contract_number: string
          contract_type: string | null
          cost: number | null
          coverage_level: string | null
          created_at: string
          created_by: string | null
          currency: string | null
          end_date: string | null
          id: string
          renewal_reminder_days: number | null
          start_date: string | null
          status: string
          terms: string | null
          title: string
          updated_at: string
          vendor_id: string | null
        }
        ComputedFields: never
        Insert: {
          asset_id?: string | null
          attachments?: Json | null
          auto_renew?: boolean | null
          contract_number: string
          contract_type?: string | null
          cost?: number | null
          coverage_level?: string | null
          created_at?: string
          created_by?: string | null
          currency?: string | null
          end_date?: string | null
          id?: string
          renewal_reminder_days?: number | null
          start_date?: string | null
          status?: string
          terms?: string | null
          title: string
          updated_at?: string
          vendor_id?: string | null
        }
        Update: {
          asset_id?: string | null
          attachments?: Json | null
          auto_renew?: boolean | null
          contract_number?: string
          contract_type?: string | null
          cost?: number | null
          coverage_level?: string | null
          created_at?: string
          created_by?: string | null
          currency?: string | null
          end_date?: string | null
          id?: string
          renewal_reminder_days?: number | null
          start_date?: string | null
          status?: string
          terms?: string | null
          title?: string
          updated_at?: string
          vendor_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "amc_contracts_asset_id_fkey"
            columns: ["asset_id"]
            isOneToOne: false
            referencedRelation: "assets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "amc_contracts_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      app_settings: {
        Row: {
          description: string | null
          key: string
          updated_at: string
          updated_by: string | null
          value: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          description?: string | null
          key: string
          updated_at?: string
          updated_by?: string | null
          value: NonNullable<Json>
        }
        Update: {
          description?: string | null
          key?: string
          updated_at?: string
          updated_by?: string | null
          value?: NonNullable<Json>
        }
        Relationships: []
      }
      approval_delegations: {
        Row: {
          created_at: string
          delegate_id: string
          ends_at: string
          id: string
          is_active: boolean
          reason: string | null
          starts_at: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          delegate_id: string
          ends_at: string
          id?: string
          is_active?: boolean
          reason?: string | null
          starts_at: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          delegate_id?: string
          ends_at?: string
          id?: string
          is_active?: boolean
          reason?: string | null
          starts_at?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      approval_policies: {
        Row: {
          auto_approve: boolean
          category: string | null
          created_at: string
          created_by: string | null
          department: string | null
          description: string | null
          entity_type: string
          id: string
          is_active: boolean
          is_emergency: boolean | null
          max_amount: number | null
          min_amount: number | null
          mode: string
          name: string
          priority: string | null
          priority_order: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          auto_approve?: boolean
          category?: string | null
          created_at?: string
          created_by?: string | null
          department?: string | null
          description?: string | null
          entity_type: string
          id?: string
          is_active?: boolean
          is_emergency?: boolean | null
          max_amount?: number | null
          min_amount?: number | null
          mode?: string
          name: string
          priority?: string | null
          priority_order?: number
          updated_at?: string
        }
        Update: {
          auto_approve?: boolean
          category?: string | null
          created_at?: string
          created_by?: string | null
          department?: string | null
          description?: string | null
          entity_type?: string
          id?: string
          is_active?: boolean
          is_emergency?: boolean | null
          max_amount?: number | null
          min_amount?: number | null
          mode?: string
          name?: string
          priority?: string | null
          priority_order?: number
          updated_at?: string
        }
        Relationships: []
      }
      approval_policy_steps: {
        Row: {
          approver_role: string | null
          approver_user_id: string | null
          created_at: string
          escalate_after_hours: number | null
          escalate_to_role: string | null
          id: string
          name: string | null
          policy_id: string
          sla_hours: number
          step_order: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          approver_role?: string | null
          approver_user_id?: string | null
          created_at?: string
          escalate_after_hours?: number | null
          escalate_to_role?: string | null
          id?: string
          name?: string | null
          policy_id: string
          sla_hours?: number
          step_order: number
          updated_at?: string
        }
        Update: {
          approver_role?: string | null
          approver_user_id?: string | null
          created_at?: string
          escalate_after_hours?: number | null
          escalate_to_role?: string | null
          id?: string
          name?: string | null
          policy_id?: string
          sla_hours?: number
          step_order?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "approval_policy_steps_policy_id_fkey"
            columns: ["policy_id"]
            isOneToOne: false
            referencedRelation: "approval_policies"
            referencedColumns: ["id"]
          },
        ]
      }
      approval_reminders_log: {
        Row: {
          approval_id: string
          channel: string | null
          created_at: string
          id: string
          kind: string
          notes: string | null
          sent_to: string | null
        }
        ComputedFields: never
        Insert: {
          approval_id: string
          channel?: string | null
          created_at?: string
          id?: string
          kind: string
          notes?: string | null
          sent_to?: string | null
        }
        Update: {
          approval_id?: string
          channel?: string | null
          created_at?: string
          id?: string
          kind?: string
          notes?: string | null
          sent_to?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "approval_reminders_log_approval_id_fkey"
            columns: ["approval_id"]
            isOneToOne: false
            referencedRelation: "approvals"
            referencedColumns: ["id"]
          },
        ]
      }
      approvals: {
        Row: {
          approver_id: string | null
          approver_role: string | null
          created_at: string
          decided_at: string | null
          decision_notes: string | null
          delegated_from: string | null
          entity_id: string
          entity_reference: string | null
          entity_type: string
          escalated_at: string | null
          escalated_to: string | null
          id: string
          is_parallel: boolean
          last_reminder_at: string | null
          policy_id: string | null
          policy_step_id: string | null
          requested_at: string
          signature_hash: string | null
          signature_ip: string | null
          signature_name: string | null
          signed_at: string | null
          sla_due_at: string | null
          sla_hours: number | null
          status: string
          step_order: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          approver_id?: string | null
          approver_role?: string | null
          created_at?: string
          decided_at?: string | null
          decision_notes?: string | null
          delegated_from?: string | null
          entity_id: string
          entity_reference?: string | null
          entity_type: string
          escalated_at?: string | null
          escalated_to?: string | null
          id?: string
          is_parallel?: boolean
          last_reminder_at?: string | null
          policy_id?: string | null
          policy_step_id?: string | null
          requested_at?: string
          signature_hash?: string | null
          signature_ip?: string | null
          signature_name?: string | null
          signed_at?: string | null
          sla_due_at?: string | null
          sla_hours?: number | null
          status?: string
          step_order?: number
          updated_at?: string
        }
        Update: {
          approver_id?: string | null
          approver_role?: string | null
          created_at?: string
          decided_at?: string | null
          decision_notes?: string | null
          delegated_from?: string | null
          entity_id?: string
          entity_reference?: string | null
          entity_type?: string
          escalated_at?: string | null
          escalated_to?: string | null
          id?: string
          is_parallel?: boolean
          last_reminder_at?: string | null
          policy_id?: string | null
          policy_step_id?: string | null
          requested_at?: string
          signature_hash?: string | null
          signature_ip?: string | null
          signature_name?: string | null
          signed_at?: string | null
          sla_due_at?: string | null
          sla_hours?: number | null
          status?: string
          step_order?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "approvals_policy_id_fkey"
            columns: ["policy_id"]
            isOneToOne: false
            referencedRelation: "approval_policies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "approvals_policy_step_id_fkey"
            columns: ["policy_step_id"]
            isOneToOne: false
            referencedRelation: "approval_policy_steps"
            referencedColumns: ["id"]
          },
        ]
      }
      asset_types: {
        Row: {
          asset_type: string
          created_at: string | null
          examples: string | null
          id: string
          lifecycle: string | null
          owner_department: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          asset_type: string
          created_at?: string | null
          examples?: string | null
          id?: string
          lifecycle?: string | null
          owner_department?: string | null
          updated_at?: string | null
        }
        Update: {
          asset_type?: string
          created_at?: string | null
          examples?: string | null
          id?: string
          lifecycle?: string | null
          owner_department?: string | null
          updated_at?: string | null
        }
        Relationships: []
      }
      asset_write_off: {
        Row: {
          approved_by: string | null
          asset_id: string
          created_at: string | null
          id: string
          reason: Database["public"]["Enums"]["write_off_reason"] | null
          updated_at: string | null
          write_off_date: string
        }
        ComputedFields: never
        Insert: {
          approved_by?: string | null
          asset_id: string
          created_at?: string | null
          id?: string
          reason?: Database["public"]["Enums"]["write_off_reason"] | null
          updated_at?: string | null
          write_off_date: string
        }
        Update: {
          approved_by?: string | null
          asset_id?: string
          created_at?: string | null
          id?: string
          reason?: Database["public"]["Enums"]["write_off_reason"] | null
          updated_at?: string | null
          write_off_date?: string
        }
        Relationships: [
          {
            foreignKeyName: "asset_write_off_asset_id_fkey"
            columns: ["asset_id"]
            isOneToOne: false
            referencedRelation: "assets"
            referencedColumns: ["id"]
          },
        ]
      }
      assets: {
        Row: {
          apple_coverage_notes: string | null
          apple_coverage_screenshot_url: string | null
          apple_coverage_source: string | null
          apple_coverage_verified: boolean
          apple_coverage_verified_at: string | null
          apple_coverage_verified_by: string | null
          asset_type_id: string | null
          barcode_value: string | null
          created_at: string | null
          created_by: string | null
          hostname: string | null
          id: string
          invoice_id: string
          mac_address: string | null
          make: string | null
          model: string | null
          qr_value: string | null
          serial_number: string | null
          service_tag_coverage: string | null
          status: string | null
          support_level: string | null
          updated_at: string | null
          warranty_end: string | null
          warranty_error_message: string | null
          warranty_lookup_status: string | null
          warranty_start: string | null
          warranty_status: string | null
        }
        ComputedFields: never
        Insert: {
          apple_coverage_notes?: string | null
          apple_coverage_screenshot_url?: string | null
          apple_coverage_source?: string | null
          apple_coverage_verified?: boolean
          apple_coverage_verified_at?: string | null
          apple_coverage_verified_by?: string | null
          asset_type_id?: string | null
          barcode_value?: string | null
          created_at?: string | null
          created_by?: string | null
          hostname?: string | null
          id?: string
          invoice_id: string
          mac_address?: string | null
          make?: string | null
          model?: string | null
          qr_value?: string | null
          serial_number?: string | null
          service_tag_coverage?: string | null
          status?: string | null
          support_level?: string | null
          updated_at?: string | null
          warranty_end?: string | null
          warranty_error_message?: string | null
          warranty_lookup_status?: string | null
          warranty_start?: string | null
          warranty_status?: string | null
        }
        Update: {
          apple_coverage_notes?: string | null
          apple_coverage_screenshot_url?: string | null
          apple_coverage_source?: string | null
          apple_coverage_verified?: boolean
          apple_coverage_verified_at?: string | null
          apple_coverage_verified_by?: string | null
          asset_type_id?: string | null
          barcode_value?: string | null
          created_at?: string | null
          created_by?: string | null
          hostname?: string | null
          id?: string
          invoice_id?: string
          mac_address?: string | null
          make?: string | null
          model?: string | null
          qr_value?: string | null
          serial_number?: string | null
          service_tag_coverage?: string | null
          status?: string | null
          support_level?: string | null
          updated_at?: string | null
          warranty_end?: string | null
          warranty_error_message?: string | null
          warranty_lookup_status?: string | null
          warranty_start?: string | null
          warranty_status?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "assets_asset_type_id_fkey"
            columns: ["asset_type_id"]
            isOneToOne: false
            referencedRelation: "asset_types"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assets_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
        ]
      }
      audit_logs: {
        Row: {
          action: string
          created_at: string | null
          id: string
          ip_address: unknown
          new_data: Json | null
          old_data: Json | null
          record_id: string | null
          table_name: string | null
          user_agent: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          created_at?: string | null
          id?: string
          ip_address?: unknown
          new_data?: Json | null
          old_data?: Json | null
          record_id?: string | null
          table_name?: string | null
          user_agent?: string | null
          user_id?: string | null
        }
        Update: {
          action?: string
          created_at?: string | null
          id?: string
          ip_address?: unknown
          new_data?: Json | null
          old_data?: Json | null
          record_id?: string | null
          table_name?: string | null
          user_agent?: string | null
          user_id?: string | null
        }
        Relationships: []
      }
      budget_allocations: {
        Row: {
          allocated_amount: number
          budget_id: string
          created_at: string
          id: string
          period_month: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          allocated_amount?: number
          budget_id: string
          created_at?: string
          id?: string
          period_month: number
          updated_at?: string
        }
        Update: {
          allocated_amount?: number
          budget_id?: string
          created_at?: string
          id?: string
          period_month?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "budget_allocations_budget_id_fkey"
            columns: ["budget_id"]
            isOneToOne: false
            referencedRelation: "budgets"
            referencedColumns: ["id"]
          },
        ]
      }
      budget_audit_log: {
        Row: {
          action: string
          actor_id: string | null
          amount: number | null
          budget_id: string | null
          created_at: string
          id: string
          new_data: Json | null
          notes: string | null
          old_data: Json | null
          transfer_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          amount?: number | null
          budget_id?: string | null
          created_at?: string
          id?: string
          new_data?: Json | null
          notes?: string | null
          old_data?: Json | null
          transfer_id?: string | null
        }
        Update: {
          action?: string
          actor_id?: string | null
          amount?: number | null
          budget_id?: string | null
          created_at?: string
          id?: string
          new_data?: Json | null
          notes?: string | null
          old_data?: Json | null
          transfer_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "budget_audit_log_budget_id_fkey"
            columns: ["budget_id"]
            isOneToOne: false
            referencedRelation: "budgets"
            referencedColumns: ["id"]
          },
        ]
      }
      budget_report_schedules: {
        Row: {
          created_at: string
          created_by: string | null
          export_format: string
          filters: NonNullable<Json>
          frequency: string
          id: string
          is_active: boolean
          last_run_at: string | null
          last_status: string | null
          name: string
          recipients: string[]
          report_type: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          export_format?: string
          filters?: NonNullable<Json>
          frequency?: string
          id?: string
          is_active?: boolean
          last_run_at?: string | null
          last_status?: string | null
          name: string
          recipients?: string[]
          report_type?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          export_format?: string
          filters?: NonNullable<Json>
          frequency?: string
          id?: string
          is_active?: boolean
          last_run_at?: string | null
          last_status?: string | null
          name?: string
          recipients?: string[]
          report_type?: string
          updated_at?: string
        }
        Relationships: []
      }
      budget_spend_entries: {
        Row: {
          amount: number
          budget_id: string
          created_at: string
          created_by: string | null
          description: string | null
          entity_id: string | null
          entity_type: string | null
          entry_type: string
          id: string
          reference: string | null
          spend_date: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount?: number
          budget_id: string
          created_at?: string
          created_by?: string | null
          description?: string | null
          entity_id?: string | null
          entity_type?: string | null
          entry_type?: string
          id?: string
          reference?: string | null
          spend_date?: string
          updated_at?: string
        }
        Update: {
          amount?: number
          budget_id?: string
          created_at?: string
          created_by?: string | null
          description?: string | null
          entity_id?: string | null
          entity_type?: string | null
          entry_type?: string
          id?: string
          reference?: string | null
          spend_date?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "budget_spend_entries_budget_id_fkey"
            columns: ["budget_id"]
            isOneToOne: false
            referencedRelation: "budgets"
            referencedColumns: ["id"]
          },
        ]
      }
      budget_transfers: {
        Row: {
          amount: number
          created_at: string
          created_by: string | null
          decided_at: string | null
          decided_by: string | null
          decision_notes: string | null
          from_balance_after: number | null
          from_balance_before: number | null
          from_budget_id: string
          id: string
          reason: string | null
          requested_at: string | null
          requested_by: string | null
          status: string
          to_balance_after: number | null
          to_balance_before: number | null
          to_budget_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount?: number
          created_at?: string
          created_by?: string | null
          decided_at?: string | null
          decided_by?: string | null
          decision_notes?: string | null
          from_balance_after?: number | null
          from_balance_before?: number | null
          from_budget_id: string
          id?: string
          reason?: string | null
          requested_at?: string | null
          requested_by?: string | null
          status?: string
          to_balance_after?: number | null
          to_balance_before?: number | null
          to_budget_id: string
          updated_at?: string
        }
        Update: {
          amount?: number
          created_at?: string
          created_by?: string | null
          decided_at?: string | null
          decided_by?: string | null
          decision_notes?: string | null
          from_balance_after?: number | null
          from_balance_before?: number | null
          from_budget_id?: string
          id?: string
          reason?: string | null
          requested_at?: string | null
          requested_by?: string | null
          status?: string
          to_balance_after?: number | null
          to_balance_before?: number | null
          to_budget_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "budget_transfers_from_budget_id_fkey"
            columns: ["from_budget_id"]
            isOneToOne: false
            referencedRelation: "budgets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "budget_transfers_to_budget_id_fkey"
            columns: ["to_budget_id"]
            isOneToOne: false
            referencedRelation: "budgets"
            referencedColumns: ["id"]
          },
        ]
      }
      budgets: {
        Row: {
          alert_threshold_pct: number
          approved_at: string | null
          approved_by: string | null
          block_overspend: boolean
          budget_name: string
          budget_type: string
          cost_center: string | null
          created_at: string
          created_by: string | null
          currency: string
          department: string | null
          expense_class: string
          fiscal_year: number
          id: string
          notes: string | null
          period_end: string | null
          period_start: string | null
          project_code: string | null
          rejection_reason: string | null
          status: string
          total_amount: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          alert_threshold_pct?: number
          approved_at?: string | null
          approved_by?: string | null
          block_overspend?: boolean
          budget_name: string
          budget_type?: string
          cost_center?: string | null
          created_at?: string
          created_by?: string | null
          currency?: string
          department?: string | null
          expense_class?: string
          fiscal_year: number
          id?: string
          notes?: string | null
          period_end?: string | null
          period_start?: string | null
          project_code?: string | null
          rejection_reason?: string | null
          status?: string
          total_amount?: number
          updated_at?: string
        }
        Update: {
          alert_threshold_pct?: number
          approved_at?: string | null
          approved_by?: string | null
          block_overspend?: boolean
          budget_name?: string
          budget_type?: string
          cost_center?: string | null
          created_at?: string
          created_by?: string | null
          currency?: string
          department?: string | null
          expense_class?: string
          fiscal_year?: number
          id?: string
          notes?: string | null
          period_end?: string | null
          period_start?: string | null
          project_code?: string | null
          rejection_reason?: string | null
          status?: string
          total_amount?: number
          updated_at?: string
        }
        Relationships: []
      }
      contract_versions: {
        Row: {
          change_summary: string | null
          contract_id: string
          created_at: string
          created_by: string | null
          id: string
          snapshot: NonNullable<Json>
          version: number
        }
        ComputedFields: never
        Insert: {
          change_summary?: string | null
          contract_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          snapshot?: NonNullable<Json>
          version: number
        }
        Update: {
          change_summary?: string | null
          contract_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          snapshot?: NonNullable<Json>
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "contract_versions_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contracts"
            referencedColumns: ["id"]
          },
        ]
      }
      contracts: {
        Row: {
          amc_contract_id: string | null
          approval_status: string
          approved_at: string | null
          approved_by: string | null
          asset_id: string | null
          auto_renew: boolean
          confidentiality_period_months: number | null
          contract_number: string
          contract_type: string
          contract_value: number | null
          created_at: string
          created_by: string | null
          currency: string | null
          description: string | null
          document_path: string | null
          end_date: string | null
          governing_law: string | null
          id: string
          nda_signed: boolean
          notes: string | null
          payment_terms: string | null
          rejection_reason: string | null
          renewal_notice_days: number
          renewal_status: string
          renewed_from_id: string | null
          renewed_to_id: string | null
          signature_data: string | null
          signed_at: string | null
          signed_by_name: string | null
          signed_by_title: string | null
          sla_penalty_terms: string | null
          sla_resolution_hours: number | null
          sla_response_hours: number | null
          sla_uptime_target: number | null
          start_date: string | null
          status: string
          title: string
          updated_at: string
          vendor_id: string | null
          vendor_signatory_name: string | null
          vendor_signature_data: string | null
          vendor_signed_at: string | null
          version: number
          warranty_end_date: string | null
        }
        ComputedFields: never
        Insert: {
          amc_contract_id?: string | null
          approval_status?: string
          approved_at?: string | null
          approved_by?: string | null
          asset_id?: string | null
          auto_renew?: boolean
          confidentiality_period_months?: number | null
          contract_number?: string
          contract_type?: string
          contract_value?: number | null
          created_at?: string
          created_by?: string | null
          currency?: string | null
          description?: string | null
          document_path?: string | null
          end_date?: string | null
          governing_law?: string | null
          id?: string
          nda_signed?: boolean
          notes?: string | null
          payment_terms?: string | null
          rejection_reason?: string | null
          renewal_notice_days?: number
          renewal_status?: string
          renewed_from_id?: string | null
          renewed_to_id?: string | null
          signature_data?: string | null
          signed_at?: string | null
          signed_by_name?: string | null
          signed_by_title?: string | null
          sla_penalty_terms?: string | null
          sla_resolution_hours?: number | null
          sla_response_hours?: number | null
          sla_uptime_target?: number | null
          start_date?: string | null
          status?: string
          title: string
          updated_at?: string
          vendor_id?: string | null
          vendor_signatory_name?: string | null
          vendor_signature_data?: string | null
          vendor_signed_at?: string | null
          version?: number
          warranty_end_date?: string | null
        }
        Update: {
          amc_contract_id?: string | null
          approval_status?: string
          approved_at?: string | null
          approved_by?: string | null
          asset_id?: string | null
          auto_renew?: boolean
          confidentiality_period_months?: number | null
          contract_number?: string
          contract_type?: string
          contract_value?: number | null
          created_at?: string
          created_by?: string | null
          currency?: string | null
          description?: string | null
          document_path?: string | null
          end_date?: string | null
          governing_law?: string | null
          id?: string
          nda_signed?: boolean
          notes?: string | null
          payment_terms?: string | null
          rejection_reason?: string | null
          renewal_notice_days?: number
          renewal_status?: string
          renewed_from_id?: string | null
          renewed_to_id?: string | null
          signature_data?: string | null
          signed_at?: string | null
          signed_by_name?: string | null
          signed_by_title?: string | null
          sla_penalty_terms?: string | null
          sla_resolution_hours?: number | null
          sla_response_hours?: number | null
          sla_uptime_target?: number | null
          start_date?: string | null
          status?: string
          title?: string
          updated_at?: string
          vendor_id?: string | null
          vendor_signatory_name?: string | null
          vendor_signature_data?: string | null
          vendor_signed_at?: string | null
          version?: number
          warranty_end_date?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "contracts_amc_contract_id_fkey"
            columns: ["amc_contract_id"]
            isOneToOne: false
            referencedRelation: "amc_contracts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contracts_asset_id_fkey"
            columns: ["asset_id"]
            isOneToOne: false
            referencedRelation: "assets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contracts_renewed_from_id_fkey"
            columns: ["renewed_from_id"]
            isOneToOne: false
            referencedRelation: "contracts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contracts_renewed_to_id_fkey"
            columns: ["renewed_to_id"]
            isOneToOne: false
            referencedRelation: "contracts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contracts_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      credit_debit_notes: {
        Row: {
          attachment_url: string | null
          created_at: string
          created_by: string | null
          currency: string
          id: string
          invoice_id: string | null
          note_date: string
          note_number: string
          note_type: string
          notes: string | null
          reason: string | null
          status: string
          tax_amount: number
          taxable_amount: number
          total_amount: number
          updated_at: string
          vendor_id: string | null
        }
        ComputedFields: never
        Insert: {
          attachment_url?: string | null
          created_at?: string
          created_by?: string | null
          currency?: string
          id?: string
          invoice_id?: string | null
          note_date?: string
          note_number: string
          note_type: string
          notes?: string | null
          reason?: string | null
          status?: string
          tax_amount?: number
          taxable_amount?: number
          total_amount?: number
          updated_at?: string
          vendor_id?: string | null
        }
        Update: {
          attachment_url?: string | null
          created_at?: string
          created_by?: string | null
          currency?: string
          id?: string
          invoice_id?: string | null
          note_date?: string
          note_number?: string
          note_type?: string
          notes?: string | null
          reason?: string | null
          status?: string
          tax_amount?: number
          taxable_amount?: number
          total_amount?: number
          updated_at?: string
          vendor_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "credit_debit_notes_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "credit_debit_notes_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      cycle_count_items: {
        Row: {
          count_id: string
          counted_qty: number | null
          created_at: string
          created_by: string | null
          id: string
          item_description: string | null
          item_id: string | null
          notes: string | null
          sku: string | null
          status: string
          stock_id: string | null
          system_qty: number
          unit_cost: number | null
          updated_at: string
          variance: number | null
          warehouse_id: string | null
        }
        ComputedFields: never
        Insert: {
          count_id: string
          counted_qty?: number | null
          created_at?: string
          created_by?: string | null
          id?: string
          item_description?: string | null
          item_id?: string | null
          notes?: string | null
          sku?: string | null
          status?: string
          stock_id?: string | null
          system_qty?: number
          unit_cost?: number | null
          updated_at?: string
          variance?: never
          warehouse_id?: string | null
        }
        Update: {
          count_id?: string
          counted_qty?: number | null
          created_at?: string
          created_by?: string | null
          id?: string
          item_description?: string | null
          item_id?: string | null
          notes?: string | null
          sku?: string | null
          status?: string
          stock_id?: string | null
          system_qty?: number
          unit_cost?: number | null
          updated_at?: string
          variance?: never
          warehouse_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "cycle_count_items_count_id_fkey"
            columns: ["count_id"]
            isOneToOne: false
            referencedRelation: "cycle_counts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cycle_count_items_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "inventory_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cycle_count_items_stock_id_fkey"
            columns: ["stock_id"]
            isOneToOne: false
            referencedRelation: "inventory_stock"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cycle_count_items_warehouse_id_fkey"
            columns: ["warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["id"]
          },
        ]
      }
      cycle_counts: {
        Row: {
          approval_notes: string | null
          count_date: string
          count_number: string
          counted_by: string | null
          created_at: string
          created_by: string | null
          id: string
          notes: string | null
          posted_at: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          status: string
          total_items: number | null
          total_variance: number | null
          updated_at: string
          warehouse_id: string | null
        }
        ComputedFields: never
        Insert: {
          approval_notes?: string | null
          count_date?: string
          count_number: string
          counted_by?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          notes?: string | null
          posted_at?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          total_items?: number | null
          total_variance?: number | null
          updated_at?: string
          warehouse_id?: string | null
        }
        Update: {
          approval_notes?: string | null
          count_date?: string
          count_number?: string
          counted_by?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          notes?: string | null
          posted_at?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          total_items?: number | null
          total_variance?: number | null
          updated_at?: string
          warehouse_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "cycle_counts_warehouse_id_fkey"
            columns: ["warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["id"]
          },
        ]
      }
      deleted_items: {
        Row: {
          deleted_at: string
          deleted_by: string | null
          id: string
          record_data: NonNullable<Json>
          record_id: string
          table_name: string
        }
        ComputedFields: never
        Insert: {
          deleted_at?: string
          deleted_by?: string | null
          id?: string
          record_data: NonNullable<Json>
          record_id: string
          table_name: string
        }
        Update: {
          deleted_at?: string
          deleted_by?: string | null
          id?: string
          record_data?: NonNullable<Json>
          record_id?: string
          table_name?: string
        }
        Relationships: []
      }
      employee_assets: {
        Row: {
          asset_id: string | null
          created_at: string | null
          created_by: string | null
          department: string | null
          designation: string | null
          doj: string | null
          emp_id: string
          emp_name: string
          id: string
          remarks: string | null
          serial_number: string | null
          ticket_no: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          asset_id?: string | null
          created_at?: string | null
          created_by?: string | null
          department?: string | null
          designation?: string | null
          doj?: string | null
          emp_id: string
          emp_name: string
          id?: string
          remarks?: string | null
          serial_number?: string | null
          ticket_no?: string | null
          updated_at?: string | null
        }
        Update: {
          asset_id?: string | null
          created_at?: string | null
          created_by?: string | null
          department?: string | null
          designation?: string | null
          doj?: string | null
          emp_id?: string
          emp_name?: string
          id?: string
          remarks?: string | null
          serial_number?: string | null
          ticket_no?: string | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "employee_assets_asset_id_fkey"
            columns: ["asset_id"]
            isOneToOne: false
            referencedRelation: "assets"
            referencedColumns: ["id"]
          },
        ]
      }
      grn: {
        Row: {
          attachments: NonNullable<Json>
          created_at: string | null
          created_by: string | null
          delivery_challan: string | null
          discount: number
          freight: number
          grand_total: number
          grn_number: string
          id: string
          inspection_accessories_ok: boolean | null
          inspection_config_ok: boolean | null
          inspection_cosmetic_ok: boolean | null
          inspection_date: string | null
          inspection_packaging_ok: boolean | null
          inspection_physical_ok: boolean | null
          inspection_remarks: string | null
          inspection_result: string | null
          inspection_serial_ok: boolean | null
          inspection_working_ok: boolean | null
          inspector_name: string | null
          invoice_id: string | null
          po_id: string
          received_date: string
          remarks: string | null
          status: string
          subtotal: number
          tax_total: number
          updated_at: string | null
          warehouse: string | null
        }
        ComputedFields: never
        Insert: {
          attachments?: NonNullable<Json>
          created_at?: string | null
          created_by?: string | null
          delivery_challan?: string | null
          discount?: number
          freight?: number
          grand_total?: number
          grn_number: string
          id?: string
          inspection_accessories_ok?: boolean | null
          inspection_config_ok?: boolean | null
          inspection_cosmetic_ok?: boolean | null
          inspection_date?: string | null
          inspection_packaging_ok?: boolean | null
          inspection_physical_ok?: boolean | null
          inspection_remarks?: string | null
          inspection_result?: string | null
          inspection_serial_ok?: boolean | null
          inspection_working_ok?: boolean | null
          inspector_name?: string | null
          invoice_id?: string | null
          po_id: string
          received_date: string
          remarks?: string | null
          status?: string
          subtotal?: number
          tax_total?: number
          updated_at?: string | null
          warehouse?: string | null
        }
        Update: {
          attachments?: NonNullable<Json>
          created_at?: string | null
          created_by?: string | null
          delivery_challan?: string | null
          discount?: number
          freight?: number
          grand_total?: number
          grn_number?: string
          id?: string
          inspection_accessories_ok?: boolean | null
          inspection_config_ok?: boolean | null
          inspection_cosmetic_ok?: boolean | null
          inspection_date?: string | null
          inspection_packaging_ok?: boolean | null
          inspection_physical_ok?: boolean | null
          inspection_remarks?: string | null
          inspection_result?: string | null
          inspection_serial_ok?: boolean | null
          inspection_working_ok?: boolean | null
          inspector_name?: string | null
          invoice_id?: string | null
          po_id?: string
          received_date?: string
          remarks?: string | null
          status?: string
          subtotal?: number
          tax_total?: number
          updated_at?: string | null
          warehouse?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "grn_invoice_fk"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "grn_po_id_fkey"
            columns: ["po_id"]
            isOneToOne: false
            referencedRelation: "purchase_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "grn_po_id_fkey"
            columns: ["po_id"]
            isOneToOne: false
            referencedRelation: "three_way_match"
            referencedColumns: ["po_id"]
          },
        ]
      }
      grn_line_items: {
        Row: {
          accepted_qty: number
          asset_tag: string | null
          batch_number: string | null
          condition: string | null
          created_at: string
          created_by: string | null
          description: string | null
          expiry_date: string | null
          grn_id: string
          id: string
          item_code: string | null
          location: string | null
          manufacture_date: string | null
          ordered_qty: number
          po_line_item_id: string | null
          received_qty: number
          rejected_qty: number
          remarks: string | null
          serial_number: string | null
          tax_pct: number
          unit_price: number
          updated_at: string
          warranty_end: string | null
          warranty_start: string | null
        }
        ComputedFields: never
        Insert: {
          accepted_qty?: number
          asset_tag?: string | null
          batch_number?: string | null
          condition?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          expiry_date?: string | null
          grn_id: string
          id?: string
          item_code?: string | null
          location?: string | null
          manufacture_date?: string | null
          ordered_qty?: number
          po_line_item_id?: string | null
          received_qty?: number
          rejected_qty?: number
          remarks?: string | null
          serial_number?: string | null
          tax_pct?: number
          unit_price?: number
          updated_at?: string
          warranty_end?: string | null
          warranty_start?: string | null
        }
        Update: {
          accepted_qty?: number
          asset_tag?: string | null
          batch_number?: string | null
          condition?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          expiry_date?: string | null
          grn_id?: string
          id?: string
          item_code?: string | null
          location?: string | null
          manufacture_date?: string | null
          ordered_qty?: number
          po_line_item_id?: string | null
          received_qty?: number
          rejected_qty?: number
          remarks?: string | null
          serial_number?: string | null
          tax_pct?: number
          unit_price?: number
          updated_at?: string
          warranty_end?: string | null
          warranty_start?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "grn_line_items_grn_id_fkey"
            columns: ["grn_id"]
            isOneToOne: false
            referencedRelation: "grn"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "grn_line_items_po_line_item_id_fkey"
            columns: ["po_line_item_id"]
            isOneToOne: false
            referencedRelation: "po_line_items"
            referencedColumns: ["id"]
          },
        ]
      }
      help_articles: {
        Row: {
          category: string | null
          content: string
          created_at: string
          created_by: string | null
          id: string
          is_published: boolean
          keywords: string | null
          slug: string | null
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          category?: string | null
          content: string
          created_at?: string
          created_by?: string | null
          id?: string
          is_published?: boolean
          keywords?: string | null
          slug?: string | null
          title: string
          updated_at?: string
        }
        Update: {
          category?: string | null
          content?: string
          created_at?: string
          created_by?: string | null
          id?: string
          is_published?: boolean
          keywords?: string | null
          slug?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      inventory_items: {
        Row: {
          asset_tag_prefix: string | null
          barcode_value: string | null
          category: string | null
          created_at: string
          created_by: string | null
          id: string
          is_active: boolean
          max_stock: number | null
          min_stock: number | null
          name: string
          qr_value: string | null
          reorder_level: number | null
          sku: string
          unit_cost: number | null
          uom: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          asset_tag_prefix?: string | null
          barcode_value?: string | null
          category?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          is_active?: boolean
          max_stock?: number | null
          min_stock?: number | null
          name: string
          qr_value?: string | null
          reorder_level?: number | null
          sku: string
          unit_cost?: number | null
          uom?: string | null
          updated_at?: string
        }
        Update: {
          asset_tag_prefix?: string | null
          barcode_value?: string | null
          category?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          is_active?: boolean
          max_stock?: number | null
          min_stock?: number | null
          name?: string
          qr_value?: string | null
          reorder_level?: number | null
          sku?: string
          unit_cost?: number | null
          uom?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      inventory_reservations: {
        Row: {
          created_at: string
          created_by: string | null
          expires_at: string | null
          id: string
          item_description: string | null
          item_id: string | null
          location_id: string | null
          quantity: number
          reason: string | null
          reference_id: string | null
          reference_number: string | null
          reference_type: string | null
          status: string
          updated_at: string
          warehouse_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          expires_at?: string | null
          id?: string
          item_description?: string | null
          item_id?: string | null
          location_id?: string | null
          quantity?: number
          reason?: string | null
          reference_id?: string | null
          reference_number?: string | null
          reference_type?: string | null
          status?: string
          updated_at?: string
          warehouse_id?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          expires_at?: string | null
          id?: string
          item_description?: string | null
          item_id?: string | null
          location_id?: string | null
          quantity?: number
          reason?: string | null
          reference_id?: string | null
          reference_number?: string | null
          reference_type?: string | null
          status?: string
          updated_at?: string
          warehouse_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "inventory_reservations_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "inventory_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_reservations_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "warehouse_locations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_reservations_warehouse_id_fkey"
            columns: ["warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["id"]
          },
        ]
      }
      inventory_stock: {
        Row: {
          created_at: string
          id: string
          item_description: string | null
          item_id: string | null
          last_counted_at: string | null
          location_id: string | null
          qty_on_hand: number
          qty_reserved: number
          updated_at: string
          warehouse_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          item_description?: string | null
          item_id?: string | null
          last_counted_at?: string | null
          location_id?: string | null
          qty_on_hand?: number
          qty_reserved?: number
          updated_at?: string
          warehouse_id?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          item_description?: string | null
          item_id?: string | null
          last_counted_at?: string | null
          location_id?: string | null
          qty_on_hand?: number
          qty_reserved?: number
          updated_at?: string
          warehouse_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "inventory_stock_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "inventory_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_stock_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "warehouse_locations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_stock_warehouse_id_fkey"
            columns: ["warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["id"]
          },
        ]
      }
      invoices: {
        Row: {
          approval_notes: string | null
          approval_status: string
          approved_at: string | null
          approved_by: string | null
          bank_account_number: string | null
          bank_branch: string | null
          bank_ifsc: string | null
          bank_name: string | null
          cgst_amount: number | null
          cgst_pct: number | null
          created_at: string | null
          created_by: string | null
          discount: number
          due_date: string | null
          duplicate_of_invoice_id: string | null
          freight: number
          hsn: string | null
          id: string
          igst_amount: number | null
          igst_pct: number | null
          invoice_date: string
          invoice_file_url: string | null
          invoice_number: string
          item_description: string | null
          make: string | null
          model: string | null
          po_id: string | null
          po_number_text: string | null
          quantity: number | null
          round_off: number
          serial_number: string | null
          software_license_details: Json
          sgst_amount: number | null
          sgst_pct: number | null
          status: string | null
          taxable_amount: number | null
          tds_amount: number | null
          tds_pct: number | null
          total_amount: number | null
          unit_price: number | null
          updated_at: string | null
          vendor_address_line1: string | null
          vendor_address_line2: string | null
          vendor_city: string | null
          vendor_contact_email: string | null
          vendor_contact_person: string | null
          vendor_contact_phone: string | null
          vendor_country: string | null
          vendor_id: string | null
          vendor_name: string | null
          vendor_state: string | null
          vendor_zip_code: string | null
        }
        ComputedFields: never
        Insert: {
          approval_notes?: string | null
          approval_status?: string
          approved_at?: string | null
          approved_by?: string | null
          bank_account_number?: string | null
          bank_branch?: string | null
          bank_ifsc?: string | null
          bank_name?: string | null
          cgst_amount?: number | null
          cgst_pct?: number | null
          created_at?: string | null
          created_by?: string | null
          discount?: number
          due_date?: string | null
          duplicate_of_invoice_id?: string | null
          freight?: number
          hsn?: string | null
          id?: string
          igst_amount?: number | null
          igst_pct?: number | null
          invoice_date: string
          invoice_file_url?: string | null
          invoice_number: string
          item_description?: string | null
          make?: string | null
          model?: string | null
          po_id?: string | null
          po_number_text?: string | null
          quantity?: number | null
          round_off?: number
          serial_number?: string | null
          software_license_details?: Json
          sgst_amount?: number | null
          sgst_pct?: number | null
          status?: string | null
          taxable_amount?: number | null
          tds_amount?: number | null
          tds_pct?: number | null
          total_amount?: number | null
          unit_price?: number | null
          updated_at?: string | null
          vendor_address_line1?: string | null
          vendor_address_line2?: string | null
          vendor_city?: string | null
          vendor_contact_email?: string | null
          vendor_contact_person?: string | null
          vendor_contact_phone?: string | null
          vendor_country?: string | null
          vendor_id?: string | null
          vendor_name?: string | null
          vendor_state?: string | null
          vendor_zip_code?: string | null
        }
        Update: {
          approval_notes?: string | null
          approval_status?: string
          approved_at?: string | null
          approved_by?: string | null
          bank_account_number?: string | null
          bank_branch?: string | null
          bank_ifsc?: string | null
          bank_name?: string | null
          cgst_amount?: number | null
          cgst_pct?: number | null
          created_at?: string | null
          created_by?: string | null
          discount?: number
          due_date?: string | null
          duplicate_of_invoice_id?: string | null
          freight?: number
          hsn?: string | null
          id?: string
          igst_amount?: number | null
          igst_pct?: number | null
          invoice_date?: string
          invoice_file_url?: string | null
          invoice_number?: string
          item_description?: string | null
          make?: string | null
          model?: string | null
          po_id?: string | null
          po_number_text?: string | null
          quantity?: number | null
          round_off?: number
          serial_number?: string | null
          software_license_details?: Json
          sgst_amount?: number | null
          sgst_pct?: number | null
          status?: string | null
          taxable_amount?: number | null
          tds_amount?: number | null
          tds_pct?: number | null
          total_amount?: number | null
          unit_price?: number | null
          updated_at?: string | null
          vendor_address_line1?: string | null
          vendor_address_line2?: string | null
          vendor_city?: string | null
          vendor_contact_email?: string | null
          vendor_contact_person?: string | null
          vendor_contact_phone?: string | null
          vendor_country?: string | null
          vendor_id?: string | null
          vendor_name?: string | null
          vendor_state?: string | null
          vendor_zip_code?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "invoices_duplicate_of_invoice_id_fkey"
            columns: ["duplicate_of_invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_po_id_fkey"
            columns: ["po_id"]
            isOneToOne: false
            referencedRelation: "purchase_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_po_id_fkey"
            columns: ["po_id"]
            isOneToOne: false
            referencedRelation: "three_way_match"
            referencedColumns: ["po_id"]
          },
          {
            foreignKeyName: "invoices_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      label_templates: {
        Row: {
          asset_type: string | null
          code_type: string
          columns_per_row: number
          created_at: string
          created_by: string | null
          description: string | null
          fields: NonNullable<Json>
          font_size_pt: number
          height_mm: number
          id: string
          is_default: boolean
          name: string
          tag_prefix: string | null
          updated_at: string
          warehouse_id: string | null
          width_mm: number
        }
        ComputedFields: never
        Insert: {
          asset_type?: string | null
          code_type?: string
          columns_per_row?: number
          created_at?: string
          created_by?: string | null
          description?: string | null
          fields?: NonNullable<Json>
          font_size_pt?: number
          height_mm?: number
          id?: string
          is_default?: boolean
          name: string
          tag_prefix?: string | null
          updated_at?: string
          warehouse_id?: string | null
          width_mm?: number
        }
        Update: {
          asset_type?: string | null
          code_type?: string
          columns_per_row?: number
          created_at?: string
          created_by?: string | null
          description?: string | null
          fields?: NonNullable<Json>
          font_size_pt?: number
          height_mm?: number
          id?: string
          is_default?: boolean
          name?: string
          tag_prefix?: string | null
          updated_at?: string
          warehouse_id?: string | null
          width_mm?: number
        }
        Relationships: [
          {
            foreignKeyName: "label_templates_warehouse_id_fkey"
            columns: ["warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["id"]
          },
        ]
      }
      license_assignments: {
        Row: {
          assigned_date: string
          assigned_to_email: string | null
          assigned_to_name: string | null
          assigned_to_user_id: string | null
          created_at: string
          device_hostname: string | null
          id: string
          license_id: string
          notes: string | null
          revoked_date: string | null
        }
        ComputedFields: never
        Insert: {
          assigned_date?: string
          assigned_to_email?: string | null
          assigned_to_name?: string | null
          assigned_to_user_id?: string | null
          created_at?: string
          device_hostname?: string | null
          id?: string
          license_id: string
          notes?: string | null
          revoked_date?: string | null
        }
        Update: {
          assigned_date?: string
          assigned_to_email?: string | null
          assigned_to_name?: string | null
          assigned_to_user_id?: string | null
          created_at?: string
          device_hostname?: string | null
          id?: string
          license_id?: string
          notes?: string | null
          revoked_date?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "license_assignments_license_id_fkey"
            columns: ["license_id"]
            isOneToOne: false
            referencedRelation: "software_licenses"
            referencedColumns: ["id"]
          },
        ]
      }
      maintenance_logs: {
        Row: {
          asset_id: string | null
          attachments: Json | null
          cost: number | null
          created_at: string
          downtime_hours: number | null
          id: string
          next_due_date: string | null
          parts_replaced: string | null
          performed_at: string
          performed_by: string | null
          performed_by_name: string | null
          schedule_id: string | null
          vendor_id: string | null
          work_done: string | null
          work_type: string | null
        }
        ComputedFields: never
        Insert: {
          asset_id?: string | null
          attachments?: Json | null
          cost?: number | null
          created_at?: string
          downtime_hours?: number | null
          id?: string
          next_due_date?: string | null
          parts_replaced?: string | null
          performed_at?: string
          performed_by?: string | null
          performed_by_name?: string | null
          schedule_id?: string | null
          vendor_id?: string | null
          work_done?: string | null
          work_type?: string | null
        }
        Update: {
          asset_id?: string | null
          attachments?: Json | null
          cost?: number | null
          created_at?: string
          downtime_hours?: number | null
          id?: string
          next_due_date?: string | null
          parts_replaced?: string | null
          performed_at?: string
          performed_by?: string | null
          performed_by_name?: string | null
          schedule_id?: string | null
          vendor_id?: string | null
          work_done?: string | null
          work_type?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "maintenance_logs_asset_id_fkey"
            columns: ["asset_id"]
            isOneToOne: false
            referencedRelation: "assets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "maintenance_logs_schedule_id_fkey"
            columns: ["schedule_id"]
            isOneToOne: false
            referencedRelation: "maintenance_schedules"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "maintenance_logs_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      maintenance_schedules: {
        Row: {
          asset_id: string | null
          assigned_to: string | null
          assigned_to_name: string | null
          created_at: string
          frequency: string | null
          id: string
          is_active: boolean
          last_completed_date: string | null
          next_due_date: string | null
          notes: string | null
          schedule_type: string | null
          title: string
          updated_at: string
          vendor_id: string | null
        }
        ComputedFields: never
        Insert: {
          asset_id?: string | null
          assigned_to?: string | null
          assigned_to_name?: string | null
          created_at?: string
          frequency?: string | null
          id?: string
          is_active?: boolean
          last_completed_date?: string | null
          next_due_date?: string | null
          notes?: string | null
          schedule_type?: string | null
          title: string
          updated_at?: string
          vendor_id?: string | null
        }
        Update: {
          asset_id?: string | null
          assigned_to?: string | null
          assigned_to_name?: string | null
          created_at?: string
          frequency?: string | null
          id?: string
          is_active?: boolean
          last_completed_date?: string | null
          next_due_date?: string | null
          notes?: string | null
          schedule_type?: string | null
          title?: string
          updated_at?: string
          vendor_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "maintenance_schedules_asset_id_fkey"
            columns: ["asset_id"]
            isOneToOne: false
            referencedRelation: "assets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "maintenance_schedules_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      notification_channels: {
        Row: {
          created_at: string
          slack_webhook_url: string | null
          sms_phone: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          slack_webhook_url?: string | null
          sms_phone?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          slack_webhook_url?: string | null
          sms_phone?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      notification_preferences: {
        Row: {
          amc_alerts: boolean
          approval_alerts: boolean
          email_enabled: boolean
          in_app_enabled: boolean
          invoice_due_alerts: boolean
          invoice_overdue_alerts: boolean
          license_alerts: boolean
          low_stock_alerts: boolean
          maintenance_alerts: boolean
          slack_enabled: boolean
          sms_enabled: boolean
          ticket_alerts: boolean
          updated_at: string
          user_id: string
          warranty_alerts: boolean
        }
        ComputedFields: never
        Insert: {
          amc_alerts?: boolean
          approval_alerts?: boolean
          email_enabled?: boolean
          in_app_enabled?: boolean
          invoice_due_alerts?: boolean
          invoice_overdue_alerts?: boolean
          license_alerts?: boolean
          low_stock_alerts?: boolean
          maintenance_alerts?: boolean
          slack_enabled?: boolean
          sms_enabled?: boolean
          ticket_alerts?: boolean
          updated_at?: string
          user_id: string
          warranty_alerts?: boolean
        }
        Update: {
          amc_alerts?: boolean
          approval_alerts?: boolean
          email_enabled?: boolean
          in_app_enabled?: boolean
          invoice_due_alerts?: boolean
          invoice_overdue_alerts?: boolean
          license_alerts?: boolean
          low_stock_alerts?: boolean
          maintenance_alerts?: boolean
          slack_enabled?: boolean
          sms_enabled?: boolean
          ticket_alerts?: boolean
          updated_at?: string
          user_id?: string
          warranty_alerts?: boolean
        }
        Relationships: []
      }
      notifications: {
        Row: {
          created_at: string
          entity_id: string | null
          entity_type: string | null
          id: string
          is_read: boolean
          link: string | null
          message: string | null
          priority: string
          read_at: string | null
          title: string
          type: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          is_read?: boolean
          link?: string | null
          message?: string | null
          priority?: string
          read_at?: string | null
          title: string
          type: string
          user_id: string
        }
        Update: {
          created_at?: string
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          is_read?: boolean
          link?: string | null
          message?: string | null
          priority?: string
          read_at?: string | null
          title?: string
          type?: string
          user_id?: string
        }
        Relationships: []
      }
      po_line_items: {
        Row: {
          amount: number | null
          created_at: string | null
          created_by: string | null
          hsn: string | null
          id: string
          item_description: string | null
          po_id: string
          quantity: number | null
          unit_price: number | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          amount?: number | null
          created_at?: string | null
          created_by?: string | null
          hsn?: string | null
          id?: string
          item_description?: string | null
          po_id: string
          quantity?: number | null
          unit_price?: number | null
          updated_at?: string | null
        }
        Update: {
          amount?: number | null
          created_at?: string | null
          created_by?: string | null
          hsn?: string | null
          id?: string
          item_description?: string | null
          po_id?: string
          quantity?: number | null
          unit_price?: number | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "po_line_items_po_id_fkey"
            columns: ["po_id"]
            isOneToOne: false
            referencedRelation: "purchase_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "po_line_items_po_id_fkey"
            columns: ["po_id"]
            isOneToOne: false
            referencedRelation: "three_way_match"
            referencedColumns: ["po_id"]
          },
        ]
      }
      po_revisions: {
        Row: {
          id: string
          notes: string | null
          po_id: string
          revised_at: string
          revised_by: string | null
          revision_no: number
          snapshot: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          id?: string
          notes?: string | null
          po_id: string
          revised_at?: string
          revised_by?: string | null
          revision_no: number
          snapshot: NonNullable<Json>
        }
        Update: {
          id?: string
          notes?: string | null
          po_id?: string
          revised_at?: string
          revised_by?: string | null
          revision_no?: number
          snapshot?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "po_revisions_po_id_fkey"
            columns: ["po_id"]
            isOneToOne: false
            referencedRelation: "purchase_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "po_revisions_po_id_fkey"
            columns: ["po_id"]
            isOneToOne: false
            referencedRelation: "three_way_match"
            referencedColumns: ["po_id"]
          },
        ]
      }
      pr_attachments: {
        Row: {
          content_type: string | null
          created_at: string
          file_name: string | null
          file_url: string
          id: string
          kind: string
          pr_id: string
          size_bytes: number | null
          uploaded_by: string | null
        }
        ComputedFields: never
        Insert: {
          content_type?: string | null
          created_at?: string
          file_name?: string | null
          file_url: string
          id?: string
          kind: string
          pr_id: string
          size_bytes?: number | null
          uploaded_by?: string | null
        }
        Update: {
          content_type?: string | null
          created_at?: string
          file_name?: string | null
          file_url?: string
          id?: string
          kind?: string
          pr_id?: string
          size_bytes?: number | null
          uploaded_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "pr_attachments_pr_id_fkey"
            columns: ["pr_id"]
            isOneToOne: false
            referencedRelation: "purchase_requisitions"
            referencedColumns: ["id"]
          },
        ]
      }
      pr_comments: {
        Row: {
          comment: string
          created_at: string
          id: string
          pr_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          comment: string
          created_at?: string
          id?: string
          pr_id: string
          user_id: string
        }
        Update: {
          comment?: string
          created_at?: string
          id?: string
          pr_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "pr_comments_pr_id_fkey"
            columns: ["pr_id"]
            isOneToOne: false
            referencedRelation: "purchase_requisitions"
            referencedColumns: ["id"]
          },
        ]
      }
      pr_line_items: {
        Row: {
          category: string | null
          created_at: string
          estimated_unit_price: number | null
          id: string
          item_description: string
          notes: string | null
          pr_id: string
          quantity: number
        }
        ComputedFields: never
        Insert: {
          category?: string | null
          created_at?: string
          estimated_unit_price?: number | null
          id?: string
          item_description: string
          notes?: string | null
          pr_id: string
          quantity?: number
        }
        Update: {
          category?: string | null
          created_at?: string
          estimated_unit_price?: number | null
          id?: string
          item_description?: string
          notes?: string | null
          pr_id?: string
          quantity?: number
        }
        Relationships: [
          {
            foreignKeyName: "pr_line_items_pr_id_fkey"
            columns: ["pr_id"]
            isOneToOne: false
            referencedRelation: "purchase_requisitions"
            referencedColumns: ["id"]
          },
        ]
      }
      pr_templates: {
        Row: {
          cost_center: string | null
          created_at: string
          created_by: string | null
          default_line_items: NonNullable<Json>
          department: string | null
          description: string | null
          id: string
          is_active: boolean
          name: string
          priority: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          cost_center?: string | null
          created_at?: string
          created_by?: string | null
          default_line_items?: NonNullable<Json>
          department?: string | null
          description?: string | null
          id?: string
          is_active?: boolean
          name: string
          priority?: string | null
          updated_at?: string
        }
        Update: {
          cost_center?: string | null
          created_at?: string
          created_by?: string | null
          default_line_items?: NonNullable<Json>
          department?: string | null
          description?: string | null
          id?: string
          is_active?: boolean
          name?: string
          priority?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      prn: {
        Row: {
          attachments: NonNullable<Json>
          courier: string | null
          created_at: string | null
          created_by: string | null
          credit_note_required: boolean
          expected_replacement_date: string | null
          grand_total: number
          grn_id: string | null
          id: string
          po_id: string
          prn_number: string
          reason: string | null
          received_date: string | null
          refund_required: boolean
          remarks: string | null
          replacement_required: boolean
          return_date: string
          status: string
          subtotal: number
          tracking_number: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          attachments?: NonNullable<Json>
          courier?: string | null
          created_at?: string | null
          created_by?: string | null
          credit_note_required?: boolean
          expected_replacement_date?: string | null
          grand_total?: number
          grn_id?: string | null
          id?: string
          po_id: string
          prn_number: string
          reason?: string | null
          received_date?: string | null
          refund_required?: boolean
          remarks?: string | null
          replacement_required?: boolean
          return_date: string
          status?: string
          subtotal?: number
          tracking_number?: string | null
          updated_at?: string | null
        }
        Update: {
          attachments?: NonNullable<Json>
          courier?: string | null
          created_at?: string | null
          created_by?: string | null
          credit_note_required?: boolean
          expected_replacement_date?: string | null
          grand_total?: number
          grn_id?: string | null
          id?: string
          po_id?: string
          prn_number?: string
          reason?: string | null
          received_date?: string | null
          refund_required?: boolean
          remarks?: string | null
          replacement_required?: boolean
          return_date?: string
          status?: string
          subtotal?: number
          tracking_number?: string | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "prn_grn_fk"
            columns: ["grn_id"]
            isOneToOne: false
            referencedRelation: "grn"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "prn_po_id_fkey"
            columns: ["po_id"]
            isOneToOne: false
            referencedRelation: "purchase_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "prn_po_id_fkey"
            columns: ["po_id"]
            isOneToOne: false
            referencedRelation: "three_way_match"
            referencedColumns: ["po_id"]
          },
        ]
      }
      prn_line_items: {
        Row: {
          condition: string | null
          created_at: string
          created_by: string | null
          description: string | null
          grn_line_item_id: string | null
          id: string
          item_code: string | null
          prn_id: string
          remarks: string | null
          returned_qty: number
          serial_number: string | null
          unit_price: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          condition?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          grn_line_item_id?: string | null
          id?: string
          item_code?: string | null
          prn_id: string
          remarks?: string | null
          returned_qty?: number
          serial_number?: string | null
          unit_price?: number
          updated_at?: string
        }
        Update: {
          condition?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          grn_line_item_id?: string | null
          id?: string
          item_code?: string | null
          prn_id?: string
          remarks?: string | null
          returned_qty?: number
          serial_number?: string | null
          unit_price?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "prn_line_items_grn_line_item_id_fkey"
            columns: ["grn_line_item_id"]
            isOneToOne: false
            referencedRelation: "grn_line_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "prn_line_items_prn_id_fkey"
            columns: ["prn_id"]
            isOneToOne: false
            referencedRelation: "prn"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          created_at: string | null
          email: string | null
          full_name: string | null
          id: string
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          email?: string | null
          full_name?: string | null
          id: string
          updated_at?: string | null
        }
        Update: {
          created_at?: string | null
          email?: string | null
          full_name?: string | null
          id?: string
          updated_at?: string | null
        }
        Relationships: []
      }
      purchase_orders: {
        Row: {
          billing_address: string | null
          cancelled_at: string | null
          cancelled_by: string | null
          cancelled_reason: string | null
          consumed_value: number
          contract_value: number | null
          created_at: string | null
          created_by: string | null
          id: string
          next_recurrence_date: string | null
          parent_po_id: string | null
          po_number: string
          po_type: string
          purchase_date: string
          recurrence_interval: string | null
          revision_no: number
          revision_notes: string | null
          revision_of_po_id: string | null
          shipping_address: string | null
          signature_hash: string | null
          signature_name: string | null
          signed_at: string | null
          signed_by: string | null
          status: string
          updated_at: string | null
          valid_from: string | null
          valid_to: string | null
          vendor_id: string
        }
        ComputedFields: never
        Insert: {
          billing_address?: string | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          cancelled_reason?: string | null
          consumed_value?: number
          contract_value?: number | null
          created_at?: string | null
          created_by?: string | null
          id?: string
          next_recurrence_date?: string | null
          parent_po_id?: string | null
          po_number: string
          po_type?: string
          purchase_date: string
          recurrence_interval?: string | null
          revision_no?: number
          revision_notes?: string | null
          revision_of_po_id?: string | null
          shipping_address?: string | null
          signature_hash?: string | null
          signature_name?: string | null
          signed_at?: string | null
          signed_by?: string | null
          status?: string
          updated_at?: string | null
          valid_from?: string | null
          valid_to?: string | null
          vendor_id: string
        }
        Update: {
          billing_address?: string | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          cancelled_reason?: string | null
          consumed_value?: number
          contract_value?: number | null
          created_at?: string | null
          created_by?: string | null
          id?: string
          next_recurrence_date?: string | null
          parent_po_id?: string | null
          po_number?: string
          po_type?: string
          purchase_date?: string
          recurrence_interval?: string | null
          revision_no?: number
          revision_notes?: string | null
          revision_of_po_id?: string | null
          shipping_address?: string | null
          signature_hash?: string | null
          signature_name?: string | null
          signed_at?: string | null
          signed_by?: string | null
          status?: string
          updated_at?: string | null
          valid_from?: string | null
          valid_to?: string | null
          vendor_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "purchase_orders_parent_po_id_fkey"
            columns: ["parent_po_id"]
            isOneToOne: false
            referencedRelation: "purchase_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_orders_parent_po_id_fkey"
            columns: ["parent_po_id"]
            isOneToOne: false
            referencedRelation: "three_way_match"
            referencedColumns: ["po_id"]
          },
          {
            foreignKeyName: "purchase_orders_revision_of_po_id_fkey"
            columns: ["revision_of_po_id"]
            isOneToOne: false
            referencedRelation: "purchase_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_orders_revision_of_po_id_fkey"
            columns: ["revision_of_po_id"]
            isOneToOne: false
            referencedRelation: "three_way_match"
            referencedColumns: ["po_id"]
          },
          {
            foreignKeyName: "purchase_orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      purchase_requisitions: {
        Row: {
          approved_at: string | null
          approved_by: string | null
          cancelled_at: string | null
          cancelled_by: string | null
          cancelled_reason: string | null
          cost_center: string | null
          created_at: string
          department: string | null
          estimated_total: number | null
          id: string
          is_emergency: boolean
          is_recurring: boolean
          justification: string | null
          linked_po_id: string | null
          linked_rfq_id: string | null
          next_recurrence_date: string | null
          parent_pr_id: string | null
          pr_number: string
          priority: string
          project_code: string | null
          recurrence_interval: string | null
          rejection_reason: string | null
          requester_id: string | null
          requester_name: string | null
          required_by: string | null
          status: string
          template_id: string | null
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          approved_at?: string | null
          approved_by?: string | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          cancelled_reason?: string | null
          cost_center?: string | null
          created_at?: string
          department?: string | null
          estimated_total?: number | null
          id?: string
          is_emergency?: boolean
          is_recurring?: boolean
          justification?: string | null
          linked_po_id?: string | null
          linked_rfq_id?: string | null
          next_recurrence_date?: string | null
          parent_pr_id?: string | null
          pr_number: string
          priority?: string
          project_code?: string | null
          recurrence_interval?: string | null
          rejection_reason?: string | null
          requester_id?: string | null
          requester_name?: string | null
          required_by?: string | null
          status?: string
          template_id?: string | null
          title: string
          updated_at?: string
        }
        Update: {
          approved_at?: string | null
          approved_by?: string | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          cancelled_reason?: string | null
          cost_center?: string | null
          created_at?: string
          department?: string | null
          estimated_total?: number | null
          id?: string
          is_emergency?: boolean
          is_recurring?: boolean
          justification?: string | null
          linked_po_id?: string | null
          linked_rfq_id?: string | null
          next_recurrence_date?: string | null
          parent_pr_id?: string | null
          pr_number?: string
          priority?: string
          project_code?: string | null
          recurrence_interval?: string | null
          rejection_reason?: string | null
          requester_id?: string | null
          requester_name?: string | null
          required_by?: string | null
          status?: string
          template_id?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "purchase_requisitions_linked_po_id_fkey"
            columns: ["linked_po_id"]
            isOneToOne: false
            referencedRelation: "purchase_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_requisitions_linked_po_id_fkey"
            columns: ["linked_po_id"]
            isOneToOne: false
            referencedRelation: "three_way_match"
            referencedColumns: ["po_id"]
          },
          {
            foreignKeyName: "purchase_requisitions_parent_pr_id_fkey"
            columns: ["parent_pr_id"]
            isOneToOne: false
            referencedRelation: "purchase_requisitions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_requisitions_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "pr_templates"
            referencedColumns: ["id"]
          },
        ]
      }
      quotations: {
        Row: {
          billing_address: string | null
          created_at: string | null
          created_by: string | null
          hsn: string | null
          id: string
          item_description: string | null
          quantity: number | null
          quotation_date: string | null
          quotation_file_url: string | null
          quotation_number: string | null
          shipping_address: string | null
          status: string
          total_amount: number | null
          unit_price: number | null
          updated_at: string | null
          vendor_address_line1: string | null
          vendor_address_line2: string | null
          vendor_city: string | null
          vendor_contact_email: string | null
          vendor_contact_person: string | null
          vendor_contact_phone: string | null
          vendor_country: string | null
          vendor_name: string | null
          vendor_state: string | null
          vendor_zip_code: string | null
        }
        ComputedFields: never
        Insert: {
          billing_address?: string | null
          created_at?: string | null
          created_by?: string | null
          hsn?: string | null
          id?: string
          item_description?: string | null
          quantity?: number | null
          quotation_date?: string | null
          quotation_file_url?: string | null
          quotation_number?: string | null
          shipping_address?: string | null
          status?: string
          total_amount?: number | null
          unit_price?: number | null
          updated_at?: string | null
          vendor_address_line1?: string | null
          vendor_address_line2?: string | null
          vendor_city?: string | null
          vendor_contact_email?: string | null
          vendor_contact_person?: string | null
          vendor_contact_phone?: string | null
          vendor_country?: string | null
          vendor_name?: string | null
          vendor_state?: string | null
          vendor_zip_code?: string | null
        }
        Update: {
          billing_address?: string | null
          created_at?: string | null
          created_by?: string | null
          hsn?: string | null
          id?: string
          item_description?: string | null
          quantity?: number | null
          quotation_date?: string | null
          quotation_file_url?: string | null
          quotation_number?: string | null
          shipping_address?: string | null
          status?: string
          total_amount?: number | null
          unit_price?: number | null
          updated_at?: string | null
          vendor_address_line1?: string | null
          vendor_address_line2?: string | null
          vendor_city?: string | null
          vendor_contact_email?: string | null
          vendor_contact_person?: string | null
          vendor_contact_phone?: string | null
          vendor_country?: string | null
          vendor_name?: string | null
          vendor_state?: string | null
          vendor_zip_code?: string | null
        }
        Relationships: []
      }
      rfq_bids: {
        Row: {
          bid_amount: number
          bid_token: string | null
          bidder_email: string | null
          bidder_name: string | null
          created_at: string
          id: string
          is_leading: boolean
          rfq_id: string
          rfq_vendor_id: string | null
          vendor_id: string | null
        }
        ComputedFields: never
        Insert: {
          bid_amount: number
          bid_token?: string | null
          bidder_email?: string | null
          bidder_name?: string | null
          created_at?: string
          id?: string
          is_leading?: boolean
          rfq_id: string
          rfq_vendor_id?: string | null
          vendor_id?: string | null
        }
        Update: {
          bid_amount?: number
          bid_token?: string | null
          bidder_email?: string | null
          bidder_name?: string | null
          created_at?: string
          id?: string
          is_leading?: boolean
          rfq_id?: string
          rfq_vendor_id?: string | null
          vendor_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "rfq_bids_rfq_id_fkey"
            columns: ["rfq_id"]
            isOneToOne: false
            referencedRelation: "rfqs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rfq_bids_rfq_vendor_id_fkey"
            columns: ["rfq_vendor_id"]
            isOneToOne: false
            referencedRelation: "rfq_vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      rfq_line_items: {
        Row: {
          created_at: string
          id: string
          item_description: string
          lead_time_days: number | null
          notes: string | null
          quantity: number
          quote_notes: string | null
          quoted_lead_time_days: number | null
          quoted_unit_price: number | null
          rfq_id: string
          specifications: NonNullable<Json>
          unit_price: number | null
          vendor_id: string | null
          warranty_months: number | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          item_description: string
          lead_time_days?: number | null
          notes?: string | null
          quantity?: number
          quote_notes?: string | null
          quoted_lead_time_days?: number | null
          quoted_unit_price?: number | null
          rfq_id: string
          specifications?: NonNullable<Json>
          unit_price?: number | null
          vendor_id?: string | null
          warranty_months?: number | null
        }
        Update: {
          created_at?: string
          id?: string
          item_description?: string
          lead_time_days?: number | null
          notes?: string | null
          quantity?: number
          quote_notes?: string | null
          quoted_lead_time_days?: number | null
          quoted_unit_price?: number | null
          rfq_id?: string
          specifications?: NonNullable<Json>
          unit_price?: number | null
          vendor_id?: string | null
          warranty_months?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "rfq_line_items_rfq_id_fkey"
            columns: ["rfq_id"]
            isOneToOne: false
            referencedRelation: "rfqs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rfq_line_items_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      rfq_quote_versions: {
        Row: {
          created_at: string
          id: string
          rfq_id: string
          rfq_vendor_id: string
          snapshot: NonNullable<Json>
          submitted_at: string
          submitted_by_email: string | null
          submitted_by_name: string | null
          vendor_id: string | null
          version: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          rfq_id: string
          rfq_vendor_id: string
          snapshot: NonNullable<Json>
          submitted_at?: string
          submitted_by_email?: string | null
          submitted_by_name?: string | null
          vendor_id?: string | null
          version: number
        }
        Update: {
          created_at?: string
          id?: string
          rfq_id?: string
          rfq_vendor_id?: string
          snapshot?: NonNullable<Json>
          submitted_at?: string
          submitted_by_email?: string | null
          submitted_by_name?: string | null
          vendor_id?: string | null
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "rfq_quote_versions_rfq_id_fkey"
            columns: ["rfq_id"]
            isOneToOne: false
            referencedRelation: "rfqs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rfq_quote_versions_rfq_vendor_id_fkey"
            columns: ["rfq_vendor_id"]
            isOneToOne: false
            referencedRelation: "rfq_vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      rfq_vendors: {
        Row: {
          commercial_terms: string | null
          created_at: string
          delivery_days: number | null
          id: string
          invite_email: string | null
          invite_token: string | null
          last_reminder_at: string | null
          notes: string | null
          payment_terms: string | null
          response_received_at: string | null
          rfq_id: string
          sent_at: string | null
          status: string
          submitted_at: string | null
          submitted_by_email: string | null
          submitted_by_name: string | null
          technical_notes: string | null
          token_expires_at: string | null
          total_quote: number | null
          vendor_id: string
          version: number
          warranty_months: number | null
        }
        ComputedFields: never
        Insert: {
          commercial_terms?: string | null
          created_at?: string
          delivery_days?: number | null
          id?: string
          invite_email?: string | null
          invite_token?: string | null
          last_reminder_at?: string | null
          notes?: string | null
          payment_terms?: string | null
          response_received_at?: string | null
          rfq_id: string
          sent_at?: string | null
          status?: string
          submitted_at?: string | null
          submitted_by_email?: string | null
          submitted_by_name?: string | null
          technical_notes?: string | null
          token_expires_at?: string | null
          total_quote?: number | null
          vendor_id: string
          version?: number
          warranty_months?: number | null
        }
        Update: {
          commercial_terms?: string | null
          created_at?: string
          delivery_days?: number | null
          id?: string
          invite_email?: string | null
          invite_token?: string | null
          last_reminder_at?: string | null
          notes?: string | null
          payment_terms?: string | null
          response_received_at?: string | null
          rfq_id?: string
          sent_at?: string | null
          status?: string
          submitted_at?: string | null
          submitted_by_email?: string | null
          submitted_by_name?: string | null
          technical_notes?: string | null
          token_expires_at?: string | null
          total_quote?: number | null
          vendor_id?: string
          version?: number
          warranty_months?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "rfq_vendors_rfq_id_fkey"
            columns: ["rfq_id"]
            isOneToOne: false
            referencedRelation: "rfqs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rfq_vendors_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      rfqs: {
        Row: {
          auction_end_at: string | null
          auction_start_at: string | null
          awarded_at: string | null
          awarded_vendor_id: string | null
          created_at: string
          created_by: string | null
          deadline: string | null
          description: string | null
          id: string
          is_awarded: boolean
          is_reverse_auction: boolean
          min_decrement: number | null
          pr_id: string | null
          public_token: string | null
          rfq_number: string
          status: string
          title: string
          token_expires_at: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          auction_end_at?: string | null
          auction_start_at?: string | null
          awarded_at?: string | null
          awarded_vendor_id?: string | null
          created_at?: string
          created_by?: string | null
          deadline?: string | null
          description?: string | null
          id?: string
          is_awarded?: boolean
          is_reverse_auction?: boolean
          min_decrement?: number | null
          pr_id?: string | null
          public_token?: string | null
          rfq_number: string
          status?: string
          title: string
          token_expires_at?: string | null
          updated_at?: string
        }
        Update: {
          auction_end_at?: string | null
          auction_start_at?: string | null
          awarded_at?: string | null
          awarded_vendor_id?: string | null
          created_at?: string
          created_by?: string | null
          deadline?: string | null
          description?: string | null
          id?: string
          is_awarded?: boolean
          is_reverse_auction?: boolean
          min_decrement?: number | null
          pr_id?: string | null
          public_token?: string | null
          rfq_number?: string
          status?: string
          title?: string
          token_expires_at?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "rfqs_awarded_vendor_id_fkey"
            columns: ["awarded_vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rfqs_pr_id_fkey"
            columns: ["pr_id"]
            isOneToOne: false
            referencedRelation: "purchase_requisitions"
            referencedColumns: ["id"]
          },
        ]
      }
      shipment_documents: {
        Row: {
          created_at: string
          created_by: string | null
          doc_type: string
          file_name: string
          file_path: string
          id: string
          notes: string | null
          shipment_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          doc_type?: string
          file_name: string
          file_path: string
          id?: string
          notes?: string | null
          shipment_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          doc_type?: string
          file_name?: string
          file_path?: string
          id?: string
          notes?: string | null
          shipment_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "shipment_documents_shipment_id_fkey"
            columns: ["shipment_id"]
            isOneToOne: false
            referencedRelation: "shipments"
            referencedColumns: ["id"]
          },
        ]
      }
      shipment_events: {
        Row: {
          created_at: string
          created_by: string | null
          description: string | null
          event_time: string
          id: string
          latitude: number | null
          location: string | null
          longitude: number | null
          shipment_id: string
          source: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          event_time?: string
          id?: string
          latitude?: number | null
          location?: string | null
          longitude?: number | null
          shipment_id: string
          source?: string | null
          status: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          event_time?: string
          id?: string
          latitude?: number | null
          location?: string | null
          longitude?: number | null
          shipment_id?: string
          source?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "shipment_events_shipment_id_fkey"
            columns: ["shipment_id"]
            isOneToOne: false
            referencedRelation: "shipments"
            referencedColumns: ["id"]
          },
        ]
      }
      shipments: {
        Row: {
          courier_code: string | null
          courier_name: string | null
          created_at: string
          created_by: string | null
          currency: string | null
          customs_reference: string | null
          customs_status: string | null
          declared_value: number | null
          delivered_at: string | null
          delivery_proof_path: string | null
          delivery_signature_name: string | null
          destination: string | null
          duty_amount: number | null
          eta_date: string | null
          freight_cost: number | null
          grn_id: string | null
          hs_code: string | null
          id: string
          incoterms: string | null
          last_latitude: number | null
          last_location: string | null
          last_longitude: number | null
          last_ping_at: string | null
          notes: string | null
          origin: string | null
          package_count: number | null
          po_id: string | null
          received_by: string | null
          shipment_number: string
          shipped_date: string | null
          status: string
          tracking_number: string | null
          tracking_url: string | null
          updated_at: string
          vendor_id: string | null
          weight_kg: number | null
        }
        ComputedFields: never
        Insert: {
          courier_code?: string | null
          courier_name?: string | null
          created_at?: string
          created_by?: string | null
          currency?: string | null
          customs_reference?: string | null
          customs_status?: string | null
          declared_value?: number | null
          delivered_at?: string | null
          delivery_proof_path?: string | null
          delivery_signature_name?: string | null
          destination?: string | null
          duty_amount?: number | null
          eta_date?: string | null
          freight_cost?: number | null
          grn_id?: string | null
          hs_code?: string | null
          id?: string
          incoterms?: string | null
          last_latitude?: number | null
          last_location?: string | null
          last_longitude?: number | null
          last_ping_at?: string | null
          notes?: string | null
          origin?: string | null
          package_count?: number | null
          po_id?: string | null
          received_by?: string | null
          shipment_number?: string
          shipped_date?: string | null
          status?: string
          tracking_number?: string | null
          tracking_url?: string | null
          updated_at?: string
          vendor_id?: string | null
          weight_kg?: number | null
        }
        Update: {
          courier_code?: string | null
          courier_name?: string | null
          created_at?: string
          created_by?: string | null
          currency?: string | null
          customs_reference?: string | null
          customs_status?: string | null
          declared_value?: number | null
          delivered_at?: string | null
          delivery_proof_path?: string | null
          delivery_signature_name?: string | null
          destination?: string | null
          duty_amount?: number | null
          eta_date?: string | null
          freight_cost?: number | null
          grn_id?: string | null
          hs_code?: string | null
          id?: string
          incoterms?: string | null
          last_latitude?: number | null
          last_location?: string | null
          last_longitude?: number | null
          last_ping_at?: string | null
          notes?: string | null
          origin?: string | null
          package_count?: number | null
          po_id?: string | null
          received_by?: string | null
          shipment_number?: string
          shipped_date?: string | null
          status?: string
          tracking_number?: string | null
          tracking_url?: string | null
          updated_at?: string
          vendor_id?: string | null
          weight_kg?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "shipments_grn_id_fkey"
            columns: ["grn_id"]
            isOneToOne: false
            referencedRelation: "grn"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shipments_po_id_fkey"
            columns: ["po_id"]
            isOneToOne: false
            referencedRelation: "purchase_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shipments_po_id_fkey"
            columns: ["po_id"]
            isOneToOne: false
            referencedRelation: "three_way_match"
            referencedColumns: ["po_id"]
          },
          {
            foreignKeyName: "shipments_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      sla_policies: {
        Row: {
          business_hours_only: boolean | null
          created_at: string
          description: string | null
          id: string
          is_active: boolean
          name: string
          priority: string
          resolution_hours: number
          response_hours: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          business_hours_only?: boolean | null
          created_at?: string
          description?: string | null
          id?: string
          is_active?: boolean
          name: string
          priority: string
          resolution_hours?: number
          response_hours?: number
          updated_at?: string
        }
        Update: {
          business_hours_only?: boolean | null
          created_at?: string
          description?: string | null
          id?: string
          is_active?: boolean
          name?: string
          priority?: string
          resolution_hours?: number
          response_hours?: number
          updated_at?: string
        }
        Relationships: []
      }
      software_licenses: {
        Row: {
          attachments: Json | null
          cost: number | null
          created_at: string
          created_by: string | null
          currency: string | null
          expiry_date: string | null
          id: string
          license_key: string | null
          license_number: string
          license_type: string | null
          notes: string | null
          po_id: string | null
          product_name: string
          publisher: string | null
          purchase_date: string | null
          seats_total: number
          seats_used: number
          start_date: string | null
          status: string
          updated_at: string
          vendor_id: string | null
        }
        ComputedFields: never
        Insert: {
          attachments?: Json | null
          cost?: number | null
          created_at?: string
          created_by?: string | null
          currency?: string | null
          expiry_date?: string | null
          id?: string
          license_key?: string | null
          license_number: string
          license_type?: string | null
          notes?: string | null
          po_id?: string | null
          product_name: string
          publisher?: string | null
          purchase_date?: string | null
          seats_total?: number
          seats_used?: number
          start_date?: string | null
          status?: string
          updated_at?: string
          vendor_id?: string | null
        }
        Update: {
          attachments?: Json | null
          cost?: number | null
          created_at?: string
          created_by?: string | null
          currency?: string | null
          expiry_date?: string | null
          id?: string
          license_key?: string | null
          license_number?: string
          license_type?: string | null
          notes?: string | null
          po_id?: string | null
          product_name?: string
          publisher?: string | null
          purchase_date?: string | null
          seats_total?: number
          seats_used?: number
          start_date?: string | null
          status?: string
          updated_at?: string
          vendor_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "software_licenses_po_id_fkey"
            columns: ["po_id"]
            isOneToOne: false
            referencedRelation: "purchase_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "software_licenses_po_id_fkey"
            columns: ["po_id"]
            isOneToOne: false
            referencedRelation: "three_way_match"
            referencedColumns: ["po_id"]
          },
          {
            foreignKeyName: "software_licenses_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      stock_adjustment_items: {
        Row: {
          adjustment_id: string
          asset_id: string | null
          created_at: string
          created_by: string | null
          id: string
          item_description: string | null
          notes: string | null
          physical_qty: number | null
          serial_number: string | null
          system_qty: number | null
          variance: number | null
        }
        ComputedFields: never
        Insert: {
          adjustment_id: string
          asset_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          item_description?: string | null
          notes?: string | null
          physical_qty?: number | null
          serial_number?: string | null
          system_qty?: number | null
          variance?: never
        }
        Update: {
          adjustment_id?: string
          asset_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          item_description?: string | null
          notes?: string | null
          physical_qty?: number | null
          serial_number?: string | null
          system_qty?: number | null
          variance?: never
        }
        Relationships: [
          {
            foreignKeyName: "stock_adjustment_items_adjustment_id_fkey"
            columns: ["adjustment_id"]
            isOneToOne: false
            referencedRelation: "stock_adjustments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_adjustment_items_asset_id_fkey"
            columns: ["asset_id"]
            isOneToOne: false
            referencedRelation: "assets"
            referencedColumns: ["id"]
          },
        ]
      }
      stock_adjustments: {
        Row: {
          adjusted_by: string | null
          adjustment_date: string
          adjustment_number: string
          created_at: string
          id: string
          notes: string | null
          reason: string | null
          status: string
          updated_at: string
          warehouse_id: string | null
        }
        ComputedFields: never
        Insert: {
          adjusted_by?: string | null
          adjustment_date?: string
          adjustment_number: string
          created_at?: string
          id?: string
          notes?: string | null
          reason?: string | null
          status?: string
          updated_at?: string
          warehouse_id?: string | null
        }
        Update: {
          adjusted_by?: string | null
          adjustment_date?: string
          adjustment_number?: string
          created_at?: string
          id?: string
          notes?: string | null
          reason?: string | null
          status?: string
          updated_at?: string
          warehouse_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "stock_adjustments_warehouse_id_fkey"
            columns: ["warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["id"]
          },
        ]
      }
      stock_movements: {
        Row: {
          asset_id: string | null
          created_at: string
          created_by: string | null
          id: string
          item_description: string | null
          location: string | null
          movement_date: string
          movement_type: string
          notes: string | null
          quantity: number
          reference_id: string | null
          reference_number: string | null
          reference_type: string | null
          serial_number: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          asset_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          item_description?: string | null
          location?: string | null
          movement_date?: string
          movement_type: string
          notes?: string | null
          quantity?: number
          reference_id?: string | null
          reference_number?: string | null
          reference_type?: string | null
          serial_number?: string | null
          user_id?: string | null
        }
        Update: {
          asset_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          item_description?: string | null
          location?: string | null
          movement_date?: string
          movement_type?: string
          notes?: string | null
          quantity?: number
          reference_id?: string | null
          reference_number?: string | null
          reference_type?: string | null
          serial_number?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "stock_movements_asset_id_fkey"
            columns: ["asset_id"]
            isOneToOne: false
            referencedRelation: "assets"
            referencedColumns: ["id"]
          },
        ]
      }
      stock_transfer_items: {
        Row: {
          asset_id: string | null
          created_at: string
          created_by: string | null
          id: string
          item_description: string | null
          quantity: number
          serial_number: string | null
          transfer_id: string
        }
        ComputedFields: never
        Insert: {
          asset_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          item_description?: string | null
          quantity?: number
          serial_number?: string | null
          transfer_id: string
        }
        Update: {
          asset_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          item_description?: string | null
          quantity?: number
          serial_number?: string | null
          transfer_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "stock_transfer_items_asset_id_fkey"
            columns: ["asset_id"]
            isOneToOne: false
            referencedRelation: "assets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_transfer_items_transfer_id_fkey"
            columns: ["transfer_id"]
            isOneToOne: false
            referencedRelation: "stock_transfers"
            referencedColumns: ["id"]
          },
        ]
      }
      stock_transfers: {
        Row: {
          created_at: string
          from_warehouse_id: string | null
          id: string
          initiated_by: string | null
          notes: string | null
          status: string
          to_warehouse_id: string | null
          transfer_date: string
          transfer_number: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          from_warehouse_id?: string | null
          id?: string
          initiated_by?: string | null
          notes?: string | null
          status?: string
          to_warehouse_id?: string | null
          transfer_date?: string
          transfer_number: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          from_warehouse_id?: string | null
          id?: string
          initiated_by?: string | null
          notes?: string | null
          status?: string
          to_warehouse_id?: string | null
          transfer_date?: string
          transfer_number?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "stock_transfers_from_warehouse_id_fkey"
            columns: ["from_warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_transfers_to_warehouse_id_fkey"
            columns: ["to_warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["id"]
          },
        ]
      }
      ticket_comments: {
        Row: {
          comment: string
          created_at: string
          id: string
          ticket_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          comment: string
          created_at?: string
          id?: string
          ticket_id: string
          user_id: string
        }
        Update: {
          comment?: string
          created_at?: string
          id?: string
          ticket_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ticket_comments_ticket_id_fkey"
            columns: ["ticket_id"]
            isOneToOne: false
            referencedRelation: "tickets"
            referencedColumns: ["id"]
          },
        ]
      }
      tickets: {
        Row: {
          asset_id: string | null
          asset_make: string | null
          asset_model: string | null
          assigned_to: string | null
          assigned_to_name: string | null
          attachment_url: string | null
          category: string | null
          closed_at: string | null
          created_at: string
          created_by: string
          department: string | null
          description: string | null
          designation: string | null
          due_at: string | null
          employee_id: string
          employee_name: string
          first_response_at: string | null
          id: string
          impact: string | null
          kb_article_id: string | null
          priority: Database["public"]["Enums"]["ticket_priority"]
          purchase_date: string | null
          resolution_notes: string | null
          resolved_at: string | null
          serial_number: string | null
          sla_policy_id: string | null
          status: Database["public"]["Enums"]["ticket_status"]
          subcategory: string | null
          ticket_number: string
          ticket_type: Database["public"]["Enums"]["ticket_type"]
          updated_at: string
          urgency: string | null
          warranty_period: string | null
        }
        ComputedFields: never
        Insert: {
          asset_id?: string | null
          asset_make?: string | null
          asset_model?: string | null
          assigned_to?: string | null
          assigned_to_name?: string | null
          attachment_url?: string | null
          category?: string | null
          closed_at?: string | null
          created_at?: string
          created_by: string
          department?: string | null
          description?: string | null
          designation?: string | null
          due_at?: string | null
          employee_id: string
          employee_name: string
          first_response_at?: string | null
          id?: string
          impact?: string | null
          kb_article_id?: string | null
          priority?: Database["public"]["Enums"]["ticket_priority"]
          purchase_date?: string | null
          resolution_notes?: string | null
          resolved_at?: string | null
          serial_number?: string | null
          sla_policy_id?: string | null
          status?: Database["public"]["Enums"]["ticket_status"]
          subcategory?: string | null
          ticket_number: string
          ticket_type: Database["public"]["Enums"]["ticket_type"]
          updated_at?: string
          urgency?: string | null
          warranty_period?: string | null
        }
        Update: {
          asset_id?: string | null
          asset_make?: string | null
          asset_model?: string | null
          assigned_to?: string | null
          assigned_to_name?: string | null
          attachment_url?: string | null
          category?: string | null
          closed_at?: string | null
          created_at?: string
          created_by?: string
          department?: string | null
          description?: string | null
          designation?: string | null
          due_at?: string | null
          employee_id?: string
          employee_name?: string
          first_response_at?: string | null
          id?: string
          impact?: string | null
          kb_article_id?: string | null
          priority?: Database["public"]["Enums"]["ticket_priority"]
          purchase_date?: string | null
          resolution_notes?: string | null
          resolved_at?: string | null
          serial_number?: string | null
          sla_policy_id?: string | null
          status?: Database["public"]["Enums"]["ticket_status"]
          subcategory?: string | null
          ticket_number?: string
          ticket_type?: Database["public"]["Enums"]["ticket_type"]
          updated_at?: string
          urgency?: string | null
          warranty_period?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "tickets_asset_id_fkey"
            columns: ["asset_id"]
            isOneToOne: false
            referencedRelation: "assets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tickets_kb_article_id_fkey"
            columns: ["kb_article_id"]
            isOneToOne: false
            referencedRelation: "help_articles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tickets_sla_policy_id_fkey"
            columns: ["sla_policy_id"]
            isOneToOne: false
            referencedRelation: "sla_policies"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          created_at: string | null
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string | null
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      vendor_onboarding_invite_audit: {
        Row: {
          actor_id: string | null
          created_at: string
          event: string
          id: string
          invite_id: string
          metadata: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          created_at?: string
          event: string
          id?: string
          invite_id: string
          metadata?: NonNullable<Json>
        }
        Update: {
          actor_id?: string | null
          created_at?: string
          event?: string
          id?: string
          invite_id?: string
          metadata?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "vendor_onboarding_invite_audit_invite_id_fkey"
            columns: ["invite_id"]
            isOneToOne: false
            referencedRelation: "vendor_onboarding_invites"
            referencedColumns: ["id"]
          },
        ]
      }
      vendor_onboarding_invites: {
        Row: {
          created_at: string
          created_by: string | null
          created_request_id: string | null
          email: string | null
          email_sent_at: string | null
          expires_at: string
          id: string
          last_opened_at: string | null
          notes: string | null
          open_count: number
          replaced_by_invite_id: string | null
          revoke_reason: string | null
          revoked_at: string | null
          revoked_by: string | null
          status: string
          token: string
          updated_at: string
          used_at: string | null
          vendor_name: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          created_request_id?: string | null
          email?: string | null
          email_sent_at?: string | null
          expires_at?: string
          id?: string
          last_opened_at?: string | null
          notes?: string | null
          open_count?: number
          replaced_by_invite_id?: string | null
          revoke_reason?: string | null
          revoked_at?: string | null
          revoked_by?: string | null
          status?: string
          token: string
          updated_at?: string
          used_at?: string | null
          vendor_name?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          created_request_id?: string | null
          email?: string | null
          email_sent_at?: string | null
          expires_at?: string
          id?: string
          last_opened_at?: string | null
          notes?: string | null
          open_count?: number
          replaced_by_invite_id?: string | null
          revoke_reason?: string | null
          revoked_at?: string | null
          revoked_by?: string | null
          status?: string
          token?: string
          updated_at?: string
          used_at?: string | null
          vendor_name?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "vendor_onboarding_invites_created_request_id_fkey"
            columns: ["created_request_id"]
            isOneToOne: false
            referencedRelation: "vendor_onboarding_requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_onboarding_invites_replaced_by_invite_id_fkey"
            columns: ["replaced_by_invite_id"]
            isOneToOne: false
            referencedRelation: "vendor_onboarding_invites"
            referencedColumns: ["id"]
          },
        ]
      }
      vendor_onboarding_requests: {
        Row: {
          address_line1: string | null
          address_line2: string | null
          bank_account_number: string | null
          bank_branch: string | null
          bank_ifsc: string | null
          bank_name: string | null
          category: string | null
          certifications: string | null
          city: string | null
          contact_email: string | null
          contact_person: string | null
          contact_phone: string | null
          country: string | null
          created_at: string
          created_vendor_id: string | null
          documents: NonNullable<Json>
          gst_number: string | null
          id: string
          notes: string | null
          pan_number: string | null
          rejection_reason: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          state: string | null
          status: string
          submitted_at: string | null
          submitted_by: string | null
          tax_id: string | null
          updated_at: string
          vendor_name: string
          website: string | null
          zip_code: string | null
        }
        ComputedFields: never
        Insert: {
          address_line1?: string | null
          address_line2?: string | null
          bank_account_number?: string | null
          bank_branch?: string | null
          bank_ifsc?: string | null
          bank_name?: string | null
          category?: string | null
          certifications?: string | null
          city?: string | null
          contact_email?: string | null
          contact_person?: string | null
          contact_phone?: string | null
          country?: string | null
          created_at?: string
          created_vendor_id?: string | null
          documents?: NonNullable<Json>
          gst_number?: string | null
          id?: string
          notes?: string | null
          pan_number?: string | null
          rejection_reason?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          state?: string | null
          status?: string
          submitted_at?: string | null
          submitted_by?: string | null
          tax_id?: string | null
          updated_at?: string
          vendor_name: string
          website?: string | null
          zip_code?: string | null
        }
        Update: {
          address_line1?: string | null
          address_line2?: string | null
          bank_account_number?: string | null
          bank_branch?: string | null
          bank_ifsc?: string | null
          bank_name?: string | null
          category?: string | null
          certifications?: string | null
          city?: string | null
          contact_email?: string | null
          contact_person?: string | null
          contact_phone?: string | null
          country?: string | null
          created_at?: string
          created_vendor_id?: string | null
          documents?: NonNullable<Json>
          gst_number?: string | null
          id?: string
          notes?: string | null
          pan_number?: string | null
          rejection_reason?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          state?: string | null
          status?: string
          submitted_at?: string | null
          submitted_by?: string | null
          tax_id?: string | null
          updated_at?: string
          vendor_name?: string
          website?: string | null
          zip_code?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "vendor_onboarding_requests_created_vendor_id_fkey"
            columns: ["created_vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      vendor_payments: {
        Row: {
          budget_id: string | null
          cost_center: string | null
          created_at: string | null
          department: string | null
          expense_class: string | null
          id: string
          invoice_id: string | null
          payment_amount: number
          payment_date: string
          payment_mode: string | null
          project_code: string | null
          transaction_reference: string | null
          updated_at: string | null
          vendor_id: string
        }
        ComputedFields: never
        Insert: {
          budget_id?: string | null
          cost_center?: string | null
          created_at?: string | null
          department?: string | null
          expense_class?: string | null
          id?: string
          invoice_id?: string | null
          payment_amount: number
          payment_date: string
          payment_mode?: string | null
          project_code?: string | null
          transaction_reference?: string | null
          updated_at?: string | null
          vendor_id: string
        }
        Update: {
          budget_id?: string | null
          cost_center?: string | null
          created_at?: string | null
          department?: string | null
          expense_class?: string | null
          id?: string
          invoice_id?: string | null
          payment_amount?: number
          payment_date?: string
          payment_mode?: string | null
          project_code?: string | null
          transaction_reference?: string | null
          updated_at?: string | null
          vendor_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "vendor_payments_budget_id_fkey"
            columns: ["budget_id"]
            isOneToOne: false
            referencedRelation: "budgets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_payments_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_payments_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      vendors: {
        Row: {
          address_line1: string | null
          address_line2: string | null
          city: string | null
          contact_email: string | null
          contact_person: string | null
          contact_phone: string | null
          country: string | null
          created_at: string | null
          id: string
          state: string | null
          updated_at: string | null
          vendor_name: string
          zip_code: string | null
        }
        ComputedFields: never
        Insert: {
          address_line1?: string | null
          address_line2?: string | null
          city?: string | null
          contact_email?: string | null
          contact_person?: string | null
          contact_phone?: string | null
          country?: string | null
          created_at?: string | null
          id?: string
          state?: string | null
          updated_at?: string | null
          vendor_name: string
          zip_code?: string | null
        }
        Update: {
          address_line1?: string | null
          address_line2?: string | null
          city?: string | null
          contact_email?: string | null
          contact_person?: string | null
          contact_phone?: string | null
          country?: string | null
          created_at?: string | null
          id?: string
          state?: string | null
          updated_at?: string | null
          vendor_name?: string
          zip_code?: string | null
        }
        Relationships: []
      }
      warehouse_locations: {
        Row: {
          bin: string | null
          capacity: number | null
          created_at: string
          created_by: string | null
          id: string
          notes: string | null
          rack: string | null
          shelf: string | null
          warehouse_id: string
          zone: string | null
        }
        ComputedFields: never
        Insert: {
          bin?: string | null
          capacity?: number | null
          created_at?: string
          created_by?: string | null
          id?: string
          notes?: string | null
          rack?: string | null
          shelf?: string | null
          warehouse_id: string
          zone?: string | null
        }
        Update: {
          bin?: string | null
          capacity?: number | null
          created_at?: string
          created_by?: string | null
          id?: string
          notes?: string | null
          rack?: string | null
          shelf?: string | null
          warehouse_id?: string
          zone?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "warehouse_locations_warehouse_id_fkey"
            columns: ["warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["id"]
          },
        ]
      }
      warehouses: {
        Row: {
          address: string | null
          city: string | null
          code: string
          country: string | null
          created_at: string
          created_by: string | null
          id: string
          is_active: boolean
          manager_id: string | null
          manager_name: string | null
          name: string
          notes: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          city?: string | null
          code: string
          country?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          is_active?: boolean
          manager_id?: string | null
          manager_name?: string | null
          name: string
          notes?: string | null
          updated_at?: string
        }
        Update: {
          address?: string | null
          city?: string | null
          code?: string
          country?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          is_active?: boolean
          manager_id?: string | null
          manager_name?: string | null
          name?: string
          notes?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      warranties: {
        Row: {
          alert_days: number
          amc_contract_id: string | null
          asset_id: string | null
          contract_id: string | null
          cost: number | null
          coverage_level: string | null
          created_at: string
          created_by: string | null
          currency: string | null
          end_date: string | null
          id: string
          last_alert_sent_at: string | null
          make: string | null
          model: string | null
          notes: string | null
          policy_number: string | null
          provider: string | null
          serial_number: string | null
          source: string
          start_date: string | null
          status: string
          support_level: string | null
          updated_at: string
          vendor_id: string | null
          warranty_type: string
        }
        ComputedFields: never
        Insert: {
          alert_days?: number
          amc_contract_id?: string | null
          asset_id?: string | null
          contract_id?: string | null
          cost?: number | null
          coverage_level?: string | null
          created_at?: string
          created_by?: string | null
          currency?: string | null
          end_date?: string | null
          id?: string
          last_alert_sent_at?: string | null
          make?: string | null
          model?: string | null
          notes?: string | null
          policy_number?: string | null
          provider?: string | null
          serial_number?: string | null
          source?: string
          start_date?: string | null
          status?: string
          support_level?: string | null
          updated_at?: string
          vendor_id?: string | null
          warranty_type?: string
        }
        Update: {
          alert_days?: number
          amc_contract_id?: string | null
          asset_id?: string | null
          contract_id?: string | null
          cost?: number | null
          coverage_level?: string | null
          created_at?: string
          created_by?: string | null
          currency?: string | null
          end_date?: string | null
          id?: string
          last_alert_sent_at?: string | null
          make?: string | null
          model?: string | null
          notes?: string | null
          policy_number?: string | null
          provider?: string | null
          serial_number?: string | null
          source?: string
          start_date?: string | null
          status?: string
          support_level?: string | null
          updated_at?: string
          vendor_id?: string | null
          warranty_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "warranties_amc_contract_id_fkey"
            columns: ["amc_contract_id"]
            isOneToOne: false
            referencedRelation: "amc_contracts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "warranties_asset_id_fkey"
            columns: ["asset_id"]
            isOneToOne: false
            referencedRelation: "assets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "warranties_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contracts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "warranties_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      warranty_claims: {
        Row: {
          asset_id: string | null
          attachments: Json | null
          claim_number: string
          claim_type: string
          cost_borne: number | null
          cost_covered: number | null
          created_at: string
          created_by: string | null
          id: string
          issue_description: string | null
          priority: string
          replacement_serial: string | null
          reported_at: string
          resolution: string | null
          resolved_at: string | null
          status: string
          updated_at: string
          vendor_id: string | null
          vendor_notes: string | null
          vendor_reference: string | null
          warranty_id: string | null
        }
        ComputedFields: never
        Insert: {
          asset_id?: string | null
          attachments?: Json | null
          claim_number?: string
          claim_type?: string
          cost_borne?: number | null
          cost_covered?: number | null
          created_at?: string
          created_by?: string | null
          id?: string
          issue_description?: string | null
          priority?: string
          replacement_serial?: string | null
          reported_at?: string
          resolution?: string | null
          resolved_at?: string | null
          status?: string
          updated_at?: string
          vendor_id?: string | null
          vendor_notes?: string | null
          vendor_reference?: string | null
          warranty_id?: string | null
        }
        Update: {
          asset_id?: string | null
          attachments?: Json | null
          claim_number?: string
          claim_type?: string
          cost_borne?: number | null
          cost_covered?: number | null
          created_at?: string
          created_by?: string | null
          id?: string
          issue_description?: string | null
          priority?: string
          replacement_serial?: string | null
          reported_at?: string
          resolution?: string | null
          resolved_at?: string | null
          status?: string
          updated_at?: string
          vendor_id?: string | null
          vendor_notes?: string | null
          vendor_reference?: string | null
          warranty_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "warranty_claims_asset_id_fkey"
            columns: ["asset_id"]
            isOneToOne: false
            referencedRelation: "assets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "warranty_claims_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "warranty_claims_warranty_id_fkey"
            columns: ["warranty_id"]
            isOneToOne: false
            referencedRelation: "warranties"
            referencedColumns: ["id"]
          },
        ]
      }
      warranty_portal_invites: {
        Row: {
          claim_id: string | null
          created_at: string
          created_by: string | null
          expires_at: string
          id: string
          revoked_at: string | null
          revoked_by: string | null
          token: string
          updated_at: string
          used_at: string | null
          vendor_email: string | null
          vendor_id: string | null
        }
        ComputedFields: never
        Insert: {
          claim_id?: string | null
          created_at?: string
          created_by?: string | null
          expires_at?: string
          id?: string
          revoked_at?: string | null
          revoked_by?: string | null
          token?: string
          updated_at?: string
          used_at?: string | null
          vendor_email?: string | null
          vendor_id?: string | null
        }
        Update: {
          claim_id?: string | null
          created_at?: string
          created_by?: string | null
          expires_at?: string
          id?: string
          revoked_at?: string | null
          revoked_by?: string | null
          token?: string
          updated_at?: string
          used_at?: string | null
          vendor_email?: string | null
          vendor_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "warranty_portal_invites_claim_id_fkey"
            columns: ["claim_id"]
            isOneToOne: false
            referencedRelation: "warranty_claims"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "warranty_portal_invites_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      warranty_service_history: {
        Row: {
          asset_id: string | null
          claim_id: string | null
          cost: number | null
          covered_under_warranty: boolean
          created_at: string
          created_by: string | null
          description: string | null
          downtime_hours: number | null
          engineer_name: string | null
          id: string
          next_service_due: string | null
          parts_replaced: string | null
          service_date: string
          service_type: string
          source: string
          updated_at: string
          vendor_id: string | null
          warranty_id: string | null
        }
        ComputedFields: never
        Insert: {
          asset_id?: string | null
          claim_id?: string | null
          cost?: number | null
          covered_under_warranty?: boolean
          created_at?: string
          created_by?: string | null
          description?: string | null
          downtime_hours?: number | null
          engineer_name?: string | null
          id?: string
          next_service_due?: string | null
          parts_replaced?: string | null
          service_date?: string
          service_type?: string
          source?: string
          updated_at?: string
          vendor_id?: string | null
          warranty_id?: string | null
        }
        Update: {
          asset_id?: string | null
          claim_id?: string | null
          cost?: number | null
          covered_under_warranty?: boolean
          created_at?: string
          created_by?: string | null
          description?: string | null
          downtime_hours?: number | null
          engineer_name?: string | null
          id?: string
          next_service_due?: string | null
          parts_replaced?: string | null
          service_date?: string
          service_type?: string
          source?: string
          updated_at?: string
          vendor_id?: string | null
          warranty_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "warranty_service_history_asset_id_fkey"
            columns: ["asset_id"]
            isOneToOne: false
            referencedRelation: "assets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "warranty_service_history_claim_id_fkey"
            columns: ["claim_id"]
            isOneToOne: false
            referencedRelation: "warranty_claims"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "warranty_service_history_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "warranty_service_history_warranty_id_fkey"
            columns: ["warranty_id"]
            isOneToOne: false
            referencedRelation: "warranties"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      three_way_match: {
        Row: {
          grn_accepted_value: number | null
          invoice_total: number | null
          match_status: string | null
          po_id: string | null
          po_number: string | null
          po_total: number | null
          vendor_id: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "purchase_orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Functions: {
      can_approve_pr: {
        Args: { _pr_id: string; _step: number }
        Returns: boolean
      }
      gen_seq_number: { Args: { prefix: string; seq: string }; Returns: string }
      generate_contract_number: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      generate_grn_number: { Args: Record<PropertyKey, never>; Returns: string }
      generate_po_number: { Args: Record<PropertyKey, never>; Returns: string }
      generate_prn_number: { Args: Record<PropertyKey, never>; Returns: string }
      generate_shipment_number: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      generate_warranty_claim_number: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      get_active_delegate: { Args: { _user_id: string }; Returns: string }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      is_admin_or_manager: { Args: { _user_id: string }; Returns: boolean }
      log_audit_entry: {
        Args: {
          _action: string
          _new_data?: Json
          _old_data?: Json
          _record_id: string
          _table_name: string
          _user_agent?: string
        }
        Returns: undefined
      }
    }
    Enums: {
      app_role: "admin" | "manager" | "user"
      ticket_priority: "Low" | "Medium" | "High" | "Critical"
      ticket_status: "Open" | "In Progress" | "Closed"
      ticket_type:
        | "Asset Allocation"
        | "Software Licensing"
        | "Asset Replacement"
        | "Asset Handover"
        | "Asset Write Off"
      write_off_reason:
        | "Employee Absconding"
        | "Laptop Theft"
        | "Misplaced"
        | "Unable to track or Missing"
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
      app_role: ["admin", "manager", "user"],
      ticket_priority: ["Low", "Medium", "High", "Critical"],
      ticket_status: ["Open", "In Progress", "Closed"],
      ticket_type: [
        "Asset Allocation",
        "Software Licensing",
        "Asset Replacement",
        "Asset Handover",
        "Asset Write Off",
      ],
      write_off_reason: [
        "Employee Absconding",
        "Laptop Theft",
        "Misplaced",
        "Unable to track or Missing",
      ],
    },
  },
} as const
