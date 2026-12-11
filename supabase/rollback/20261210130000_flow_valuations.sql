-- Keep the optional broker marks outside the application's column mapping.
begin;
alter table public.transactions drop constraint transactions_flow_valuation_check;
alter table public.transactions rename column value_before_flow to archived_value_before_flow;
commit;
