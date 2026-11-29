-- Courtesy cars: the vehicle registration card (istimara) of each car and its expiry. Edited by the warranty officers and
-- the national managers; everyone who sees the car sees it. The bell, the dashboard and the handover warn when it is near.
alter table self_audit_courtesy_vehicles add column if not exists reg_type text;
alter table self_audit_courtesy_vehicles add column if not exists reg_year text;
alter table self_audit_courtesy_vehicles add column if not exists reg_serial text;
alter table self_audit_courtesy_vehicles add column if not exists reg_color text;
alter table self_audit_courtesy_vehicles add column if not exists reg_expiry date;
alter table self_audit_courtesy_vehicles add column if not exists reg_updated_at timestamptz;
alter table self_audit_courtesy_vehicles add column if not exists reg_updated_by text;

alter table self_audit_courtesy_vehicle_events drop constraint if exists self_audit_courtesy_vehicle_events_kind_check;
alter table self_audit_courtesy_vehicle_events add constraint self_audit_courtesy_vehicle_events_kind_check
  check (kind in ('condition', 'service', 'km', 'loan_out', 'loan_in', 'transfer_requested', 'transfer_sent', 'transfer_received', 'transfer_cancelled', 'note', 'added', 'registration'));

-- The 53 cards of "Renewed Vehicle Registrations" (by plate; a card that was edited already is left alone). The serial
-- numbers are kept with 9 digits (Excel drops a leading zero).
with cards (plate_key, reg_type, reg_year, reg_serial, reg_color, reg_expiry) as (values
  ('6573BER', 'Private', '2024', '399383020', 'Grey', '2029-10-05'),
  ('8516BER', 'Private', '2024', '752193020', 'White', '2029-10-07'),
  ('6499BER', 'Private', '2024', '417783020', 'Silver', '2029-10-06'),
  ('6498BER', 'Private', '2024', '207783020', 'Silver', '2029-10-06'),
  ('6582BER', 'Private', '2024', '241483020', 'Grey', '2029-10-05'),
  ('8540BER', 'Private', '2024', '203193020', 'White', '2029-10-07'),
  ('8518BER', 'Private', '2024', '362193020', 'White', '2029-10-07'),
  ('6575BER', 'Private', '2024', '650483020', 'White', '2029-10-05'),
  ('6806BER', 'Private', '2024', '457783020', 'Silver', '2029-10-06'),
  ('6804BER', 'Private', '2024', '937783020', 'Silver', '2029-10-06'),
  ('8907BER', 'Private', '2024', '312193020', 'White', '2029-10-07'),
  ('6574BER', 'Private', '2024', '150483020', 'Black', '2029-10-05'),
  ('6494BER', 'Private', '2024', '376783020', 'White', '2029-10-06'),
  ('2918VSR', 'Private', '2024', '268393020', 'White', '2029-10-08'),
  ('8704BER', 'Private', '2024', '333193020', 'White', '2029-10-07'),
  ('6815BER', 'Private', '2024', '228783020', 'Grey', '2029-10-06'),
  ('2909VSR', 'Private', '2024', '709393020', 'Silver', '2029-10-08'),
  ('8524BER', 'Private', '2024', '472193020', 'Grey', '2029-10-07'),
  ('6581BER', 'Private', '2024', '431483020', 'Grey', '2029-10-05'),
  ('2913VSR', 'Private', '2024', '198393020', 'Silver', '2029-10-08'),
  ('6583BER', 'Private', '2024', '941483020', 'Grey', '2029-10-05'),
  ('8432BER', 'Private', '2024', '832193020', 'White', '2029-10-07'),
  ('7089BER', 'Private', '2024', '648393020', 'White', '2029-10-08'),
  ('6587BER', 'Private', '2024', '171483020', 'Red', '2029-10-05'),
  ('7092BER', 'Private', '2024', '338393020', 'Silver', '2029-10-08'),
  ('8403BER', 'Private', '2024', '622193020', 'White', '2029-10-07'),
  ('6814BER', 'Private', '2024', '718783020', 'White', '2029-10-06'),
  ('6809BER', 'Private', '2024', '967783020', 'Blue', '2029-10-06'),
  ('6570BER', 'Private', '2024', '649383020', 'Grey', '2029-10-05'),
  ('8541BER', 'Private', '2024', '723193020', 'White', '2029-10-07'),
  ('6805BER', 'Private', '2024', '747783020', 'Silver', '2029-10-06'),
  ('2911VSR', 'Private', '2024', '898393020', 'White', '2029-10-08'),
  ('6576BER', 'Private', '2024', '260483020', 'Grey', '2029-10-05'),
  ('6572BER', 'Private', '2024', '689383020', 'Grey', '2029-10-05'),
  ('6802BER', 'Private', '2024', '627783020', 'Silver', '2029-10-06'),
  ('6584BER', 'Private', '2024', '651483020', 'Silver', '2029-10-05'),
  ('8719BER', 'Private', '2024', '643193020', 'Silver', '2029-10-07'),
  ('8539BER', 'Private', '2024', '192193020', 'Silver', '2029-10-07'),
  ('6589BER', 'Private', '2024', '012483020', 'Gold', '2029-10-05'),
  ('6817BER', 'Private', '2024', '738783020', 'Grey', '2029-10-06'),
  ('6811BER', 'Private', '2024', '187783020', 'Blue', '2029-10-06'),
  ('6496BER', 'Private', '2024', '786783020', 'White', '2029-10-06'),
  ('6495BER', 'Private', '2024', '286783020', 'White', '2029-10-06'),
  ('6493BER', 'Private', '2024', '566783020', 'White', '2029-10-06'),
  ('8321BER', 'Private', '2024', '391193020', 'White', '2029-10-07'),
  ('2912VSR', 'Private', '2024', '498393020', 'Silver', '2029-10-08'),
  ('6497BER', 'Private', '2024', '196783020', 'White', '2029-10-06'),
  ('8718BER', 'Private', '2024', '933193020', 'Silver', '2029-10-07'),
  ('6801BER', 'Private', '2024', '127783020', 'Silver', '2029-10-06'),
  ('6578BER', 'Private', '2024', '970483020', 'Black', '2029-10-05'),
  ('8454BER', 'Private', '2024', '742193020', 'Red', '2029-10-07'),
  ('2915VSR', 'Private', '2024', '978393020', 'White', '2029-10-08'),
  ('6571BER', 'Private', '2024', '759383020', 'White', '2029-10-05')
), done as (
  update self_audit_courtesy_vehicles v
     set reg_type = c.reg_type, reg_year = c.reg_year, reg_serial = c.reg_serial, reg_color = c.reg_color, reg_expiry = c.reg_expiry::date,
         reg_updated_at = now(), reg_updated_by = 'Renewed Vehicle Registrations sheet'
    from cards c
   where v.plate_key = c.plate_key and v.reg_updated_at is null
  returning v.id, v.reg_expiry
)
insert into self_audit_courtesy_vehicle_events (vehicle_id, kind, body, by_name)
select id, 'registration', 'Registration valid until ' || to_char(reg_expiry, 'YYYY-MM-DD'), 'Renewed Vehicle Registrations sheet' from done;
