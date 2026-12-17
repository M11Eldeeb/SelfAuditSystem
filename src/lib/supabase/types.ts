// Hand-written to match supabase/migrations/0001_init.sql + 0002_seed_questions.sql.
// Once the Supabase project exists, prefer regenerating this with:
//   npx supabase gen types typescript --project-id <id> > src/lib/supabase/types.ts

export type UserRole = "officer" | "branch_admin" | "technical" | "workshop_supervisor" | "team_leader" | "service_manager" | "manager" | "national_manager" | "data_analyst" | "technician" | "claims_reviewer" | "service_advisor" | "quality_controller" | "quality_supervisor" | "queue_user" | "complaints_team";
/** What a person does in the customer queue, beside the portal role. */
export type QueueRole = "advisor" | "parts_advisor" | "manager" | "receptionist";
export type CycleStatus = "draft" | "open" | "completed";
export type AssignmentStatus =
  | "not_started"
  | "in_progress"
  | "submitted"
  | "ai_checked"
  | "reviewed"
  | "expired";
export type OfficerDecision = "confirmed" | "overridden";
export type QuestionScope = "claim" | "branch" | "parts";
export type BranchOpsStatus = "not_started" | "submitted" | "reviewed";
export type DepartmentId = "reception" | "workshop" | "parts" | "warrantyops" | "branchops";
export type SampleMode = "flagged" | "random";
export type InternalAuditStatus = "in_progress" | "finalized";

export interface ConditionalField {
  shows_when_option: string;
  field_type: "number" | "text";
  field_label: string;
}

