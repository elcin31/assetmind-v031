-- Disable the journal API and preserve every entry for a later reactivation.
begin;
revoke all on public.investment_decisions from authenticated, anon, public;
drop policy decisions_owner_select on public.investment_decisions;
drop policy decisions_owner_insert on public.investment_decisions;
drop policy decisions_owner_update on public.investment_decisions;
commit;
