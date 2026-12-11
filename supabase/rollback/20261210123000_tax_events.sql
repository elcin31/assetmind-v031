-- Keep previously recorded tax rows readable and reject new TAX operations.
begin;
alter table public.transactions drop constraint transactions_type_check;
alter table public.transactions add constraint transactions_type_check
  check(type in ('BUY','SELL','SPLIT','DEPOSIT','WITHDRAWAL','DIVIDEND','FEE')) not valid;
alter table public.transactions drop constraint transactions_tax_payload_check;
commit;
