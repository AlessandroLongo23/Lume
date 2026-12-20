-- LOCAL ONLY. Stock photos for the demo salon so the client app can be
-- designed with real-looking content. Never run against production.
--
-- Images are hotlinked from the Unsplash CDN (images.unsplash.com), which the
-- Unsplash License allows; no attribution is required. Products use unbranded
-- packaging so no photo shows a brand other than the product's own.
-- Applied by `npm run db:local:reset` after seed_demo_salon.py.

do $$
declare
  v_salon constant uuid := '984686e9-9765-40d2-aeb9-c62fbbd64e17';
  u constant text := 'https://images.unsplash.com/photo-';
  q constant text := '?w=900&q=75&auto=format&fit=crop';
begin
  update public.salons set cover_url = u || '1600948836101-f9ffda59d250' || q where id = v_salon;

  -- Operators: portraits
  update public.operators o set avatar_url = u || x.photo || '?w=400&h=400&q=75&auto=format&fit=crop&crop=faces'
  from (values
    ('Mario',  '1507003211169-0a1dd7228f2d'),
    ('Giulia', '1580489944761-15a19d654956'),
    ('Marco',  '1500648767791-00dcc994a43e'),
    ('Sofia',  '1494790108377-be9c29b29330')
  ) as x(name, photo)
  where o.salon_id = v_salon and o."firstName" = x.name;

  -- Services
  update public.services s set "imageUrl" = u || x.photo || q
  from (values
    ('Barba Lunga',                      '1599351431202-1e0f0137899a'),
    ('Rasatura Tradizionale',            '1532710093739-9470acff878f'),
    ('Sistemazione Barba',               '1503951914875-452162b0f3f1'),
    ('Taglio Uomo',                      '1622286342621-4bd786c2447c'),
    ('Taglio + Barba',                   '1605497788044-5a32c7078486'),
    ('Taglio Bambino',                   '1621605815971-fbc98d665033'),
    ('Taglio',                           '1562322140-8baeececf3df'),
    ('Taglio + Piega',                   '1580618672591-eb180b1a973f'),
    ('Brushing',                         '1527799820374-dcf8d9d4a388'),
    ('Piega Liscia',                     '1595959183082-7b570b7e08e2'),
    ('Piega Mossa',                      '1560869713-7d0a29430803'),
    ('Acconciatura Sposa',               '1522337360788-8b13dee7a37e'),
    ('Colore Completo',                  '1492106087820-71f1a00d2b11'),
    ('Colpi di Sole',                    '1595959183082-7b570b7e08e2'),
    ('Schiariture Balayage',             '1522337360788-8b13dee7a37e'),
    ('Decolorazione',                    '1470259078422-826894b933aa'),
    ('Toner / Gloss',                    '1554519515-242161756769'),
    ('Solo Ritocco Radici',              '1559599101-f09722fb4948'),
    ('Applicazione Extension Cheratina', '1595959183082-7b570b7e08e2'),
    ('Manutenzione Extension',           '1560869713-7d0a29430803'),
    ('Rimozione Extension',              '1527799820374-dcf8d9d4a388'),
    ('Botox Capelli',                    '1634449571010-02389ed0f9b0'),
    ('Cheratina',                        '1595476108010-b4d1f102b1b1'),
    ('Maschera Idratante',               '1590439471364-192aa70c0b53'),
    ('Trattamento Anticaduta',           '1515377905703-c4788e51af15')
  ) as x(name, photo)
  where s.salon_id = v_salon and s.name = x.name;

  -- Retail products
  update public.products p set "imageUrl" = u || x.photo || q
  from (values
    ('Olio di Argan Demo',    '1617897903246-719242758050'),
    ('Balsamo Repair',        '1590439471364-192aa70c0b53'),
    ('Balsamo Volume',        '1556228578-0d85b1a4d571'),
    ('Maschera Nutriente',    '1617897903246-719242758050'),
    ('Maschera Olaplex N.3',  '1576426863848-c21f53c60b19'),
    ('Shampoo Antiforfora',   '1631729371254-42c2892f0e6e'),
    ('Shampoo Color Save',    '1556228578-0d85b1a4d571'),
    ('Shampoo Hydrating',     '1631729371254-42c2892f0e6e'),
    ('Shampoo Repair',        '1612817288484-6f916006741a'),
    ('Shampoo Volume',        '1631729371254-42c2892f0e6e'),
    ('Cera Modellante Forte', '1621605815971-fbc98d665033'),
    ('Lacca Forte',           '1576426863848-c21f53c60b19'),
    ('Mousse Volume',         '1612817288484-6f916006741a'),
    ('Olio Argan',            '1608571423902-eed4a5ad8108'),
    ('Spray Termoprotettivo', '1515377905703-c4788e51af15')
  ) as x(name, photo)
  where p.salon_id = v_salon and p.name = x.name;
end $$;

select
  (select count(*) from public.services  where salon_id = '984686e9-9765-40d2-aeb9-c62fbbd64e17' and "imageUrl" is not null) as services_with_photo,
  (select count(*) from public.products  where salon_id = '984686e9-9765-40d2-aeb9-c62fbbd64e17' and "imageUrl" is not null) as products_with_photo,
  (select count(*) from public.operators where salon_id = '984686e9-9765-40d2-aeb9-c62fbbd64e17' and avatar_url is not null) as operators_with_photo;
