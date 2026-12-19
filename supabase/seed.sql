-- Seed idempotente. Não sobrescreve edições.
insert into public.players (seed_key,name,overall,position) values
('friend-01','Bianco',0,'ND'),
('friend-02','Vitim Preto Macaco',0,'ND'),
('friend-03','GandraLêlê',0,'ND'),
('friend-04','Cleytim Eletricista',0,'ND'),
('friend-05','Majulo',0,'ND'),
('friend-06','Tiltaique',0,'ND'),
('friend-07','Joao Bernardes',0,'ND'),
('friend-08','Gustavin Ladrao',0,'ND'),
('friend-09','Otavio Vascaino',0,'ND'),
('friend-10','Tavinho',0,'ND'),
('friend-11','Marcos Paulo',0,'ND'),
('friend-12','Rabino',0,'ND'),
('friend-13','Pimdoba',0,'ND'),
('friend-14','Vitao',0,'ND'),
('friend-15','Pedro Maia',0,'ND'),
('friend-16','Sorriso',0,'ND'),
('friend-17','Leozin',0,'ND'),
('friend-18','Ludgero',0,'ND')
on conflict (seed_key) do nothing;