export interface Database {
  public: {
    Tables: {
      self_audit_branches: {
        Row: { id: string; name: string; code: string; active: boolean; created_at: string; keeps_parts: boolean; no_emails: boolean; queue_code: string | null; name_ar: string | null; queue_status: "open" | "paused" | "closed" };
        Insert: { id?: string; name: string; code: string; active?: boolean; created_at?: string; keeps_parts?: boolean; no_emails?: boolean; queue_code?: string | null; name_ar?: string | null; queue_status?: "open" | "paused" | "closed" };
        Update: Partial<Database["public"]["Tables"]["self_audit_branches"]["Insert"]>;
        Relationships: [];
      };
      self_audit_queue_tickets: {
        Row: {
          id: string; branch_id: string; ticket_number: string | null; customer_name: string; mobile: string;
          service_mode: "appointment" | "walk_in" | "inquiry" | "spare_parts";
          wip_service_type: "general_repair" | "quick_service" | "vehicle_delivery" | null; wip_number: string | null;
          status: "waiting" | "called" | "in_service" | "completed" | "no_show" | "cancelled" | "held";
          advisor_id: string | null; advisor_name: string | null; preassigned_advisor_id: string | null; preassigned_advisor_name: string | null;
          preassign_urgent: boolean; held_at: string | null; was_held: boolean; notes: string | null;
          queue_entry_at: string; served_at: string | null; closed_at: string | null; created_at: string;
          appointment_id: string | null; appointment_at: string | null;
          services: string[] | null; customer_note: string | null; customer_changes: Record<string, { from: unknown; to: unknown }> | null;
          pinned_at: string | null; added_by: string | null; added_by_name: string | null;
          appointment_unverified: boolean; appointment_checked_at: string | null; appointment_checked_by: string | null;
          open_wips: { wip: string; advisor: string | null; advisor_id: string | null }[] | null;
          transferred_from_id: string | null; transferred_from_name: string | null; transferred_at: string | null; transfer_note: string | null;
          out_of_turn_by_name: string | null; out_of_turn_for: { id: string; name: string }[] | null; out_of_turn_note: string | null; out_of_turn_at: string | null;
          lounge_at: string | null; lounge_left_at: string | null; lounge_left_by_name: string | null;
        };
        Insert: {
          id?: string; branch_id: string; ticket_number?: string | null; customer_name: string; mobile: string;
          service_mode: Database["public"]["Tables"]["self_audit_queue_tickets"]["Row"]["service_mode"];
          wip_service_type?: Database["public"]["Tables"]["self_audit_queue_tickets"]["Row"]["wip_service_type"]; wip_number?: string | null;
          status?: Database["public"]["Tables"]["self_audit_queue_tickets"]["Row"]["status"];
          advisor_id?: string | null; advisor_name?: string | null; preassigned_advisor_id?: string | null; preassigned_advisor_name?: string | null;
          preassign_urgent?: boolean; held_at?: string | null; was_held?: boolean; notes?: string | null;
          queue_entry_at?: string; served_at?: string | null; closed_at?: string | null; created_at?: string;
          appointment_id?: string | null; appointment_at?: string | null;
          services?: string[] | null; customer_note?: string | null; customer_changes?: Record<string, { from: unknown; to: unknown }> | null;
          pinned_at?: string | null; added_by?: string | null; added_by_name?: string | null;
          appointment_unverified?: boolean; appointment_checked_at?: string | null; appointment_checked_by?: string | null;
          open_wips?: { wip: string; advisor: string | null; advisor_id: string | null }[] | null;
          transferred_from_id?: string | null; transferred_from_name?: string | null; transferred_at?: string | null; transfer_note?: string | null;
          out_of_turn_by_name?: string | null; out_of_turn_for?: { id: string; name: string }[] | null; out_of_turn_note?: string | null; out_of_turn_at?: string | null;
          lounge_at?: string | null; lounge_left_at?: string | null; lounge_left_by_name?: string | null;
        };
        Update: Partial<Database["public"]["Tables"]["self_audit_queue_tickets"]["Insert"]>;
        Relationships: [];
      };
      self_audit_queue_settings: {
        Row: {
          branch_id: string; priority_order: string[]; fairness_enabled: boolean; fairness_override_minutes: number; updated_by: string | null; updated_at: string;
          schedule: unknown; receiving_override: "open" | "closed" | null; override_date: string | null;
        };
        Insert: {
          branch_id: string; priority_order?: string[]; fairness_enabled?: boolean; fairness_override_minutes?: number; updated_by?: string | null; updated_at?: string;
          schedule?: unknown; receiving_override?: "open" | "closed" | null; override_date?: string | null;
        };
        Update: Partial<Database["public"]["Tables"]["self_audit_queue_settings"]["Insert"]>;
        Relationships: [];
      };
      self_audit_queue_import: {
        Row: { id: string; name: string; title: string | null; branch_id: string | null; email: string; queue_role: QueueRole; created_at: string };
        Insert: { id?: string; name: string; title?: string | null; branch_id?: string | null; email: string; queue_role: QueueRole; created_at?: string };
        Update: Partial<Database["public"]["Tables"]["self_audit_queue_import"]["Insert"]>;
        Relationships: [];
      };
      self_audit_queue_appointments: {
        Row: {
          id: string; branch_id: string; wip_no: string | null; appt_date: string; appt_time: string | null; customer_name: string | null; mobile: string | null;
          vin: string | null; description: string | null; service_reception: string | null; status_text: string | null; appointment_code: string | null;
          source: "mail" | "upload" | "manual"; imported_at: string; created_by: string | null; created_by_name: string | null;
        };
        Insert: {
          id?: string; branch_id: string; wip_no?: string | null; appt_date: string; appt_time?: string | null; customer_name?: string | null; mobile?: string | null;
          vin?: string | null; description?: string | null; service_reception?: string | null; status_text?: string | null; appointment_code?: string | null;
          source?: "mail" | "upload" | "manual"; imported_at?: string; created_by?: string | null; created_by_name?: string | null;
        };
        Update: Partial<Database["public"]["Tables"]["self_audit_queue_appointments"]["Insert"]>;
        Relationships: [];
      };
      self_audit_queue_appointment_imports: {
        Row: { id: string; source: "mail" | "upload"; gmail_message_id: string | null; subject: string | null; file_name: string | null; received_at: string | null; rows: number; imported_by: string | null; imported_at: string; branch_id: string | null; storage_path: string | null; imported_by_name: string | null };
        Insert: { id?: string; source: "mail" | "upload"; gmail_message_id?: string | null; subject?: string | null; file_name?: string | null; received_at?: string | null; rows?: number; imported_by?: string | null; imported_at?: string; branch_id?: string | null; storage_path?: string | null; imported_by_name?: string | null };
        Update: Partial<Database["public"]["Tables"]["self_audit_queue_appointment_imports"]["Insert"]>;
        Relationships: [];
      };
      self_audit_queue_push: {
        Row: { id: string; ticket_id: string; endpoint: string; p256dh: string; auth: string; created_at: string };
        Insert: { id?: string; ticket_id: string; endpoint: string; p256dh: string; auth: string; created_at?: string };
        Update: Partial<Database["public"]["Tables"]["self_audit_queue_push"]["Insert"]>;
        Relationships: [];
      };
      self_audit_login_failures: {
        Row: { id: number; key: string; at: string };
        Insert: { id?: never; key: string; at?: string };
        Update: Partial<Database["public"]["Tables"]["self_audit_login_failures"]["Insert"]>;
        Relationships: [];
      };
      self_audit_qc_checks: {
        Row: {
          id: string; qc_no: string; branch_id: string; wip_no: string; vin: string | null; model: string | null; odometer_in: number | null;
          purpose: "quality_control" | "rework" | "back_job" | "test_drive_customer" | "test_drive_pre_repair" | "test_drive_post_repair" | "comeback" | "diagnosis_verification";
          repair_type: "periodic_maintenance" | "general_repair" | "both" | null;
          team_leader: string | null; service_advisor: string | null; replaced_parts: string | null; defect_description: string | null;
          status: "failed" | "passed" | "closed"; attempts: number; final_odometer: number | null; passed_at: string | null; closed_at: string | null; drive_folder_id: string | null;
          controller_id: string | null; controller_name: string | null; created_at: string; updated_at: string;
          /** Root cause analysis of a case closed as failed (migration 0199). */
          rca_whys?: string[] | null; rca_root_cause?: string | null; rca_solution?: string | null; rca_assigned_to?: string | null; rca_assigned_name?: string | null; rca_assigned_role?: string | null;
        };
        Insert: {
          id?: string; qc_no?: string; branch_id: string; wip_no: string; vin?: string | null; model?: string | null; odometer_in?: number | null;
          purpose: Database["public"]["Tables"]["self_audit_qc_checks"]["Row"]["purpose"];
          repair_type?: Database["public"]["Tables"]["self_audit_qc_checks"]["Row"]["repair_type"];
          team_leader?: string | null; service_advisor?: string | null; replaced_parts?: string | null; defect_description?: string | null;
          status: "failed" | "passed" | "closed"; attempts?: number; final_odometer?: number | null; passed_at?: string | null; closed_at?: string | null; drive_folder_id?: string | null;
          controller_id?: string | null; controller_name?: string | null; created_at?: string; updated_at?: string;
          rca_whys?: string[] | null; rca_root_cause?: string | null; rca_solution?: string | null; rca_assigned_to?: string | null; rca_assigned_name?: string | null; rca_assigned_role?: string | null;
        };
        Update: Partial<Database["public"]["Tables"]["self_audit_qc_checks"]["Insert"]>;
        Relationships: [];
      };
      self_audit_qc_tests: {
        Row: { id: string; check_id: string; attempt_no: number; result: "pass" | "fail" | "close"; comment: string | null; technicians: { id: string | null; name: string }[]; final_odometer: number | null; tested_by: string | null; tested_by_name: string | null; created_at: string; checklist?: unknown };
        Insert: { id?: string; check_id: string; attempt_no: number; result: "pass" | "fail" | "close"; comment?: string | null; technicians?: { id: string | null; name: string }[]; final_odometer?: number | null; tested_by?: string | null; tested_by_name?: string | null; created_at?: string; checklist?: unknown };
        Update: Partial<Database["public"]["Tables"]["self_audit_qc_tests"]["Insert"]>;
        Relationships: [];
      };
      self_audit_qc_files: {
        Row: { id: string; check_id: string; test_id: string | null; drive_file_id: string; file_name: string; mime_type: string; size_bytes: number; uploaded_by: string | null; created_at: string };
        Insert: { id?: string; check_id: string; test_id?: string | null; drive_file_id: string; file_name: string; mime_type: string; size_bytes?: number; uploaded_by?: string | null; created_at?: string };
        Update: Partial<Database["public"]["Tables"]["self_audit_qc_files"]["Insert"]>;
        Relationships: [];
      };
      self_audit_qc_extra_technicians: {
        Row: { id: string; branch_id: string; name: string; created_at: string };
        Insert: { id?: string; branch_id: string; name: string; created_at?: string };
        Update: Partial<Database["public"]["Tables"]["self_audit_qc_extra_technicians"]["Insert"]>;
        Relationships: [];
      };
      self_audit_qc_exports: {
        Row: { id: string; check_id: string; user_id: string | null; user_name: string | null; format: "pdf" | "excel"; exported_at: string };
        Insert: { id?: string; check_id: string; user_id?: string | null; user_name?: string | null; format: "pdf" | "excel"; exported_at?: string };
        Update: Partial<Database["public"]["Tables"]["self_audit_qc_exports"]["Insert"]>;
        Relationships: [];
      };
      self_audit_qc_comments: {
        Row: { id: string; check_id: string; author_id: string | null; author_name: string | null; author_role: string | null; body: string; created_at: string };
        Insert: { id?: string; check_id: string; author_id?: string | null; author_name?: string | null; author_role?: string | null; body: string; created_at?: string };
        Update: Partial<Database["public"]["Tables"]["self_audit_qc_comments"]["Insert"]>;
        Relationships: [];
      };
      self_audit_tech_upload_problems: {
        Row: { id: string; technician_id: string | null; file_name: string | null; file_type: string | null; file_size: number | null; message: string; user_agent: string | null; created_at: string };
        Insert: { id?: string; technician_id?: string | null; file_name?: string | null; file_type?: string | null; file_size?: number | null; message: string; user_agent?: string | null; created_at?: string };
        Update: Partial<Database["public"]["Tables"]["self_audit_tech_upload_problems"]["Insert"]>;
        Relationships: [];
      };
      self_audit_users: {
        Row: {
          id: string;
          email: string;
          full_name: string | null;
          role: UserRole;
          branch_id: string | null;
          created_at: string;
          /** Also sees every warranty officer page, read only. */
          view_all: boolean;
          /** Technicians: employee number (they may sign in with it). */
          employee_no: string | null;
          /** Signed in with a password someone else chose: must pick his own first. */
          must_change_password: boolean;
          /** The menu this person arranged (order, own folders); null = the standard menu. */
          nav_layout: { folders: { id: string; name: string }[]; top: string[]; inside: Record<string, string[]> } | null;
          /** The widgets on this person's Home page (lib/home/layout.ts); null = the standard three. */
          home_layout: import("@/lib/home/layout").HomeLayout | null;
          /** Customer queue: advisor / parts advisor / queue manager (null = no queue access). */
          queue_role: QueueRole | null;
          job_title: string | null;
          /** Courtesy cars: may hand cars over and take them back in his branch (not offered to customers as an advisor). */
          courtesy_access: boolean;
          /** May also submit technician claims for his branch (e.g. a warranty admin who repairs). */
          tech_submit: boolean;
        };
        Insert: {
          id: string;
          email: string;
          full_name?: string | null;
          role: UserRole;
          branch_id?: string | null;
          created_at?: string;
          view_all?: boolean;
          employee_no?: string | null;
          must_change_password?: boolean;
          nav_layout?: { folders: { id: string; name: string }[]; top: string[]; inside: Record<string, string[]> } | null;
          home_layout?: import("@/lib/home/layout").HomeLayout | null;
          queue_role?: QueueRole | null;
          job_title?: string | null;
          courtesy_access?: boolean;
          tech_submit?: boolean;
        };
        Update: Partial<Database["public"]["Tables"]["self_audit_users"]["Insert"]>;
        Relationships: [];
      };
      self_audit_upload_batches: {
        Row: {
          id: string;
          uploaded_by: string | null;
          uploaded_at: string;
          source_filename: string;
          claim_month: string;
          row_count: number;
        };
        Insert: {
          id?: string;
          uploaded_by?: string | null;
          uploaded_at?: string;
          source_filename: string;
          claim_month: string;
          row_count?: number;
        };
        Update: Partial<Database["public"]["Tables"]["self_audit_upload_batches"]["Insert"]>;
        Relationships: [];
      };
      self_audit_claims: {
        Row: {
          id: string;
          branch_id: string;
          upload_batch_id: string;
          claim_number: string;
          work_order_no: string | null;
          has_parts: boolean;
          vin: string | null;
          vehicle_model: string | null;
          mileage: number | null;
          part_serial_number: string | null;
          part_production_date: string | null;
          repair_end_date: string | null;
          dealer_submit_date: string | null;
          creation_date: string;
          raw_row: Record<string, unknown>;
          claim_amount: number | null;
          prior_approval: string | null;
          return_times: number | null;
          return_times_dealer: number | null;
          labor_code: string | null;
          main_part_name: string | null;
          verification_date: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          branch_id: string;
          upload_batch_id: string;
          claim_number: string;
          work_order_no?: string | null;
          has_parts?: boolean;
          vin?: string | null;
          vehicle_model?: string | null;
          mileage?: number | null;
          part_serial_number?: string | null;
          part_production_date?: string | null;
          repair_end_date?: string | null;
          dealer_submit_date?: string | null;
          creation_date: string;
          raw_row?: Record<string, unknown>;
          claim_amount?: number | null;
          prior_approval?: string | null;
          return_times?: number | null;
          return_times_dealer?: number | null;
          labor_code?: string | null;
          main_part_name?: string | null;
          verification_date?: string | null;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["self_audit_claims"]["Insert"]>;
        Relationships: [];
      };
      self_audit_audit_questions: {
        Row: {
          id: string;
          sort_order: number;
          scope: QuestionScope;
          department: DepartmentId | null;
          text: string;
          help_text: string | null;
          type: string;
          options: string[];
          conditional_field: ConditionalField | null;
          required: boolean;
          ai_checkable: boolean;
          ai_check_note: string | null;
          remediation_suggestion: string | null;
          compliant_options: string[];
          partial_credit_options: string[];
        };
        Insert: Database["public"]["Tables"]["self_audit_audit_questions"]["Row"];
        Update: Partial<Database["public"]["Tables"]["self_audit_audit_questions"]["Row"]>;
        Relationships: [];
      };
      self_audit_audit_photo_types: {
        Row: {
          id: string;
          sort_order: number;
          scope: QuestionScope;
          label: string;
          help_text: string | null;
          required: boolean;
        };
        Insert: Database["public"]["Tables"]["self_audit_audit_photo_types"]["Row"];
        Update: Partial<Database["public"]["Tables"]["self_audit_audit_photo_types"]["Row"]>;
        Relationships: [];
      };
      self_audit_warranty_room_cycles: {
        Row: {
          id: string;
          cycle_month: string;
          status: string;
          created_by: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          cycle_month: string;
          status?: string;
          created_by?: string | null;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["self_audit_warranty_room_cycles"]["Insert"]>;
        Relationships: [];
      };
      self_audit_audit_cycles: {
        Row: {
          id: string;
          cycle_month: string;
          claims_month: string;
          status: CycleStatus;
          deadline_at: string | null;
          created_by: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          cycle_month: string;
          claims_month: string;
          status?: CycleStatus;
          deadline_at?: string | null;
          created_by?: string | null;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["self_audit_audit_cycles"]["Insert"]>;
        Relationships: [];
      };
      self_audit_audit_assignments: {
        Row: {
          id: string;
          cycle_id: string;
          branch_id: string;
          claim_id: string;
          status: AssignmentStatus;
          submitted_at: string | null;
          submitted_by: string | null;
          reviewed_at: string | null;
          reviewed_by: string | null;
          created_at: string;
          officer_comment: string | null;
        };
        Insert: {
          id?: string;
          officer_comment?: string | null;
          cycle_id: string;
          branch_id: string;
          claim_id: string;
          status?: AssignmentStatus;
          submitted_at?: string | null;
          submitted_by?: string | null;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["self_audit_audit_assignments"]["Insert"]>;
        Relationships: [];
      };
      self_audit_audit_answers: {
        Row: {
          assignment_id: string;
          question_id: string;
          answer_value: string | null;
          conditional_value: string | null;
          updated_at: string;
        };
        Insert: {
          assignment_id: string;
          question_id: string;
          answer_value?: string | null;
          conditional_value?: string | null;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["self_audit_audit_answers"]["Insert"]>;
        Relationships: [];
      };
      self_audit_audit_photos: {
        Row: {
          id: string;
          assignment_id: string;
          photo_type_id: string;
          storage_path: string;
          uploaded_at: string;
          deleted_at: string | null;
          drive_file_id: string | null;
        };
        Insert: {
          id?: string;
          drive_file_id?: string | null;
          assignment_id: string;
          photo_type_id: string;
          storage_path: string;
          uploaded_at?: string;
          deleted_at?: string | null;
        };
        Update: Partial<Database["public"]["Tables"]["self_audit_audit_photos"]["Insert"]>;
        Relationships: [];
      };
      self_audit_audit_notes: {
        Row: { assignment_id: string; note_text: string | null; updated_at: string };
        Insert: { assignment_id: string; note_text?: string | null; updated_at?: string };
        Update: Partial<Database["public"]["Tables"]["self_audit_audit_notes"]["Insert"]>;
        Relationships: [];
      };
      self_audit_ai_reviews: {
        Row: {
          id: string;
          assignment_id: string;
          question_id: string;
          ai_suggested_value: string | null;
          ai_reasoning: string | null;
          ai_confidence: string | null;
          officer_decision: OfficerDecision | null;
          officer_value: string | null;
          officer_comment: string | null;
          reviewed_by: string | null;
          reviewed_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          officer_comment?: string | null;
          assignment_id: string;
          question_id: string;
          ai_suggested_value?: string | null;
          ai_reasoning?: string | null;
          ai_confidence?: string | null;
          officer_decision?: OfficerDecision | null;
          officer_value?: string | null;
          reviewed_by?: string | null;
          reviewed_at?: string | null;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["self_audit_ai_reviews"]["Insert"]>;
        Relationships: [];
      };
      self_audit_audit_results: {
        Row: {
          id: string;
          cycle_id: string;
          branch_id: string;
          score_pct: number;
          per_question_breakdown: Record<string, unknown>;
          finalized_by: string | null;
          finalized_at: string;
        };
        Insert: {
          id?: string;
          cycle_id: string;
          branch_id: string;
          score_pct: number;
          per_question_breakdown?: Record<string, unknown>;
          finalized_by?: string | null;
          finalized_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["self_audit_audit_results"]["Insert"]>;
        Relationships: [];
      };
      self_audit_branch_operation_progress: {
        Row: {
          cycle_id: string;
          branch_id: string;
          status: BranchOpsStatus;
          submitted_at: string | null;
          submitted_by: string | null;
          reviewed_at: string | null;
          reviewed_by: string | null;
        };
        Insert: {
          cycle_id: string;
          branch_id: string;
          status?: BranchOpsStatus;
          submitted_at?: string | null;
          submitted_by?: string | null;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
        };
        Update: Partial<Database["public"]["Tables"]["self_audit_branch_operation_progress"]["Insert"]>;
        Relationships: [];
      };
      self_audit_destroy_evidence: {
        Row: {
          cycle_id: string;
          branch_id: string;
          status: string;
          submitted_at: string | null;
          submitted_by: string | null;
          sent_at: string | null;
          sent_by: string | null;
        };
        Insert: {
          cycle_id: string;
          branch_id: string;
          status?: string;
          submitted_at?: string | null;
          submitted_by?: string | null;
          sent_at?: string | null;
          sent_by?: string | null;
        };
        Update: Partial<Database["public"]["Tables"]["self_audit_destroy_evidence"]["Insert"]>;
        Relationships: [];
      };
      self_audit_feedback: {
        Row: {
          id: string;
          sender_id: string;
          branch_id: string | null;
          subject: string;
          body: string;
          created_at: string;
          officer_seen_at: string | null;
        };
        Insert: {
          id?: string;
          sender_id: string;
          branch_id?: string | null;
          subject: string;
          body: string;
          created_at?: string;
          officer_seen_at?: string | null;
        };
        Update: Partial<Database["public"]["Tables"]["self_audit_feedback"]["Insert"]>;
        Relationships: [];
      };
      self_audit_feedback_attachments: {
        Row: {
          id: string;
          feedback_id: string;
          storage_path: string;
          file_name: string;
          mime_type: string;
          size_bytes: number;
          created_at: string;
        };
        Insert: {
          id?: string;
          feedback_id: string;
          storage_path: string;
          file_name: string;
          mime_type: string;
          size_bytes: number;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["self_audit_feedback_attachments"]["Insert"]>;
        Relationships: [];
      };
      self_audit_feedback_replies: {
        Row: {
          id: string;
          feedback_id: string;
          author_id: string | null;
          body: string;
          created_at: string;
          sender_seen_at: string | null;
        };
        Insert: {
          id?: string;
          feedback_id: string;
          author_id?: string | null;
          body: string;
          created_at?: string;
          sender_seen_at?: string | null;
        };
        Update: Partial<Database["public"]["Tables"]["self_audit_feedback_replies"]["Insert"]>;
        Relationships: [];
      };
      self_audit_feature_flags: {
        Row: { key: string; enabled: boolean; updated_at: string };
        Insert: { key: string; enabled?: boolean; updated_at?: string };
        Update: Partial<Database["public"]["Tables"]["self_audit_feature_flags"]["Insert"]>;
        Relationships: [];
      };
      self_audit_google_drive_connection: {
        Row: {
          id: number;
          refresh_token: string;
          account_email: string;
          root_folder_id: string;
          connected_by: string | null;
          connected_at: string;
        };
        Insert: {
          id?: number;
          refresh_token: string;
          account_email: string;
          root_folder_id: string;
          connected_by?: string | null;
          connected_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["self_audit_google_drive_connection"]["Insert"]>;
        Relationships: [];
      };
      self_audit_email_connection: {
        Row: { id: number; refresh_token: string; account_email: string; connected_by: string | null; connected_at: string };
        Insert: { id?: number; refresh_token: string; account_email: string; connected_by?: string | null; connected_at?: string };
        Update: Partial<Database["public"]["Tables"]["self_audit_email_connection"]["Insert"]>;
        Relationships: [];
      };
      self_audit_email_log: {
        Row: {
          id: string;
          kind: string;
          recipients: string[];
          subject: string;
          status: "sent" | "failed";
          error: string | null;
          gmail_message_id: string | null;
          dedupe_key: string | null;
          rfc_message_id: string | null;
          thread_id: string | null;
          sent_by: string | null;
          sent_at: string;
        };
        Insert: {
          id?: string;
          kind: string;
          recipients: string[];
          subject: string;
          status: "sent" | "failed";
          error?: string | null;
          gmail_message_id?: string | null;
          dedupe_key?: string | null;
          rfc_message_id?: string | null;
          thread_id?: string | null;
          sent_by?: string | null;
          sent_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["self_audit_email_log"]["Insert"]>;
        Relationships: [];
      };
      self_audit_mail_settings: {
        Row: { key: string; enabled: boolean; updated_by: string | null; updated_at: string };
        Insert: { key: string; enabled?: boolean; updated_by?: string | null; updated_at?: string };
        Update: Partial<Database["public"]["Tables"]["self_audit_mail_settings"]["Insert"]>;
        Relationships: [];
      };
      self_audit_technical_inquiry_versions: {
        Row: { id: string; inquiry_id: string; version_no: number; snapshot: Record<string, unknown>; edited_by: string | null; edited_by_name: string | null; edited_role: string | null; edited_at: string };
        Insert: { inquiry_id: string; version_no: number; snapshot: Record<string, unknown>; edited_by?: string | null; edited_by_name?: string | null; edited_role?: string | null; edited_at?: string };
        Update: Partial<Database["public"]["Tables"]["self_audit_technical_inquiry_versions"]["Insert"]>;
        Relationships: [];
      };
      self_audit_technical_inquiries: {
        Row: {
          id: string;
          inquiry_no: number;
          branch_id: string;
          work_order_no: string;
          vin: string;
          vehicle_model: string;
          fault_complaint: string;
          actions_taken: string;
          workshop_comments: string | null;
          status: "pending_verification" | "returned" | "open" | "awaiting_workshop" | "closed" | "cancelled" | "rejected";
          resolution: string | null;
          created_by: string | null;
          created_by_name: string | null;
          closed_by: string | null;
          closed_by_name: string | null;
          closed_at: string | null;
          created_at: string;
          updated_at: string;
          system: "engine" | "transmission" | "electrical" | "adas" | "infotainment" | "hvac" | "body" | "chassis" | "hybrid_ev" | "other";
          vehicle_location: "in_workshop" | "out";
          mileage_km: number;
          dtc_codes: string | null;
          software_version: string | null;
          occurrence: "permanent" | "intermittent";
          occurrence_keys: string[];
          plate_number: string;
          responsible_name: string;
          responsible_role: "workshop_supervisor" | "delegated";
          responsible_phone: string | null;
          concern_first_noticed: string;
          after_previous_repair: "yes" | "no" | "unknown";
          previous_repair_details: string | null;
          submit_reasons: string[];
          occurrence_conditions: string | null;
          parts_replaced: string | null;
          assigned_to: string | null;
          assigned_to_name: string | null;
          waiting_since: string | null;
          first_response_at: string | null;
          pdf_drive_file_id: string | null;
          verified_by: string | null;
          verified_by_name: string | null;
          verified_at: string | null;
          /** Who returned the case: the workshop supervisor (it goes back to him) or the technical team (straight back to them). */
          returned_by: "supervisor" | "technical" | null;
        };
        Insert: {
          id?: string;
          branch_id: string;
          work_order_no: string;
          vin: string;
          vehicle_model: string;
          fault_complaint: string;
          actions_taken: string;
          workshop_comments?: string | null;
          status?: "pending_verification" | "returned" | "open" | "awaiting_workshop" | "closed" | "cancelled" | "rejected";
          pdf_drive_file_id?: string | null;
        };
        Update: Partial<Database["public"]["Tables"]["self_audit_technical_inquiries"]["Insert"]>;
        Relationships: [];
      };
      self_audit_technical_inquiry_comments: {
        Row: {
          id: string;
          inquiry_id: string;
          kind: "comment" | "closed" | "reopened" | "cancelled" | "resubmitted" | "assigned" | "verified" | "rejected" | "returned" | "sent_to_supervisor" | "edited";
          author_id: string | null;
          author_name: string | null;
          author_role: string | null;
          body: string | null;
          created_at: string;
          internal: boolean;
        };
        Insert: { id?: string; inquiry_id: string; kind?: "comment" | "closed" | "reopened" | "cancelled" | "resubmitted" | "assigned" | "verified" | "rejected"; author_id?: string | null; author_name?: string | null; author_role?: string | null; body?: string | null };
        Update: Partial<Database["public"]["Tables"]["self_audit_technical_inquiry_comments"]["Insert"]>;
        Relationships: [];
      };
      self_audit_technical_inquiry_attachments: {
        Row: {
          id: string;
          inquiry_id: string;
          comment_id: string | null;
          drive_file_id: string;
          file_name: string;
          mime_type: string;
          size_bytes: number;
          uploaded_by: string | null;
          created_at: string;
          category: "concern_media" | "vehicle_history" | "workshop_effort" | "vds_report" | "work_order_photo" | "agreement_photo" | "other";
          wip_id: string | null;
          step_no: number | null;
        };
        Insert: { id?: string; inquiry_id: string; comment_id?: string | null; drive_file_id: string; file_name: string; mime_type: string; size_bytes: number; uploaded_by?: string | null; category?: "concern_media" | "vehicle_history" | "workshop_effort" | "vds_report" | "work_order_photo" | "agreement_photo" | "other"; wip_id?: string | null; step_no?: number | null };
        Update: Partial<Database["public"]["Tables"]["self_audit_technical_inquiry_attachments"]["Insert"]>;
        Relationships: [];
      };
      self_audit_inquiry_work_orders: {
        Row: { id: string; inquiry_id: string; position: number; work_order_no: string; previous_concern: string | null; steps: string[] };
        Insert: { id?: string; inquiry_id: string; position: number; work_order_no: string; previous_concern?: string | null; steps: string[] };
        Update: Partial<Database["public"]["Tables"]["self_audit_inquiry_work_orders"]["Insert"]>;
        Relationships: [];
      };
      self_audit_inquiry_routing: {
        Row: { branch_id: string; technician_id: string | null };
        Insert: { branch_id: string; technician_id?: string | null };
        Update: Partial<Database["public"]["Tables"]["self_audit_inquiry_routing"]["Insert"]>;
        Relationships: [];
      };
      self_audit_mail_templates: {
        Row: {
          key: string;
          subject: string | null;
          body: string | null;
          cc_groups: string[] | null;
          extra_to: string[];
          extra_cc: string[];
          settings: Record<string, unknown>;
          updated_by: string | null;
          updated_at: string;
        };
        Insert: {
          key: string;
          subject?: string | null;
          body?: string | null;
          cc_groups?: string[] | null;
          extra_to?: string[];
          extra_cc?: string[];
          settings?: Record<string, unknown>;
          updated_by?: string | null;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["self_audit_mail_templates"]["Insert"]>;
        Relationships: [];
      };
      self_audit_mail_lists: {
        Row: { key: "warranty_head" | "aftersales_head" | "standing_managers"; emails: string[]; updated_by: string | null; updated_at: string };
        Insert: { key: "warranty_head" | "aftersales_head" | "standing_managers"; emails?: string[]; updated_by?: string | null; updated_at?: string };
        Update: Partial<Database["public"]["Tables"]["self_audit_mail_lists"]["Insert"]>;
        Relationships: [];
      };
      self_audit_branch_contacts: {
        Row: { id: string; branch_id: string; email: string; role: "service_manager" | "workshop_supervisor" | "workshop_team_leader"; created_at: string };
        Insert: { id?: string; branch_id: string; email: string; role?: "service_manager" | "workshop_supervisor" | "workshop_team_leader"; created_at?: string };
        Update: Partial<Database["public"]["Tables"]["self_audit_branch_contacts"]["Insert"]>;
        Relationships: [];
      };
      self_audit_drive_folders: {
        Row: { key: string; drive_id: string; created_at: string };
        Insert: { key: string; drive_id: string; created_at?: string };
        Update: Partial<Database["public"]["Tables"]["self_audit_drive_folders"]["Insert"]>;
        Relationships: [];
      };
      self_audit_ia_schedule: {
        Row: { id: string; year: number; branch_id: string; slot: number; planned_date: string | null; days: number; internal_audit_id: string | null; updated_by: string | null; updated_at: string };
        Insert: { id?: string; year: number; branch_id: string; slot: number; planned_date?: string | null; days?: number; internal_audit_id?: string | null; updated_by?: string | null; updated_at?: string };
        Update: Partial<Database["public"]["Tables"]["self_audit_ia_schedule"]["Insert"]>;
        Relationships: [];
      };
      self_audit_holidays: {
        Row: { id: string; day: string; name: string; official: boolean; created_by: string | null; created_at: string };
        Insert: { id?: string; day: string; name: string; official?: boolean; created_by?: string | null; created_at?: string };
        Update: Partial<Database["public"]["Tables"]["self_audit_holidays"]["Insert"]>;
        Relationships: [];
      };
      self_audit_payment_orders: {
        Row: {
          payment_order: string;
          creation_date: string | null;
          total_vat: number;
          total_novat: number | null;
          currency: string;
          saic_status: string | null;
          remit_status: "pending" | "remitted";
          remitted_at: string | null;
          received_amount: number | null;
          notes: string | null;
          drive_folder_id: string | null;
          updated_by: string | null;
          updated_by_name: string | null;
          updated_at: string;
          imported_at: string;
        };
        Insert: {
          payment_order: string;
          creation_date?: string | null;
          total_vat?: number;
          total_novat?: number | null;
          currency?: string;
          saic_status?: string | null;
          remit_status?: "pending" | "remitted";
          remitted_at?: string | null;
          received_amount?: number | null;
          notes?: string | null;
          drive_folder_id?: string | null;
          updated_by?: string | null;
          updated_by_name?: string | null;
          updated_at?: string;
          imported_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["self_audit_payment_orders"]["Insert"]>;
        Relationships: [];
      };
      self_audit_complaints: {
        Row: {
          key: string; source: string; complaint_no: string | null; created_on: string | null; status: string | null; resolved_on: string | null;
          category: string | null; subcategory: string | null; vin: string | null; validity: string | null; region: string | null; branch_label: string | null;
          dealer_code: string | null; branch_id: string | null; service_advisor: string | null; representative: string | null; imported_at: string;
        };
        Insert: {
          key: string; source: string; complaint_no?: string | null; created_on?: string | null; status?: string | null; resolved_on?: string | null;
          category?: string | null; subcategory?: string | null; vin?: string | null; validity?: string | null; region?: string | null; branch_label?: string | null;
          dealer_code?: string | null; branch_id?: string | null; service_advisor?: string | null; representative?: string | null; imported_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["self_audit_complaints"]["Insert"]>;
        Relationships: [];
      };
      self_audit_complaint_imports: {
        Row: { id: string; gmail_message_id: string | null; subject: string | null; received_at: string | null; file_name: string | null; rows: number; imported_at: string; imported_by: string | null };
        Insert: { id?: string; gmail_message_id?: string | null; subject?: string | null; received_at?: string | null; file_name?: string | null; rows?: number; imported_at?: string; imported_by?: string | null };
        Update: Partial<Database["public"]["Tables"]["self_audit_complaint_imports"]["Insert"]>;
        Relationships: [];
      };
      self_audit_tracked_claims: {
        Row: { claim_number: string; note: string | null; completed: boolean; completed_at: string | null; completed_by_name: string | null; added_by: string | null; added_by_name: string | null; added_at: string; updated_at: string; updated_by_name: string | null };
        Insert: { claim_number: string; note?: string | null; completed?: boolean; completed_at?: string | null; completed_by_name?: string | null; added_by?: string | null; added_by_name?: string | null; added_at?: string; updated_at?: string; updated_by_name?: string | null };
        Update: Partial<Database["public"]["Tables"]["self_audit_tracked_claims"]["Insert"]>;
        Relationships: [];
      };
      self_audit_claim_settlement: {
        Row: {
          claim_id: string; payment_order: string | null; settlement_order: string | null; settle_vat: number | null; first_submit: string | null; settlement_date: string | null;
          status: string | null; claim_amount: number | null; branch_id: string | null; repair_end: string | null; adjusted: number | null; labor_before: number | null;
          part_before: number | null; sublet_before: number | null;
          has_parts: boolean | null; verification_date: string | null; labor_code: string | null; work_order_no: string | null; main_part_name: string | null;
          claim_number: string | null; prior_approval: string | null; return_times: number | null; return_times_dealer: number | null; creation_date: string | null; dealer_submit_date: string | null;
        };
        Insert: { claim_id: string };
        Update: Partial<Database["public"]["Tables"]["self_audit_claim_settlement"]["Row"]>;
        Relationships: [];
      };
      self_audit_open_wips: {
        Row: {
          key: string; dealer_code: string; branch_id: string | null; dept: string | null; wip_no: string; job: string | null; in_out: string | null; received: string | null;
          due_out: string | null; invoiceable: number | null; wip_parts: number | null; wip_labour: number | null; account: string | null; invoice_no: string | null;
          status_code: string | null; wip_status: string | null; parts_status: string | null; vin: string | null; taken_hr: number | null; operator: string | null;
          registration: string | null; model: string | null; note1: string | null; note2: string | null; note3: string | null; note4: string | null; order_ref: string | null;
          approve: string | null; insurer: string | null; mileage: number | null; sale_type: string | null; taken: number | null; brand: string | null; repeat_repair: string | null;
          first_seen: string; imported_at: string;
        };
        Insert: Partial<Database["public"]["Tables"]["self_audit_open_wips"]["Row"]> & { key: string; dealer_code: string; wip_no: string };
        Update: Partial<Database["public"]["Tables"]["self_audit_open_wips"]["Row"]>;
        Relationships: [];
      };
      self_audit_open_wip_daily: {
        Row: { day: string; dealer_code: string; operator: string; branch_id: string | null; count: number; source: string };
        Insert: { day: string; dealer_code: string; operator: string; branch_id?: string | null; count: number; source?: string };
        Update: Partial<Database["public"]["Tables"]["self_audit_open_wip_daily"]["Insert"]>;
        Relationships: [];
      };
      self_audit_open_wip_comments: {
        Row: { id: string; key: string; body: string; author_id: string | null; author_name: string | null; created_at: string };
        Insert: { id?: string; key: string; body: string; author_id?: string | null; author_name?: string | null; created_at?: string };
        Update: Partial<Database["public"]["Tables"]["self_audit_open_wip_comments"]["Insert"]>;
        Relationships: [];
      };
      self_audit_open_wip_notes: {
        Row: { key: string; note: string; updated_by_name: string | null; updated_at: string };
        Insert: { key: string; note: string; updated_by_name?: string | null; updated_at?: string };
        Update: Partial<Database["public"]["Tables"]["self_audit_open_wip_notes"]["Insert"]>;
        Relationships: [];
      };
      self_audit_open_wip_imports: {
        Row: { id: string; source: string; file_name: string | null; rows: number; opened: number; closed: number; imported_by_name: string | null; imported_at: string };
        Insert: { id?: string; source: string; file_name?: string | null; rows?: number; opened?: number; closed?: number; imported_by_name?: string | null; imported_at?: string };
        Update: Partial<Database["public"]["Tables"]["self_audit_open_wip_imports"]["Insert"]>;
        Relationships: [];
      };
      self_audit_payment_files: {
        Row: { id: string; payment_order: string; drive_file_id: string; file_name: string; mime_type: string; size_bytes: number; uploaded_by: string | null; uploaded_by_name: string | null; created_at: string };
        Insert: { id?: string; payment_order: string; drive_file_id: string; file_name: string; mime_type: string; size_bytes?: number; uploaded_by?: string | null; uploaded_by_name?: string | null; created_at?: string };
        Update: Partial<Database["public"]["Tables"]["self_audit_payment_files"]["Insert"]>;
        Relationships: [];
      };
      self_audit_tech_claims: {
        Row: {
          id: string;
          claim_no: string;
          branch_id: string;
          technician_id: string | null;
          technician_name: string;
          vin: string | null;
          work_order: string;
          end_of_repair: string | null;
          notes: string | null;
          status: "uploading" | "submitted" | "returned" | "approved" | "rejected";
          review_comment: string | null;
          reviewed_by: string | null;
          reviewed_by_name: string | null;
          reviewed_at: string | null;
          drive_folder_id: string | null;
          submitted_at: string | null;
          times_submitted: number;
          prior_approval: boolean;
          defective_part_received: boolean;
          defective_part_received_at: string | null;
          defective_part_received_by_name: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          claim_no?: string;
          branch_id: string;
          technician_id?: string | null;
          technician_name: string;
          vin?: string | null;
          work_order: string;
          end_of_repair?: string | null;
          notes?: string | null;
          status?: "uploading" | "submitted" | "returned" | "approved" | "rejected";
          review_comment?: string | null;
          reviewed_by?: string | null;
          reviewed_by_name?: string | null;
          reviewed_at?: string | null;
          drive_folder_id?: string | null;
          submitted_at?: string | null;
          times_submitted?: number;
          prior_approval?: boolean;
          defective_part_received?: boolean;
          defective_part_received_at?: string | null;
          defective_part_received_by_name?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["self_audit_tech_claims"]["Insert"]>;
        Relationships: [];
      };
      self_audit_tech_claim_files: {
        Row: { id: string; claim_id: string; drive_file_id: string; file_name: string; mime_type: string; size_bytes: number; uploaded_by: string | null; created_at: string };
        Insert: { id?: string; claim_id: string; drive_file_id: string; file_name: string; mime_type: string; size_bytes?: number; uploaded_by?: string | null; created_at?: string };
        Update: Partial<Database["public"]["Tables"]["self_audit_tech_claim_files"]["Insert"]>;
        Relationships: [];
      };
      self_audit_tech_claim_events: {
        Row: { id: string; claim_id: string; kind: "submitted" | "resubmitted" | "approved" | "returned" | "rejected" | "edited" | "files_added" | "reassigned" | "part_received" | "part_not_received"; body: string | null; author_id: string | null; author_name: string | null; created_at: string };
        Insert: { id?: string; claim_id: string; kind: "submitted" | "resubmitted" | "approved" | "returned" | "rejected" | "edited" | "files_added" | "reassigned" | "part_received" | "part_not_received"; body?: string | null; author_id?: string | null; author_name?: string | null; created_at?: string };
        Update: Partial<Database["public"]["Tables"]["self_audit_tech_claim_events"]["Insert"]>;
        Relationships: [];
      };
      self_audit_rejected_claim_reviews: {
        Row: { claim_id: string; status: "resolved" | "appeal_submitted" | "confirmed_rejection" | null; note: string | null; close_date: string | null; updated_by: string | null; updated_by_name: string | null; updated_at: string };
        Insert: { claim_id: string; status?: "resolved" | "appeal_submitted" | "confirmed_rejection" | null; note?: string | null; close_date?: string | null; updated_by?: string | null; updated_by_name?: string | null; updated_at?: string };
        Update: Partial<Database["public"]["Tables"]["self_audit_rejected_claim_reviews"]["Insert"]>;
        Relationships: [];
      };
      self_audit_rejected_claims: {
        Row: {
          id: string;
          branch_id: string;
          work_order_no: string;
          claim_no: string | null;
          rejection_date: string;
          reason: string;
          created_by: string | null;
          created_by_name: string | null;
          duplicate_of: string | null;
          customer_name: string | null;
          vehicle_model: string | null;
          service_advisor: string | null;
          team_leader: string | null;
          labours: string[];
          parts: string[];
          created_at: string;
        };
        Insert: {
          id?: string;
          branch_id: string;
          work_order_no: string;
          claim_no?: string | null;
          rejection_date: string;
          reason: string;
          created_by?: string | null;
          created_by_name?: string | null;
          duplicate_of?: string | null;
          customer_name?: string | null;
          vehicle_model?: string | null;
          service_advisor?: string | null;
          team_leader?: string | null;
          labours?: string[];
          parts?: string[];
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["self_audit_rejected_claims"]["Insert"]>;
        Relationships: [];
      };
      self_audit_rejected_claim_comments: {
        Row: {
          id: string;
          entry_id: string;
          author_id: string | null;
          author_name: string | null;
          author_role: string | null;
          body: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          entry_id: string;
          author_id?: string | null;
          author_name?: string | null;
          author_role?: string | null;
          body: string;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["self_audit_rejected_claim_comments"]["Insert"]>;
        Relationships: [];
      };
      self_audit_rejected_claim_attachments: {
        Row: {
          id: string;
          entry_id: string;
          comment_id: string | null;
          storage: "supabase" | "drive";
          storage_path: string | null;
          drive_file_id: string | null;
          drive_url: string | null;
          file_name: string;
          mime_type: string;
          size_bytes: number;
          uploaded_by: string | null;
          kind: "file" | "service_history";
          created_at: string;
        };
        Insert: {
          id?: string;
          entry_id: string;
          comment_id?: string | null;
          storage?: "supabase" | "drive";
          storage_path?: string | null;
          drive_file_id?: string | null;
          drive_url?: string | null;
          file_name: string;
          mime_type: string;
          size_bytes: number;
          uploaded_by?: string | null;
          kind?: "file" | "service_history";
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["self_audit_rejected_claim_attachments"]["Insert"]>;
        Relationships: [];
      };
      self_audit_part_returns: {
        Row: {
          id: string;
          request_no: number;
          branch_id: string;
          status: "open" | "dispatched" | "closed";
          officer_note: string | null;
          created_by: string | null;
          created_at: string;
          branch_waybill: string | null;
          branch_closed_by: string | null;
          branch_closed_at: string | null;
          invoice_no: string | null;
          shipping_company: string | null;
          oem_waybill: string | null;
          closed_by: string | null;
          closed_at: string | null;
        };
        Insert: {
          id?: string;
          branch_id: string;
          status?: "open" | "dispatched" | "closed";
          officer_note?: string | null;
          created_by?: string | null;
          created_at?: string;
          branch_waybill?: string | null;
          branch_closed_by?: string | null;
          branch_closed_at?: string | null;
          invoice_no?: string | null;
          shipping_company?: string | null;
          oem_waybill?: string | null;
          closed_by?: string | null;
          closed_at?: string | null;
        };
        Update: Partial<Database["public"]["Tables"]["self_audit_part_returns"]["Insert"]>;
        Relationships: [];
      };
      self_audit_part_return_items: {
        Row: {
          id: string;
          request_id: string;
          claim_id: string | null;
          claim_number: string;
          work_order_no: string | null;
          vin: string | null;
          claim_amount: number | null;
          part_no: string | null;
          part_name: string | null;
          quantity: number | null;
          status: "requested" | "dispatched" | "missing";
          missing_reason: string | null;
          deduction_status: "none" | "pending" | "deducted";
          deducted_by: string | null;
          deducted_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          request_id: string;
          claim_id?: string | null;
          claim_number: string;
          work_order_no?: string | null;
          vin?: string | null;
          claim_amount?: number | null;
          part_no?: string | null;
          part_name?: string | null;
          quantity?: number | null;
          status?: "requested" | "dispatched" | "missing";
          missing_reason?: string | null;
          deduction_status?: "none" | "pending" | "deducted";
          deducted_by?: string | null;
          deducted_at?: string | null;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["self_audit_part_return_items"]["Insert"]>;
        Relationships: [];
      };
      self_audit_scrap_generations: {
        Row: {
          id: string;
          batch_id: string | null;
          batch_name: string | null;
          status: "queued" | "running" | "done" | "failed";
          requested_by: string | null;
          requested_at: string;
          started_at: string | null;
          finished_at: string | null;
          created_count: number | null;
          error: string | null;
        };
        Insert: {
          id?: string;
          batch_id?: string | null;
          batch_name?: string | null;
          status?: "queued" | "running" | "done" | "failed";
          requested_by?: string | null;
          requested_at?: string;
          started_at?: string | null;
          finished_at?: string | null;
          created_count?: number | null;
          error?: string | null;
        };
        Update: Partial<Database["public"]["Tables"]["self_audit_scrap_generations"]["Insert"]>;
        Relationships: [];
      };
      self_audit_task_reminders: {
        Row: { id: string; task_key: string; branch_id: string; sent_by: string | null; sent_at: string };
        Insert: { id?: string; task_key: string; branch_id: string; sent_by?: string | null; sent_at?: string };
        Update: Partial<Database["public"]["Tables"]["self_audit_task_reminders"]["Insert"]>;
        Relationships: [];
      };
      self_audit_docs_connection: {
        Row: { id: number; refresh_token: string; account_email: string; connected_by: string | null; connected_at: string };
        Insert: { id?: number; refresh_token: string; account_email: string; connected_by?: string | null; connected_at?: string };
        Update: Partial<Database["public"]["Tables"]["self_audit_docs_connection"]["Insert"]>;
        Relationships: [];
      };
      self_audit_docs_index: {
        Row: {
          drive_id: string;
          library: "warranty" | "technical";
          parent_id: string | null;
          name: string;
          mime_type: string;
          is_folder: boolean;
          size_bytes: number | null;
          modified_at: string | null;
          path: string;
          synced_at: string;
        };
        Insert: {
          drive_id: string;
          library: "warranty" | "technical";
          parent_id?: string | null;
          name: string;
          mime_type: string;
          is_folder?: boolean;
          size_bytes?: number | null;
          modified_at?: string | null;
          path?: string;
          synced_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["self_audit_docs_index"]["Insert"]>;
        Relationships: [];
      };
      self_audit_docs_sync: {
        Row: { id: number; synced_at: string | null; files: number | null; error: string | null };
        Insert: { id?: number; synced_at?: string | null; files?: number | null; error?: string | null };
        Update: Partial<Database["public"]["Tables"]["self_audit_docs_sync"]["Insert"]>;
        Relationships: [];
      };
      self_audit_invoicing_connection: {
        Row: { id: number; refresh_token: string; account_email: string; connected_by: string | null; connected_at: string };
        Insert: { id?: number; refresh_token: string; account_email: string; connected_by?: string | null; connected_at?: string };
        Update: Partial<Database["public"]["Tables"]["self_audit_invoicing_connection"]["Insert"]>;
        Relationships: [];
      };
      self_audit_msi_reports: {
        Row: {
          report_date: string;
          gmail_message_id: string;
          subject: string | null;
          file_name: string | null;
          received_at: string | null;
          imported_at: string;
          meta: unknown;
          sales: unknown;
          advisors: unknown;
          wholesale: unknown;
          extra: unknown | null;
        };
        Insert: {
          report_date: string;
          gmail_message_id: string;
          subject?: string | null;
          file_name?: string | null;
          received_at?: string | null;
          imported_at?: string;
          meta: unknown;
          sales: unknown;
          advisors: unknown;
          wholesale: unknown;
          extra?: unknown | null;
        };
        Update: Partial<Database["public"]["Tables"]["self_audit_msi_reports"]["Insert"]>;
        Relationships: [];
      };
      self_audit_invoicing_imports: {
        Row: {
          id: string;
          gmail_message_id: string;
          subject: string | null;
          received_at: string | null;
          file_name: string | null;
          labor_lines: number;
          part_lines: number;
          months: string[];
          imported_by: string | null;
          imported_at: string;
        };
        Insert: {
          id?: string;
          gmail_message_id: string;
          subject?: string | null;
          received_at?: string | null;
          file_name?: string | null;
          labor_lines?: number;
          part_lines?: number;
          months?: string[];
          imported_by?: string | null;
          imported_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["self_audit_invoicing_imports"]["Insert"]>;
        Relationships: [];
      };
      self_audit_invoicing_unclaimed_marks: {
        Row: {
          line_key: string;
          status: "resolved" | "credit_note";
          note: string | null;
          month: string;
          invoice_date: string | null;
          source: string;
          branch: string;
          wip: string;
          invoice_no: string;
          item: string;
          description: string;
          amount: number;
          marked_by: string | null;
          marked_by_name: string | null;
          marked_at: string;
        };
        Insert: Omit<Database["public"]["Tables"]["self_audit_invoicing_unclaimed_marks"]["Row"], "marked_at"> & { marked_at?: string };
        Update: Partial<Database["public"]["Tables"]["self_audit_invoicing_unclaimed_marks"]["Insert"]>;
        Relationships: [];
      };
      self_audit_invoicing_detail: {
        Row: {
          id: number;
          month: string;
          invoice_date: string | null;
          source: "labor" | "parts";
          branch: string;
          account_code: string;
          account_name: string;
          owing_operator: string;
          sales_type: string;
          department: string;
          wip: string;
          invoice_no: string;
          vin: string;
          item: string;
          description: string;
          customer: string;
          qty: number | null;
          amount: number;
          claim_no: string;
          line_key: string;
        };
        Insert: Omit<Database["public"]["Tables"]["self_audit_invoicing_detail"]["Row"], "id">;
        Update: Partial<Database["public"]["Tables"]["self_audit_invoicing_detail"]["Insert"]>;
        Relationships: [];
      };
      self_audit_invoicing_lines: {
        Row: {
          id: number;
          month: string;
          invoice_date: string | null;
          source: "labor" | "parts";
          branch: string;
          branch_name: string;
          account_code: string;
          account_name: string;
          owing_operator: string;
          sales_type: string;
          department: string;
          amount: number;
          lines: number;
        };
        Insert: {
          department?: string;
          month: string;
          invoice_date?: string | null;
          source: "labor" | "parts";
          branch?: string;
          branch_name?: string;
          account_code?: string;
          account_name?: string;
          owing_operator?: string;
          sales_type?: string;
          amount?: number;
          lines?: number;
        };
        Update: Partial<Database["public"]["Tables"]["self_audit_invoicing_lines"]["Insert"]>;
        Relationships: [];
      };
      self_audit_verification_requests: {
        Row: {
          id: string;
          request_no: number;
          branch_id: string;
          vin: string;
          mileage: number | null;
          vin_photo_path: string | null;
          mileage_photo_path: string | null;
          vin_ocr: string | null;
          mileage_ocr: string | null;
          module_name: string;
          reason: string;
          status: "open" | "closed" | "rejected";
          code: string | null;
          reject_reason: string | null;
          answer_comment: string | null;
          edited_by_name: string | null;
          edited_at: string | null;
          closed_by: string | null;
          closed_by_name: string | null;
          closed_at: string | null;
          created_by: string | null;
          created_by_name: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          branch_id: string;
          vin: string;
          mileage?: number | null;
          vin_photo_path?: string | null;
          mileage_photo_path?: string | null;
          vin_ocr?: string | null;
          mileage_ocr?: string | null;
          module_name: string;
          reason: string;
          status?: "open" | "closed" | "rejected";
          code?: string | null;
          reject_reason?: string | null;
          answer_comment?: string | null;
          edited_by_name?: string | null;
          edited_at?: string | null;
          closed_by?: string | null;
          closed_by_name?: string | null;
          closed_at?: string | null;
          created_by?: string | null;
          created_by_name?: string | null;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["self_audit_verification_requests"]["Insert"]>;
        Relationships: [];
      };
      self_audit_internal_audit_files: {
        Row: {
          id: string;
          internal_audit_id: string;
          kind: "attachment" | "report";
          drive_file_id: string;
          drive_url: string | null;
          file_name: string;
          mime_type: string;
          size_bytes: number;
          uploaded_by: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          internal_audit_id: string;
          kind?: "attachment" | "report";
          drive_file_id: string;
          drive_url?: string | null;
          file_name: string;
          mime_type: string;
          size_bytes: number;
          uploaded_by?: string | null;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["self_audit_internal_audit_files"]["Insert"]>;
        Relationships: [];
      };
      self_audit_reconciliation: {
        Row: {
          claim_id: string;
          deduction_type: "saic" | "internal" | "gw" | null;
          outcome: "reinvoiced" | "overdue" | null;
          notes: string | null;
          updated_by: string | null;
          updated_at: string;
        };
        Insert: {
          claim_id: string;
          deduction_type?: "saic" | "internal" | "gw" | null;
          outcome?: "reinvoiced" | "overdue" | null;
          notes?: string | null;
          updated_by?: string | null;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["self_audit_reconciliation"]["Insert"]>;
        Relationships: [];
      };
      self_audit_destroy_evidence_videos: {
        Row: {
          id: string;
          cycle_id: string;
          branch_id: string;
          drive_file_id: string;
          drive_url: string | null;
          file_name: string;
          mime_type: string;
          size_bytes: number;
          created_at: string;
        };
        Insert: {
          id?: string;
          cycle_id: string;
          branch_id: string;
          drive_file_id: string;
          drive_url?: string | null;
          file_name: string;
          mime_type: string;
          size_bytes: number;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["self_audit_destroy_evidence_videos"]["Insert"]>;
        Relationships: [];
      };
      self_audit_branch_operation_answers: {
        Row: {
          cycle_id: string;
          branch_id: string;
          question_id: string;
          answer_value: string | null;
          officer_value: string | null;
          updated_at: string;
        };
        Insert: {
          cycle_id: string;
          branch_id: string;
          question_id: string;
          answer_value?: string | null;
          officer_value?: string | null;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["self_audit_branch_operation_answers"]["Insert"]>;
        Relationships: [];
      };
      self_audit_branch_operation_photos: {
        Row: {
          cycle_id: string;
          branch_id: string;
          photo_type_id: string;
          storage_path: string;
          uploaded_at: string;
          deleted_at: string | null;
          drive_file_id: string | null;
        };
        Insert: {
          drive_file_id?: string | null;
          cycle_id: string;
          branch_id: string;
          photo_type_id: string;
          storage_path: string;
          uploaded_at?: string;
          deleted_at?: string | null;
        };
        Update: Partial<Database["public"]["Tables"]["self_audit_branch_operation_photos"]["Insert"]>;
        Relationships: [];
      };
      self_audit_internal_audits: {
        Row: {
          id: string;
          name: string | null;
          branch_id: string | null;
          date_from: string | null;
          date_to: string | null;
          audit_date: string | null;
          sample_size: number;
          sample_mode: SampleMode;
          max_per_part: number | null;
          auditor_id: string | null;
          auditor_name: string | null;
          manager_name: string | null;
          status: InternalAuditStatus;
          closing_statement: string | null;
          branch_ops_note: string | null;
          recommendations: { dept: string; checkpoint: string; pct: number; text: string }[] | null;
          score_pct: number | null;
          per_question_breakdown: Record<string, unknown>;
          created_at: string;
          finalized_at: string | null;
        };
        Insert: {
          id?: string;
          name?: string | null;
          branch_id?: string | null;
          date_from?: string | null;
          date_to?: string | null;
          audit_date?: string | null;
          sample_size: number;
          sample_mode?: SampleMode;
          max_per_part?: number | null;
          auditor_id?: string | null;
          auditor_name?: string | null;
          manager_name?: string | null;
          status?: InternalAuditStatus;
          closing_statement?: string | null;
          branch_ops_note?: string | null;
          recommendations?: { dept: string; checkpoint: string; pct: number; text: string }[] | null;
          score_pct?: number | null;
          per_question_breakdown?: Record<string, unknown>;
          created_at?: string;
          finalized_at?: string | null;
        };
        Update: Partial<Database["public"]["Tables"]["self_audit_internal_audits"]["Insert"]>;
        Relationships: [];
      };
      self_audit_internal_audit_claims: {
        Row: {
          id: string;
          internal_audit_id: string;
          claim_id: string;
          sort_order: number;
          announced: boolean;
          check_method: "serial" | "offline" | null;
          checked_serial: string | null;
          checked_offline_date: string | null;
          check_note: string | null;
          checked_at: string | null;
          checked_by_name: string | null;
        };
        Insert: {
          id?: string;
          internal_audit_id: string;
          claim_id: string;
          sort_order?: number;
          announced?: boolean;
          check_method?: "serial" | "offline" | null;
          checked_serial?: string | null;
          checked_offline_date?: string | null;
          check_note?: string | null;
          checked_at?: string | null;
          checked_by_name?: string | null;
        };
        Update: Partial<Database["public"]["Tables"]["self_audit_internal_audit_claims"]["Insert"]>;
        Relationships: [];
      };
      self_audit_internal_audit_answers: {
        Row: {
          internal_audit_claim_id: string;
          question_id: string;
          answer_value: string | null;
          updated_at: string;
        };
        Insert: {
          internal_audit_claim_id: string;
          question_id: string;
          answer_value?: string | null;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["self_audit_internal_audit_answers"]["Insert"]>;
        Relationships: [];
      };
      self_audit_internal_audit_notes: {
        Row: {
          internal_audit_claim_id: string;
          note_text: string | null;
          updated_at: string;
        };
        Insert: {
          internal_audit_claim_id: string;
          note_text?: string | null;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["self_audit_internal_audit_notes"]["Insert"]>;
        Relationships: [];
      };
      self_audit_internal_audit_branch_answers: {
        Row: {
          internal_audit_id: string;
          question_id: string;
          answer_value: string | null;
          updated_at: string;
        };
        Insert: {
          internal_audit_id: string;
          question_id: string;
          answer_value?: string | null;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["self_audit_internal_audit_branch_answers"]["Insert"]>;
        Relationships: [];
      };
      self_audit_internal_audit_department_remarks: {
        Row: {
          internal_audit_id: string;
          department_id: DepartmentId;
          remark_text: string | null;
        };
        Insert: {
          internal_audit_id: string;
          department_id: DepartmentId;
          remark_text?: string | null;
        };
        Update: Partial<Database["public"]["Tables"]["self_audit_internal_audit_department_remarks"]["Insert"]>;
        Relationships: [];
      };
      self_audit_claim_parts: {
        Row: {
          id: string;
          claim_id: string;
          branch_id: string;
          part_no: string;
          part_name: string | null;
          quantity: number | null;
          upload_batch_id: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          claim_id: string;
          branch_id: string;
          part_no: string;
          part_name?: string | null;
          quantity?: number | null;
          upload_batch_id?: string | null;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["self_audit_claim_parts"]["Insert"]>;
        Relationships: [];
      };
      self_audit_google_sheets_connection: {
        Row: { id: number; refresh_token: string; account_email: string; connected_by: string | null; connected_at: string };
        Insert: { id?: number; refresh_token: string; account_email: string; connected_by?: string | null; connected_at?: string };
        Update: Partial<{ id: number; refresh_token: string; account_email: string; connected_by: string | null; connected_at: string }>;
        Relationships: [];
      };
      self_audit_sub_dealer_wips: {
        Row: { work_order: string; vin: string; source_tab: string; sub_dealer_wo: string | null; synced_at: string };
        Insert: { work_order: string; vin: string; source_tab: string; sub_dealer_wo?: string | null; synced_at?: string };
        Update: Partial<{ work_order: string; vin: string; source_tab: string; sub_dealer_wo: string | null; synced_at: string }>;
        Relationships: [];
      };
      self_audit_sub_dealer_sync: {
        Row: { id: number; synced_at: string | null; wip_count: number; removed_assignments: number; removed_internal_claims: number; last_error: string | null };
        Insert: { id: number; synced_at?: string | null; wip_count?: number; removed_assignments?: number; removed_internal_claims?: number; last_error?: string | null };
        Update: Partial<{ id: number; synced_at: string | null; wip_count: number; removed_assignments: number; removed_internal_claims: number; last_error: string | null }>;
        Relationships: [];
      };
      self_audit_cron_secret: {
        Row: { id: number; secret: string };
        Insert: { id?: number; secret?: string };
        Update: Partial<{ id: number; secret: string }>;
        Relationships: [];
      };
      self_audit_part_names: {
        Row: { part_no: string; part_name: string };
        Insert: { part_no: string; part_name: string };
        Update: Partial<{ part_no: string; part_name: string }>;
        Relationships: [];
      };
      self_audit_claim_main_part: {
        Row: { claim_id: string; branch_id: string; part_no: string; part_name: string | null };
        Insert: { claim_id: string; branch_id: string; part_no: string; part_name?: string | null };
        Update: Partial<{ claim_id: string; branch_id: string; part_no: string; part_name: string | null }>;
        Relationships: [
          {
            foreignKeyName: "self_audit_claim_main_part_claim_id_fkey";
            columns: ["claim_id"];
            isOneToOne: true;
            referencedRelation: "self_audit_claims";
            referencedColumns: ["id"];
          },
        ];
      };
      self_audit_scrapped_parts: {
        Row: {
          id: string;
          claim_id: string | null;
          external_request_no: string | null;
          work_order_no: string | null;
          vin: string | null;
          part_no: string | null;
          part_name: string | null;
          quantity: number | null;
          main_labor_code: string | null;
          main_labor_name: string | null;
          settlement_date: string | null;
          holding_period_days: number | null;
          upload_batch_id: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          claim_id?: string | null;
          external_request_no?: string | null;
          work_order_no?: string | null;
          vin?: string | null;
          part_no?: string | null;
          part_name?: string | null;
          quantity?: number | null;
          main_labor_code?: string | null;
          main_labor_name?: string | null;
          settlement_date?: string | null;
          holding_period_days?: number | null;
          upload_batch_id?: string | null;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["self_audit_scrapped_parts"]["Insert"]>;
        Relationships: [];
      };
      self_audit_scrap_requests: {
        Row: {
          id: string;
          claim_id: string;
          branch_id: string;
          work_order_no: string | null;
          main_labor_code: string | null;
          main_labor_name: string | null;
          settlement_date: string | null;
          holding_period_days: number | null;
          status: string;
          submitted_at: string | null;
          upload_batch_id: string | null;
          cycle_id: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          claim_id: string;
          branch_id: string;
          work_order_no?: string | null;
          main_labor_code?: string | null;
          main_labor_name?: string | null;
          settlement_date?: string | null;
          holding_period_days?: number | null;
          status?: string;
          submitted_at?: string | null;
          upload_batch_id?: string | null;
          cycle_id?: string | null;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["self_audit_scrap_requests"]["Insert"]>;
        Relationships: [];
      };
      self_audit_scrap_request_videos: {
        Row: {
          id: string;
          scrap_request_id: string;
          video_path: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          scrap_request_id: string;
          video_path: string;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["self_audit_scrap_request_videos"]["Insert"]>;
        Relationships: [];
      };
      self_audit_scrap_request_parts: {
        Row: {
          id: string;
          scrap_request_id: string;
          part_no: string;
          part_name: string | null;
          quantity: number | null;
        };
        Insert: {
          id?: string;
          scrap_request_id: string;
          part_no: string;
          part_name?: string | null;
          quantity?: number | null;
        };
        Update: Partial<Database["public"]["Tables"]["self_audit_scrap_request_parts"]["Insert"]>;
        Relationships: [];
      };
      self_audit_scrap_request_events: {
        Row: {
          id: string;
          scrap_request_id: string;
          event_type: string;
          actor_id: string | null;
          comment: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          scrap_request_id: string;
          event_type: string;
          actor_id?: string | null;
          comment?: string | null;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["self_audit_scrap_request_events"]["Insert"]>;
        Relationships: [];
      };
      self_audit_supplier_collections: {
        Row: {
          id: string;
          branch_id: string;
          upload_batch_id: string | null;
          collection_date: string | null;
          status: string;
          signed_pdf_path: string | null;
          video_path: string | null;
          branch_rep_name: string | null;
          supplier_rep_name: string | null;
          handed_over_at: string | null;
          handed_over_by: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          branch_id: string;
          upload_batch_id?: string | null;
          collection_date?: string | null;
          status?: string;
          signed_pdf_path?: string | null;
          video_path?: string | null;
          branch_rep_name?: string | null;
          supplier_rep_name?: string | null;
          handed_over_at?: string | null;
          handed_over_by?: string | null;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["self_audit_supplier_collections"]["Insert"]>;
        Relationships: [];
      };
      self_audit_supplier_collection_parts: {
        Row: {
          id: string;
          collection_id: string;
          claim_id: string | null;
          work_order_no: string | null;
          vin: string | null;
          main_labor_name: string | null;
          part_no: string | null;
          part_name: string | null;
          quantity: number | null;
          planned_pickup_date: string | null;
          raw_row: Record<string, unknown> | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          collection_id: string;
          claim_id?: string | null;
          work_order_no?: string | null;
          vin?: string | null;
          main_labor_name?: string | null;
          part_no?: string | null;
          part_name?: string | null;
          quantity?: number | null;
          planned_pickup_date?: string | null;
          raw_row?: Record<string, unknown> | null;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["self_audit_supplier_collection_parts"]["Insert"]>;
        Relationships: [];
      };
      self_audit_historical_audits: {
        Row: {
          id: string;
          audit_type: "self_audit" | "internal_audit";
          branch_id: string;
          period_month: string;
          score_pct: number;
          pdf_path: string | null;
          notes: string | null;
          uploaded_by: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          audit_type: "self_audit" | "internal_audit";
          branch_id: string;
          period_month: string;
          score_pct: number;
          pdf_path?: string | null;
          notes?: string | null;
          uploaded_by?: string | null;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["self_audit_historical_audits"]["Insert"]>;
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: {
      qc_vehicle_models: { Args: Record<string, never>; Returns: string[] };
      invoicing_monthly: {
        Args: { p_type: string; p_account: string; p_branch: string; p_operator: string };
        Returns: { month: string; source: string; department: string; amount: number; lines: number }[];
      };
      invoicing_counts: {
        Args: { p_month: string; p_type: string; p_account: string; p_branch: string; p_operator: string };
        Returns: { work_orders: number; lines: number }[];
      };
      save_internal_audit_claim_answers: {
        Args: {
          p_audit_id: string;
          p_claim_id: string;
          p_answers: Record<string, string>;
          p_touch_note: boolean;
          p_note: string | null;
        };
        Returns: void;
      };
      submit_scrap_request: {
        Args: {
          p_scrap_request_id: string;
          p_video_paths: string[];
        };
        Returns: void;
      };
      run_generate_scrap_requests_all: {
        Args: Record<string, never>;
        Returns: number;
      };
      hand_over_supplier_collection: {
        Args: {
          p_collection_id: string;
          p_branch_rep_name: string;
          p_supplier_rep_name: string;
          p_signed_pdf_path: string;
          p_video_path: string;
        };
        Returns: void;
      };
      get_do_not_scrap_claims: {
        Args: {
          p_branch_id: string;
        };
        Returns: {
          claim_number: string;
          work_order_no: string | null;
          vin: string | null;
          vehicle_series: string | null;
          part_no: string | null;
          part_name: string | null;
          quantity: number | null;
          creation_date: string;
          repair_end_date: string | null;
          first_submit_date: string | null;
          holding_period_days: number | null;
        }[];
      };
      get_already_scrapped_claims: {
        Args: {
          p_branch_id: string;
        };
        Returns: {
          claim_number: string;
          work_order_no: string | null;
          status: string;
          part_no: string | null;
          part_name: string | null;
          quantity: number | null;
          holding_period_days: number | null;
          first_submit_date: string | null;
          repair_end_date: string | null;
          submitted_at: string | null;
        }[];
      };
      feature_enabled: {
        Args: { p_key: string };
        Returns: boolean;
      };
      add_rejected_claim: {
        Args: {
          p_id: string;
          p_branch_id: string;
          p_work_order: string;
          p_claim_no: string | null;
          p_date: string;
          p_reason: string;
          p_attachments?: unknown;
          p_duplicate_of?: string | null;
          p_customer_name?: string | null;
          p_vehicle_model?: string | null;
          p_service_advisor?: string | null;
          p_team_leader?: string | null;
          p_labours?: string[];
          p_parts?: string[];
        };
        Returns: string;
      };
      create_technical_inquiry: {
        Args: {
          p_id: string;
          p_branch_id: string;
          p_work_order: string;
          p_vin: string;
          p_plate: string;
          p_model: string;
          p_system: string;
          p_vehicle_location: string;
          p_mileage: number;
          p_dtc: string | null;
          p_software: string | null;
          p_occurrence: string;
          p_condition_keys: string[];
          p_conditions: string | null;
          p_parts: string | null;
          p_responsible_name: string;
          p_responsible_role: string;
          p_responsible_phone: string | null;
          p_first_noticed: string;
          p_after_repair: string;
          p_repair_details: string | null;
          p_fault: string;
          p_comments: string | null;
          p_reasons: string[];
          p_work_orders: unknown;
          p_attachments?: unknown;
        };
        Returns: number;
      };
      technical_inquiry_comment: {
        Args: { p_id: string; p_inquiry_id: string; p_body: string; p_attachments?: unknown; p_internal?: boolean };
        Returns: string;
      };
      verify_technical_inquiry: {
        Args: { p_inquiry_id: string; p_comment?: string | null };
        Returns: void;
      };
      reject_technical_inquiry: {
        Args: { p_inquiry_id: string; p_reason: string };
        Returns: void;
      };
      return_technical_inquiry: {
        Args: { p_inquiry_id: string; p_reason: string };
        Returns: void;
      };
      send_inquiry_to_supervisor: {
        Args: { p_inquiry_id: string; p_comment?: string | null };
        Returns: string;
      };
      edit_technical_inquiry: {
        Args: { p_inquiry_id: string; p_fields: Record<string, string | number | null> };
        Returns: void;
      };
      claim_technical_inquiry: {
        Args: { p_inquiry_id: string };
        Returns: void;
      };
      cancel_technical_inquiry: {
        Args: { p_inquiry_id: string; p_reason?: string | null };
        Returns: void;
      };
      resubmit_technical_inquiry: {
        Args: { p_inquiry_id: string; p_comment: string };
        Returns: void;
      };
      assign_technical_inquiry: {
        Args: { p_inquiry_id: string; p_user_id: string };
        Returns: void;
      };
      close_technical_inquiry: {
        Args: { p_inquiry_id: string; p_resolution: string };
        Returns: void;
      };
      reopen_technical_inquiry: {
        Args: { p_inquiry_id: string; p_comment?: string | null };
        Returns: void;
      };
      business_town: {
        Args: { p_branch?: string | null };
        Returns: unknown;
      };
      get_flagged_part_counts: {
        Args: { p_cycle_id: string };
        Returns: { branch_id: string; claims: number; parts: number }[];
      };
      add_rejected_claim_comment: {
        Args: { p_id: string; p_entry_id: string; p_body: string; p_attachments?: unknown };
        Returns: string;
      };
      get_orphan_rejected_claim_files: {
        Args: { p_older_than?: string };
        Returns: string[];
      };
      get_orphan_feedback_files: {
        Args: { p_older_than?: string };
        Returns: string[];
      };
      submit_feedback: {
        Args: { p_id: string; p_subject: string; p_body: string; p_attachments?: unknown };
        Returns: string;
      };
      mark_feedback_seen_by_officer: {
        Args: { p_feedback_id: string };
        Returns: undefined;
      };
      mark_feedback_replies_seen: {
        Args: { p_feedback_id: string };
        Returns: undefined;
      };
      approve_destroy_evidence: {
        Args: {
          p_cycle_id: string;
          p_branch_id: string;
        };
        Returns: number;
      };
      get_flagged_to_scrap_claims: {
        Args: {
          p_branch_id: string;
          p_cycle_id?: string;
        };
        Returns: {
          claim_number: string;
          work_order_no: string | null;
          vin: string | null;
          part_no: string | null;
          part_name: string | null;
          quantity: number | null;
          holding_period_days: number | null;
          first_submit_date: string | null;
          repair_end_date: string | null;
          cycle_month: string | null;
        }[];
      };
      get_warranty_room_excluded_claim_ids: {
        Args: Record<string, never>;
        Returns: string[];
      };
      get_sub_dealer_claim_ids: {
        Args: Record<string, never>;
        Returns: string[];
      };
      get_finalized_internal_audit_scores: {
        Args: Record<string, never>;
        Returns: {
          branch_id: string;
          score_pct: number;
        }[];
      };
      finish_claims_upload: {
        Args: {
          p_batch_id: string;
        };
        Returns: number;
      };
      claims_hash_manifest: {
        Args: { p_after_branch?: string; p_after_number?: string; p_limit?: number };
        Returns: unknown;
      };
      add_kept_claims: {
        Args: { p_batch_id: string; p_ids: string[] };
        Returns: undefined;
      };
      cycle_claim_pool: {
        Args: { p_branch_id: string; p_batch_id: string; p_from: string; p_to: string };
        Returns: { id: string; raw_row: Record<string, unknown> }[];
      };
      get_reconciliation_summary: {
        Args: { p_branch_ids: string[]; p_from_order?: string };
        Returns: {
          settlement_order: string;
          branch_id: string;
          loss_count: number;
          loss_amount: number;
          reviewed_count: number;
          reviewed_amount: number;
          reinvoiced_amount: number;
          overdue_amount: number;
          saic_amount: number;
          internal_amount: number;
          gw_amount: number;
        }[];
      };
      get_settlement_order_totals: {
        Args: { p_order: string };
        Returns: { settlement_order: string; claim_count: number; gross_amount: number; adjusted_amount: number }[];
      };
      list_settlement_orders: {
        Args: Record<string, never>;
        Returns: { settlement_order: string }[];
      };
      get_settlement_orders: {
        Args: Record<string, never>;
        Returns: { settlement_order: string }[];
      };
      payment_order_breakdown: {
        Args: Record<string, never>;
        Returns: { payment_order: string; settlement_order: string | null; claims: number; settled: number | null; avg_days: number | null }[];
      };
      claims_month_series: {
        Args: { p_branches: string[]; p_from: string; p_to: string };
        Returns: { kind: string; month: string; claims: number; claimed: number | null; adjusted: number | null; labor: number | null; parts: number | null; sublet: number | null }[];
      };
      pending_settlement_by_month: {
        Args: Record<string, never>;
        Returns: { month: string; claims: number; amount: number | null }[];
      };
      get_finance_summary: {
        Args: Record<string, never>;
        Returns: {
          month: string;
          claim_count: number;
          total_adjusted: number;
          currency: string | null;
        }[];
      };
      get_upcoming_internal_audits: {
        Args: Record<string, never>;
        Returns: {
          id: string;
          name: string | null;
          audit_date: string | null;
          claim_count: number;
        }[];
      };
      refresh_claim_main_part_names: {
        Args: Record<string, never>;
        Returns: undefined;
      };
      claims_main_part_names: {
        Args: { p_claim_ids: string[] };
        Returns: { claim_id: string; main_part_name: string | null }[];
      };
      get_upcoming_internal_audit_claims: {
        Args: { p_audit_id: string };
        Returns: {
          claim_number: string;
          work_order_no: string | null;
          vin: string | null;
          main_part_name: string | null;
          creation_date: string;
          repair_end_date: string | null;
        }[];
      };
      get_historical_self_audit_scores: {
        Args: Record<string, never>;
        Returns: {
          branch_id: string;
          score_pct: number;
        }[];
      };
      get_historical_internal_audit_scores: {
        Args: Record<string, never>;
        Returns: {
          branch_id: string;
          score_pct: number;
        }[];
      };
      upsert_scrapped_parts_chunk: {
        Args: {
          p_batch_id: string;
          p_rows: unknown[];
        };
        Returns: {
          unmatched: number;
          merged: number;
          added: number;
        }[];
      };
      upsert_claim_parts_chunk: {
        Args: {
          p_batch_id: string;
          p_rows: unknown[];
        };
        Returns: number;
      };
    };
    Enums: {
      user_role: UserRole;
      cycle_status: CycleStatus;
      assignment_status: AssignmentStatus;
      officer_decision: OfficerDecision;
      branch_ops_status: BranchOpsStatus;
    };
    CompositeTypes: Record<string, never>;
  };
}
