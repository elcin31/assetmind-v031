begin;
do $$begin
 if exists(select from information_schema.columns where table_schema='public' and table_name='transactions' and column_name='archived_value_before_flow') then
   alter table public.transactions rename column archived_value_before_flow to value_before_flow;
 else
   alter table public.transactions add column value_before_flow numeric;
 end if;
end$$;
alter table public.transactions add constraint transactions_flow_valuation_check check
(value_before_flow is null or (type in ('DEPOSIT','WITHDRAWAL') and value_before_flow>=0
and (type<>'WITHDRAWAL' or value_before_flow>=amount)));
commit;
