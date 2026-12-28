export type LeadListItem = {
  id: string;
  company: string;
  contact_name: string | null;
  title: string | null;
  phone: string | null;
  email: string | null;
  location: string | null;
  batch: string | null;
  deal_stage: string;
  called: boolean;
  email_sent: boolean;
  next_follow_up: string | null;
  last_contact_date: string | null;
  created_at: string;
  updated_at: string;
};
