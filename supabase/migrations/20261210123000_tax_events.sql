begin;
alter table public.transactions drop constraint transactions_type_check;
alter table public.transactions add constraint transactions_type_check
  check(type in ('BUY','SELL','SPLIT','DEPOSIT','WITHDRAWAL','DIVIDEND','FEE','TAX'));
alter table public.transactions add constraint transactions_tax_payload_check
  check(type<>'TAX' or (amount is not null and amount>0 and quantity is null and price is null));
commit;
