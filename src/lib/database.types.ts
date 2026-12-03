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
  graphql_public: {
    Tables: {
      [_ in never]: never
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      graphql: {
        Args: {
          extensions?: Json
          operationName?: string
          query?: string
          variables?: Json
        }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
  public: {
    Tables: {
      anamnese_intakes: {
        Row: {
          consent_text_sha256: string | null
          consent_text_snapshot: string | null
          consent_version: string | null
          controller_name_snapshot: string | null
          created_at: string
          created_by: string
          expires_at: string
          id: string
          kind: string
          org_id: string
          payload: Json | null
          purged_at: string | null
          registration: Json | null
          resulting_anamnese_id: string | null
          resulting_subject_id: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          signer_kind: string | null
          signer_name: string | null
          spec_version: string
          status: string
          subject_id: string | null
          submit_user_agent: string | null
          submitted_at: string | null
          token_hash: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          consent_text_sha256?: string | null
          consent_text_snapshot?: string | null
          consent_version?: string | null
          controller_name_snapshot?: string | null
          created_at?: string
          created_by?: string
          expires_at: string
          id?: string
          kind?: string
          org_id: string
          payload?: Json | null
          purged_at?: string | null
          registration?: Json | null
          resulting_anamnese_id?: string | null
          resulting_subject_id?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          signer_kind?: string | null
          signer_name?: string | null
          spec_version: string
          status?: string
          subject_id?: string | null
          submit_user_agent?: string | null
          submitted_at?: string | null
          token_hash: string
          updated_at?: string
        }
        Update: {
          consent_text_sha256?: string | null
          consent_text_snapshot?: string | null
          consent_version?: string | null
          controller_name_snapshot?: string | null
          created_at?: string
          created_by?: string
          expires_at?: string
          id?: string
          kind?: string
          org_id?: string
          payload?: Json | null
          purged_at?: string | null
          registration?: Json | null
          resulting_anamnese_id?: string | null
          resulting_subject_id?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          signer_kind?: string | null
          signer_name?: string | null
          spec_version?: string
          status?: string
          subject_id?: string | null
          submit_user_agent?: string | null
          submitted_at?: string | null
          token_hash?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "anamnese_intakes_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "anamnese_intakes_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "anamnese_intakes_resulting_anamnese_id_fkey"
            columns: ["resulting_anamnese_id"]
            isOneToOne: false
            referencedRelation: "anamneses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "anamnese_intakes_resulting_subject_id_fkey"
            columns: ["resulting_subject_id"]
            isOneToOne: false
            referencedRelation: "subjects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "anamnese_intakes_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "anamnese_intakes_subject_id_fkey"
            columns: ["subject_id"]
            isOneToOne: false
            referencedRelation: "subjects"
            referencedColumns: ["id"]
          },
        ]
      }
      anamneses: {
        Row: {
          assessed_at: string
          created_at: string
          evaluator_id: string
          flag_encaminhamento: boolean
          id: string
          liberacao_medica: string
          liberacao_medica_em: string | null
          liberacao_medica_obs: string | null
          liberacao_medica_por: string | null
          liberacao_medica_registrada_em: string | null
          liberacao_medica_validade: string | null
          liberado: boolean
          nivel_encaminhamento: string
          org_id: string
          payload: NonNullable<Json>
          spec_version: string
          subject_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          assessed_at?: string
          created_at?: string
          evaluator_id?: string
          flag_encaminhamento: boolean
          id?: string
          liberacao_medica?: string
          liberacao_medica_em?: string | null
          liberacao_medica_obs?: string | null
          liberacao_medica_por?: string | null
          liberacao_medica_registrada_em?: string | null
          liberacao_medica_validade?: string | null
          liberado: boolean
          nivel_encaminhamento: string
          org_id: string
          payload: NonNullable<Json>
          spec_version: string
          subject_id: string
          updated_at?: string
        }
        Update: {
          assessed_at?: string
          created_at?: string
          evaluator_id?: string
          flag_encaminhamento?: boolean
          id?: string
          liberacao_medica?: string
          liberacao_medica_em?: string | null
          liberacao_medica_obs?: string | null
          liberacao_medica_por?: string | null
          liberacao_medica_registrada_em?: string | null
          liberacao_medica_validade?: string | null
          liberado?: boolean
          nivel_encaminhamento?: string
          org_id?: string
          payload?: NonNullable<Json>
          spec_version?: string
          subject_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "anamneses_evaluator_id_fkey"
            columns: ["evaluator_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "anamneses_liberacao_medica_por_fkey"
            columns: ["liberacao_medica_por"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "anamneses_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "anamneses_subject_id_fkey"
            columns: ["subject_id"]
            isOneToOne: false
            referencedRelation: "subjects"
            referencedColumns: ["id"]
          },
        ]
      }
      appointments: {
        Row: {
          created_at: string
          duration_min: number
          evaluator_id: string
          id: string
          location: string | null
          notes: string | null
          org_id: string
          starts_at: string
          subject_id: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          duration_min?: number
          evaluator_id?: string
          id?: string
          location?: string | null
          notes?: string | null
          org_id: string
          starts_at: string
          subject_id: string
          title?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          duration_min?: number
          evaluator_id?: string
          id?: string
          location?: string | null
          notes?: string | null
          org_id?: string
          starts_at?: string
          subject_id?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "appointments_evaluator_id_fkey"
            columns: ["evaluator_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointments_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointments_subject_id_fkey"
            columns: ["subject_id"]
            isOneToOne: false
            referencedRelation: "subjects"
            referencedColumns: ["id"]
          },
        ]
      }
      assessments: {
        Row: {
          assessed_at: string
          created_at: string
          engine_version: string | null
          evaluator_id: string
          height_cm: number
          id: string
          medications: string | null
          notes: string | null
          org_id: string
          protocol_id: string | null
          results: Json | null
          subject_id: string
          updated_at: string
          weight_kg: number
        }
        ComputedFields: never
        Insert: {
          assessed_at?: string
          created_at?: string
          engine_version?: string | null
          evaluator_id?: string
          height_cm: number
          id?: string
          medications?: string | null
          notes?: string | null
          org_id: string
          protocol_id?: string | null
          results?: Json | null
          subject_id: string
          updated_at?: string
          weight_kg: number
        }
        Update: {
          assessed_at?: string
          created_at?: string
          engine_version?: string | null
          evaluator_id?: string
          height_cm?: number
          id?: string
          medications?: string | null
          notes?: string | null
          org_id?: string
          protocol_id?: string | null
          results?: Json | null
          subject_id?: string
          updated_at?: string
          weight_kg?: number
        }
        Relationships: [
          {
            foreignKeyName: "assessments_evaluator_id_fkey"
            columns: ["evaluator_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assessments_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assessments_subject_id_fkey"
            columns: ["subject_id"]
            isOneToOne: false
            referencedRelation: "subjects"
            referencedColumns: ["id"]
          },
        ]
      }
      audit_logs: {
        Row: {
          action: string
          at: string
          id: number
          org_id: string | null
          row_id: string | null
          table_name: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          at?: string
          id?: never
          org_id?: string | null
          row_id?: string | null
          table_name: string
          user_id?: string | null
        }
        Update: {
          action?: string
          at?: string
          id?: never
          org_id?: string | null
          row_id?: string | null
          table_name?: string
          user_id?: string | null
        }
        Relationships: []
      }
      billing_checkouts: {
        Row: {
          billing_cycle: string
          created_at: string
          id: string
          org_id: string
          plan_id: string
          value_brl: number
        }
        ComputedFields: never
        Insert: {
          billing_cycle: string
          created_at?: string
          id: string
          org_id: string
          plan_id: string
          value_brl: number
        }
        Update: {
          billing_cycle?: string
          created_at?: string
          id?: string
          org_id?: string
          plan_id?: string
          value_brl?: number
        }
        Relationships: [
          {
            foreignKeyName: "billing_checkouts_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "billing_checkouts_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "plans"
            referencedColumns: ["id"]
          },
        ]
      }
      billing_events: {
        Row: {
          event: string
          id: string
          org_id: string | null
          outcome: string | null
          payment_id: string | null
          received_at: string
          subscription_id: string | null
        }
        ComputedFields: never
        Insert: {
          event: string
          id: string
          org_id?: string | null
          outcome?: string | null
          payment_id?: string | null
          received_at?: string
          subscription_id?: string | null
        }
        Update: {
          event?: string
          id?: string
          org_id?: string | null
          outcome?: string | null
          payment_id?: string | null
          received_at?: string
          subscription_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "billing_events_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      billing_locks: {
        Row: {
          locked_until: string
          org_id: string
          token: string
        }
        ComputedFields: never
        Insert: {
          locked_until: string
          org_id: string
          token: string
        }
        Update: {
          locked_until?: string
          org_id?: string
          token?: string
        }
        Relationships: [
          {
            foreignKeyName: "billing_locks_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: true
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      billing_pending_cancellations: {
        Row: {
          attempts: number
          created_at: string
          last_error: string | null
          next_attempt_at: string
          org_id: string | null
          subscription_id: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          created_at?: string
          last_error?: string | null
          next_attempt_at?: string
          org_id?: string | null
          subscription_id: string
        }
        Update: {
          attempts?: number
          created_at?: string
          last_error?: string | null
          next_attempt_at?: string
          org_id?: string | null
          subscription_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "billing_pending_cancellations_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      circumference_readings: {
        Row: {
          assessment_id: string
          created_at: string
          id: string
          is_custom: boolean
          org_id: string
          site: string
          value_cm: number
        }
        ComputedFields: never
        Insert: {
          assessment_id: string
          created_at?: string
          id?: string
          is_custom?: boolean
          org_id: string
          site: string
          value_cm: number
        }
        Update: {
          assessment_id?: string
          created_at?: string
          id?: string
          is_custom?: boolean
          org_id?: string
          site?: string
          value_cm?: number
        }
        Relationships: [
          {
            foreignKeyName: "circumference_readings_assessment_id_fkey"
            columns: ["assessment_id"]
            isOneToOne: false
            referencedRelation: "assessments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "circumference_readings_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      client_errors: {
        Row: {
          at: string
          id: number
          message: string
          org_id: string
          source: string
          source_ref: string | null
          stack: string | null
          url: string | null
          user_agent: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          at?: string
          id?: never
          message: string
          org_id: string
          source?: string
          source_ref?: string | null
          stack?: string | null
          url?: string | null
          user_agent?: string | null
          user_id?: string | null
        }
        Update: {
          at?: string
          id?: never
          message?: string
          org_id?: string
          source?: string
          source_ref?: string | null
          stack?: string | null
          url?: string | null
          user_agent?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "client_errors_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_errors_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      consent_records: {
        Row: {
          collected_by: string
          consent_text_sha256: string
          consent_text_snapshot: string | null
          consent_version: string
          controller_name_snapshot: string | null
          granted_at: string
          id: string
          org_id: string
          revoked_at: string | null
          signer_kind: string
          signer_name: string
          source_intake_id: string | null
          subject_id: string
          user_agent: string | null
        }
        ComputedFields: never
        Insert: {
          collected_by: string
          consent_text_sha256: string
          consent_text_snapshot?: string | null
          consent_version: string
          controller_name_snapshot?: string | null
          granted_at?: string
          id?: string
          org_id: string
          revoked_at?: string | null
          signer_kind: string
          signer_name: string
          source_intake_id?: string | null
          subject_id: string
          user_agent?: string | null
        }
        Update: {
          collected_by?: string
          consent_text_sha256?: string
          consent_text_snapshot?: string | null
          consent_version?: string
          controller_name_snapshot?: string | null
          granted_at?: string
          id?: string
          org_id?: string
          revoked_at?: string | null
          signer_kind?: string
          signer_name?: string
          source_intake_id?: string | null
          subject_id?: string
          user_agent?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "consent_records_collected_by_fkey"
            columns: ["collected_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "consent_records_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "consent_records_source_intake_id_fkey"
            columns: ["source_intake_id"]
            isOneToOne: false
            referencedRelation: "anamnese_intakes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "consent_records_source_intake_id_fkey"
            columns: ["source_intake_id"]
            isOneToOne: false
            referencedRelation: "pending_anamnese_intakes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "consent_records_subject_id_fkey"
            columns: ["subject_id"]
            isOneToOne: false
            referencedRelation: "subjects"
            referencedColumns: ["id"]
          },
        ]
      }
      exercise_videos: {
        Row: {
          created_at: string
          created_by: string | null
          exercise_id: string
          org_id: string
          updated_at: string
          video_url: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          exercise_id: string
          org_id: string
          updated_at?: string
          video_url: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          exercise_id?: string
          org_id?: string
          updated_at?: string
          video_url?: string
        }
        Relationships: [
          {
            foreignKeyName: "exercise_videos_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "exercise_videos_exercise_id_fkey"
            columns: ["exercise_id"]
            isOneToOne: false
            referencedRelation: "exercises"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "exercise_videos_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      exercises: {
        Row: {
          additional_primary_muscles: string[]
          aliases: string[]
          catalog_video_url: string | null
          created_at: string
          created_by: string | null
          cues: string | null
          equipment: string
          id: string
          is_unilateral: boolean
          movement_pattern: string
          name: string
          org_id: string | null
          primary_muscle: string
          secondary_muscles: string[]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          additional_primary_muscles?: string[]
          aliases?: string[]
          catalog_video_url?: string | null
          created_at?: string
          created_by?: string | null
          cues?: string | null
          equipment: string
          id?: string
          is_unilateral?: boolean
          movement_pattern: string
          name: string
          org_id?: string | null
          primary_muscle: string
          secondary_muscles?: string[]
          updated_at?: string
        }
        Update: {
          additional_primary_muscles?: string[]
          aliases?: string[]
          catalog_video_url?: string | null
          created_at?: string
          created_by?: string | null
          cues?: string | null
          equipment?: string
          id?: string
          is_unilateral?: boolean
          movement_pattern?: string
          name?: string
          org_id?: string | null
          primary_muscle?: string
          secondary_muscles?: string[]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "exercises_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "exercises_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      fitness_tests: {
        Row: {
          created_at: string
          evaluator_id: string
          id: string
          measures: NonNullable<Json>
          notes: string | null
          org_id: string
          subject_id: string
          tested_at: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          evaluator_id?: string
          id?: string
          measures: NonNullable<Json>
          notes?: string | null
          org_id: string
          subject_id: string
          tested_at?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          evaluator_id?: string
          id?: string
          measures?: NonNullable<Json>
          notes?: string | null
          org_id?: string
          subject_id?: string
          tested_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "fitness_tests_evaluator_id_fkey"
            columns: ["evaluator_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fitness_tests_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fitness_tests_subject_id_fkey"
            columns: ["subject_id"]
            isOneToOne: false
            referencedRelation: "subjects"
            referencedColumns: ["id"]
          },
        ]
      }
      org_members: {
        Row: {
          created_at: string
          org_id: string
          role: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          org_id: string
          role: string
          user_id: string
        }
        Update: {
          created_at?: string
          org_id?: string
          role?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "org_members_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "org_members_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      org_subscriptions: {
        Row: {
          asaas_checkout_id: string | null
          asaas_customer_id: string | null
          asaas_subscription_id: string | null
          billing_cycle: string | null
          canceled_at: string | null
          checkout_created_at: string | null
          checkout_cycle: string | null
          checkout_plan_id: string | null
          created_at: string
          current_period_end: string | null
          org_id: string
          pending_due_date: string | null
          pending_invoice_url: string | null
          pending_payment_id: string | null
          plan_id: string
          status: string
          trial_ends_at: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          asaas_checkout_id?: string | null
          asaas_customer_id?: string | null
          asaas_subscription_id?: string | null
          billing_cycle?: string | null
          canceled_at?: string | null
          checkout_created_at?: string | null
          checkout_cycle?: string | null
          checkout_plan_id?: string | null
          created_at?: string
          current_period_end?: string | null
          org_id: string
          pending_due_date?: string | null
          pending_invoice_url?: string | null
          pending_payment_id?: string | null
          plan_id: string
          status?: string
          trial_ends_at?: string | null
          updated_at?: string
        }
        Update: {
          asaas_checkout_id?: string | null
          asaas_customer_id?: string | null
          asaas_subscription_id?: string | null
          billing_cycle?: string | null
          canceled_at?: string | null
          checkout_created_at?: string | null
          checkout_cycle?: string | null
          checkout_plan_id?: string | null
          created_at?: string
          current_period_end?: string | null
          org_id?: string
          pending_due_date?: string | null
          pending_invoice_url?: string | null
          pending_payment_id?: string | null
          plan_id?: string
          status?: string
          trial_ends_at?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "org_subscriptions_checkout_plan_id_fkey"
            columns: ["checkout_plan_id"]
            isOneToOne: false
            referencedRelation: "plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "org_subscriptions_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: true
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "org_subscriptions_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "plans"
            referencedColumns: ["id"]
          },
        ]
      }
      organizations: {
        Row: {
          contact_email: string | null
          contact_phone: string | null
          created_at: string
          evaluators_see_all: boolean
          id: string
          lifecycle_emails: boolean
          logo_path: string | null
          name: string
          pdf_accent: string | null
          subject_term: string
        }
        ComputedFields: never
        Insert: {
          contact_email?: string | null
          contact_phone?: string | null
          created_at?: string
          evaluators_see_all?: boolean
          id?: string
          lifecycle_emails?: boolean
          logo_path?: string | null
          name: string
          pdf_accent?: string | null
          subject_term?: string
        }
        Update: {
          contact_email?: string | null
          contact_phone?: string | null
          created_at?: string
          evaluators_see_all?: boolean
          id?: string
          lifecycle_emails?: boolean
          logo_path?: string | null
          name?: string
          pdf_accent?: string | null
          subject_term?: string
        }
        Relationships: []
      }
      plans: {
        Row: {
          id: string
          max_subjects: number | null
          monthly_price_brl: number | null
          name: string
          sort_order: number
          yearly_price_brl: number | null
        }
        ComputedFields: never
        Insert: {
          id: string
          max_subjects?: number | null
          monthly_price_brl?: number | null
          name: string
          sort_order?: number
          yearly_price_brl?: number | null
        }
        Update: {
          id?: string
          max_subjects?: number | null
          monthly_price_brl?: number | null
          name?: string
          sort_order?: number
          yearly_price_brl?: number | null
        }
        Relationships: []
      }
      posture_annotations: {
        Row: {
          created_at: string
          id: string
          org_id: string
          payload: NonNullable<Json>
          photo_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          org_id: string
          payload: NonNullable<Json>
          photo_id: string
        }
        Update: {
          created_at?: string
          id?: string
          org_id?: string
          payload?: NonNullable<Json>
          photo_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "posture_annotations_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "posture_annotations_photo_id_fkey"
            columns: ["photo_id"]
            isOneToOne: true
            referencedRelation: "posture_photos"
            referencedColumns: ["id"]
          },
        ]
      }
      posture_annotations_shadowed: {
        Row: {
          created_at: string
          id: string
          org_id: string
          payload: NonNullable<Json>
          photo_id: string
          shadowed_at: string
        }
        ComputedFields: never
        Insert: {
          created_at: string
          id: string
          org_id: string
          payload: NonNullable<Json>
          photo_id: string
          shadowed_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          org_id?: string
          payload?: NonNullable<Json>
          photo_id?: string
          shadowed_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "posture_annotations_shadowed_org_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "posture_annotations_shadowed_photo_fkey"
            columns: ["photo_id"]
            isOneToOne: false
            referencedRelation: "posture_photos"
            referencedColumns: ["id"]
          },
        ]
      }
      posture_photos: {
        Row: {
          category: string
          created_at: string
          custom_label: string | null
          format: string
          height: number | null
          id: string
          org_id: string
          session_id: string
          size_bytes: number | null
          storage_path: string
          thumb_path: string
          width: number | null
        }
        ComputedFields: never
        Insert: {
          category: string
          created_at?: string
          custom_label?: string | null
          format?: string
          height?: number | null
          id?: string
          org_id: string
          session_id: string
          size_bytes?: number | null
          storage_path: string
          thumb_path: string
          width?: number | null
        }
        Update: {
          category?: string
          created_at?: string
          custom_label?: string | null
          format?: string
          height?: number | null
          id?: string
          org_id?: string
          session_id?: string
          size_bytes?: number | null
          storage_path?: string
          thumb_path?: string
          width?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "posture_photos_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "posture_photos_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "posture_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      posture_sessions: {
        Row: {
          created_at: string
          evaluator_id: string
          id: string
          notes: string | null
          org_id: string
          subject_id: string
          taken_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          evaluator_id?: string
          id?: string
          notes?: string | null
          org_id: string
          subject_id: string
          taken_at?: string
        }
        Update: {
          created_at?: string
          evaluator_id?: string
          id?: string
          notes?: string | null
          org_id?: string
          subject_id?: string
          taken_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "posture_sessions_evaluator_id_fkey"
            columns: ["evaluator_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "posture_sessions_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "posture_sessions_subject_id_fkey"
            columns: ["subject_id"]
            isOneToOne: false
            referencedRelation: "subjects"
            referencedColumns: ["id"]
          },
        ]
      }
      product_events: {
        Row: {
          created_at: string
          event: string
          id: number
          org_id: string
          props: NonNullable<Json>
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          event: string
          id?: never
          org_id: string
          props?: NonNullable<Json>
          user_id?: string | null
        }
        Update: {
          created_at?: string
          event?: string
          id?: never
          org_id?: string
          props?: NonNullable<Json>
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "product_events_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_events_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          created_at: string
          full_name: string
          id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          full_name?: string
          id: string
        }
        Update: {
          created_at?: string
          full_name?: string
          id?: string
        }
        Relationships: []
      }
      skinfold_readings: {
        Row: {
          assessment_id: string
          created_at: string
          id: string
          notes: string | null
          org_id: string
          reading_1: number
          reading_2: number | null
          reading_3: number | null
          site: string
        }
        ComputedFields: never
        Insert: {
          assessment_id: string
          created_at?: string
          id?: string
          notes?: string | null
          org_id: string
          reading_1: number
          reading_2?: number | null
          reading_3?: number | null
          site: string
        }
        Update: {
          assessment_id?: string
          created_at?: string
          id?: string
          notes?: string | null
          org_id?: string
          reading_1?: number
          reading_2?: number | null
          reading_3?: number | null
          site?: string
        }
        Relationships: [
          {
            foreignKeyName: "skinfold_readings_assessment_id_fkey"
            columns: ["assessment_id"]
            isOneToOne: false
            referencedRelation: "assessments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "skinfold_readings_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      subjects: {
        Row: {
          birth_date: string
          created_at: string
          email: string | null
          evaluator_id: string
          full_name: string
          guardian_name: string | null
          guardian_relationship: string | null
          height_cm: number | null
          id: string
          is_active: boolean
          notes: string | null
          org_id: string
          phone: string | null
          sex: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          birth_date: string
          created_at?: string
          email?: string | null
          evaluator_id?: string
          full_name: string
          guardian_name?: string | null
          guardian_relationship?: string | null
          height_cm?: number | null
          id?: string
          is_active?: boolean
          notes?: string | null
          org_id: string
          phone?: string | null
          sex: string
          updated_at?: string
        }
        Update: {
          birth_date?: string
          created_at?: string
          email?: string | null
          evaluator_id?: string
          full_name?: string
          guardian_name?: string | null
          guardian_relationship?: string | null
          height_cm?: number | null
          id?: string
          is_active?: boolean
          notes?: string | null
          org_id?: string
          phone?: string | null
          sex?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "subjects_evaluator_id_fkey"
            columns: ["evaluator_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subjects_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      workout_days: {
        Row: {
          created_at: string
          id: string
          label: string
          name: string | null
          org_id: string
          plan_id: string
          position: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          label: string
          name?: string | null
          org_id: string
          plan_id: string
          position: number
        }
        Update: {
          created_at?: string
          id?: string
          label?: string
          name?: string | null
          org_id?: string
          plan_id?: string
          position?: number
        }
        Relationships: [
          {
            foreignKeyName: "workout_days_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workout_days_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "workout_plans"
            referencedColumns: ["id"]
          },
        ]
      }
      workout_exercises: {
        Row: {
          created_at: string
          day_id: string
          exercise_id: string
          group_key: string | null
          group_kind: string | null
          id: string
          notes: string | null
          org_id: string
          position: number
          reps: string | null
          rest_seconds: number | null
          rir: number | null
          sets: number
          technique: string | null
          tempo: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          day_id: string
          exercise_id: string
          group_key?: string | null
          group_kind?: string | null
          id?: string
          notes?: string | null
          org_id: string
          position: number
          reps?: string | null
          rest_seconds?: number | null
          rir?: number | null
          sets: number
          technique?: string | null
          tempo?: string | null
        }
        Update: {
          created_at?: string
          day_id?: string
          exercise_id?: string
          group_key?: string | null
          group_kind?: string | null
          id?: string
          notes?: string | null
          org_id?: string
          position?: number
          reps?: string | null
          rest_seconds?: number | null
          rir?: number | null
          sets?: number
          technique?: string | null
          tempo?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "workout_exercises_day_id_fkey"
            columns: ["day_id"]
            isOneToOne: false
            referencedRelation: "workout_days"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workout_exercises_exercise_id_fkey"
            columns: ["exercise_id"]
            isOneToOne: false
            referencedRelation: "exercises"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workout_exercises_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      workout_links: {
        Row: {
          created_at: string
          created_by: string
          expires_at: string
          id: string
          last_seen_at: string | null
          last_write_at: string | null
          org_id: string
          sessions_count: number
          status: string
          subject_id: string
          token_hash: string
          updated_at: string
          write_window_at: string | null
          writes_count: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string
          expires_at: string
          id?: string
          last_seen_at?: string | null
          last_write_at?: string | null
          org_id: string
          sessions_count?: number
          status?: string
          subject_id: string
          token_hash: string
          updated_at?: string
          write_window_at?: string | null
          writes_count?: number
        }
        Update: {
          created_at?: string
          created_by?: string
          expires_at?: string
          id?: string
          last_seen_at?: string | null
          last_write_at?: string | null
          org_id?: string
          sessions_count?: number
          status?: string
          subject_id?: string
          token_hash?: string
          updated_at?: string
          write_window_at?: string | null
          writes_count?: number
        }
        Relationships: [
          {
            foreignKeyName: "workout_links_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workout_links_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workout_links_subject_id_fkey"
            columns: ["subject_id"]
            isOneToOne: false
            referencedRelation: "subjects"
            referencedColumns: ["id"]
          },
        ]
      }
      workout_log_sets: {
        Row: {
          created_at: string
          entry_order: number | null
          exercise_id: string
          id: string
          log_id: string
          org_id: string
          reached_failure: boolean | null
          reps: number | null
          rest_seconds: number | null
          rir: number | null
          set_number: number
          weight_kg: number | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          entry_order?: number | null
          exercise_id: string
          id?: string
          log_id: string
          org_id: string
          reached_failure?: boolean | null
          reps?: number | null
          rest_seconds?: number | null
          rir?: number | null
          set_number: number
          weight_kg?: number | null
        }
        Update: {
          created_at?: string
          entry_order?: number | null
          exercise_id?: string
          id?: string
          log_id?: string
          org_id?: string
          reached_failure?: boolean | null
          reps?: number | null
          rest_seconds?: number | null
          rir?: number | null
          set_number?: number
          weight_kg?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "workout_log_sets_exercise_id_fkey"
            columns: ["exercise_id"]
            isOneToOne: false
            referencedRelation: "exercises"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workout_log_sets_log_id_fkey"
            columns: ["log_id"]
            isOneToOne: false
            referencedRelation: "workout_logs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workout_log_sets_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      workout_logs: {
        Row: {
          client_ref: string | null
          client_revision: number
          corrected_at: string | null
          created_at: string
          day_label: string | null
          feel: number | null
          id: string
          in_progress: boolean
          notes: string | null
          org_id: string
          performed_at: string
          plan_id: string
          source: string
          subject_id: string
          updated_at: string
          week_number: number | null
        }
        ComputedFields: never
        Insert: {
          client_ref?: string | null
          client_revision?: number
          corrected_at?: string | null
          created_at?: string
          day_label?: string | null
          feel?: number | null
          id?: string
          in_progress?: boolean
          notes?: string | null
          org_id: string
          performed_at?: string
          plan_id: string
          source?: string
          subject_id: string
          updated_at?: string
          week_number?: number | null
        }
        Update: {
          client_ref?: string | null
          client_revision?: number
          corrected_at?: string | null
          created_at?: string
          day_label?: string | null
          feel?: number | null
          id?: string
          in_progress?: boolean
          notes?: string | null
          org_id?: string
          performed_at?: string
          plan_id?: string
          source?: string
          subject_id?: string
          updated_at?: string
          week_number?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "workout_logs_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workout_logs_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "workout_plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workout_logs_subject_id_fkey"
            columns: ["subject_id"]
            isOneToOne: false
            referencedRelation: "subjects"
            referencedColumns: ["id"]
          },
        ]
      }
      workout_plans: {
        Row: {
          created_at: string
          evaluator_id: string
          goal: string | null
          id: string
          name: string
          notes: string | null
          org_id: string
          source_assessment_id: string | null
          source_posture_session_id: string | null
          starts_on: string | null
          status: string
          subject_id: string
          updated_at: string
          volume: Json | null
          volume_engine_version: string | null
          weekly_schedule: string[]
          weeks: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          evaluator_id?: string
          goal?: string | null
          id?: string
          name: string
          notes?: string | null
          org_id: string
          source_assessment_id?: string | null
          source_posture_session_id?: string | null
          starts_on?: string | null
          status?: string
          subject_id: string
          updated_at?: string
          volume?: Json | null
          volume_engine_version?: string | null
          weekly_schedule?: string[]
          weeks?: number
        }
        Update: {
          created_at?: string
          evaluator_id?: string
          goal?: string | null
          id?: string
          name?: string
          notes?: string | null
          org_id?: string
          source_assessment_id?: string | null
          source_posture_session_id?: string | null
          starts_on?: string | null
          status?: string
          subject_id?: string
          updated_at?: string
          volume?: Json | null
          volume_engine_version?: string | null
          weekly_schedule?: string[]
          weeks?: number
        }
        Relationships: [
          {
            foreignKeyName: "workout_plans_evaluator_id_fkey"
            columns: ["evaluator_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workout_plans_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workout_plans_source_assessment_id_fkey"
            columns: ["source_assessment_id"]
            isOneToOne: false
            referencedRelation: "assessments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workout_plans_source_posture_session_id_fkey"
            columns: ["source_posture_session_id"]
            isOneToOne: false
            referencedRelation: "posture_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workout_plans_subject_id_fkey"
            columns: ["subject_id"]
            isOneToOne: false
            referencedRelation: "subjects"
            referencedColumns: ["id"]
          },
        ]
      }
      workout_templates: {
        Row: {
          created_at: string
          created_by: string
          goal: string | null
          id: string
          name: string
          notes: string | null
          org_id: string
          payload: NonNullable<Json>
          updated_at: string
          weeks: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string
          goal?: string | null
          id?: string
          name: string
          notes?: string | null
          org_id: string
          payload: NonNullable<Json>
          updated_at?: string
          weeks?: number
        }
        Update: {
          created_at?: string
          created_by?: string
          goal?: string | null
          id?: string
          name?: string
          notes?: string | null
          org_id?: string
          payload?: NonNullable<Json>
          updated_at?: string
          weeks?: number
        }
        Relationships: [
          {
            foreignKeyName: "workout_templates_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workout_templates_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      workout_week_overrides: {
        Row: {
          created_at: string
          id: string
          is_skipped: boolean
          notes: string | null
          org_id: string
          plan_id: string
          reps: string | null
          rest_seconds: number | null
          rir: number | null
          sets: number | null
          week_number: number
          workout_exercise_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          is_skipped?: boolean
          notes?: string | null
          org_id: string
          plan_id: string
          reps?: string | null
          rest_seconds?: number | null
          rir?: number | null
          sets?: number | null
          week_number: number
          workout_exercise_id: string
        }
        Update: {
          created_at?: string
          id?: string
          is_skipped?: boolean
          notes?: string | null
          org_id?: string
          plan_id?: string
          reps?: string | null
          rest_seconds?: number | null
          rir?: number | null
          sets?: number | null
          week_number?: number
          workout_exercise_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "workout_week_overrides_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workout_week_overrides_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "workout_plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workout_week_overrides_workout_exercise_id_fkey"
            columns: ["workout_exercise_id"]
            isOneToOne: false
            referencedRelation: "workout_exercises"
            referencedColumns: ["id"]
          },
        ]
      }
      workout_weeks: {
        Row: {
          created_at: string
          id: string
          is_deload: boolean
          label: string | null
          notes: string | null
          org_id: string
          plan_id: string
          week_number: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          is_deload?: boolean
          label?: string | null
          notes?: string | null
          org_id: string
          plan_id: string
          week_number: number
        }
        Update: {
          created_at?: string
          id?: string
          is_deload?: boolean
          label?: string | null
          notes?: string | null
          org_id?: string
          plan_id?: string
          week_number?: number
        }
        Relationships: [
          {
            foreignKeyName: "workout_weeks_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workout_weeks_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "workout_plans"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      last_assessment_by_subject: {
        Row: {
          assessed_at: string | null
          org_id: string | null
          subject_id: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "assessments_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assessments_subject_id_fkey"
            columns: ["subject_id"]
            isOneToOne: false
            referencedRelation: "subjects"
            referencedColumns: ["id"]
          },
        ]
      }
      pending_anamnese_intakes: {
        Row: {
          id: string | null
          kind: string | null
          org_id: string | null
          subject_id: string | null
          subject_name: string | null
          submitted_at: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "anamnese_intakes_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "anamnese_intakes_subject_id_fkey"
            columns: ["subject_id"]
            isOneToOne: false
            referencedRelation: "subjects"
            referencedColumns: ["id"]
          },
        ]
      }
      workout_log_summary: {
        Row: {
          first_date: string | null
          last_date: string | null
          log_count: number | null
          org_id: string | null
          plan_id: string | null
          recent_dates: string[] | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "workout_logs_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workout_logs_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "workout_plans"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Functions: {
      accept_anamnese_intake: {
        Args: {
          p_flag: boolean
          p_intake: string
          p_liberado: boolean
          p_nivel: string
          p_subject?: Json
        }
        Returns: {
          anamnese_id: string
          subject_id: string
        }[]
      }
      app_schema_version: { Args: Record<PropertyKey, never>; Returns: string }
      billing_apply_event: {
        Args: {
          p_cycle?: string
          p_event: string
          p_event_id: string
          p_org: string
          p_payment?: Json
          p_subscription_id: string
        }
        Returns: Json
      }
      billing_cancellation_done: {
        Args: { p_subscription_id: string }
        Returns: undefined
      }
      billing_cancellation_failed: {
        Args: { p_error: string; p_subscription_id: string }
        Returns: undefined
      }
      billing_cancellations_due: {
        Args: { p_limit?: number }
        Returns: {
          subscription_id: string
        }[]
      }
      billing_change_plan: {
        Args: { p_cycle: string; p_org: string; p_plan: string }
        Returns: Json
      }
      billing_checkout_started: {
        Args: {
          p_checkout_id: string
          p_cycle: string
          p_org: string
          p_plan: string
        }
        Returns: undefined
      }
      billing_discard_pending: { Args: { p_org: string }; Returns: undefined }
      billing_find_org: {
        Args: {
          p_checkout_id: string
          p_external_reference: string
          p_subscription_id: string
        }
        Returns: string
      }
      billing_manage_org: { Args: { p_org: string }; Returns: string }
      billing_mark_canceled: { Args: { p_org: string }; Returns: undefined }
      billing_snapshot: { Args: { p_org: string }; Returns: Json }
      billing_try_lock: {
        Args: { p_org: string; p_seconds?: number }
        Returns: string
      }
      billing_unlock: {
        Args: { p_org: string; p_token: string }
        Returns: undefined
      }
      cancel_anamnese_intake: { Args: { p_intake: string }; Returns: undefined }
      create_assessment: {
        Args: {
          p_assessed_at: string
          p_circumferences: Json
          p_engine_version: string
          p_height_cm: number
          p_id?: string
          p_medications?: string
          p_notes?: string
          p_protocol_id: string
          p_results: Json
          p_skinfolds: Json
          p_subject: string
          p_weight_kg: number
        }
        Returns: {
          assessed_at: string
          created_at: string
          engine_version: string | null
          evaluator_id: string
          height_cm: number
          id: string
          medications: string | null
          notes: string | null
          org_id: string
          protocol_id: string | null
          results: Json | null
          subject_id: string
          updated_at: string
          weight_kg: number
        }
        SetofOptions: {
          from: "*"
          to: "assessments"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      create_organization: { Args: { p_name: string }; Returns: string }
      create_workout_log: {
        Args: {
          p_client_ref?: string
          p_day_label?: string
          p_notes?: string
          p_performed_at?: string
          p_plan: string
          p_sets: Json
          p_week_number?: number
        }
        Returns: {
          client_ref: string | null
          client_revision: number
          corrected_at: string | null
          created_at: string
          day_label: string | null
          feel: number | null
          id: string
          in_progress: boolean
          notes: string | null
          org_id: string
          performed_at: string
          plan_id: string
          source: string
          subject_id: string
          updated_at: string
          week_number: number | null
        }
        SetofOptions: {
          from: "*"
          to: "workout_logs"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      create_workout_plan: {
        Args: {
          p_days: Json
          p_goal?: string
          p_id?: string
          p_name: string
          p_notes?: string
          p_org: string
          p_overrides: Json
          p_source_assessment_id?: string
          p_source_posture_session_id?: string
          p_starts_on?: string
          p_status: string
          p_subject: string
          p_volume: Json
          p_volume_engine_version: string
          p_weekly_schedule: Json
          p_weeks: number
          p_weeks_meta: Json
        }
        Returns: {
          created_at: string
          evaluator_id: string
          goal: string | null
          id: string
          name: string
          notes: string | null
          org_id: string
          source_assessment_id: string | null
          source_posture_session_id: string | null
          starts_on: string | null
          status: string
          subject_id: string
          updated_at: string
          volume: Json | null
          volume_engine_version: string | null
          weekly_schedule: string[]
          weeks: number
        }
        SetofOptions: {
          from: "*"
          to: "workout_plans"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      export_subject_data: { Args: { p_subject: string }; Returns: Json }
      finalize_subject_deletion: {
        Args: { p_subject: string }
        Returns: undefined
      }
      get_anamnese_intake: {
        Args: { p_token: string }
        Returns: {
          kind: string
          org_contact_email: string
          org_contact_phone: string
          org_name: string
          spec_version: string
          subject_first_name: string
          subject_sex: string
        }[]
      }
      get_org_activation: { Args: { p_org: string }; Returns: Json }
      get_org_billing: { Args: { p_org: string }; Returns: Json }
      get_workout_for_link: { Args: { p_token: string }; Returns: Json }
      get_workout_history_for_link: {
        Args: { p_before?: string; p_limit?: number; p_token: string }
        Returns: Json
      }
      get_workout_history_page_for_link: {
        Args: {
          p_before_created_at?: string
          p_before_id?: string
          p_before_performed_at?: string
          p_limit?: number
          p_token: string
        }
        Returns: Json
      }
      get_workout_plan_for_link: {
        Args: { p_plan: string; p_token: string }
        Returns: Json
      }
      issue_workout_link: {
        Args: { p_expires_at?: string; p_subject: string; p_token_hash: string }
        Returns: {
          created_at: string
          created_by: string
          expires_at: string
          id: string
          last_seen_at: string | null
          last_write_at: string | null
          org_id: string
          sessions_count: number
          status: string
          subject_id: string
          token_hash: string
          updated_at: string
          write_window_at: string | null
          writes_count: number
        }
        SetofOptions: {
          from: "*"
          to: "workout_links"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      lifecycle_email_queue: {
        Args: Record<PropertyKey, never>
        Returns: {
          activation: Json
          email: string
          kind: string
          org_id: string
          org_name: string
          owner_name: string
          subject_term: string
          trial_ends_at: string
        }[]
      }
      log_data_action: {
        Args: {
          p_action: string
          p_org: string
          p_row_id?: string
          p_subject_id?: string
          p_table_name: string
        }
        Returns: undefined
      }
      mark_lifecycle_email_sent: {
        Args: { p_kind: string; p_org: string }
        Returns: undefined
      }
      prepare_subject_deletion: {
        Args: { p_subject: string }
        Returns: {
          storage_path: string
          thumb_path: string
        }[]
      }
      purge_client_errors: {
        Args: { p_before?: string; p_limit?: number }
        Returns: number
      }
      purge_expired_anamnese_intakes: {
        Args: { p_limit?: number }
        Returns: number
      }
      purge_expired_workout_links: {
        Args: { p_limit?: number }
        Returns: number
      }
      reject_anamnese_intake: { Args: { p_intake: string }; Returns: undefined }
      replace_assessment_readings: {
        Args: {
          p_assessment: string
          p_circumferences: Json
          p_skinfolds: Json
        }
        Returns: undefined
      }
      replace_workout_plan_children: {
        Args: { p_days: Json; p_overrides: Json; p_plan: string; p_weeks: Json }
        Returns: undefined
      }
      report_link_error: {
        Args: {
          p_kind: string
          p_message: string
          p_stack?: string
          p_token: string
          p_user_agent?: string
        }
        Returns: undefined
      }
      revoke_consent: { Args: { p_consent: string }; Returns: undefined }
      revoke_workout_link: { Args: { p_link: string }; Returns: undefined }
      save_assessment: {
        Args: {
          p_assessed_at: string
          p_assessment: string
          p_circumferences: Json
          p_engine_version: string
          p_expected_updated_at?: string
          p_height_cm: number
          p_medications?: string
          p_notes?: string
          p_protocol_id: string
          p_results: Json
          p_skinfolds: Json
          p_weight_kg: number
        }
        Returns: {
          assessed_at: string
          created_at: string
          engine_version: string | null
          evaluator_id: string
          height_cm: number
          id: string
          medications: string | null
          notes: string | null
          org_id: string
          protocol_id: string | null
          results: Json | null
          subject_id: string
          updated_at: string
          weight_kg: number
        }
        SetofOptions: {
          from: "*"
          to: "assessments"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      save_trainer_workout_session: {
        Args: {
          p_client_ref?: string
          p_day_label?: string
          p_expected_updated_at?: string
          p_in_progress: boolean
          p_log?: string
          p_notes?: string
          p_performed_at?: string
          p_plan: string
          p_sets: Json
          p_week_number?: number
        }
        Returns: {
          client_ref: string | null
          client_revision: number
          corrected_at: string | null
          created_at: string
          day_label: string | null
          feel: number | null
          id: string
          in_progress: boolean
          notes: string | null
          org_id: string
          performed_at: string
          plan_id: string
          source: string
          subject_id: string
          updated_at: string
          week_number: number | null
        }
        SetofOptions: {
          from: "*"
          to: "workout_logs"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      save_workout_plan: {
        Args: {
          p_days: Json
          p_expected_updated_at?: string
          p_goal?: string
          p_name: string
          p_notes?: string
          p_overrides: Json
          p_plan: string
          p_source_assessment_id?: string
          p_source_posture_session_id?: string
          p_starts_on?: string
          p_status: string
          p_volume: Json
          p_volume_engine_version: string
          p_weekly_schedule: Json
          p_weeks: number
          p_weeks_meta: Json
        }
        Returns: {
          created_at: string
          evaluator_id: string
          goal: string | null
          id: string
          name: string
          notes: string | null
          org_id: string
          source_assessment_id: string | null
          source_posture_session_id: string | null
          starts_on: string | null
          status: string
          subject_id: string
          updated_at: string
          volume: Json | null
          volume_engine_version: string | null
          weekly_schedule: string[]
          weeks: number
        }
        SetofOptions: {
          from: "*"
          to: "workout_plans"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      subject_last_sets: { Args: { p_subject: string }; Returns: Json }
      submit_anamnese_intake: {
        Args: {
          p_consent_text_sha256: string
          p_consent_version: string
          p_payload: Json
          p_registration?: Json
          p_signer_kind: string
          p_signer_name: string
          p_token: string
          p_user_agent: string
        }
        Returns: undefined
      }
      submit_workout_session: {
        Args: {
          p_client_ref: string
          p_client_revision?: number
          p_day_label?: string
          p_feel?: number
          p_in_progress?: boolean
          p_notes?: string
          p_performed_at?: string
          p_plan?: string
          p_sets: Json
          p_token: string
          p_week_number?: number
        }
        Returns: Json
      }
      submit_workout_session_0027_internal: {
        Args: {
          p_client_ref: string
          p_day_label?: string
          p_feel?: number
          p_in_progress?: boolean
          p_notes?: string
          p_performed_at?: string
          p_plan?: string
          p_sets: Json
          p_token: string
          p_week_number?: number
        }
        Returns: Json
      }
      track_event: {
        Args: { p_event: string; p_org: string; p_props?: Json }
        Returns: undefined
      }
      update_workout_log: {
        Args: {
          p_expected_updated_at: string
          p_log: string
          p_notes?: string
          p_performed_at: string
          p_sets: Json
          p_week_number?: number
        }
        Returns: {
          client_ref: string | null
          client_revision: number
          corrected_at: string | null
          created_at: string
          day_label: string | null
          feel: number | null
          id: string
          in_progress: boolean
          notes: string | null
          org_id: string
          performed_at: string
          plan_id: string
          source: string
          subject_id: string
          updated_at: string
          week_number: number | null
        }
        SetofOptions: {
          from: "*"
          to: "workout_logs"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      update_workout_session_for_link: {
        Args: {
          p_expected_updated_at: string
          p_log: string
          p_notes?: string
          p_performed_at: string
          p_sets: Json
          p_token: string
          p_week_number?: number
        }
        Returns: Json
      }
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
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {},
  },
} as const
